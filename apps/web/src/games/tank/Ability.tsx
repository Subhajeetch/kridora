import type { Skill } from "@kridora/shared/games/tank";
import css from "./tank.module.css";

function Rocket({ gold = false }: { gold?: boolean }) {
  const trim = gold ? "#ffbc2f" : "#f34d33";
  return (
    <g>
      <path fill="#ff7125" d="M13 37 2 49l8-1-5 12 21-12Z" />
      <path fill="#ffef73" stroke="none" d="M18 38 9 46l7-1-5 9 14-11Z" />
      <path fill={trim} d="M22 28 9 30 4 42l14-2 5 6-1 14 12-6 2-15Z" />
      <path fill="#cde8eb" d="M11 36Q26 6 60 4Q58 34 27 51Z" />
      <path
        fill="#7588a0"
        stroke="none"
        d="M17 39Q43 25 53 10L58 7Q55 31 27 49Z"
      />
      <path d="M39 8Q49 4 60 4L56 24Z" fill={trim} />
      <path d="M20 34 29 42" stroke={trim} strokeWidth="5" />
      <path stroke="white" strokeWidth="3" d="M23 27 35 16" />
      <circle cx="37" cy="26" r="5" fill="#1f455c" />
      <circle cx="36" cy="25" r="2.8" stroke="none" fill="#95fbfd" />
    </g>
  );
}
function symbol(skill: Skill) {
  switch (skill) {
    case "jump":
      return (
        <>
          <path
            d="M6 48Q15 42 27 44L23 40 51 46 60 55 33 60 5 56Z"
            fill="#dd7b23"
          />
          <path
            d="M11 49Q21 46 31 47L51 50 33 54Z"
            fill="#ffec83"
            stroke="none"
          />
          <path
            d="M13 49Q7 18 37 12L34 3 59 13 42 36 40 26Q23 25 13 49Z"
            fill="#ffb51d"
          />
          <path
            d="M15 36Q17 18 41 14L38 8 52 14Q23 18 15 36"
            fill="#fff887"
            stroke="none"
          />
          <path d="m5 26 2 8M27 42l4-7" stroke="#ffe770" strokeWidth="3" />
        </>
      );
    case "missile":
      return <Rocket />;
    case "salvo":
      return (
        <>
          <g transform="translate(-8 17) rotate(-28 24 22) scale(.63)">
            <Rocket gold />
          </g>
          <g transform="translate(21 28) rotate(22 18 18) scale(.65)">
            <Rocket gold />
          </g>
          <g transform="translate(4 1) scale(.8)">
            <Rocket gold />
          </g>
        </>
      );
    case "drill":
      return (
        <>
          <path d="m6 41 18-19 20 19-19 19-12-5Z" fill="#f39332" />
          <path d="M11 36 23 52M16 31 30 47" stroke="#ffed85" strokeWidth="4" />
          <path d="m17 22 44-19-17 45Z" fill="#7e98ac" />
          <path
            d="M46 10 58 5l-4 15-11 2ZM32 16l11-6-5 20-12 3ZM18 21l11-5-6 19ZM38 30l13-5-7 21-10-7Z"
            fill="#def4ee"
          />
        </>
      );
    case "ball":
      return (
        <>
          <circle fill="#ffee46" cx="32" cy="32" r="28" />
          <circle
            cx="32"
            cy="32"
            r="22.5"
            fill="#865522"
            stroke="#fff6aa"
            strokeWidth="2"
          />
          <path
            d="M20 32 26 22H38L44 32 38 42H26Z M26 22 20 13 M38 22 44 13 M44 32H54 M38 42 44 51 M26 42 20 51 M20 32H10"
            fill="#ffce2d"
            stroke="#fff36a"
            strokeWidth="3"
          />
          <path
            d="M11 25Q15 13 27 10"
            stroke="white"
            strokeWidth="4"
            fill="none"
          />
        </>
      );
    case "pulse":
      return (
        <>
          <path
            d="M16 10Q-5 31 16 54M48 10Q69 31 48 54M22 19Q10 32 22 45M42 19Q54 32 42 45"
            fill="none"
            stroke="#5ffaff"
            strokeWidth="5"
          />
          <path d="m36 4-17 30h11l-4 26 19-34H34Z" fill="#ffef84" />
        </>
      );
    case "mirror":
      return (
        <>
          <path d="M5 15 32 4 59 15Q57 49 32 61 7 49 5 15Z" fill="#faf5ff" />
          <path d="m12 19 20-8 20 8Q49 43 32 53 15 42 12 19" fill="#8b5dea" />
          <path d="M32 14 15 21Q18 39 32 49Z" fill="#bc92fc" stroke="none" />
          <path
            d="M42 33Q41 22 27 25l3-5-12 9 13 7-3-6q9-3 14 3Z"
            fill="white"
            stroke="none"
          />
        </>
      );
    case "mine":
      return (
        <>
          <path d="M4 49 11 29h41l9 20-8 7-8-6H19l-8 6Z" fill="#697c32" />
          <path d="M10 35 17 20h30l8 15-8 8H17Z" fill="#b3cf51" />
          <path d="M22 27V16h20v11Z" fill="#ff4135" />
          <path d="M26 20h9" stroke="#fff7db" strokeWidth="3" />
          <path
            d="m13 16-6-6M51 16l6-6M32 9V3"
            stroke="#ffb337"
            strokeWidth="4"
          />
          <path d="M18 35h28" strokeWidth="4" />
        </>
      );
    case "bomb":
      return (
        <>
          <path d="M36 21Q36 10 47 12" stroke="#f4a14a" strokeWidth="5" />
          <path
            d="m48 1 4 7 9-2-5 8 5 6-9-2-6 7 1-9-8-4 8-2Z"
            fill="#ffe858"
            stroke="#ff7e33"
          />
          <path d="M25 23 28 12l13 4-3 11Z" fill="#929ead" />
          <circle cx="27" cy="39" r="22" fill="#374260" stroke="#dbecff" />
          <circle cx="27" cy="39" r="14" fill="#ffdf71" />
          <path d="M27 29v11l7 4" strokeWidth="4" fill="none" />
        </>
      );
    case "quake":
      return (
        <>
          <path
            d="M2 44 17 28l6 7 10-23 4 18 21-17-9 21 12 3-9 11-22 9Z"
            fill="#ff6230"
          />
          <path
            d="M11 45 23 39l3-10 6 10 14-10-4 12 10 2-23 10Z"
            fill="#ffe15a"
            stroke="none"
          />
          <path
            d="M1 45 20 42l11 7-12 11-13-4ZM35 49l12-6 15 3-4 10-16 4Z"
            fill="#c18760"
          />
          <path d="M40 6 49 4l-3 8-6 2ZM6 19l8-6 6 10-7 3Z" fill="#f2b77d" />
        </>
      );
  }
}
export function Ability({ skill }: { skill: Skill }) {
  return (
    <svg
      viewBox="0 0 64 64"
      aria-hidden
      className={css.icon}
      stroke="#102438"
      strokeWidth="2.6"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {symbol(skill)}
    </svg>
  );
}
