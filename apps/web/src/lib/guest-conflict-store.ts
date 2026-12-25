import {
  guestConflictConfirmResponseSchema,
  guestConflictResponseSchema,
  type GuestAccountConflictDTO,
  type GuestConflictConfirmResponse,
} from "@kridora/shared";
import { useSyncExternalStore } from "react";
import { API_URL } from "./api-url";
import { AuthClientError, formatAuthError } from "./auth-errors";

interface GuestConflictCallbacks {
  onConfirmed?: (user: GuestConflictConfirmResponse["user"]) => void;
  onUseDifferentEmail?: () => void;
}

interface GuestConflictState {
  conflict: GuestAccountConflictDTO | null;
  callbacks: GuestConflictCallbacks | null;
}

let state: GuestConflictState = {
  conflict: null,
  callbacks: null,
};

const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

export function openGuestAccountConflict(
  conflict: GuestAccountConflictDTO,
  callbacks?: GuestConflictCallbacks,
): void {
  state = {
    conflict,
    callbacks: callbacks ?? null,
  };
  notify();
}

export function closeGuestAccountConflict(): void {
  if (!state.conflict && !state.callbacks) return;
  state = {
    conflict: null,
    callbacks: null,
  };
  notify();
}

export function useGuestAccountConflict(): GuestConflictState {
  return useSyncExternalStore(
    (onStoreChange) => {
      listeners.add(onStoreChange);
      return () => {
        listeners.delete(onStoreChange);
      };
    },
    () => state,
    () => state,
  );
}

interface ApiErrorBody {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
  code?: string;
  message?: string;
}

async function parseErrorResponse(res: Response): Promise<AuthClientError> {
  const body = (await res.json().catch(() => null)) as ApiErrorBody | null;

  const code = body?.error?.code ?? body?.code;
  const rawMessage = body?.error?.message ?? body?.message;
  return new AuthClientError(
    formatAuthError({ code, message: rawMessage, status: res.status }),
    code,
    res.status,
  );
}

let inFlightConflictFetch: Promise<GuestAccountConflictDTO | null> | null =
  null;

export function fetchPendingGuestConflict(): Promise<GuestAccountConflictDTO | null> {
  if (inFlightConflictFetch) {
    return inFlightConflictFetch;
  }

  const promise = (async () => {
    const res = await fetch(`${API_URL}/api/auth/guest-conflict`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      throw await parseErrorResponse(res);
    }

    const raw = await res.json();
    const parsed = guestConflictResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new AuthClientError(
        "Received an invalid response while loading account details.",
        "INTERNAL_ERROR",
        500,
      );
    }
    return parsed.data.conflict;
  })().finally(() => {
    if (inFlightConflictFetch === promise) {
      inFlightConflictFetch = null;
    }
  });

  inFlightConflictFetch = promise;
  return promise;
}

export async function confirmGuestAccountConflict(
  conflictToken?: string,
): Promise<GuestConflictConfirmResponse> {
  const res = await fetch(`${API_URL}/api/auth/guest-conflict/confirm`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(conflictToken ? { conflictToken } : {}),
  });

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  const raw = await res.json();
  const parsed = guestConflictConfirmResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AuthClientError(
      "Could not confirm sign-in right now. Please try again.",
      "INTERNAL_ERROR",
      500,
    );
  }
  return parsed.data;
}

export async function cancelGuestAccountConflict(
  conflictToken?: string,
): Promise<void> {
  await fetch(`${API_URL}/api/auth/guest-conflict/cancel`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(conflictToken ? { conflictToken } : {}),
  }).catch(() => undefined);
}
