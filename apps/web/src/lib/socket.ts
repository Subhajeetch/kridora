import type {
  Ack,
  ClientToServerEvents,
  ErrorCode,
  ServerToClientEvents,
} from "@kridora/shared";
import { API_URL } from "./api-url";

export type SocketConnectionStatus =
  "idle" | "connecting" | "connected" | "disconnected";

export type RequestErrorCode = ErrorCode | "TIMEOUT" | "OFFLINE";

export type BinaryMessageListener = (bytes: Uint8Array) => void;

export class RequestError extends Error {
  code: RequestErrorCode;
  details: Record<string, unknown> | undefined;

  constructor(
    code: RequestErrorCode,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "RequestError";
    this.code = code;
    this.details = details;
  }
}

type AckData<E extends keyof ClientToServerEvents> = Parameters<
  ClientToServerEvents[E]
>[1] extends (response: Ack<infer T>) => void
  ? T
  : never;

type InternalLifecycleEvents = {
  connect: (hasRoom?: boolean) => void;
  session_expired: () => void;
  disconnect: (reason: string) => void;
  connect_error: (err: Error) => void;
};

type AllEvents = ServerToClientEvents & InternalLifecycleEvents;
type EventKey = keyof AllEvents & string;
type AnyFn = (...args: never[]) => void;

interface PendingAck {
  resolve: (ack: Ack<unknown>) => void;
  reject: (error: RequestError) => void;
  timer: ReturnType<typeof setTimeout>;
}

function buildWsBaseUrl(): string {
  if (API_URL) {
    const url = new URL(API_URL);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = "/ws";
    url.search = "";
    return url.toString();
  }
  const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${protocol}//${window.location.host}/ws`;
}

const HANDSHAKE_TIMEOUT_MS = 8_000;
const HEARTBEAT_INTERVAL_MS = 25_000;
const HEARTBEAT_TIMEOUT_MS = 6_000;
const RESUME_TIMEOUT_MS = 2_000;

