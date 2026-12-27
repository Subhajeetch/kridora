import { useEffect, useRef, useState } from "react";
import {
  Heart,
  Loader2,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Toaster } from "@/components/ui/toaster";
import { describeError } from "@/lib/socket";
import { createFeedback, toast } from "@/lib/toast";
import {
  DEFAULT_POCKET_WAR_RULES,
  POCKET_WAR_LIMITS,
  type PocketWarRules,
  type MapDefinition,
} from "../types";

interface Props {
  rules: PocketWarRules;
  map: MapDefinition;
  isHost: boolean;
  onSave: (rules: PocketWarRules) => Promise<void>;
  onClose: () => void;
}

function Choice<T extends boolean | number>({
  label,
  options,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
  readOnly: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 py-2.5">
      <span className="text-sm font-medium text-slate-200">{label}</span>
      {readOnly ? (
        <span className="py-1 text-sm font-semibold text-teal-200">
          {options.find(([v]) => v === value)?.[1]}
        </span>
      ) : (
        <div
          role="group"
          aria-label={label}
          className="flex w-full gap-1 rounded-xl bg-slate-950/60 p-1 min-[420px]:w-52"
        >
          {options.map(([v, name]) => (
            <button
              key={name}
              type="button"
              aria-pressed={value === v}
              onClick={() => onChange(v)}
              className="min-h-9 flex-1 cursor-pointer rounded-lg px-1 text-[13px] font-semibold text-slate-300 transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white aria-pressed:bg-teal-300 aria-pressed:text-slate-950"
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const { MIN_LIVES, MAX_LIVES } = POCKET_WAR_LIMITS;
const stepButton =
  "grid size-10 cursor-pointer place-items-center rounded-full bg-white/10 enabled:hover:bg-white/20 disabled:cursor-default disabled:opacity-30";

export function MatchRules({ rules, map, isHost, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [feedback] = useState(createFeedback);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<PocketWarRules>(() => ({
    lives: rules.lives,
    respawnMs: rules.respawnMs,
    shieldMs: rules.shieldMs,
    startingGrenades: rules.startingGrenades,
    regenerateHealth: rules.regenerateHealth,
    infiniteFuel: rules.infiniteFuel,
  }));
  const active = isHost ? draft : rules;
  const changed = Object.keys(draft).some(
    (k) =>
      draft[k as keyof PocketWarRules] !== rules[k as keyof PocketWarRules],
  );

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  function update(patch: Partial<PocketWarRules>) {
    setDraft((old) => ({ ...old, ...patch }));
  }

  async function applyRules() {
    if (!isHost || saving || !changed) return;
    setSaving(true);
    try {
      await onSave(draft);
      toast.success("Match rules updated.");
      onClose();
    } catch (error) {
      feedback.error(describeError(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      aria-labelledby="match-rules-title"
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-1rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] w-[min(94vw,32rem)] overflow-hidden rounded-3xl border border-white/15 bg-[#102130] text-white shadow-2xl backdrop:bg-slate-950/75 open:flex open:flex-col"
    >
      <Toaster inline={feedback} />
      <header
        className="flex shrink-0 items-center justify-between gap-2 bg-cover bg-center px-5 py-4 [@media(max-height:480px)]:py-2"
        style={{
          backgroundImage: `linear-gradient(90deg,#081827 10%,#08182755),url(${map.assets.thumbnail})`,
        }}
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 id="match-rules-title" className="text-xl font-bold">
            Match rules
          </h2>
          <span className="flex items-center gap-1 text-xs font-semibold text-teal-100">
            <MapPin size={14} />
            {map.name}
          </span>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-slate-950/60 hover:bg-slate-950/90"
          aria-label="Close rules"
        >
          <X size={18} />
        </button>
      </header>
      <div className="min-h-0 touch-pan-y overflow-y-auto overscroll-contain px-5">
        <fieldset disabled={saving} className="min-w-0 disabled:opacity-60">
          <div className="flex flex-wrap items-center justify-between gap-2 pt-3 pb-2">
            <span id="pw-lives-label" className="text-sm font-semibold">
              Lives per player
            </span>
            <div className="flex items-center gap-2">
              {isHost && (
                <button
                  type="button"
                  className={stepButton}
                  disabled={active.lives <= MIN_LIVES}
                  aria-label="One fewer life"
                  onClick={() => update({ lives: active.lives - 1 })}
                >
                  <Minus size={16} />
                </button>
              )}
              <output
                htmlFor="pw-lives"
                className="flex min-w-15 items-center justify-center gap-1.5 text-lg font-bold tabular-nums"
              >
                <Heart className="size-5 fill-rose-400 text-rose-400" />
                {active.lives}
              </output>
              {isHost && (
                <button
                  type="button"
                  className={stepButton}
                  disabled={active.lives >= MAX_LIVES}
                  aria-label="One more life"
                  onClick={() => update({ lives: active.lives + 1 })}
                >
                  <Plus size={16} />
                </button>
              )}
            </div>
          </div>
          {isHost && (
            <div className="flex items-center gap-3 pb-2 text-xs font-semibold text-slate-300 tabular-nums">
              <span>{MIN_LIVES}</span>
              <Slider
                id="pw-lives"
                aria-labelledby="pw-lives-label"
                className="flex-1 text-teal-300 [--slider-track:#3b5061]"
                min={MIN_LIVES}
                max={MAX_LIVES}
                step={1}
                value={active.lives}
                onChange={(e) => update({ lives: e.target.valueAsNumber })}
              />
              <span>{MAX_LIVES}</span>
            </div>
          )}
          <Choice
            readOnly={!isHost}
            label="Respawn delay"
            options={
              [
                [1000, "1s"],
                [3000, "3s"],
                [5000, "5s"],
              ] as const
            }
            value={active.respawnMs}
            onChange={(respawnMs) => update({ respawnMs })}
          />
          <Choice
            readOnly={!isHost}
            label="Spawn shield"
            options={
              [
                [0, "Off"],
                [2200, "2.2s"],
                [4000, "4s"],
              ] as const
            }
            value={active.shieldMs}
            onChange={(shieldMs) => update({ shieldMs })}
          />
          <Choice
            readOnly={!isHost}
            label="Grenades per spawn"
            options={[
              [0, "0"],
              [1, "1"],
              [2, "2"],
              [3, "3"],
            ]}
            value={active.startingGrenades}
            onChange={(startingGrenades) => update({ startingGrenades })}
          />
          <Choice
            readOnly={!isHost}
            label="Health recovery"
            options={[
              [false, "Off"],
              [true, "On"],
            ]}
            value={active.regenerateHealth}
            onChange={(regenerateHealth) => update({ regenerateHealth })}
          />
          <Choice
            readOnly={!isHost}
            label="Jetpack fuel"
            options={[
              [false, "Normal"],
              [true, "Infinite"],
            ]}
            value={active.infiniteFuel}
            onChange={(infiniteFuel) => update({ infiniteFuel })}
          />
        </fieldset>
      </div>
      <footer className="shrink-0 border-t border-white/10 bg-[#0b1926] px-5 py-3 [@media(max-height:480px)]:py-2">
        {isHost ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <p className="w-full text-xs leading-snug text-slate-300 min-[500px]:w-auto min-[500px]:flex-1">
              Changes reset everyone’s ready status.
            </p>
            <button
              type="button"
              className="flex h-11 cursor-pointer items-center gap-1.5 text-sm font-semibold text-slate-200 hover:text-white"
              disabled={saving}
              onClick={() => setDraft(DEFAULT_POCKET_WAR_RULES)}
            >
              <RotateCcw size={15} /> Defaults
            </button>
            <button
              type="button"
              className="flex h-11 min-w-32 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-300 px-3 text-sm font-bold text-slate-950 enabled:hover:bg-teal-200 disabled:cursor-default disabled:opacity-60 min-[500px]:flex-none"
              disabled={saving || !changed}
              onClick={() => void applyRules()}
            >
              {saving && <Loader2 size={16} className="animate-spin" />}
              {saving ? "Applying…" : "Apply rules"}
            </button>
          </div>
        ) : (
          <p className="text-center text-xs text-slate-300">
            Only the room owner can change these rules.
          </p>
        )}
      </footer>
    </dialog>
  );
}
