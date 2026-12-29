// Shared ink and a 36-unit grid keep the small illustrations legible together.
const art = {
  pen: (
    <g transform="rotate(41 18 18)">
      <path fill="#393151" d="M16 28h4l-1 7h-2z" />
      <path fill="#e7ebff" d="M12 20h12l-4 11h-4z" />
      <path fill="#ffcf42" d="M12 6q0-4 4-4h4q4 0 4 4v17H12Z" />
      <path stroke="#ef9323" d="M21.7 11v10" />
      <path stroke="#fff6bd" d="M15 12v7" />
      <path fill="#8776f4" d="M12 8V6q0-4 4-4h4q4 0 4 4v2Z" />
      <path d="M12 20h12M12 8H9v8" />
    </g>
  ),
  eraser: (
    <>
      <path d="M15 31h17" stroke="#aaa1c5" />
      <path
        fill="#ff9da8"
        d="M4 21 18 5q2-2 5 0l8 7q2 2 0 5L19 31h-7l-8-7q-1-1 0-3Z"
      />
      <path fill="#f66b88" stroke="none" d="m28 14 2 2-12 14h-5z" />
      <path fill="#8ae1fd" d="m11 13 7-8q2-2 5 0l8 7q2 2 0 5l-7 8Z" />
      <path stroke="#fff" d="m16 12 4-4" />
      <path d="m11 13 13 12" />
    </>
  ),
  fill: (
    <>
      <path fill="#b7bcff" d="M3 16 15 4l14 13-12 12q-2 2-5-1l-8-8q-2-2-1-4Z" />
      <path fill="#6e76d5" stroke="none" d="m10 24 12-12 5 5-12 12Z" />
      <path fill="#72efd6" d="M4 16h24l-9-9-6 3Z" />
      <path d="M3 16 15 4l14 13M13 13C8-4 1 2 6 12" />
      <path fill="#36d8b5" d="M29 20c0 0 5 6 5 9a5 5 0 0 1-10 0c0-3 5-9 5-9Z" />
      <path stroke="#fff" d="m27.5 29 .4 1M6 18l3 3" />
    </>
  ),
  line: (
    <>
      <path d="M7 28 29 8" strokeWidth="4" />
      <circle cx="7" cy="28" r="4" fill="#ffce47" />
      <circle cx="29" cy="8" r="4" fill="#ffce47" />
    </>
  ),
  box: (
    <>
      <rect x="4" y="7" width="28" height="22" rx="3" fill="#72d1fa" />
      <path d="M8 17v-6h8" stroke="#f0ffff" />
      <path d="M9 26h19" stroke="#489bdf" />
    </>
  ),
  triangle: (
    <>
      <path fill="#69e2b3" d="M18 4 33 30H3Z" />
      <path stroke="#effff7" d="m12 22 6-10" />
      <path stroke="#24b089" d="M10 27h16" />
    </>
  ),
  oval: (
    <>
      <ellipse
        cx="18"
        cy="18"
        rx="14"
        ry="11.5"
        transform="rotate(-14 18 18)"
        fill="#ff98bd"
      />
      <path stroke="#fff4f4" d="M9 17q2-5 8-6" />
      <path stroke="#e3629d" d="M20 26q6-2 8-6" />
    </>
  ),
  clear: (
    <g transform="rotate(6 18 18)">
      <path fill="#ff91a4" d="M7 11h22l-2 18q0 3-4 3H13q-4 0-4-3Z" />
      <path d="m14 16 1 11m7-11-1 11" />
      <g transform="rotate(-15 7 11)">
        <path fill="#ffe2eb" d="M14 8V4h8v4" />
        <rect x="5" y="7" width="26" height="5" rx="2.5" fill="#ff7287" />
      </g>
    </g>
  ),
};
export function ToolIcon({
  name,
}: {
  name: keyof typeof art | "undo" | "redo";
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 36 36"
      fill="none"
      stroke="#31274b"
      strokeWidth="2.2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {name === "undo" || name === "redo" ? (
        <path
          transform={
            name === "redo" ? "translate(36 0) scale(-1 1)" : undefined
          }
          fill="#a794ff"
          d="M15 4 3 15l12 11v-7c8-1 13 2 17 11 1-13-4-20-17-20Z"
        />
      ) : (
        art[name]
      )}
    </svg>
  );
}
