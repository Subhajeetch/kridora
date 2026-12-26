import { useEffect, useRef, useState } from "react";
import { Heart, Minus, Plus, X, RotateCcw } from "lucide-react";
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
  onSave: (rules: PocketWarRules) => void;
  onClose: () => void;
}

function Choice<T extends boolean | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-white/10 py-2">
      <span className="text-sm font-bold text-slate-200">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex gap-1 rounded-xl bg-slate-950/70 p-1"
      >
        {options.map(([v, name]) => (
          <button
            key={name}
            type="button"
            aria-pressed={value === v}
            onClick={() => onChange(v)}
            className="min-h-8 min-w-9 rounded-lg px-2 text-xs font-bold text-slate-300 enabled:hover:text-white aria-pressed:bg-teal-300 aria-pressed:text-slate-950 sm:min-w-12"
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
const { MIN_LIVES, MAX_LIVES } = POCKET_WAR_LIMITS;
const stepButton =
  "grid size-9 place-items-center rounded-full bg-white/10 enabled:hover:bg-white/20 disabled:opacity-30";
export function MatchRules({ rules, map, isHost, onSave, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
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
  return (
    <dialog
      aria-labelledby="match-rules-title"
      ref={dialog}
      onCancel={onClose}
      className="m-auto max-h-[94dvh] w-[min(94vw,34rem)] overflow-y-auto rounded-3xl border border-white/20 bg-[#0d1d2b] text-white shadow-2xl backdrop:bg-slate-950/75"
    >
      <div
        className="relative flex items-center justify-between bg-cover bg-center px-5 py-4"
        style={{
          backgroundImage: `linear-gradient(90deg,#071521fa,#0c273270),url(${map.assets.thumbnail})`,
        }}
      >
        <div>
          <p className="text-[10px] font-black tracking-[.2em] text-teal-200">
            {map.name}
          </p>
          <h2 id="match-rules-title" className="text-2xl font-black">
            Match rules
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-slate-950/70 p-2"
          aria-label="Close rules"
        >
          <X className="size-5" />
        </button>
      </div>
      <fieldset disabled={!isHost} className="px-5 py-2">
        <div className="mb-2 flex items-center justify-between pt-1">
          <label htmlFor="pw-lives" className="text-sm font-bold">
            Lives per player{" "}
            <span className="ml-1 text-xs text-slate-400">
              {MIN_LIVES}–{MAX_LIVES}
            </span>
          </label>
          <div className="flex items-center gap-3">
            <button
              className={stepButton}
              disabled={active.lives <= MIN_LIVES}
              aria-label="One fewer life"
              onClick={() => update({ lives: active.lives - 1 })}
            >
              <Minus size={16} />
            </button>
            <output
              htmlFor="pw-lives"
              className="flex min-w-18 items-center justify-center gap-1 text-lg font-black tabular-nums"
            >
              <Heart className="size-5 fill-rose-500 text-rose-300" /> ×{" "}
              {active.lives}
            </output>
            <button
              className={stepButton}
              disabled={active.lives >= MAX_LIVES}
              aria-label="One more life"
              onClick={() => update({ lives: active.lives + 1 })}
            >
              <Plus size={16} />
            </button>
          </div>
        </div>
        <input
          id="pw-lives"
          className="mb-3 h-5 w-full accent-teal-300"
          type="range"
          min={MIN_LIVES}
          max={MAX_LIVES}
          step={1}
          value={active.lives}
          onChange={(e) => update({ lives: e.target.valueAsNumber })}
        />
        <Choice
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
          label="Health recovery"
          options={[
            [false, "Off"],
            [true, "On"],
          ]}
          value={active.regenerateHealth}
          onChange={(regenerateHealth) => update({ regenerateHealth })}
        />
        <Choice
          label="Jetpack fuel"
          options={[
            [false, "Normal"],
            [true, "Infinite"],
          ]}
          value={active.infiniteFuel}
          onChange={(infiniteFuel) => update({ infiniteFuel })}
        />
      </fieldset>
      <footer className="border-t border-white/10 bg-slate-950/40 p-4">
        {isHost ? (
          <>
            <p className="mb-3 text-xs text-slate-300">
              Changing the rules clears ready checks for everyone.
            </p>
            <div className="flex items-center gap-4">
              <button
                className="flex items-center gap-1 text-xs font-bold"
                onClick={() => setDraft(DEFAULT_POCKET_WAR_RULES)}
              >
                <RotateCcw size={15} /> Defaults
              </button>
              <button
                className="flex-1 rounded-xl bg-teal-300 py-3 text-sm font-black text-slate-950 hover:bg-teal-200"
                onClick={() => {
                  if (changed) onSave(draft);
                  onClose();
                }}
              >
                {changed ? "Apply rules" : "Done"}
              </button>
            </div>
          </>
        ) : (
          <p className="text-center text-xs text-slate-300">
            Only the room owner can change these rules.
          </p>
        )}
      </footer>
    </dialog>
  );
}
