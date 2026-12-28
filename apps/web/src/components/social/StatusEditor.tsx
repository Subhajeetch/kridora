import { CUSTOM_STATUS_MAX_LENGTH, type MyStatusDTO } from "@kridora/shared";
import { Clock3, Loader2, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { saveMyStatus } from "@/hooks/useSocial";
import {
  formatStatusTimeRemaining,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

interface StatusEditorProps {
  status: MyStatusDTO | null;
  onSaved?: () => void;
}

export function StatusEditor({ status, onSaved }: StatusEditorProps) {
  const noteId = useId();
  const [now, setNow] = useState(() => Date.now());
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState<"save" | "clear" | null>(null);
  const current = getActiveCustomStatus(status?.customStatus, now);
  const text = draft ?? current?.text ?? "";
  const cleaned = text.replace(/\s+/g, " ").trim();
  const noteChanged = cleaned !== (current?.text ?? "");
  const removingNote = !!current && !cleaned;
  const remaining =
    current && !noteChanged
      ? formatStatusTimeRemaining(current.expiresAt, now)
      : null;

  useEffect(() => {
    if (!current) return;
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, [current]);

  async function submit(clear: boolean) {
    if (saving || (!clear && !noteChanged)) return;
    setSaving(clear ? "clear" : "save");
    try {
      await saveMyStatus({ customText: clear ? null : cleaned || null });
      setNow(Date.now());
      setDraft(null);
      toast.success(
        clear || removingNote ? "Status cleared." : "Status updated.",
      );
      onSaved?.();
    } catch (err) {
      toast.error(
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
      <div>
        <label htmlFor={noteId} className="sr-only">
          Status note
        </label>
        <div className="rounded-[20px] border border-input bg-[#fcf8f4] px-4 pt-4 pb-3 transition-colors focus-within:border-primary/65 focus-within:bg-white focus-within:ring-4 focus-within:ring-primary/10">
          <textarea
            id={noteId}
            aria-describedby={noteId + "-expiry"}
            rows={3}
            autoFocus
            enterKeyHint="done"
            placeholder="What’s on your mind?"
            maxLength={CUSTOM_STATUS_MAX_LENGTH}
            value={text}
            disabled={!!saving}
            onChange={(event) => {
              setDraft(event.target.value.replace(/[\r\n]+/g, " "));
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

      <div className="flex flex-wrap items-center justify-end gap-2">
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
          disabled={!!saving || !noteChanged}
          className="h-11 flex-1"
        >
          {saving === "save" && <Loader2 className="size-4 animate-spin" />}
          {saving === "save"
            ? "Saving…"
            : removingNote
              ? "Clear status"
              : "Save status"}
        </Button>
      </div>
    </form>
  );
}
