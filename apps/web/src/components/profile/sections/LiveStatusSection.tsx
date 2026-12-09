import { CUSTOM_STATUS_MAX_LENGTH, type PresenceMode } from "@kridora/shared";
import { Check, Clock, Loader2, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { PresencePill } from "@/components/social/PresenceAvatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  formatStatusTimeRemaining,
  getActiveCustomStatus,
} from "@/lib/social-api";
import { cn } from "@/lib/utils";
import type { ProfileSectionContext } from "../profile-types";

const PRESENCE_OPTIONS: readonly {
  mode: PresenceMode;
  label: string;
  hint: string;
  dotClass: string;
}[] = [
  {
    mode: "online",
    label: "Online",
    hint: "Visible to friends",
    dotClass: "bg-emerald-500",
  },
  {
    mode: "idle",
    label: "Idle",
    hint: "Away or taking a break",
    dotClass: "bg-amber-400",
  },
  {
    mode: "offline",
    label: "Offline",
    hint: "Appear invisible",
    dotClass: "bg-[#a39489]",
  },
];

const QUICK_NOTE_PRESETS = [
  "🎮 Down to play!",
  "☕ Taking a short break",
  "🏆 Grinding wins",
  "💬 Free to chat",
] as const;

export function LiveStatusSection({ identity, social }: ProfileSectionContext) {
  const serverActiveCustom = getActiveCustomStatus(
    social.myStatus?.customStatus,
  );
  const serverPresence: PresenceMode =
    social.myStatus?.presenceMode ?? "online";
  const serverNote = serverActiveCustom?.text ?? "";

  const [statusSyncKey, setStatusSyncKey] = useState("");
  const [presenceInput, setPresenceInput] =
    useState<PresenceMode>(serverPresence);
  const [statusNoteInput, setStatusNoteInput] = useState(serverNote);
  const [savingStatus, setSavingStatus] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const nextStatusSyncKey = `${identity.id}:${serverPresence}:${serverNote}`;
  if (nextStatusSyncKey !== statusSyncKey) {
    setStatusSyncKey(nextStatusSyncKey);
    setPresenceInput(serverPresence);
    setStatusNoteInput(serverNote);
  }

  const statusRemaining = serverActiveCustom
    ? formatStatusTimeRemaining(serverActiveCustom.expiresAt)
    : null;

  async function handleSaveStatus(e: FormEvent) {
    e.preventDefault();
    if (savingStatus) return;
    setSavingStatus(true);
    setStatusFeedback(null);
    try {
      const trimmed = statusNoteInput.trim();
      await social.saveMyStatus({
        presenceMode: presenceInput,
        customText: trimmed.length > 0 ? trimmed : null,
      });
      setStatusFeedback({ kind: "success", text: "Live status updated." });
    } catch (err) {
      setStatusFeedback({
        kind: "error",
        text:
          err instanceof Error
            ? err.message
            : "Could not save status. Please try again.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  async function handleClearStatusNote() {
    if (savingStatus) return;
    setSavingStatus(true);
    setStatusFeedback(null);
    try {
      await social.saveMyStatus({ customText: null });
      setStatusNoteInput("");
      setStatusFeedback({ kind: "success", text: "Status note cleared." });
    } catch (err) {
      setStatusFeedback({
        kind: "error",
        text:
          err instanceof Error ? err.message : "Could not clear status note.",
      });
    } finally {
      setSavingStatus(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleSaveStatus(e)}>
      {/* Presence Visibility */}
      <div className="border-b border-[#7c4e2e]/10 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-bold tracking-tight text-foreground">
              Presence
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Control how you appear in Chats, Friends, and player cards.
            </p>
          </div>
          <PresencePill presence={serverPresence} />
        </div>

        {/* Hairline-divided segmented control strip */}
        <div className="mt-4 grid divide-y divide-[#7c4e2e]/12 overflow-hidden rounded-2xl border border-[#7c4e2e]/14 bg-white/75 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {PRESENCE_OPTIONS.map((opt) => {
            const active = presenceInput === opt.mode;
            return (
              <button
                key={opt.mode}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPresenceInput(opt.mode);
                  if (statusFeedback) setStatusFeedback(null);
                }}
                className={cn(
                  "flex cursor-pointer flex-col items-start p-3.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40",
                  active ? "bg-[#fde5cf]/55" : "hover:bg-[#7c4e2e]/[0.03]",
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className={cn("size-2.5 rounded-full", opt.dotClass)} />
                  {active && <Check className="size-3.5 text-primary" />}
                </div>
                <span className="mt-2 font-display text-sm font-bold text-foreground">
                  {opt.label}
                </span>
                <span className="mt-0.5 text-[11px] text-muted-foreground">
                  {opt.hint}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 24-Hour Custom Note */}
      <div className="space-y-3 py-6">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="profile-status-note"
            className="font-display text-sm font-bold text-foreground"
          >
            24-hour status note
          </label>
          <span className="tabular-nums text-[11px] text-muted-foreground">
            {statusNoteInput.length}/{CUSTOM_STATUS_MAX_LENGTH}
          </span>
        </div>

        <Input
          id="profile-status-note"
          type="text"
          value={statusNoteInput}
          onChange={(e) => {
            setStatusNoteInput(e.target.value);
            if (statusFeedback) setStatusFeedback(null);
          }}
          maxLength={CUSTOM_STATUS_MAX_LENGTH}
          placeholder="Share a short note with friends..."
          disabled={savingStatus}
        />

        <div className="flex flex-wrap gap-1.5 pt-0.5">
          {QUICK_NOTE_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setStatusNoteInput(preset);
                if (statusFeedback) setStatusFeedback(null);
              }}
              className="cursor-pointer rounded-full border border-[#7c4e2e]/14 px-3 py-1 text-xs font-medium text-[#5a4c43] transition-colors hover:border-primary/40 hover:bg-[#fde5cf]/35 hover:text-foreground"
            >
              {preset}
            </button>
          ))}
        </div>

        {statusRemaining && (
          <div className="flex items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5 text-primary" />
              <span>Current note expires in {statusRemaining}</span>
            </span>
            <button
              type="button"
              disabled={savingStatus}
              onClick={() => void handleClearStatusNote()}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-rose-600 hover:underline disabled:opacity-50"
            >
              <Trash2 className="size-3.5" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {statusFeedback && (
        <div
          role={statusFeedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "mb-4 flex items-center gap-2 text-xs font-semibold",
            statusFeedback.kind === "error"
              ? "text-rose-700"
              : "text-[#1b6b3a]",
          )}
        >
          <Check className="size-3.5 shrink-0" />
          <span>{statusFeedback.text}</span>
        </div>
      )}

      <div className="flex justify-end border-t border-[#7c4e2e]/10 pt-5">
        <Button
          type="submit"
          size="default"
          disabled={savingStatus}
          className="w-full sm:w-auto sm:min-w-40"
        >
          {savingStatus ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              <span>Saving...</span>
            </>
          ) : (
            <span>Update status</span>
          )}
        </Button>
      </div>
    </form>
  );
}
