import { Minus, Plus } from "lucide-react";
export function Options<T extends string | number>({
  label,
  value,
  values,
  format = String,
  onChange,
}: {
  label: string;
  value: T;
  values: readonly T[];
  format?: (v: T) => string;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="mb-2">{label}</legend>
      <div className="flex gap-1 rounded-2xl bg-[#f6f2ee] p-1">
        {values.map((v) => (
          <button
            type="button"
            key={v}
            aria-pressed={v === value}
            onClick={() => onChange(v)}
            className="min-h-10 min-w-0 flex-1 cursor-pointer rounded-xl text-xs font-bold text-muted-foreground transition hover:text-foreground aria-pressed:bg-white aria-pressed:text-[var(--game-ink)] aria-pressed:shadow-sm aria-pressed:ring-1 aria-pressed:ring-black/5 sm:text-sm"
          >
            {format(v)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3">
      {label}
      <input
        type="checkbox"
        className="size-5 shrink-0 cursor-pointer accent-[var(--game-ink)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

export function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  slider = false,
  display = String(value),
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  slider?: boolean;
  display?: string;
  hint?: string;
}) {
  const button =
    "grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-[#f6f2ee] hover:bg-[#ece4dc] disabled:cursor-default disabled:opacity-35";
  const readout = (
    <output className="min-w-16 text-center font-bold text-[var(--game-ink)] tabular-nums">
      {display}
    </output>
  );
  return (
    <div
      className={
        slider
          ? "space-y-1"
          : "flex min-h-11 items-center justify-between gap-2"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          {label}
          {hint && (
            <small className="block font-normal text-muted-foreground">
              {hint}
            </small>
          )}
        </div>
        {slider && readout}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className={button}
          disabled={value <= min}
          aria-label={"Decrease " + label}
          onClick={() => onChange(value - 1)}
        >
          <Minus size={16} />
        </button>
        {slider ? (
          <input
            type="range"
            className="mx-2 h-9 min-w-0 flex-1 cursor-pointer accent-[var(--game-ink)]"
            aria-label={label}
            min={min}
            max={max}
            value={value}
            onChange={(e) => onChange(e.target.valueAsNumber)}
          />
        ) : (
          readout
        )}
        <button
          type="button"
          className={button}
          disabled={value >= max}
          aria-label={"Increase " + label}
          onClick={() => onChange(value + 1)}
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}
