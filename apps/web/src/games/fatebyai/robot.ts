import {
  BackSide,
  CanvasTexture,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import type { Mood } from "./Pip";

// Pip's little screen is drawn separately from the shell so it can blink,
// wink and talk independently of the head and gavel rig.
function paintFace(c: CanvasRenderingContext2D, mood: Mood, t: number) {
  c.clearRect(0, 0, 512, 276);
  function oval(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    c.fill();
  }
  const line = (path: string, color: string, width: number) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.stroke(new Path2D(path));
  };
  c.fillStyle = "#510b33";
  c.beginPath();
  c.roundRect(4, 4, 504, 268, 132);
  c.fill();
  const yellow = "#fff263";
  const ivory = "#fffbee";
  const glance =
    mood === "thinking" ? Math.sin(t * 5) * 18 : Math.sin(t * 1.6) * 5;
  const blink = Math.min(1, Math.abs((t % 3.8) - 3.35) * 12);
  for (const i of [-1, 1]) {
    const x = 256 + i * 119 + glance;
    oval(256 + i * 167, 176, 39, 23, "#ff7987");
    if (mood === "oops") {
      line("M" + (x - 23) + " 85 l46 50 m0 -50 l-46 50", yellow, 18);
    } else if (
      mood === "happy" ||
      (i === 1 && mood === "waiting" && t % 6 < 1.6)
    ) {
      line(
        "M" +
          (x - 35) +
          " 122 q30 -46 70 -38 M" +
          (x - 35) +
          " 122 q35 -13 64 5",
        yellow,
        21,
      );
    } else {
      oval(
        x,
        mood === "thinking" ? 95 : 112,
        27,
        Math.max(6, 52 * blink),
        yellow,
      );
    }
  }
  if (mood === "talking" || mood === "oops") {
    const h = mood === "talking" ? 14 + 14 * (1 + Math.sin(t * 34)) : 20;
    oval(256, 173, 36, h, ivory);
    oval(256, 173 + h * 0.25, 25, h * 0.57, "#ff7586");
  } else if (mood === "thinking") {
    for (let i = -1; i <= 1; i++)
      oval(256 + i * 29, 183 + Math.sin(t * 7 + i) * 7, 8, 8, ivory);
  } else line("M208 163 q16 37 48 0 q28 37 48 0", ivory, 16);
}

