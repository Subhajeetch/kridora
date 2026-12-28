import type { PresenceMode } from "@kridora/shared";
import { Loader2, Radio } from "lucide-react";
import { useState } from "react";
import { loadMyStatus } from "@/hooks/useSocial";
import type { ProfileSectionContext } from "../profile-types";

const options = [
  { mode: "online", label: "Online", dot: "bg-emerald-500" },
  { mode: "idle", label: "Idle", dot: "bg-amber-400" },
  { mode: "offline", label: "Offline", dot: "bg-stone-400" },
] as const;

export function LiveStatusSection({
  social,
}: Pick<ProfileSectionContext, "social">) {
  const { userId, myStatus, statusLoading, statusError, saveMyStatus } = social;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const current = myStatus?.presenceMode;

  async function change(mode: PresenceMode) {
    if (!userId || saving || !myStatus || current === mode) return;
    setSaving(true);
    setError("");
    try {
      await saveMyStatus({ presenceMode: mode });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn’t update your live status. Try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-3 rounded-3xl border border-border bg-white p-4 sm:mb-4 sm:p-5">
      <h2 className="flex items-center gap-2 font-display text-base font-bold">
        <Radio className="size-5 text-primary" /> Live status
        {saving && (
          <Loader2
            aria-label="Saving"
            className="ml-auto size-4 animate-spin"
          />
        )}
      </h2>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {current === "offline"
          ? "Appearing offline hides your game activity from others."
          : "Choose how you appear to friends."}
      </p>
      {myStatus ? (
        <div
          role="group"
          aria-label="Live status"
          className="mt-3 flex gap-1 rounded-2xl bg-secondary/70 p-1"
        >
          {options.map(({ mode, label, dot }) => (
            <button
              key={mode}
              type="button"
              aria-pressed={current === mode}
              disabled={saving || !userId}
              onClick={() => void change(mode)}
              className="flex h-10 min-w-0 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary/40 aria-pressed:bg-white aria-pressed:text-foreground aria-pressed:shadow-sm sm:text-sm"
            >
              <span className={`size-2 rounded-full ${dot}`} />
              {label}
            </button>
          ))}
        </div>
      ) : (
        (statusLoading || !statusError) && (
          <p role="status" className="mt-3 text-xs text-muted-foreground">
            Loading live status…
          </p>
        )
      )}
      {(error || statusError) && (
        <p role="alert" className="mt-3 text-xs text-rose-700">
          {error || statusError}{" "}
          {statusError && userId && (
            <button
              type="button"
              className="font-semibold underline"
              onClick={() => {
                setError("");
                void loadMyStatus(userId, true);
              }}
            >
              Retry
            </button>
          )}
        </p>
      )}
    </section>
  );
}
