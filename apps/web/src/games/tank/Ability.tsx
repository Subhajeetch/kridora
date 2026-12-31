import { useCallback } from "react";
import { abilityGlyph } from "./projectiles";
import { hazardIcon } from "./hazards";
import type { Skill, Strike } from "@kridora/shared/games/tank";

function Glyph({ skill }: { skill: "pulse" | "mirror" | "quake" }) {
  switch (skill) {
    case "pulse":
      return (
        <>
          {[0, 1, 2].map((i) => (
            <ellipse
              key={i}
              cx="32"
              cy="42"
              rx={29 - i * 9}
              ry={15 - i * 4}
              fill="#0d688e"
              stroke="#56ffdc"
              strokeWidth="3"
            />
          ))}
          <path
            d="M32 2l3 19 13-10-7 16 16-2-18 13-9 7-7-12L6 22l15 3-4-14 11 10z"
            fill="#66fcef"
          />
          <path
            d="M32 19l2 10 10-4-12 15-10-11 8 2z"
            fill="white"
            stroke="none"
          />
        </>
      );
    case "mirror":
      return (
        <>
          <path
            d="M32 3l25 10-2 22Q51 50 32 61 13 50 9 35L7 13z"
            fill="#f0fbff"
          />
          <path
            d="M32 9l20 8-2 15q-1 12-18 22Q15 44 14 32l-2-15z"
            fill="#4784eb"
          />
          <path d="M32 11v40Q16 41 16 31l-2-13z" fill="#52eeff" stroke="none" />
          <path d="M34 16L17 29l17 10v-7q9 1 11 7 4-13-11-15z" fill="white" />
        </>
      );
    case "quake":
      return (
        <>
          <path
            d="M32 51L4 27l19 6L14 5l18 18L47 3l-5 28 19-7z"
            fill="#ff6d20"
          />
          <path
            d="M31 49L19 30l11 6 4-10 1 10 10-5z"
            stroke="none"
            fill="#fff393"
          />
          <path
            d="M4 36l22 7 5 18-26-9zM58 35l-18 7-7 18 26-9zM6 19l5-4 5 10zM50 22l3-11 8 5z"
            fill="#e4a575"
          />
          <path stroke="#884547" d="M5 44l20 7M43 49l14-5" />
        </>
      );
  }
}

export function HazardIcon({ kind }: { kind: Strike }) {
  const paint = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (canvas) hazardIcon(canvas, kind);
    },
    [kind],
  );
  return <canvas aria-hidden ref={paint} width={192} height={192} />;
}

export function Ability({ skill }: { skill: Skill }) {
  const paint = useCallback(
    (canvas: HTMLCanvasElement | null) => {
      if (!canvas) return;
      const c = canvas.getContext("2d")!;
      c.setTransform(3, 0, 0, 3, 0, 0);
      c.clearRect(0, 0, 64, 64);
      abilityGlyph(c, skill);
    },
    [skill],
  );
  if (skill !== "pulse" && skill !== "mirror" && skill !== "quake")
    return <canvas aria-hidden ref={paint} width={192} height={192} />;
  return (
    <svg
      aria-hidden
      viewBox="-2 -2 68 68"
      stroke="#11192b"
      strokeWidth="2.7"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <Glyph skill={skill} />
    </svg>
  );
}