async function fetchWsTicket(signal: AbortSignal): Promise<string> {
  const res = await fetch(`${API_URL}/api/ws-ticket`, {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  if (res.status === 401 || res.status === 403) {
    throw new RequestError("UNAUTHENTICATED", "Please sign in again.");
  }
  if (res.status === 429) {
    const retryHeader = res.headers.get("Retry-After");
    const seconds =
      retryHeader && !Number.isFinite(Number(retryHeader))
        ? (Date.parse(retryHeader) - Date.now()) / 1000
        : Number(retryHeader);
    throw new RequestError("RATE_LIMITED", "Please wait before reconnecting.", {
      retryAfterSeconds:
        Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 86_400) : 5,
    });
  }
  if (!res.ok) throw new RequestError("OFFLINE", "Could not reach the server.");
  const data = (await res.json()) as { ticket?: unknown } | null;
  if (typeof data?.ticket !== "string" || !data.ticket) {
    throw new RequestError(
      "OFFLINE",
      "The server did not return a connection ticket.",
    );
  }
  return data.ticket;
}

export class NativeRealtimeSocket {
  private ws: WebSocket | null = null;
  private status: SocketConnectionStatus = "idle";
  private statusListeners = new Set<() => void>();
  private listeners = new Map<string, Set<AnyFn>>();
  private binaryListeners = new Set<BinaryMessageListener>();
  private pendingAcks = new Map<number, PendingAck>();
  private nextRequestId = 1;
  private shouldReconnect = false;
  private handshake: AbortController | null = null;
  private handshakeStartedAt = 0;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private retryAfter = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private pongTimer: ReturnType<typeof setTimeout> | null = null;
  private lastProbeAt = -Infinity;

  private watchNetwork(enabled: boolean): void {
    if (typeof window === "undefined") return;
    const method = enabled ? "addEventListener" : "removeEventListener";
    window[method]("offline", this.onOffline);
    window[method]("online", this.onResume);
    window[method]("focus", this.onResume);
    window[method]("pageshow", this.onResume);
    document[method]("visibilitychange", this.onResume);
    document[method]("resume", this.onResume);
  }

  private onOffline = () => {
    if (!this.shouldReconnect) return;
    this.resetTransport();
    this.setStatus("disconnected");
    this.emitLocal("disconnect", "offline");
  };

  private onResume = () => {
    if (!this.shouldReconnect || document.hidden || !navigator.onLine) return;
    // A suspended tab can keep an apparently OPEN socket or a frozen handshake.
    if (this.connected) {
      this.probe(RESUME_TIMEOUT_MS);
      return;
    }
    if (
      this.handshake &&
      Date.now() - this.handshakeStartedAt < RESUME_TIMEOUT_MS
    )
      return;
    this.resetTransport();
    void this.openConnection();
  };

  get connected(): boolean {
    return (
      this.status === "connected" &&
      this.ws !== null &&
      this.ws.readyState === WebSocket.OPEN
    );
  }

  getStatus = (): SocketConnectionStatus => {
    return this.status;
  };

  subscribeStatus = (listener: () => void): (() => void) => {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  };

  private setStatus(next: SocketConnectionStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const fn of this.statusListeners) {
      fn();
    }
  }

  on<K extends EventKey>(event: K, listener: AllEvents[K]): this {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(listener as unknown as AnyFn);
    return this;
  }

  off<K extends EventKey>(event: K, listener: AllEvents[K]): this {
    this.listeners.get(event)?.delete(listener as unknown as AnyFn);
    return this;
  }

  once<K extends EventKey>(event: K, listener: AllEvents[K]): this {
    const wrapper = ((...args: Parameters<AllEvents[K]>) => {
      this.off(event, wrapper as unknown as AllEvents[K]);
      (listener as (...a: Parameters<AllEvents[K]>) => void)(...args);
    }) as unknown as AllEvents[K];
    return this.on(event, wrapper);
  }

  onBinary(listener: BinaryMessageListener): this {
    this.binaryListeners.add(listener);
    return this;
  }

  offBinary(listener: BinaryMessageListener): this {
    this.binaryListeners.delete(listener);
    return this;
  }

  sendBinary(bytes: Uint8Array): void {
    if (!this.connected || !this.ws) return;
    if (this.ws.bufferedAmount > 256 * 1024) {
      this.connectionLost();
      return;
    }
    try {
      const payload =
        bytes.buffer instanceof ArrayBuffer &&
        bytes.byteOffset === 0 &&
        bytes.byteLength === bytes.buffer.byteLength
          ? bytes.buffer
          : bytes.slice().buffer;
      this.ws.send(payload);
    } catch {
      this.connectionLost();
    }
  }

  private emitBinary(bytes: Uint8Array): void {
    if (this.binaryListeners.size === 0) return;
    for (const fn of Array.from(this.binaryListeners)) {
      try {
        fn(bytes);
      } catch (err) {
        console.error("[ws] Error in binary listener:", err);
      }
    }
  }

  private emitLocal(event: string, ...args: unknown[]): void {
    const set = this.listeners.get(event);
    if (!set) return;
    for (const fn of Array.from(set)) {
      try {
        (fn as (...a: unknown[]) => void)(...args);
      } catch (err) {
        console.error(`[ws] Error in "${event}" listener:`, err);
      }
    }
  }

  connect(): this {
    if (!this.shouldReconnect) {
      this.shouldReconnect = true;
      this.watchNetwork(true);
    }
    if (!this.reconnectTimer) void this.openConnection();
    return this;
  }

  disconnect(): this {
    this.shouldReconnect = false;
    this.watchNetwork(false);
    this.resetTransport();
    this.reconnectAttempts = 0;
    this.retryAfter = 0;
    this.setStatus("idle");
    this.emitLocal("disconnect", "client disconnect");
    return this;
  }

  /** Invalidate old callbacks before closing so a late close or ticket cannot replace a newer session. */
  private resetTransport(): void {
    this.handshake?.abort();
    this.handshake = null;
    if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.handshakeTimer = this.reconnectTimer = this.pongTimer = null;
    this.heartbeatTimer = null;
    this.lastProbeAt = -Infinity;

    const current = this.ws;
    this.ws = null;
    if (current) {
      current.onopen =
        current.onmessage =
        current.onclose =
        current.onerror =
          null;
      try {
        current.close();
      } catch {
        // A discarded browser context may already have closed the underlying transport.
      }
    }
    // Never replay moves or other mutations whose outcome is unknown.
    for (const pending of this.pendingAcks.values()) {
      clearTimeout(pending.timer);
      pending.reject(
        new RequestError(
          "OFFLINE",
          "Connection interrupted. Check the latest state before trying again.",
        ),
      );
    }
    this.pendingAcks.clear();
  }

  private connectionLost(error?: RequestError): void {
    if (!this.shouldReconnect) return;
    if (error?.code === "UNAUTHENTICATED") {
      this.emitLocal("connect_error", error);
      this.disconnect();
      this.emitLocal("session_expired");
      return;
    }
    const wasReady = this.status === "connected";
    this.resetTransport();
    this.setStatus("disconnected");
    this.emitLocal("disconnect", "transport close");
    if (error?.code === "RATE_LIMITED") {
      this.retryAfter =
        Date.now() + Number(error.details?.retryAfterSeconds) * 1000;
      this.emitLocal("connect_error", error);
    }
    if (!this.shouldReconnect || !navigator.onLine) return;

    // Replace a lost live connection immediately. Failed attempts use bounded jittered retries.
    if (wasReady) {
      void this.openConnection();
      return;
    }
    const backoff = Math.min(
      10_000,
      500 * 2 ** Math.min(this.reconnectAttempts, 5),
    );
    this.reconnectAttempts++;
    this.scheduleReconnect(backoff + Math.random() * 300);
  }

  private scheduleReconnect(delay: number): void {
    if (this.reconnectTimer) return;
    this.reconnectTimer = setTimeout(
      () => {
        this.reconnectTimer = null;
        void this.openConnection();
      },
      Math.max(delay, this.retryAfter - Date.now()),
    );
  }

  private async openConnection(): Promise<void> {
    if (!this.shouldReconnect || this.handshake || this.connected) return;
    if (!navigator.onLine) {
      this.setStatus("disconnected");
      return;
    }
    if (this.retryAfter > Date.now()) {
      this.scheduleReconnect(0);
      return;
    }
    const attempt = new AbortController();
    this.handshake = attempt;
    this.handshakeStartedAt = Date.now();
    this.setStatus("connecting");
    this.handshakeTimer = setTimeout(() => {
      if (this.handshake === attempt) this.connectionLost();
    }, HANDSHAKE_TIMEOUT_MS);

    try {
      const ticket = await fetchWsTicket(attempt.signal);
      if (this.handshake !== attempt) return;
      const ws = new WebSocket(
        `${buildWsBaseUrl()}?ticket=${encodeURIComponent(ticket)}`,
      );
      ws.binaryType = "arraybuffer";
      this.ws = ws;
      // The hub delivers any restored room/game state before its ready frame.
      // A TCP upgrade alone does not mean the room is ready for player actions.
      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        if (event.data === "pong") {
          if (this.pongTimer) clearTimeout(this.pongTimer);
          this.pongTimer = null;
          return;
        }
        if (event.data instanceof ArrayBuffer) {
          this.emitBinary(new Uint8Array(event.data));
          return;
        }
        if (ArrayBuffer.isView(event.data)) {
          this.emitBinary(
            new Uint8Array(
              event.data.buffer,
              event.data.byteOffset,
              event.data.byteLength,
            ),
          );
          return;
        }

        if (typeof event.data !== "string") return;
        try {
          const msg = JSON.parse(event.data) as
            | { type: "ready"; hasRoom?: boolean }
            | { type: "event"; event: string; data: unknown }
            | { type: "ack"; id: number; response: Ack<unknown> };

          if (msg.type === "ready" && this.handshake === attempt) {
            if (this.handshakeTimer) clearTimeout(this.handshakeTimer);
            this.handshakeTimer = null;
            this.handshake = null;
            this.reconnectAttempts = 0;
            this.heartbeatTimer = setInterval(
              () => this.probe(HEARTBEAT_TIMEOUT_MS),
              HEARTBEAT_INTERVAL_MS,
            );
            this.setStatus("connected");
            this.emitLocal("connect", msg.hasRoom);
          } else if (msg.type === "ack" && typeof msg.id === "number") {
            const pending = this.pendingAcks.get(msg.id);
            if (pending && typeof msg.response?.ok === "boolean") {
              clearTimeout(pending.timer);
              this.pendingAcks.delete(msg.id);
              pending.resolve(msg.response);
            }
          } else if (msg.type === "event" && typeof msg.event === "string") {
            this.emitLocal(msg.event, msg.data);
          }
        } catch {
          // Ignore malformed frames. The handshake and request deadlines still apply.
        }
      };
      ws.onerror = () => {
        if (this.ws === ws) this.connectionLost();
      };
      ws.onclose = (event) => {
        if (this.ws !== ws) return;
        const signedOut =
          event.code === 1008 ||
          (event.code === 1000 && event.reason === "Signed out");
        this.connectionLost(
          signedOut
            ? new RequestError("UNAUTHENTICATED", "Please sign in again.")
            : undefined,
        );
      };
    } catch (err) {
      if (this.handshake !== attempt) return;
      this.connectionLost(err instanceof RequestError ? err : undefined);
    }
  }

  private probe(timeoutMs: number): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      this.connectionLost();
      return;
    }
    const now = Date.now();
    // Several resume events often arrive together. A pre-suspension pong deadline
    // must not kill a healthy connection before it can answer a new probe.
    const elapsed = now - this.lastProbeAt;
    if (
      elapsed >= 0 &&
      (elapsed < 500 || (this.pongTimer && elapsed < timeoutMs))
    )
      return;
    this.lastProbeAt = now;
    if (this.pongTimer) clearTimeout(this.pongTimer);
    this.pongTimer = setTimeout(() => {
      if (this.ws === ws) this.connectionLost();
    }, timeoutMs);
    try {
      ws.send("ping");
    } catch {
      this.connectionLost();
    }
  }

  sendWithAck(
    event: string,
    payload: unknown,
    timeoutMs = 10_000,
  ): Promise<Ack<unknown>> {
    return new Promise((resolve, reject) => {
      if (!this.connected || !this.ws) {
        reject(new RequestError("OFFLINE", "You are offline. Reconnecting..."));
        return;
      }

      if (this.pendingAcks.size >= 64 || this.ws.bufferedAmount > 256 * 1024) {
        reject(new RequestError("ROOM_BUSY", "Connection busy. Please retry."));
        return;
      }
      const id = this.nextRequestId++;
      const timer = setTimeout(() => {
        this.pendingAcks.delete(id);
        reject(
          new RequestError(
            "TIMEOUT",
            "The server took too long to respond. Try again.",
          ),
        );
      }, timeoutMs);

      this.pendingAcks.set(id, { resolve, reject, timer });

      let frame: string;
      try {
        frame = JSON.stringify({ id, event, payload });
      } catch {
        clearTimeout(timer);
        this.pendingAcks.delete(id);
        reject(new RequestError("VALIDATION_ERROR", "Invalid request data."));
        return;
      }
      try {
        this.ws.send(frame);
      } catch {
        clearTimeout(timer);
        this.pendingAcks.delete(id);
        reject(new RequestError("OFFLINE", "Failed to send request."));
        this.connectionLost();
      }
    });
  }
}

