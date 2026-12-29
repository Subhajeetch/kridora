import {
  activeSessionsResponseSchema,
  type ActiveSessionDTO,
} from "@kridora/shared";
import {
  CircleCheck,
  Laptop,
  Loader2,
  LogOut,
  MonitorSmartphone,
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
import { ProfileCard } from "./ProfileCard";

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

  const busy = refreshing || revokingOthers || busyId !== null;
  const devices = Array.isArray(sessions) ? sessions : [];
  const current = devices.find((device) => device.isCurrent);
  const others = devices.filter((device) => !device.isCurrent);

  return (
    <div className="space-y-4">
      <ProfileCard
        icon={MonitorSmartphone}
        title={
          devices.length
            ? `Active sessions (${devices.length})`
            : "Active sessions"
        }
        action={
          <Button
            variant="outline"
            size="sm"
            disabled={busy || sessions === null}
            className={cn(
              sessions !== "failed" && "@max-sm:size-9 @max-sm:px-0",
            )}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "animate-spin")}
            />
            {sessions === "failed" ? (
              "Retry"
            ) : (
              <span className="@max-sm:sr-only">Refresh</span>
            )}
          </Button>
        }
      >
        {sessions === null ? (
          <div
            role="status"
            className="mt-4 h-28 animate-pulse rounded-2xl bg-secondary/70"
          >
            <span className="sr-only">Loading sessions…</span>
          </div>
        ) : sessions === "failed" ? (
          <p
            role="alert"
            className="mt-4 rounded-2xl bg-rose-50 p-4 text-sm text-rose-800"
          >
            Couldn’t load your sessions. Check your connection and try again.
          </p>
        ) : sessions.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No active sessions found.
          </p>
        ) : (
          <>
            {current && (
              <div className="mt-4 rounded-2xl bg-secondary/50 p-4">
                <SessionDetails session={current} />
              </div>
            )}
            {others.length > 0 ? (
              <ul className="mt-1 divide-y">
                {others.map((item) => (
                  <li key={item.id} className="py-4 last:pb-0 @sm:px-4">
                    <SessionDetails
                      session={item}
                      disabled={busy}
                      pending={busyId === item.id}
                      onSignOut={() => void handleRevokeSession(item.id)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 flex items-center gap-2 text-[13px] text-muted-foreground">
                <CircleCheck className="size-4 shrink-0 text-emerald-700" />
                You’re only signed in here.
              </p>
            )}
          </>
        )}
      </ProfileCard>

      {others.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-1">
          <p className="text-[13px] text-muted-foreground">
            This session will stay signed in.
          </p>
          <Button
            variant="destructive"
            size="sm"
            disabled={busy}
            onClick={() => void handleRevokeOthers()}
          >
            {revokingOthers ? <Loader2 className="animate-spin" /> : <LogOut />}
            Sign out all other sessions
          </Button>
        </div>
      )}
    </div>
  );
}

function SessionDetails({
  session,
  disabled,
  pending,
  onSignOut,
}: {
  session: ActiveSessionDTO;
  disabled?: boolean;
  pending?: boolean;
  onSignOut?: () => void;
}) {
  const { deviceType, label } = describeUserAgent(session.userAgent);
  const Icon =
    deviceType === "mobile"
      ? Smartphone
      : deviceType === "tablet"
        ? Tablet
        : Laptop;

  return (
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 @sm:gap-x-3 @sm:gap-y-0.5">
      <span className="grid size-9 place-items-center rounded-2xl border bg-white text-primary @sm:row-span-2 @sm:size-10">
        <Icon className="size-5" />
      </span>
      <h3
        className={cn(
          "text-sm font-semibold",
          !session.ipAddress && "@sm:row-span-2",
        )}
      >
        {label}
      </h3>
      {session.ipAddress && (
        <p className="col-span-full row-start-2 text-xs text-muted-foreground wrap-anywhere @sm:col-span-1 @sm:col-start-2">
          IP&nbsp;{session.ipAddress}
        </p>
      )}
      <div className="col-start-3 row-start-1 @sm:row-span-2">
        {session.isCurrent ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-800">
            <span className="size-1.5 rounded-full bg-emerald-600" />
            Current
          </span>
        ) : (
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={onSignOut}
            aria-label={`Sign out of ${label}`}
            className="text-rose-700 hover:border-rose-200 hover:bg-rose-50 @max-sm:px-2.5"
          >
            {pending ? (
              <Loader2 className="animate-spin" />
            ) : (
              <LogOut className="@max-sm:hidden" />
            )}
            Sign out
          </Button>
        )}
      </div>
      <dl className="col-span-full grid gap-1.5 text-xs @sm:mt-2.5 @sm:row-start-3 @sm:grid-cols-2 @sm:pl-13">
        <div>
          <dt className="inline font-medium">Started </dt>
          <dd className="inline text-muted-foreground">
            {formatSessionTimestamp(session.createdAt)}
          </dd>
        </div>
        <div>
          <dt className="inline font-medium">Expires </dt>
          <dd className="inline text-muted-foreground">
            {formatSessionTimestamp(session.expiresAt)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
