import type { Skill } from "@kridora/shared/games/tank";

function Rocket({ salvo = false }: { salvo?: boolean }) {
  return (
    <g>
      <path fill="#fa5827" d="M25 45l-4 10 6-2 5 12 4-11 6 2-3-12z" />
      <path fill="#ffe851" stroke="none" d="M29 46l3 12 4-12z" />
      <path fill="#fa4935" d="M26 30l-10 10v11l14-7h6l12 7V40l-10-10z" />
      <path
        fill={salvo ? "#ffab22" : "#d6f4ff"}
        d="M25 44c-3-14-5-30 7-42 12 12 10 28 7 42z"
      />
      <path
        fill={salvo ? "#e85a1c" : "#70a5c8"}
        stroke="none"
        d="M31 6q8 11 2 37l5-1q5-24-7-36z"
      />
      <path fill="#ff4734" d="M23.7 17Q25 9 32 2q7 7 8.3 15z" />
      <path d="M27 20v11" stroke="white" strokeWidth="3" />
      <path fill="#526a87" d="M24 38h16v7H24z" />
      <path d="M32 32v15" stroke="#f54725" strokeWidth="4" />
    </g>
  );
}
function Glyph({ skill }: { skill: Skill }) {
  switch (skill) {
    case "jump":
      return (
        <>
          <ellipse cx="26" cy="51" rx="22" ry="9" fill="#ed8124" />
          <ellipse cx="26" cy="47" rx="22" ry="9" fill="#ffe57e" />
          <ellipse cx="26" cy="47" rx="15" ry="5" fill="#bc5621" />
          <path
            fill="#ffd337"
            d="M23 47Q16 16 43 12l-2-9 20 12-15 20-1-10Q28 24 28 47z"
          />
          <path
            fill="#fffabd"
            stroke="none"
            d="M24 38Q23 17 47 14l-2-6 11 7-8 1Q29 19 24 38z"
          />
          <path
            d="M12 16l6 9M5 29l9 4M27 8l1 6"
            stroke="#fff9cc"
            strokeWidth="3.5"
          />
        </>
      );
    case "missile":
      return (
        <g transform="rotate(42 32 32)">
          <Rocket />
        </g>
      );
    case "salvo":
      return (
        <>
          {[-1, 1].map((side) => (
            <g
              key={side}
              transform={`translate(${side * 15} 5) rotate(${side * 24} 32 32) translate(10 10) scale(.69)`}
            >
              <Rocket salvo />
            </g>
          ))}
          <g transform="translate(4 0) scale(.87)">
            <Rocket />
          </g>
        </>
      );
    case "drill":
      return (
        <g transform="rotate(42 32 32)">
          <path fill="#fcb32e" d="M21 39h22v16H21z" />
          <path fill="#fa6b1c" d="M27 52h10l-5 12z" />
          <path fill="#6381a3" d="M16 39L32 2l16 37z" />
          <path fill="#e3fcff" d="M23 19l4-7 11 5 3 8zM17 31l4-8 22 8 4 9z" />
          <path fill="#bacde1" d="M15 38h34v7H15z" />
          <path stroke="#fff9c3" d="M25 48h8" />
        </g>
      );
    case "ball":
      return (
        <g transform="rotate(-32 32 32)">
          <circle cx="32" cy="32" r="26" fill="#d65215" />
          <circle cx="29" cy="28" r="22" fill="#ff922a" stroke="none" />
          <path
            fill="none"
            d="M6 32h52M32 6c6 13 6 39 0 52M13 14q20 19 0 36M51 14q-17 18 0 36"
          />
          <path stroke="#ffe497" strokeWidth="3.5" d="M25 13l-5 3M16 21l-2 4" />
        </g>
      );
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
    case "mine":
      return (
        <>
          {Array.from({ length: 8 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${i * 45} 32 32)`}
              d="M27 4h10v16H27z"
              fill="#fa5345"
            />
          ))}
          <circle cx="32" cy="32" r="21" fill="#8593b0" />
          <circle cx="32" cy="32" r="16" fill="#283651" />
          <circle cx="32" cy="32" r="10" fill="#ff4129" />
          <path stroke="#fffaaa" d="M27 30l4-3" />
        </>
      );
    case "bomb":
      return (
        <g transform="rotate(24 32 32)">
          <path
            d="M32 23Q30 4 44 7"
            stroke="#fbb83f"
            strokeWidth="5"
            fill="none"
          />
          <path
            d="M45 6l2-7 4 6 7-2-4 7 6 4-11-1-6 6 1-8-7-2z"
            fill="#ffe65c"
            stroke="#f77d23"
          />
          <path d="M23 14h18v14H23z" fill="#f58723" />
          <circle cx="32" cy="40" r="21" fill="#344467" />
          <path
            d="M14 40Q20 19 40 25"
            stroke="#91b6e1"
            fill="none"
            strokeWidth="5"
          />
          <path
            d="M17 35q6-9 11-9M23 42h17"
            stroke="white"
            fill="none"
            strokeWidth="3"
          />
          <path d="M12 48q20 7 40-6l-2 7Q32 60 16 54z" fill="#ff683d" />
        </g>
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

export function Ability({ skill }: { skill: Skill }) {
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