export function mountPip(
  canvas: HTMLCanvasElement,
  expression: () => Mood,
  still: boolean,
) {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) throw new Error("WebGL unavailable");
  const renderer = new WebGLRenderer({
    canvas,
    context: gl,
    alpha: true,
    antialias: true,
  });
  const scene = new Scene();
  const camera = new OrthographicCamera(-2.95, 2.95, 2.95, -2.95, 0.1, 25);
  camera.position.z = 11;
  const flat = (color: number) => new MeshBasicMaterial({ color });
  const ink = flat(0x510b33);
  const outline = flat(0x510b33);
  outline.side = BackSide;
  const cream = flat(0xfff3df),
    peach = flat(0xffcd99),
    rose = flat(0xff6470);
  const gold = flat(0xffca08),
    amber = flat(0xf28b0b),
    red = flat(0xff274b),
    white = flat(0xffffff);
  const cat = new Group();
  scene.add(cat);
  const head = new Group();
  const arm = new Group();
  cat.add(head, arm);
  const sphere = new SphereGeometry(1, 36, 24);
  function mesh(
    parent: Object3D,
    geo: BufferGeometry,
    material: Material,
    x: number,
    y: number,
    z: number,
  ) {
    const m = new Mesh(geo, material);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  // Inverted shells keep strokes round as Pip turns.
  function bead(
    parent: Object3D,
    mat: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    stroke = 0.071,
  ) {
    const m = mesh(parent, sphere, mat, x, y, z);
    m.scale.set(w, h, d);
    if (stroke)
      mesh(m, sphere, outline, 0, 0, 0).scale.set(
        1 + stroke / w,
        1 + stroke / h,
        1 + stroke / d,
      );
    return m;
  }
  function relief(
    parent: Group,
    shape: Shape,
    mat: Material,
    x: number,
    y: number,
    z: number,
    depth: number,
    bevel: number,
  ) {
    const geo = new ExtrudeGeometry(shape, {
      depth,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 5,
      curveSegments: 22,
    });
    return mesh(parent, geo, mat, x, y, z);
  }
  // Wide curved cheeks, pitched ears and a shallow chin on one solid extrusion.
  const shape = new Shape();
  shape.moveTo(-1.36, 0.43);
  shape.bezierCurveTo(-1.38, 1.12, -1.23, 1.58, -1.08, 1.59);
  shape.bezierCurveTo(-0.86, 1.59, -0.48, 1.26, -0.34, 1.07);
  shape.quadraticCurveTo(0, 1.12, 0.34, 1.07);
  shape.bezierCurveTo(0.48, 1.26, 0.86, 1.59, 1.08, 1.59);
  shape.bezierCurveTo(1.23, 1.58, 1.38, 1.12, 1.36, 0.43);
  shape.bezierCurveTo(2.02, -0.91, 1.04, -1.12, 0, -1.12);
  shape.bezierCurveTo(-1.04, -1.12, -2.02, -0.91, -1.36, 0.43);
  relief(head, shape, ink, 0, 0, -0.37, 0.66, 0.18);
  relief(head, shape, peach, 0, 0, 0.29, 0.12, 0.096);
  relief(head, shape, cream, 0, 0.065, 0.43, 0.06, 0.078);
  const ear = new Shape();
  ear.moveTo(0.61, 1.02);
  ear.quadraticCurveTo(0.85, 1.36, 1.06, 1.39);
  ear.quadraticCurveTo(1.17, 1.32, 1.19, 0.68);
  ear.quadraticCurveTo(0.93, 0.91, 0.61, 1.02);
  for (const dir of [-1, 1])
    relief(head, ear, rose, 0, 0, 0.57, 0.01, 0.007).scale.x = dir;
  bead(head, white, -1.19, 0.49, 0.562, 0.203, 0.059, 0.026, 0).rotation.z =
    0.84;
  const diamond = new Shape();
  diamond.moveTo(0, 0.29);
  diamond.quadraticCurveTo(0.071, 0.077, 0.31, 0);
  diamond.quadraticCurveTo(0.071, -0.073, 0, -0.28);
  diamond.quadraticCurveTo(-0.071, -0.073, -0.31, 0);
  diamond.quadraticCurveTo(-0.071, 0.077, 0, 0.29);
  relief(head, diamond, ink, 0, 0.78, 0.567, 0.03, 0.048);
  const badge = relief(head, diamond, gold, 0, 0.78, 0.65, 0.01, 0.005);
  badge.scale.setScalar(0.92);
  bead(head, white, -0.08, 0.85, 0.679, 0.026, 0.076, 0.01, 0).rotation.z =
    -0.78;
  const screen = document.createElement("canvas");
  screen.width = 512;
  screen.height = 276;
  const brush = screen.getContext("2d")!;
  const face = new CanvasTexture(screen);
  face.colorSpace = SRGBColorSpace;
  face.generateMipmaps = false;
  const display = new MeshBasicMaterial({
    map: face,
    transparent: true,
    alphaTest: 0.1,
  });
  mesh(head, new PlaneGeometry(2.65, 1.43), display, 0, -0.18, 0.6);

  bead(cat, cream, -0.23, -1.21, -0.65, 1.01, 0.82, 0.7);
  bead(cat, red, -0.23, -0.924, 0.025, 0.855, 0.254, 0.35);
  const bell = bead(cat, gold, -0.23, -1.18, 0.471, 0.325, 0.32, 0.278, 0.056);
  bead(bell, ink, 0, -0.19, 1, 0.21, 0.21, 0.05, 0);
  bead(bell, ink, 0, -0.62, 0.91, 0.082, 0.43, 0.05, 0);
  bead(bell, white, -0.42, 0.47, 0.81, 0.25, 0.11, 0.05, 0).rotation.z = 0.72;
  bead(cat, cream, -1.13, -1.493, 0.26, 0.383, 0.336, 0.3);
  arm.position.set(0.49, -1.234, 0.08);
  bead(arm, cream, 0.41, 0.381, 0, 0.28, 0.677, 0.25).rotation.z = -0.84;
  const hammer = new Group();
  hammer.position.set(0.848, 0.716, 0.83);
  arm.add(hammer);
  function barrel(
    y: number,
    r: number,
    width: number,
    mat: Material,
    angle: number,
    x = 0,
  ) {
    const geo = new CylinderGeometry(r, r, width, 36);
    const m = mesh(hammer, geo, mat, x, y, 0);
    m.rotation.z = angle;
    mesh(m, geo, outline, 0, 0, 0).scale.set(
      1 + 0.063 / r,
      1 + 0.117 / width,
      1 + 0.063 / r,
    );
  }
  barrel(0.39, 0.14, 1.57, gold, 0);
  barrel(1.18, 0.359, 0.926, gold, Math.PI / 2);
  for (const x of [-0.36, 0.36])
    barrel(1.18, 0.375, 0.055, ink, Math.PI / 2, x);
  for (const i of [-1, 1])
    barrel(1.18, 0.425, 0.167, gold, Math.PI / 2, 0.476 * i);
  bead(hammer, amber, 0.566, 1.18, 0, 0.016, 0.343, 0.343, 0);
  bead(hammer, white, -0.141, 1.396, 0.295, 0.195, 0.053, 0.044, 0);
  bead(arm, cream, 0.84, 0.698, 1.013, 0.319, 0.345, 0.301, 0.078);

  let last = -1,
    previous: Mood = "waiting",
    strike = 0;
  const resize = new ResizeObserver(() => {
    const size = Math.min(
      940,
      Math.max(
        1,
        Math.round(canvas.clientWidth * Math.max(1.7, devicePixelRatio)),
      ),
    );
    renderer.setSize(size, size, false);
    last = -1;
  });
  resize.observe(canvas);
  renderer.setAnimationLoop((ms) => {
    const mood = expression();
    if (
      document.hidden ||
      (last >= 0 && mood === previous && (still || ms - last < 1000 / 48))
    )
      return;
    if (previous !== mood && (mood === "happy" || mood === "oops")) strike = ms;
    previous = mood;
    last = ms;
    const t = still ? 0 : ms * 0.001;
    const think = mood === "thinking";
    const hit = still || !strike ? 0 : Math.min((ms - strike) / 620, 1);
    const tap = Math.sin(hit * Math.PI) ** 4;
    const nod = mood === "talking" ? Math.sin(t * 33) * 0.027 : 0;
    cat.position.y = 0.115 + 0.052 * Math.sin(t * 2.5);
    head.position.set(-0.296, 0.302 + 0.052 * Math.cos(t * 2.5) + nod, 0.1);
    head.rotation.set(
      0.025 + nod - 0.102 * tap,
      0.074 + 0.044 * Math.cos(t * 1.7),
      0.099 + Math.sin(t * 2) * 0.042 + (think ? 0.16 : 0) - tap * 0.12,
    );
    arm.rotation.z =
      0.08 * Math.sin(t * 2.5) + (think ? 0.15 : 0) - 0.375 * tap;
    hammer.rotation.set(
      0.05,
      -0.37 + 0.16 * Math.sin(t * 2),
      -0.29 + 0.074 * Math.cos(t * 2.6) - 0.31 * tap,
    );
    paintFace(brush, mood, t);
    face.needsUpdate = true;
    renderer.render(scene, camera);
  });
  return () => {
    resize.disconnect();
    renderer.setAnimationLoop(null);
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    scene.traverse((child) => {
      if (child instanceof Mesh) {
        geometries.add(child.geometry);
        materials.add(child.material);
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    face.dispose();
    renderer.dispose();
  };
}
