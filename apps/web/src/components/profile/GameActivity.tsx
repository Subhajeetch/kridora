import {
  getGameDefinition,
  type ActivitySettings,
  type GameActivity,
} from "@kridora/shared";
import { Eye, EyeOff, Gamepad2, Globe2, Loader2, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { GameThumbnail } from "@/components/games/GameThumbnail";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { request, describeError, socket } from "@/lib/socket";
import { toast } from "@/lib/toast";
import { useRealtime } from "@/providers/realtime-context";

export function ActivityCard({ numericId }: { numericId: string }) {
  const { connection } = useRealtime();
  const { data: session } = authClient.useSession();
  if (!session || connection !== "connected") return null;
  return (
    <LiveActivity
      key={session.user.id + ":" + numericId}
      numericId={numericId}
    />
  );
}

function LiveActivity({ numericId }: { numericId: string }) {
  const [activity, setActivity] = useState<GameActivity | null>(null);
  const [joining, setJoining] = useState(false);
  const { activeRoom, matchmaking } = useRealtime();
  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const next = await request("activity:get", { numericId });
        if (active) setActivity(next);
      } catch {
        if (active) setActivity(null);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 12000);
    document.addEventListener("visibilitychange", refresh);
    socket.on("friends:updated", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      socket.off("friends:updated", refresh);
    };
  }, [numericId]);

  async function watch() {
    if (joining) return;
    setJoining(true);
    try {
      await request("activity:spectate", { numericId });
    } catch (error) {
      toast.error(describeError(error));
      setJoining(false);
    }
  }

  if (!activity) return null;
  const game = getGameDefinition(activity.gameSlug);
  return (
    <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-emerald-700/15 bg-gradient-to-br from-emerald-50 to-white p-3 text-emerald-950">
      <GameThumbnail
        slug={game.slug}
        name={game.name}
        className="size-11 shrink-0 rounded-xl shadow-xs"
      />
      <div className="min-w-20 flex-1">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
          <span className="size-1.5 rounded-full bg-emerald-500" /> Playing now
        </p>
        <p className="font-display text-sm font-bold">{game.name}</p>
      </div>
      {activity.canSpectate && !activeRoom && !matchmaking && (
        <Button
          size="sm"
          disabled={joining}
          onClick={() => void watch()}
          className="bg-emerald-800 bg-none shadow-none hover:bg-emerald-700"
        >
          {joining ? <Loader2 className="animate-spin" /> : <Eye />} Spectate
        </Button>
      )}
    </div>
  );
}

const visibilityOptions = [
  { value: "off", label: "Off", icon: EyeOff },
  { value: "friends", label: "Friends", icon: Users },
  { value: "public", label: "Public", icon: Globe2 },
] as const;

export function ActivityPreferences() {
  const { connection } = useRealtime();
  const [settings, setSettings] = useState<ActivitySettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (connection !== "connected") return;
    let current = true;
    void request("activity:settings", {})
      .then((next) => {
        if (current) {
          setSettings(next);
          setError("");
        }
      })
      .catch((err) => {
        if (current) setError(describeError(err));
      });
    return () => {
      current = false;
    };
  }, [connection, attempt]);

  async function save(update: ActivitySettings) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      setSettings(await request("activity:update", update));
    } catch (err) {
      setError(describeError(err));
    } finally {
      setSaving(false);
    }
  }
  const disabled = saving || connection !== "connected";
  return (
    <section className="mb-5 rounded-3xl border border-border bg-white p-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-display text-base font-bold">
        <Gamepad2 className="size-5 text-primary" /> Game activity{" "}
        {saving && (
          <Loader2
            aria-label="Saving"
            className="ml-auto size-4 animate-spin"
          />
        )}
      </h2>
      {settings ? (
        <>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Who can see what you’re playing on your profile?
          </p>
          <div
            role="group"
            aria-label="Game activity visibility"
            className="mt-3 flex gap-1 rounded-2xl bg-secondary/70 p-1"
          >
            {visibilityOptions.map(({ value, label, icon: Icon }) => (
              <button
                type="button"
                key={value}
                disabled={disabled}
                aria-pressed={settings.activityVisibility === value}
                onClick={() =>
                  void save({ ...settings, activityVisibility: value })
                }
                className="flex h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1 rounded-xl text-xs font-semibold text-muted-foreground transition hover:text-foreground aria-pressed:bg-white aria-pressed:text-[#ac4218] aria-pressed:shadow-sm sm:gap-2 sm:text-sm"
              >
                <Icon className="size-3.5" />
                {label}
              </button>
            ))}
          </div>
          <div className="mt-4 flex items-center gap-4 border-t pt-4">
            <div className="flex-1">
              <h3 id="watch-label" className="text-sm font-semibold">
                Let friends spectate
              </h3>
              <p
                id="watch-help"
                className="mt-1 text-xs leading-relaxed text-muted-foreground"
              >
                {settings.activityVisibility === "off"
                  ? "Activity is off, so friends can’t watch from your profile."
                  : "Only friends can watch from your profile."}{" "}
                Room spectators can always watch.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-labelledby="watch-label"
              aria-describedby="watch-help"
              aria-checked={settings.letFriendsSpectate}
              disabled={disabled}
              onClick={() =>
                void save({
                  ...settings,
                  letFriendsSpectate: !settings.letFriendsSpectate,
                })
              }
              className="group h-7 w-12 shrink-0 cursor-pointer rounded-full bg-stone-300 p-1 transition-colors focus-visible:ring-4 focus-visible:ring-primary/25 aria-checked:bg-primary disabled:opacity-60"
            >
              <span className="block size-5 rounded-full bg-white shadow-sm transition-transform group-aria-checked:translate-x-5 motion-reduce:transition-none" />
            </button>
          </div>
        </>
      ) : (
        !error && (
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            {connection === "connected"
              ? "Loading preferences…"
              : "Waiting for connection…"}
          </p>
        )
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs text-rose-700">
          {error}{" "}
          {!settings && (
            <button
              type="button"
              className="underline"
              onClick={() => setAttempt((n) => n + 1)}
            >
              Retry
            </button>
          )}
        </p>
      )}
    </section>
  );
}
