/** Painted back wall, shared by the WebGL lane and the canvas renderer. */
export function cometMural(): HTMLCanvasElement {
  const wall = document.createElement("canvas");
  wall.width = 1600;
  wall.height = 520;
  const g = wall.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 520);
  sky.addColorStop(0, "#162238");
  sky.addColorStop(0.65, "#226269");
  sky.addColorStop(1, "#9aab85");
  g.fillStyle = sky;
  g.fillRect(0, 0, 1600, 520);
  // Printed halftone sky and four-point highlights.
  for (let y = 8; y < 345; y += 9)
    for (let x = (y % 2) * 4; x < 1600; x += 9) {
      g.fillStyle = "rgba(7,25,39,.22)";
      g.fillRect(x, y, 2, 2);
    }
  for (let i = 1; i <= 44; i++) {
    const x = (i * 373) % 1600,
      y = 30 + ((i * 79) % 305),
      r = i % 5 === 0 ? 9 : 3;
    g.fillStyle = i % 4 ? "#a7ccc2" : "#ffd7a0";
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r * 0.22, y - r * 0.2);
    g.lineTo(x + r, y);
    g.lineTo(x + r * 0.2, y + r * 0.2);
    g.lineTo(x, y + r);
    g.lineTo(x - r * 0.2, y + r * 0.2);
    g.lineTo(x - r, y);
    g.lineTo(x - r * 0.2, y - r * 0.2);
    g.fill();
  }
  // Airbrushed sunset planet and its diagonal ring.
  const cx = 1210,
    cy = 179,
    r = 110;
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, 2 * Math.PI);
  g.clip();
  const sun = g.createLinearGradient(0, cy - r, 0, cy + r);
  sun.addColorStop(0, "#ffe4a0");
  sun.addColorStop(0.5, "#ffa067");
  sun.addColorStop(1, "#dd5871");
  g.fillStyle = sun;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.fillStyle = "#405762";
  for (let i = 0; i < 9; i++)
    g.fillRect(cx - r, cy + i * 12, r * 2, 1 + i * 0.7);
  g.restore();
  g.strokeStyle = "#ffcba2";
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(cx, cy + 10, 200, 21, -0.32, 0, Math.PI);
  g.stroke();
  // Sweeping cream, tangerine and coral enamel stripes.
  ["#f8d592", "#ef915c", "#cd5a5c"].forEach((color, i) => {
    g.strokeStyle = color;
    g.lineWidth = 18;
    g.beginPath();
    g.moveTo(-30, 190 + i * 20);
    g.bezierCurveTo(230, 190 + i * 20, 230, 350 + i * 20, 510, 350 + i * 20);
    g.lineTo(975, 350 + i * 20);
    g.stroke();
  });
  for (let layer = 0; layer < 2; layer++) {
    g.fillStyle = layer ? "#203641" : "#447075";
    g.beginPath();
    g.moveTo(0, 520);
    for (let i = 0; i <= 18; i++)
      g.lineTo(i * 95, 408 + layer * 43 - ((i * 47 + layer * 71) % 64));
    g.lineTo(1700, 520);
    g.fill();
  }
  g.save();
  g.translate(745, 185);
  g.rotate(-0.075);
  g.textAlign = "center";
  g.font = "italic 900 92px Georgia, serif";
  g.lineWidth = 11;
  g.strokeStyle = "#292837";
  g.strokeText("Comet Lanes", 0, 0);
  g.fillStyle = "#ffdfa0";
  g.fillText("Comet Lanes", 0, 0);
  g.restore();
  return wall;
}
