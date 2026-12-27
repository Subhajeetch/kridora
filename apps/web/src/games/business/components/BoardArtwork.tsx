import type { FC } from "react";

/** Grand 3-floor isometric Neoclassical Bank SVG centerpiece. */
export const CenterBankIllustration: FC<{ className?: string }> = ({
  className = "",
}) => (
  <svg
    viewBox="0 0 360 320"
    fill="none"
    role="img"
    aria-label="Grand 3-floor Bank"
    className={`pointer-events-none select-none ${className}`}
  >
    <defs>
      <linearGradient
        id="bankDomeGrad"
        x1="125"
        y1="22"
        x2="235"
        y2="95"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#fffdf7" />
        <stop offset="48%" stopColor="#e8e0cc" />
        <stop offset="100%" stopColor="#c7baa0" />
      </linearGradient>
      <linearGradient id="bankGoldGrad" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#fde047" />
        <stop offset="55%" stopColor="#f59e0b" />
        <stop offset="100%" stopColor="#b45309" />
      </linearGradient>
      <linearGradient id="bankGlassLeft" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#bae6fd" />
        <stop offset="100%" stopColor="#38bdf8" />
      </linearGradient>
      <linearGradient id="bankGlassRight" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#7dd3fc" />
        <stop offset="100%" stopColor="#0284c7" />
      </linearGradient>
      <linearGradient
        id="bankPortalGlow"
        x1="180"
        y1="230"
        x2="180"
        y2="278"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#fef08a" />
        <stop offset="100%" stopColor="#d97706" />
      </linearGradient>
      <linearGradient
        id="bankShadow"
        x1="180"
        y1="210"
        x2="180"
        y2="314"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#334155" stopOpacity="0.28" />
        <stop offset="100%" stopColor="#334155" stopOpacity="0.06" />
      </linearGradient>
    </defs>

    {/* Ground contact shadow */}
    <ellipse cx="180" cy="272" rx="158" ry="42" fill="url(#bankShadow)" />

    {/* Outer Stone Terrace / Plaza */}
    <polygon points="180,310 24,234 180,158 336,234" fill="#6f6a63" />
    <polygon points="180,300 36,230 180,160 324,230" fill="#a8a298" />
    <polygon points="180,294 46,228 180,162 314,228" fill="#cdc7bc" />

    {/* Grand Lawn Plots */}
    <polygon points="94,256 62,240 94,224 126,240" fill="#5ea343" />
    <polygon points="94,252 68,239 94,226 120,239" fill="#77bf54" />
    <polygon points="266,256 234,240 266,224 298,240" fill="#529139" />
    <polygon points="266,252 240,239 266,226 292,239" fill="#6cb34b" />

    {/* Front Corner Steps */}
    <polygon points="180,298 136,276 180,254 224,276" fill="#9c968d" />
    <polygon points="180,292 142,273 180,254 218,273" fill="#bcb6ab" />
    <polygon points="180,286 148,270 180,254 212,270" fill="#dad4c9" />
    {/* Subtle emerald walkway runner */}
    <polygon points="180,292 162,283 180,274 198,283" fill="#4f9e38" />

    {/* Tiny ornamental shrubs */}
    <g>
      <circle cx="80" cy="236" r="8" fill="#3f7d28" />
      <circle cx="78" cy="233" r="6" fill="#63b542" />
      <circle cx="95" cy="242" r="6.5" fill="#4a8c31" />
      <circle cx="94" cy="240" r="4.5" fill="#78c953" />
      <circle cx="280" cy="236" r="8" fill="#376e23" />
      <circle cx="278" cy="233" r="6" fill="#58a33a" />
      <circle cx="265" cy="242" r="6.5" fill="#407d29" />
      <circle cx="264" cy="240" r="4.5" fill="#6bb848" />
    </g>

    {/* Raised Granite Plinth Base */}
    <polygon points="180,276 74,224 74,212 180,264" fill="#c7bfb0" />
    <polygon points="180,276 286,224 286,212 180,264" fill="#a89f90" />
    <polygon points="180,264 74,212 180,160 286,212" fill="#e6dfd1" />

    {/* ========================================================= */}
    {/* FLOOR 1 — GRAND LOBBY                                     */}
    {/* ========================================================= */}
    <polygon points="78,214 78,172 180,222 180,264" fill="#f3ede0" />
    <polygon points="282,214 282,172 180,222 180,264" fill="#ddd4c0" />

    {/* Floor 1 Left Windows / Arch Bays */}
    <g>
      <path
        d="M92 211 L92 192 Q100 189 106 196 L106 218 Z"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.6"
      />
      <path
        d="M118 224 L118 205 Q126 202 132 209 L132 231 Z"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.6"
      />
      <path
        d="M144 237 L144 218 Q152 215 158 222 L158 244 Z"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.6"
      />
      {/* Subtle window mullions */}
      <line
        x1="99"
        y1="193"
        x2="99"
        y2="215"
        stroke="#ffffff"
        strokeWidth="1.2"
        opacity="0.8"
      />
      <line
        x1="125"
        y1="206"
        x2="125"
        y2="228"
        stroke="#ffffff"
        strokeWidth="1.2"
        opacity="0.8"
      />
      <line
        x1="151"
        y1="219"
        x2="151"
        y2="241"
        stroke="#ffffff"
        strokeWidth="1.2"
        opacity="0.8"
      />
    </g>

    {/* Floor 1 Right Grand Arched Entrance Door */}
    <g>
      <path
        d="M196 248 L196 223 Q208 212 219 216 L219 236 Z"
        fill="#5c4738"
        stroke="#c0b49d"
        strokeWidth="2"
      />
      <path
        d="M200 246 L200 225 Q208 217 215 220 L215 238 Z"
        fill="url(#bankPortalGlow)"
        opacity="0.92"
      />
      <line
        x1="207.5"
        y1="219"
        x2="207.5"
        y2="242"
        stroke="#78350f"
        strokeWidth="1.6"
      />
      {/* Right side lobby windows */}
      <path
        d="M232 230 L232 209 Q238 202 246 205 L246 223 Z"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.6"
      />
      <path
        d="M256 218 L256 197 Q262 190 270 193 L270 211 Z"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.6"
      />
    </g>

    {/* Floor 1 Fluted Columns */}
    <g>
      {/* Left face columns */}
      <polygon points="82,216 82,175 88,178 88,219" fill="#ffffff" />
      <polygon points="109,229 109,188 115,191 115,232" fill="#fcfaf3" />
      <polygon points="135,242 135,201 141,204 141,245" fill="#fcfaf3" />
      <polygon points="162,255 162,214 168,217 168,258" fill="#ffffff" />
      {/* Right face columns */}
      <polygon points="184,262 184,221 190,218 190,259" fill="#ebe3d0" />
      <polygon points="222,243 222,202 228,199 228,240" fill="#e5dcc6" />
      <polygon points="248,230 248,189 254,186 254,227" fill="#e5dcc6" />
      <polygon points="272,218 272,177 278,174 278,215" fill="#ddd3bb" />
    </g>

    {/* Cornice Ledge 1 -> 2 */}
    <polygon points="180,224 70,170 180,116 290,170" fill="#e8e1d2" />
    <polygon points="180,228 70,174 70,168 180,222" fill="#fbf8f1" />
    <polygon points="180,228 290,174 290,168 180,222" fill="#cbc0aa" />
    {/* Gold accent belt */}
    <line
      x1="72"
      y1="173"
      x2="180"
      y2="226"
      stroke="#eab308"
      strokeWidth="1.8"
      opacity="0.8"
    />
    <line
      x1="288"
      y1="173"
      x2="180"
      y2="226"
      stroke="#ca8a04"
      strokeWidth="1.8"
      opacity="0.8"
    />

    {/* ========================================================= */}
    {/* FLOOR 2 — EXECUTIVE BANKING HALL                          */}
    {/* ========================================================= */}
    <polygon points="82,172 82,134 180,182 180,220" fill="#f7f2e7" />
    <polygon points="278,172 278,134 180,182 180,220" fill="#e2d9c5" />

    {/* Floor 2 Left Windows */}
    <g>
      <polygon
        points="94,168 94,149 109,156 109,175"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.5"
      />
      <polygon
        points="122,182 122,163 137,170 137,189"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.5"
      />
      <polygon
        points="150,196 150,177 165,184 165,203"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.5"
      />
      {/* Window glint */}
      <line
        x1="97"
        y1="152"
        x2="97"
        y2="168"
        stroke="#ffffff"
        strokeWidth="1.5"
        opacity="0.75"
      />
      <line
        x1="125"
        y1="166"
        x2="125"
        y2="182"
        stroke="#ffffff"
        strokeWidth="1.5"
        opacity="0.75"
      />
      <line
        x1="153"
        y1="180"
        x2="153"
        y2="196"
        stroke="#ffffff"
        strokeWidth="1.5"
        opacity="0.75"
      />
    </g>

    {/* Floor 2 Right Windows */}
    <g>
      <polygon
        points="195,203 195,184 210,177 210,196"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.5"
      />
      <polygon
        points="223,189 223,170 238,163 238,182"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.5"
      />
      <polygon
        points="251,175 251,156 266,149 266,168"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.5"
      />
      {/* Window glint */}
      <line
        x1="199"
        y1="184"
        x2="199"
        y2="199"
        stroke="#e0f2fe"
        strokeWidth="1.4"
        opacity="0.65"
      />
      <line
        x1="227"
        y1="170"
        x2="227"
        y2="185"
        stroke="#e0f2fe"
        strokeWidth="1.4"
        opacity="0.65"
      />
      <line
        x1="255"
        y1="156"
        x2="255"
        y2="171"
        stroke="#e0f2fe"
        strokeWidth="1.4"
        opacity="0.65"
      />
    </g>

    {/* Floor 2 Pilasters */}
    <g opacity="0.95">
      <polygon points="113,186 113,150 118,152 118,188" fill="#ffffff" />
      <polygon points="141,200 141,164 146,166 146,202" fill="#ffffff" />
      <polygon points="214,200 214,164 219,162 219,198" fill="#eee6d5" />
      <polygon points="242,186 242,150 247,148 247,184" fill="#eee6d5" />
    </g>

    {/* Cornice Ledge 2 -> 3 */}
    <polygon points="180,184 74,132 180,80 286,132" fill="#ece5d6" />
    <polygon points="180,188 74,136 74,130 180,182" fill="#fffdf8" />
    <polygon points="180,188 286,136 286,130 180,182" fill="#cec3ad" />
    <line
      x1="76"
      y1="135"
      x2="180"
      y2="186"
      stroke="#eab308"
      strokeWidth="1.6"
      opacity="0.85"
    />
    <line
      x1="284"
      y1="135"
      x2="180"
      y2="186"
      stroke="#ca8a04"
      strokeWidth="1.6"
      opacity="0.85"
    />

    {/* ========================================================= */}
    {/* FLOOR 3 — CROWN TREASURY SUITE                            */}
    {/* ========================================================= */}
    <polygon points="86,134 86,98 180,144 180,180" fill="#faf6ed" />
    <polygon points="274,134 274,98 180,144 180,180" fill="#e5dcc8" />

    {/* Floor 3 Left Windows */}
    <g>
      <polygon
        points="99,130 99,113 113,120 113,137"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.4"
      />
      <polygon
        points="126,143 126,126 140,133 140,150"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.4"
      />
      <polygon
        points="153,156 153,139 167,146 167,163"
        fill="url(#bankGlassLeft)"
        stroke="#c7baa2"
        strokeWidth="1.4"
      />
    </g>

    {/* Floor 3 Right Windows */}
    <g>
      <polygon
        points="193,163 193,146 207,139 207,156"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.4"
      />
      <polygon
        points="220,150 220,133 234,126 234,143"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.4"
      />
      <polygon
        points="247,137 247,120 261,113 261,130"
        fill="url(#bankGlassRight)"
        stroke="#b8ab92"
        strokeWidth="1.4"
      />
    </g>

    {/* Stepped Roof Parapet & Balustrade */}
    <polygon points="180,145 78,95 180,45 282,95" fill="#f2ece0" />
    <polygon points="180,148 78,98 78,92 180,142" fill="#ffffff" />
    <polygon points="180,148 282,98 282,92 180,142" fill="#cdc2ac" />
    <polygon points="180,136 92,93 180,50 268,93" fill="#ddd5c2" />

    {/* Floor 3 Rooftop Gold Medallion Sign (drawn after parapet so it stays crisp and visible) */}
    <g>
      <polygon
        points="180,142 142,123 142,108 180,127"
        fill="#334155"
        stroke="#eab308"
        strokeWidth="1.2"
      />
      <polygon
        points="180,142 218,123 218,108 180,127"
        fill="#1e293b"
        stroke="#ca8a04"
        strokeWidth="1.2"
      />
      <text
        x="0"
        y="0"
        textAnchor="middle"
        fill="#fde047"
        fontSize="10"
        fontWeight="900"
        fontFamily="Inter, sans-serif"
        letterSpacing="0.8"
        transform="matrix(0.89 0.445 0 1 161 128)"
      >
        BANK
      </text>
      <text
        x="0"
        y="0"
        textAnchor="middle"
        fill="#facc15"
        fontSize="10"
        fontWeight="900"
        fontFamily="Inter, sans-serif"
        letterSpacing="0.6"
        transform="matrix(0.89 -0.445 0 1 199 128)"
      >
        $$$
      </text>
    </g>

    {/* Roof Corner Finials */}
    <g fill="url(#bankGoldGrad)">
      <circle cx="84" cy="91" r="4" />
      <circle cx="276" cy="91" r="4" />
      <circle cx="180" cy="141" r="4.5" />
    </g>

    {/* ========================================================= */}
    {/* GRAND ROTUNDA DRUM & RIBBED DOME                          */}
    {/* ========================================================= */}
    <ellipse cx="180" cy="92" rx="46" ry="20" fill="#cbc0aa" />
    <path
      d="M136 92 L136 69 A44 19 0 0 0 224 69 L224 92 A44 19 0 0 1 136 92 Z"
      fill="#efe8d8"
    />
    {/* Drum colonnade windows */}
    <g fill="#475569" opacity="0.72">
      <rect x="148" y="75" width="6" height="12" rx="2" />
      <rect x="162" y="80" width="6" height="12" rx="2" />
      <rect x="177" y="82" width="6" height="12" rx="2" />
      <rect x="192" y="80" width="6" height="12" rx="2" />
      <rect x="206" y="75" width="6" height="12" rx="2" />
    </g>
    <ellipse cx="180" cy="69" rx="46" ry="18" fill="#dfd7c3" />
    <ellipse
      cx="180"
      cy="68"
      rx="43"
      ry="16"
      fill="url(#bankGoldGrad)"
      opacity="0.85"
    />

    {/* Main Neoclassical Dome */}
    <path
      d="M138 68 C138 14, 222 14, 222 68 A42 15 0 0 1 138 68 Z"
      fill="url(#bankDomeGrad)"
    />
    {/* Dome architectural ribs */}
    <path
      d="M180 21 C166 36, 158 54, 158 76"
      stroke="#c4b596"
      strokeWidth="2"
      opacity="0.65"
    />
    <path
      d="M180 21 C194 36, 202 54, 202 76"
      stroke="#a69779"
      strokeWidth="2"
      opacity="0.65"
    />
    <path
      d="M180 21 L180 82"
      stroke="#d4c6a8"
      strokeWidth="1.6"
      opacity="0.6"
    />
    {/* Specular gleam */}
    <ellipse
      cx="164"
      cy="43"
      rx="8"
      ry="14"
      transform="rotate(20 164 43)"
      fill="#ffffff"
      opacity="0.58"
    />

    {/* Cupola Lantern & Golden Finial Spire */}
    <rect
      x="172"
      y="13"
      width="16"
      height="11"
      rx="3"
      fill="#f3ede0"
      stroke="#c7baa2"
      strokeWidth="1.2"
    />
    <path d="M170 15 Q180 6 190 15 Z" fill="url(#bankGoldGrad)" />
    <line
      x1="180"
      y1="2"
      x2="180"
      y2="10"
      stroke="#b45309"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
    <circle
      cx="180"
      cy="2.5"
      r="3"
      fill="#fde047"
      stroke="#b45309"
      strokeWidth="1"
    />
  </svg>
);

