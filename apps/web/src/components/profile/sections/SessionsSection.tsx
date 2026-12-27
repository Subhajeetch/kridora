import {
  activeSessionsResponseSchema,
  type ActiveSessionDTO,
} from "@kridora/shared";
import {
  Laptop,
  Loader2,
  LogOut,
  RefreshCw,
  Smartphone,
  Tablet,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { API_URL } from "@/lib/api-url";
import { formatAuthError } from "@/lib/auth-errors";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { describeUserAgent, formatSessionTimestamp } from "../profile-helpers";
import type { ProfileSectionContext } from "../profile-types";

interface ApiErrorShape {
  error?: { code?: string; message?: string };
  code?: string;
  message?: string;
}

async function readApiError(res: Response, fallback: string): Promise<string> {
  const body = (await res.json().catch(() => null)) as ApiErrorShape | null;
  return formatAuthError(
    {
      code: body?.error?.code ?? body?.code,
      message: body?.error?.message ?? body?.message,
      status: res.status,
    },
    fallback,
  );
}

export function SessionsSection({ identity }: ProfileSectionContext) {
  const [sessions, setSessions] = useState<
    ActiveSessionDTO[] | "failed" | null
  >(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  const fetchSessions = useCallback(async () => {
    const res = await fetch(`${API_URL}/api/me/sessions`, {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) {
      throw new Error(
        await readApiError(res, "Could not load active sessions."),
      );
    }
    const raw = await res.json();
    const parsed = activeSessionsResponseSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error("Could not load active sessions.");
    }
    return parsed.data.sessions;
  }, []);

  useEffect(() => {
    let active = true;
    void fetchSessions()
      .then((list) => {
        if (!active) return;
        setSessions(list);
      })
      .catch((err) => {
        if (!active) return;
        setSessions("failed");
        toast.error(
          err instanceof Error
            ? err.message
            : "Could not load active sessions.",
        );
      });
    return () => {
      active = false;
    };
  }, [identity.id, fetchSessions]);

  async function handleRefresh() {
    if (refreshing || busyId || revokingOthers) return;
    setRefreshing(true);
    try {
      const list = await fetchSessions();
      setSessions(list);
      toast.success("Device list refreshed.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not refresh active sessions.",
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRevokeSession(sessionId: string) {
    if (busyId || revokingOthers || refreshing) return;
    setBusyId(sessionId);
    try {
      const res = await fetch(
        `${API_URL}/api/me/sessions/${encodeURIComponent(sessionId)}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: { Accept: "application/json" },
        },
      );
      if (!res.ok) {
        throw new Error(await readApiError(res, "Could not revoke session."));
      }
      const list = await fetchSessions();
      setSessions(list);
      toast.success("Device session signed out.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not revoke session.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevokeOthers() {
    if (busyId || revokingOthers || refreshing) return;
    setRevokingOthers(true);
    try {
      const res = await fetch(`${API_URL}/api/me/sessions/revoke-others`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        throw new Error(
          await readApiError(res, "Could not sign out other devices."),
        );
      }
      const list = await fetchSessions();
      setSessions(list);
      toast.success("Signed out of all other devices.");
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Could not sign out other devices.",
      );
    } finally {
      setRevokingOthers(false);
    }
  }

  const hasOtherSessions =
    Array.isArray(sessions) && sessions.some((s) => !s.isCurrent);
  const busy = refreshing || revokingOthers || busyId !== null;

  return (
    <div>
      {/* Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#7c4e2e]/10 pb-4">
        <div>
          <h2 className="font-display text-base font-bold tracking-tight text-foreground">
            Active devices
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {sessions === null
              ? "Checking signed-in browsers..."
              : sessions === "failed"
                ? "Couldn’t load your devices."
                : `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} signed in`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="xs"
            disabled={busy || sessions === null}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
            />
            <span>
              {refreshing
                ? "Refreshing…"
                : sessions === "failed"
                  ? "Try again"
                  : "Refresh"}
            </span>
          </Button>

          {hasOtherSessions && (
            <Button
              type="button"
              variant="destructive"
              size="xs"
              disabled={busy}
              onClick={() => void handleRevokeOthers()}
            >
              {revokingOthers ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <LogOut className="size-3.5" />
              )}
              <span>Sign out other devices</span>
            </Button>
          )}
        </div>
      </div>

      {sessions === null ? (
        <div className="divide-y divide-[#7c4e2e]/10">
          <div className="py-4">
            <div className="h-4 w-44 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="mt-2 h-3 w-64 animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
          <div className="py-4">
            <div className="h-4 w-40 animate-pulse rounded-full bg-[#f4eae1]" />
            <div className="mt-2 h-3 w-56 animate-pulse rounded-full bg-[#f7efe7]" />
          </div>
        </div>
      ) : sessions === "failed" ? null : sessions.length === 0 ? (
        <p className="py-10 text-center text-xs text-muted-foreground">
          No active session records found.
        </p>
      ) : (
        <ul className="divide-y divide-[#7c4e2e]/10">
          {sessions.map((item) => {
            const isCurrent = item.isCurrent;
            const parsed = describeUserAgent(item.userAgent);
            const DeviceIcon =
              parsed.deviceType === "mobile"
                ? Smartphone
                : parsed.deviceType === "tablet"
                  ? Tablet
                  : Laptop;
            const isBusy = busyId === item.id;

            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-4"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    className={cn(
                      "mt-0.5 grid size-8 shrink-0 place-items-center",
                      isCurrent ? "text-[#1b6b3a]" : "text-primary",
                    )}
                  >
                    <DeviceIcon className="size-4.5" />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-display text-sm font-bold text-foreground">
                        {parsed.label}
                      </p>
                      {isCurrent && (
                        <span className="rounded-full bg-[#dcf5e4] px-2 py-0.5 text-[10px] font-semibold text-[#1b6b3a]">
                          Current
                        </span>
                      )}
                    </div>

                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Started {formatSessionTimestamp(item.createdAt)}
                      {item.ipAddress ? ` · IP ${item.ipAddress}` : ""} ·
                      Expires {formatSessionTimestamp(item.expiresAt)}
                    </p>
                  </div>
                </div>

                {!isCurrent && (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    disabled={busy}
                    onClick={() => void handleRevokeSession(item.id)}
                    className="shrink-0 text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                  >
                    {isBusy ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <LogOut className="size-3" />
                    )}
                    <span>Revoke</span>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
