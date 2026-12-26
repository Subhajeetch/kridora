import {
  CUSTOM_STATUS_MAX_LENGTH,
  type MyStatusDTO,
  type PresenceMode,
} from "@kridora/shared";
import { AlertCircle, Check, Clock3, Loader2, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveMyStatus } from "@/hooks/useSocial";
import {
  formatStatusTimeRemaining,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { cn } from "@/lib/utils";

const presenceOptions = [
  { mode: "online", label: "Online", dot: "bg-emerald-500" },
  { mode: "idle", label: "Idle", dot: "bg-amber-400" },
  { mode: "offline", label: "Offline", dot: "bg-[#a39489]" },
] as const;

interface StatusEditorProps {
  status: MyStatusDTO | null;
  showPresence?: boolean;
  onSaved?: () => void;
}

export function StatusEditor({
  status,
  showPresence,
  onSaved,
}: StatusEditorProps) {
  const noteId = useId();
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState<string | null>(null);
  const [mode, setMode] = useState<PresenceMode | null>(null);
  const [saving, setSaving] = useState<"save" | "clear" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const current = getActiveCustomStatus(status?.customStatus, now);
  const text = draft ?? current?.text ?? "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  const noteChanged = cleaned !== (current?.text ?? "");
  const removingNote = !!current && !cleaned;
  const presenceChanged = mode !== null && mode !== status?.presenceMode;
  const remaining =
    current && !noteChanged
      ? formatStatusTimeRemaining(current.expiresAt, now)
      : null;

  useEffect(() => {
    if (!current) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [current]);

  function resetFeedback() {
    setError(null);
    setSaved(false);
  }

  async function submit(clear: boolean) {
    if (saving || (!clear && !noteChanged && !presenceChanged)) return;
    resetFeedback();
    setSaving(clear ? "clear" : "save");
    try {
      // Sending unchanged text would restart the 24-hour timer on a presence change.
      await saveMyStatus(
        clear
          ? { customText: null }
          : {
              ...(presenceChanged ? { presenceMode: mode } : {}),
              ...(noteChanged ? { customText: cleaned || null } : {}),
            },
      );
      setNow(Date.now());
      setDraft(null);
      if (!clear) setMode(null);
      setSaved(true);
      onSaved?.();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update your status. Please try again.",
      );
    } finally {
      setSaving(null);
    }
  }

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        void submit(false);
      }}
    >
      {showPresence && (
        <fieldset
          disabled={!!saving}
          className="space-y-3 border-b border-border pb-6"
        >
          <legend className="font-display text-lg font-semibold">
            Appear as
          </legend>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-secondary p-1">
            {presenceOptions.map((option) => {
              const selected =
                (mode ?? status?.presenceMode ?? "online") === option.mode;
              return (
                <button
                  key={option.mode}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    setMode(option.mode);
                    resetFeedback();
                  }}
                  className={cn(
                    "flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full text-xs font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-2 sm:text-sm",
                    selected
                      ? "bg-white text-foreground shadow-xs"
                      : "text-[#68584e] hover:bg-white/50",
                  )}
                >
                  <span className={cn("size-2 rounded-full", option.dot)} />
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      )}

      <div>
        <label
          htmlFor={noteId}
          className={
            showPresence
              ? "mb-3 block font-display text-lg font-semibold"
              : "sr-only"
          }
        >
          Status note
        </label>
        <div className="rounded-[20px] border border-input bg-[#fcf8f4] px-4 pt-4 pb-3 transition-colors focus-within:border-primary/65 focus-within:bg-white focus-within:ring-4 focus-within:ring-primary/10">
          <textarea
            id={noteId}
            aria-describedby={noteId + "-expiry"}
            rows={3}
            autoFocus={!showPresence}
            enterKeyHint="done"
            placeholder="What’s on your mind?"
            maxLength={CUSTOM_STATUS_MAX_LENGTH}
            value={text}
            disabled={!!saving}
            onChange={(event) => {
              setDraft(event.target.value.replace(/[\r\n]+/g, " "));
              resetFeedback();
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
            className="block w-full resize-none bg-transparent text-base leading-6 text-foreground outline-none placeholder:text-muted-foreground"
          />
          <div className="mt-2 flex items-center justify-between gap-2 text-xs text-[#74645b]">
            <span
              id={noteId + "-expiry"}
              className="inline-flex items-center gap-1.5"
            >
              <Clock3 className="size-3.5" aria-hidden="true" />
              {remaining ?? "Clears after 24 hours"}
            </span>
            {text.length > 0 && (
              <span
                className={cn(
                  "tabular-nums",
                  text.length === CUSTOM_STATUS_MAX_LENGTH &&
                    "font-semibold text-[#b43c10]",
                )}
              >
                {text.length}/{CUSTOM_STATUS_MAX_LENGTH}
              </span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 text-sm text-rose-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {saved && !onSaved && (
          <span
            role="status"
            className="mr-auto inline-flex items-center gap-1 text-sm font-medium text-emerald-700"
          >
            <Check className="size-4" /> Saved
          </span>
        )}
        {current && !noteChanged && (
          <Button
            type="button"
            variant="ghost"
            disabled={!!saving}
            onClick={() => void submit(true)}
            className="h-11 px-3 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
          >
            {saving === "clear" ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Trash2 className="size-4" />
            )}
            Clear status
          </Button>
        )}
        <Button
          type="submit"
          disabled={!!saving || (!noteChanged && !presenceChanged)}
          className={cn("h-11", showPresence ? "sm:min-w-36" : "flex-1")}
        >
          {saving === "save" && <Loader2 className="size-4 animate-spin" />}
          {saving === "save"
            ? "Saving…"
            : removingNote && !presenceChanged
              ? "Clear status"
              : "Save status"}
        </Button>
      </div>
    </form>
  );
}