/** Bold silhouettes and a shared horizon keep these readable on small tiles. */
export function PlaceIcon({ tileIndex }: { tileIndex: number }) {
  const ink = "#112f49";
  const gold = "#ffc639";
  const white = "#fffef3";
  const blue = "#2bb5e6";
  const red = "#fc5b42";
  const art = () => {
    switch (tileIndex) {
      case 4:
        return (
          <>
            <path d="M18 29V15h9V7h10v8h9v14" fill={white} />
            <path d="M24 21h16M32 14h1" />
            <path d="M6 30l26-7 26 7-10 19H16z" fill={red} />
            <path d="M32 24v24h15l11-18Z" fill={ink} />
            <path d="M16 34l8-2M40 32l8 2" stroke={white} />
            <path
              d="M3 46q7 7 14 0 7 7 15 0 7 7 15 0 7 7 14 0v12H3"
              fill={blue}
              stroke="none"
            />
            <path d="M3 46q7 7 14 0 7 7 15 0 7 7 15 0 7 7 14 0" stroke={ink} />
          </>
        );
      case 11:
        return (
          <>
            <path d="M22 41 8 59m34-18 14 18M18 54h28M26 12l-4-7h20l-4 7" />
            <rect x="12" y="11" width="40" height="36" rx="10" fill={red} />
            <rect x="18" y="17" width="28" height="14" rx="4" fill={ink} />
            <path
              d="M21 28 32 18H20Zm11 0 11-10H36l-10 10Z"
              fill={blue}
              stroke="none"
            />
            <circle cx="21" cy="38" r="3.4" fill={gold} stroke="none" />
            <circle cx="43" cy="38" r="3.4" fill={gold} stroke="none" />
            <path d="M29 40h6" />
          </>
        );
      case 14:
        return (
          <>
            <rect x="6" y="6" width="52" height="49" rx="7" fill="#839db2" />
            <rect x="12" y="12" width="40" height="37" rx="2" fill={ink} />
            <path
              d="M22 12v36m10-36v36m10-36v36"
              stroke="#bedcea"
              strokeWidth="5"
            />
            <path d="M24 36v-6a9 9 0 0 1 18 0v6" strokeWidth="8" />
            <path d="M24 36v-6a9 9 0 0 1 18 0v6" stroke={white} />
            <rect x="19" y="33" width="28" height="23" rx="4" fill={gold} />
            <path d="M33 43v5" strokeWidth="5" />
          </>
        );
      case 18:
        return (
          <>
            <circle cx="32" cy="32" r="23" fill={ink} />
            <path d="m37 3-25 33h16l-4 24 28-35H36Z" fill={gold} stroke={ink} />
            <path d="m25 27 8-11" stroke={white} />
            <path d="M9 12l6 5m36 30 5 5M4 22l5 1m45 16 5 1" stroke="#e3840c" />
          </>
        );
      case 25:
        return (
          <>
            <circle cx="32" cy="31" r="26" fill={blue} stroke="none" />
            <g transform="rotate(38 32 32)">
              <path
                d="M27 22V12q0-9 5-9t5 9v10l22 13v6l-22-6-1 14 8 6v5l-12-3-12 3v-5l8-6-1-14-22 6v-6Z"
                fill={white}
              />
              <path d="M31 14h2" />
              <path d="M32 38v14" stroke={red} />
            </g>
          </>
        );
      case 0:
        return (
          <>
            <path d="M32 4 6 30h16v24h20V30h16Z" fill="#18b77d" />
            <path d="M32 18v21" stroke="#a1ffbf" strokeWidth="5" />
          </>
        );
      case 7:
        return (
          <>
            <rect
              x="13"
              y="10"
              width="34"
              height="45"
              rx="6"
              transform="rotate(-14 30 32)"
              fill={red}
            />
            <g transform="rotate(10 32 32)">
              <rect x="17" y="7" width="34" height="45" rx="6" fill={white} />
              <path
                d="M27 23c0-10 15-10 15 0 0 7-8 6-8 11M34 41v.5"
                strokeWidth="5"
              />
            </g>
          </>
        );
      case 21:
        return (
          <>
            <rect x="5" y="47" width="33" height="8" rx="3" fill={gold} />
            <g transform="rotate(-40 26 24)">
              <rect x="22" y="23" width="8" height="41" rx="4" fill="#c66a32" />
              <rect
                x="10"
                y="11"
                width="32"
                height="21"
                rx="5"
                fill="#c66a32"
              />
              <path d="M16 13v17m20-17v17" stroke={gold} />
            </g>
          </>
        );
      default:
        return (
          <g stroke="none">
            <circle cx="23" cy="25" r="16" fill={white} opacity=".68" />
            <path
              d="M1 64V46h7V34h12v7h21V30h10v7h9v27"
              fill={ink}
              opacity=".24"
            />
            <path d="M13 64V41h10V28h5V16h4V6h2v10h4v12h4v36Z" fill={ink} />
            <path
              d="M29 29v31m6-31v31"
              stroke={white}
              opacity=".8"
              strokeWidth="2"
            />
            <path d="M42 64V42h12v22M6 64V51h16v13Z" fill={white} />
            <path
              d="M45 48h6m-6 5h6m-6 5h6m-42-1h10"
              stroke={ink}
              strokeWidth="2"
            />
          </g>
        );
    }
  };
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 64 64"
      fill="none"
      stroke={ink}
      strokeWidth="3.5"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {art()}
    </svg>
  );
}

export function SpecialTileArtwork({
  tileIndex,
  name,
}: {
  tileIndex: number;
  name: string;
}) {
  const colors: Record<number, string> = {
    0: "#bdffde",
    7: "#ffe088",
    14: "#ffaf90",
    21: "#ffdbb4",
  };
  return (
    <div
      className="flex min-h-0 h-full flex-col items-center justify-center gap-px py-[2%] font-extrabold leading-none text-[#122d44]"
      style={{
        background: colors[tileIndex] ?? "#e2f1fc",
        fontSize: colors[tileIndex] ? "1.8cqw" : "1.57cqw",
      }}
    >
      <PlaceIcon tileIndex={tileIndex} />
      <span>{tileIndex === 18 ? "POWER" : name}</span>
    </div>
  );
}
