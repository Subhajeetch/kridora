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

export const SpecialTileArtwork: FC<{ tileIndex: number; name: string }> = ({
  tileIndex,
  name,
}) => {
  switch (name) {
    case "START":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f0fdf4] to-[#dcfce7] p-0.5 sm:p-1">
          <div className="flex flex-1 items-center justify-center">
            <svg
              viewBox="0 0 48 42"
              className="h-5 w-6 sm:h-7 sm:w-8 md:h-8 md:w-10"
            >
              <circle cx="24" cy="21" r="16" fill="#bbf7d0" />
              <path
                d="M14 25 A10 10 0 1 1 32 16"
                fill="none"
                stroke="#16a34a"
                strokeWidth="4.2"
                strokeLinecap="round"
              />
              <path d="M35 12 L34 22 L25 18 Z" fill="#16a34a" />
              <circle
                cx="24"
                cy="21"
                r="4.5"
                fill="#facc15"
                stroke="#ca8a04"
                strokeWidth="1.2"
              />
            </svg>
          </div>
          <span className="rounded-full bg-[#16a34a] px-1.5 py-[1px] text-[7px] font-black tracking-wide text-white shadow-xs sm:px-2 sm:py-0.5 sm:text-[9px] md:text-[10px]">
            START
          </span>
        </div>
      );

    case "HARBOR":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] p-0.5">
          <svg
            viewBox="0 0 48 44"
            className="h-5 w-5 sm:h-6 sm:w-6 md:h-7 md:w-7"
          >
            {/* Mast */}
            <rect x="23" y="5" width="2.4" height="24" rx="1" fill="#64748b" />
            {/* Main curved sail */}
            <path d="M23 7 Q10 16 11 26 L23 26 Z" fill="#0ea5e9" />
            {/* Front jib sail */}
            <path d="M25.5 10 Q36 18 35 26 L25.5 26 Z" fill="#7dd3fc" />
            {/* Flag */}
            <path d="M25.4 5 L32 7.5 L25.4 10 Z" fill="#f97316" />
            {/* Hull */}
            <path d="M8 28 L40 28 L35 35 L13 35 Z" fill="#ea580c" />
            <path
              d="M11 31 L37 31"
              stroke="#fed7aa"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Ocean wave */}
            <path
              d="M5 38 Q11 35 17 38 T29 38 T43 38"
              fill="none"
              stroke="#38bdf8"
              strokeWidth="2.8"
              strokeLinecap="round"
            />
          </svg>
          <span className="max-w-full truncate rounded-full bg-[#334155] px-1.5 py-[0.5px] text-[6px] font-black tracking-tight text-white sm:text-[7.5px] md:text-[8.5px]">
            HARBOR
          </span>
        </div>
      );

    case "MYSTERY":
      return (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#fef3c7] to-[#fde68a] p-1 sm:p-1.5">
          <svg
            viewBox="0 0 48 48"
            className="h-7 w-7 drop-shadow-xs sm:h-10 sm:w-10 md:h-11 md:w-11"
          >
            {/* Back tilted card */}
            <rect
              x="12"
              y="7"
              width="25"
              height="33"
              rx="6"
              transform="rotate(-10 24 24)"
              fill="#f59e0b"
            />
            {/* Front card */}
            <rect
              x="12"
              y="7"
              width="25"
              height="33"
              rx="6"
              transform="rotate(6 24 24)"
              fill="#ffffff"
              stroke="#f59e0b"
              strokeWidth="2.2"
            />
            {/* Question mark */}
            <path
              d="M21 19 C21 15.5 28.5 15.5 28.5 19.5 C28.5 22 25 22.8 25 25.5"
              fill="none"
              stroke="#d97706"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="25" cy="30.5" r="2.1" fill="#d97706" />
            {/* Sparkles */}
            <circle cx="8" cy="11" r="2" fill="#f59e0b" />
            <circle cx="42" cy="36" r="1.8" fill="#ea580c" />
          </svg>
        </div>
      );

    case "RAILWAY":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] p-0.5">
          <svg
            viewBox="0 0 48 44"
            className="h-5 w-5 sm:h-6 sm:w-6 md:h-7 md:w-7"
          >
            {/* Tracks */}
            <path
              d="M10 40 L18 31 M38 40 L30 31"
              stroke="#64748b"
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            <path
              d="M13 37 H35 M16 34 H32"
              stroke="#94a3b8"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Train Body */}
            <rect x="11" y="7" width="26" height="24" rx="6" fill="#ef4444" />
            <rect x="14" y="5" width="20" height="4" rx="2" fill="#b91c1c" />
            {/* Panoramic Window */}
            <rect x="15" y="11" width="18" height="9" rx="2.5" fill="#bae6fd" />
            <path d="M17 13 L21 13 L18 18 Z" fill="#ffffff" opacity="0.65" />
            {/* Headlights */}
            <circle cx="17" cy="25.5" r="2.6" fill="#fef08a" />
            <circle cx="31" cy="25.5" r="2.6" fill="#fef08a" />
            <rect
              x="21.5"
              y="24.5"
              width="5"
              height="2"
              rx="1"
              fill="#fca5a5"
            />
          </svg>
          <span className="max-w-full truncate rounded-full bg-[#334155] px-1.5 py-[0.5px] text-[6px] font-black tracking-tight text-white sm:text-[7.5px] md:text-[8.5px]">
            RAILWAY
          </span>
        </div>
      );

    case "JAIL":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] p-0.5 sm:p-1">
          <svg
            viewBox="0 0 48 38"
            className="h-5 w-6 sm:h-7 sm:w-8 md:h-8 md:w-10"
          >
            {/* Cell window backing */}
            <rect
              x="7"
              y="4"
              width="34"
              height="28"
              rx="6"
              fill="#cbd5e1"
              stroke="#475569"
              strokeWidth="2.5"
            />
            <rect x="10" y="7" width="28" height="22" rx="3" fill="#93c5fd" />
            {/* Cute padlock silhouette inside */}
            <rect x="19" y="17" width="10" height="9" rx="2" fill="#f59e0b" />
            <path
              d="M21 17 V14 A3 3 0 0 1 27 14 V17"
              fill="none"
              stroke="#b45309"
              strokeWidth="2.2"
            />
            {/* Iron Bars */}
            <path
              d="M15 5 V31 M21 5 V31 M27 5 V31 M33 5 V31"
              stroke="#334155"
              strokeWidth="2.4"
            />
            <path
              d="M8 18 H40"
              stroke="#475569"
              strokeWidth="1.6"
              opacity="0.55"
            />
          </svg>
          <span className="rounded-full bg-slate-600 px-1.5 py-[1px] text-[7px] font-black tracking-wide text-white shadow-xs sm:px-2 sm:py-0.5 sm:text-[9px] md:text-[10px]">
            JAIL
          </span>
        </div>
      );

    case "ELECTRICITY":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] p-0.5">
          <svg
            viewBox="0 0 48 44"
            className="h-5 w-5 sm:h-6 sm:w-6 md:h-7 md:w-7"
          >
            {/* Sunburst rays */}
            <path
              d="M24 3 V7 M9 10 L12 13 M39 10 L36 13 M5 21 H9 M39 21 H43"
              stroke="#f59e0b"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            {/* Glowing bulb glass */}
            <path
              d="M14 20 A10 10 0 1 1 34 20 C34 25 30 27 29 31 H19 C18 27 14 25 14 20 Z"
              fill="#fde047"
              stroke="#eab308"
              strokeWidth="1.8"
            />
            {/* Lightning bolt inside */}
            <path
              d="M25 13 L20 21 H24.5 L22.5 27 L28.5 19 H24 Z"
              fill="#ea580c"
            />
            {/* Metallic screw base */}
            <rect
              x="19"
              y="31"
              width="10"
              height="3.5"
              rx="1.5"
              fill="#94a3b8"
            />
            <rect
              x="20.5"
              y="35.5"
              width="7"
              height="3.5"
              rx="1.7"
              fill="#64748b"
            />
          </svg>
          <span className="max-w-full truncate rounded-full bg-[#334155] px-1.5 py-[0.5px] text-[6px] font-black tracking-tight text-white sm:text-[7.5px] md:text-[8.5px]">
            POWER
          </span>
        </div>
      );

    case "AUCTION":
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#fff7ed] to-[#ffedd5] p-0.5 sm:p-1">
          <svg
            viewBox="0 0 48 38"
            className="h-5 w-6 sm:h-7 sm:w-8 md:h-8 md:w-10"
          >
            {/* Sound block */}
            <rect x="7" y="29" width="22" height="5" rx="2.5" fill="#78350f" />
            <rect
              x="10"
              y="26"
              width="16"
              height="3.5"
              rx="1.5"
              fill="#b45309"
            />
            {/* Gavel handle */}
            <line
              x1="23"
              y1="15"
              x2="40"
              y2="30"
              stroke="#d97706"
              strokeWidth="4.2"
              strokeLinecap="round"
            />
            {/* Gavel head */}
            <g transform="rotate(-38 22 14)">
              <rect x="13" y="9" width="18" height="10" rx="3" fill="#92400e" />
              <rect
                x="12"
                y="8"
                width="3.5"
                height="12"
                rx="1.5"
                fill="#fbbf24"
              />
              <rect
                x="28.5"
                y="8"
                width="3.5"
                height="12"
                rx="1.5"
                fill="#fbbf24"
              />
            </g>
            {/* Impact sparkles */}
            <path
              d="M9 20 L12 22 M7 24 H10"
              stroke="#f59e0b"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
          <span className="rounded-full bg-[#d97706] px-1.5 py-[1px] text-[6.8px] font-black tracking-wide text-white shadow-xs sm:px-2 sm:py-0.5 sm:text-[8.5px] md:text-[9.5px]">
            AUCTION
          </span>
        </div>
      );

    case "AIRPORT":
    default:
      return (
        <div className="flex h-full w-full flex-col items-center justify-between bg-gradient-to-b from-[#f1f5f9] to-[#e2e8f0] p-0.5">
          <svg
            viewBox="0 0 64 52"
            className="h-5 w-6 sm:h-6 sm:w-7 md:h-7 md:w-8"
          >
            {/* Sky circle backdrop */}
            <circle cx="32" cy="25" r="22" fill="#bae6fd" />
            <circle cx="32" cy="25" r="19" fill="#e0f2fe" />
            {/* Contrail arcs */}
            <path
              d="M9 36 Q15 33 21 30"
              stroke="#ffffff"
              strokeWidth="2.4"
              strokeLinecap="round"
              opacity="0.9"
            />
            <path
              d="M14 40 Q19 37 25 34"
              stroke="#7dd3fc"
              strokeWidth="1.6"
              strokeLinecap="round"
              opacity="0.8"
            />
            {/* Layered fluffy clouds */}
            <g fill="#ffffff">
              <circle cx="17" cy="39" r="5" />
              <circle cx="23" cy="38" r="6" />
              <circle cx="29" cy="40" r="4.5" />
              <circle cx="46" cy="14" r="4" />
              <circle cx="51" cy="15" r="3.5" />
            </g>
            {/* Commercial Jetliner climbing up-right */}
            <g transform="rotate(-24 34 24)">
              {/* Far wing */}
              <path
                d="M27 22 L19 10 C18.5 9 20 8.5 21.5 9.2 L34 21 Z"
                fill="#0284c7"
              />
              {/* Tail fin with stripe */}
              <path
                d="M15 22 L10 13 C9.8 12.2 11.2 11.8 12.5 12.6 L21 21 Z"
                fill="#0369a1"
              />
              <path
                d="M13.5 14 L18.5 19.5"
                stroke="#f97316"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              {/* Horizontal stabilizer */}
              <path
                d="M14 25 L9 28 C8.5 28.5 9.2 29.8 10.5 29.5 L18 26.5 Z"
                fill="#64748b"
              />
              {/* Sculpted white fuselage */}
              <path
                d="M11 23 C11 20.5 15 19.5 22 19.5 L44 19.5 C49.5 19.5 54 21.5 54 23.5 C54 25.5 49.5 27.5 44 27.5 L20 27.5 C14.5 27.5 11 25.5 11 23 Z"
                fill="#ffffff"
                stroke="#334155"
                strokeWidth="1.2"
              />
              {/* Underbelly shading */}
              <path
                d="M15 25 L49 25 C47.5 26.6 45 27.2 43 27.2 L20 27.2 C17.8 27.2 16 26.2 15 25 Z"
                fill="#cbd5e1"
              />
              {/* Airline stripe */}
              <path
                d="M14 23.5 L47 23.5"
                stroke="#0ea5e9"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              {/* Cockpit windshield */}
              <path
                d="M46.5 20.6 C49 20.8 51 21.7 51.8 22.8 L46.5 22.8 Z"
                fill="#0f172a"
              />
              {/* Cabin windows */}
              <g fill="#0284c7">
                <circle cx="24" cy="22" r="0.9" />
                <circle cx="27.5" cy="22" r="0.9" />
                <circle cx="31" cy="22" r="0.9" />
                <circle cx="34.5" cy="22" r="0.9" />
                <circle cx="38" cy="22" r="0.9" />
                <circle cx="41.5" cy="22" r="0.9" />
              </g>
              {/* Near swept wing */}
              <path
                d="M36 25 L24 38 C23.2 38.8 21.2 38.4 21.5 37 L29 25 Z"
                fill="#38bdf8"
                stroke="#0369a1"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              {/* Jet engine pod */}
              <rect
                x="28"
                y="27"
                width="6.5"
                height="3.2"
                rx="1.6"
                fill="#475569"
              />
              <circle cx="34.2" cy="28.6" r="1.2" fill="#94a3b8" />
            </g>
          </svg>
          <span className="max-w-full truncate rounded-full bg-[#334155] px-1.5 py-[0.5px] text-[6px] font-black tracking-tight text-white sm:text-[7.5px] md:text-[8.5px]">
            AIRPORT
          </span>
          <span className="sr-only">{tileIndex}</span>
        </div>
      );
  }
};
