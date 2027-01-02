import { useEffect, useRef, useState } from "react";
import type { FateView } from "@kridora/shared";
import css from "./game.module.css";

export type Mood = "waiting" | "thinking" | "happy" | "oops" | "talking";

export function Pip({
  state,
  speaking,
  still,
}: {
  state: FateView;
  speaking: boolean;
  still: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [fallback, setFallback] = useState(false);
  const expression = useRef<Mood>("waiting");
  const mood =
    state.phase === "judging"
      ? "thinking"
      : state.phase === "stamp"
        ? state.reveal?.survived
          ? "happy"
          : "oops"
        : speaking
          ? "talking"
          : "waiting";
  useEffect(() => {
    expression.current = mood;
  }, [mood]);
  useEffect(() => {
    const el = canvas.current;
    if (!el || fallback) return;
    let stopped = false;
    let dispose: (() => void) | undefined;
    function fail() {
      if (!stopped) setFallback(true);
    }
    el.addEventListener("webglcontextlost", fail);
    void import("./robot")
      .then(({ mountPip }) => {
        if (!stopped) dispose = mountPip(el, () => expression.current, still);
      })
      .catch(fail);
    return () => {
      stopped = true;
      el.removeEventListener("webglcontextlost", fail);
      dispose?.();
    };
  }, [still, fallback]);
  return (
    <div className={css.host} data-mood={mood} aria-hidden>
      {fallback ? (
        <img className={css.flat} alt="" src="/games/thumbs/fatebyai.webp" />
      ) : (
        <canvas ref={canvas} />
      )}
      <svg viewBox="0 0 400 133" className={css.perch}>
        <path
          fill="#ffcf9c"
          stroke="#510b33"
          strokeLinejoin="round"
          strokeWidth="9"
          d="M65 37Q87 0 128 19Q149 0 182 13Q201 -1 229 12Q266 1 289 22Q324 7 341 39C403 30 409 106 351 106Q328 139 285 114Q246 139 203 115Q163 141 118 116Q70 134 52 105C-9 103 5 27 65 37Z"
        />
        <path
          fill="#fff4de"
          d="M63 43Q87 8 127 26Q152 6 182 20Q201 6 229 19Q265 9 290 28Q322 14 339 45C389 37 398 91 351 87Q326 117 285 91Q250 116 203 95Q167 117 118 93Q75 117 55 86C8 89 11 40 63 43Z"
        />
      </svg>
      {mood === "thinking" && <span className={css.question}>?</span>}
      {(mood === "happy" || mood === "oops") && (
        <span className={css.impact}>!!</span>
      )}
    </div>
  );
}
