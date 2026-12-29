import { useRef, useState, type PointerEvent } from "react";
import { Check, Plus, X } from "lucide-react";
import s from "./game.module.css";

function fromHex(hex: string) {
  const [r, g, b] = [1, 3, 5].map(
    (i) => parseInt(hex.slice(i, i + 2), 16) / 255,
  );
  const v = Math.max(r, g, b);
  const delta = v - Math.min(r, g, b);
  const sector = !delta
    ? 0
    : v === r
      ? (g - b) / delta
      : v === g
        ? 2 + (b - r) / delta
        : 4 + (r - g) / delta;
  return {
    hue: (sector * 60 + 360) % 360,
    saturation: v ? delta / v : 0,
    value: v,
  };
}

function toHex({ hue, saturation, value }: ReturnType<typeof fromHex>) {
  const channel = (offset: number) => {
    const k = (offset + hue / 60) % 6;
    const intensity =
      value * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(intensity * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return "#" + channel(5) + channel(3) + channel(1);
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));

export function ColorPicker({
  color,
  custom,
  choose,
}: {
  color: string;
  custom: boolean;
  choose: (hex: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [hsv, setHsv] = useState(() => fromHex(color));
  const [text, setText] = useState(color);
  const valid = /^#?[a-f\d]{6}$/i.test(text);
  const hex = toHex(hsv);
  function change(patch: Partial<typeof hsv>) {
    const next = { ...hsv, ...patch };
    setHsv(next);
    setText(toHex(next));
  }
  function sample(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    change({
      saturation: clamp((e.clientX - r.left) / r.width),
      value: clamp(1 - (e.clientY - r.top) / r.height),
    });
  }
  return (
    <>
      <button
        title="Custom color"
        aria-label="Custom color"
        aria-haspopup="dialog"
        aria-pressed={custom}
        onClick={() => {
          setHsv(fromHex(color));
          setText(color);
          dialog.current?.showModal();
        }}
      >
        <span
          className={s.rainbow}
          style={custom ? { background: color } : undefined}
        >
          {custom ? <Check /> : <Plus />}
        </span>
      </button>
      <dialog
        ref={dialog}
        className={s.colorDialog}
        aria-label="Custom color"
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
      >
        <form
          method="dialog"
          onSubmit={(e) => {
            if (!valid) e.preventDefault();
            else choose(hex);
          }}
        >
          <h3>
            Custom color{" "}
            <button
              type="button"
              aria-label="Cancel color"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </h3>
          <div
            className={s.shade}
            style={{ backgroundColor: "hsl(" + hsv.hue + " 100% 50%)" }}
            role="group"
            aria-label="Saturation and brightness"
            aria-description="Use left and right arrows for saturation, up and down for brightness."
            tabIndex={0}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              sample(e);
            }}
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId)) sample(e);
            }}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 0.1 : 0.01;
              switch (e.key) {
                case "ArrowLeft":
                  change({ saturation: clamp(hsv.saturation - step) });
                  break;
                case "ArrowRight":
                  change({ saturation: clamp(hsv.saturation + step) });
                  break;
                case "ArrowUp":
                  change({ value: clamp(hsv.value + step) });
                  break;
                case "ArrowDown":
                  change({ value: clamp(hsv.value - step) });
                  break;
                default:
                  return;
              }
              e.preventDefault();
            }}
          >
            <i
              style={{
                left: hsv.saturation * 100 + "%",
                top: (1 - hsv.value) * 100 + "%",
                background: hex,
              }}
            />
          </div>
          <input
            type="range"
            aria-label="Hue"
            min="0"
            max="360"
            value={hsv.hue}
            onChange={(e) => change({ hue: Number(e.target.value) })}
          />
          <div className={s.sample}>
            <i style={{ background: hex }} />
            <input
              aria-label="Hex color"
              value={text}
              maxLength={7}
              spellCheck={false}
              aria-invalid={!valid}
              onChange={(e) => {
                const raw = e.target.value;
                setText(raw);
                if (/^#?[a-f\d]{6}$/i.test(raw))
                  setHsv(fromHex("#" + raw.slice(-6)));
              }}
            />
            <button className={s.primary} disabled={!valid}>
              Use color
            </button>
          </div>
          {!valid && (
            <small role="alert">Enter six hex digits, like #7045de.</small>
          )}
        </form>
      </dialog>
    </>
  );
}