export type AppSocket = NativeRealtimeSocket;

export const socket: AppSocket = new NativeRealtimeSocket();
export const subscribeSocketStatus = socket.subscribeStatus;
export const getSocketStatus = socket.getStatus;

/** Waits for the WebSocket to establish a connection. */
export async function waitForSocketConnected(
  timeoutMs = 10_000,
): Promise<void> {
  if (socket.connected) return;
  if (!navigator.onLine)
    throw new RequestError(
      "OFFLINE",
      "You’re offline. Check your internet connection and try again.",
    );
  // Only RealtimeProvider starts a session. Waiting for it here also handles login
  // followed immediately by a join, without ever reviving a signed-out socket.
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(
        new RequestError(
          "TIMEOUT",
          "Connecting to the server timed out. Please try again.",
        ),
      );
    }, timeoutMs);

    function onConnect() {
      cleanup();
      resolve();
    }

    function onError(err: Error) {
      cleanup();
      if (err instanceof RequestError) {
        reject(err);
        return;
      }
      reject(
        new RequestError(
          "OFFLINE",
          err.message || "Could not connect to the game server.",
        ),
      );
    }

    function onDisconnect() {
      if (socket.getStatus() === "idle")
        onError(new RequestError("OFFLINE", "Session ended."));
    }

    function cleanup() {
      clearTimeout(timer);
      socket.off("disconnect", onDisconnect);
      socket.off("connect", onConnect);
      socket.off("connect_error", onError);
    }

    socket.on("connect", onConnect);
    socket.on("connect_error", onError);
    socket.on("disconnect", onDisconnect);
  });
}

/** Sends an event over the WebSocket and resolves with the server's data, or throws a RequestError. */
export async function request<E extends keyof ClientToServerEvents>(
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
): Promise<AckData<E>> {
  if (!socket.connected) {
    await waitForSocketConnected(5_000);
  }
  const response = await socket.sendWithAck(event, payload, 10_000);
  if (!response.ok) {
    throw new RequestError(
      response.error.code,
      response.error.message,
      response.error.details,
    );
  }
  return response.data as AckData<E>;
}

export function describeError(err: unknown): string {
  return err instanceof Error
    ? err.message
    : "Something went wrong. Please try again.";
}
