import { useEffect, useRef, useState } from "react";
import { FlatArena } from "./flat-arena";
import * as THREE from "three";
import {
  bowlingBallX,
  bowlingTravelSeconds,
  type BowlingState,
} from "@kridora/shared";

import { cometMural } from "./mural";
import meshes from "./assets/meshes.json";
import atlasUrl from "./assets/bowling-atlas.png";

const PIN_POSITIONS: [number, number][] = [
  [0, -10.25],
  [-0.2, -10.68],
  [0.2, -10.68],
  [-0.4, -11.11],
  [0, -11.11],
  [0.4, -11.11],
  [-0.6, -11.54],
  [-0.2, -11.54],
  [0.2, -11.54],
  [0.6, -11.54],
];

function woodTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 1024;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#dba95d";
  context.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 170; i++) {
    const x = (i * 79 + 37) % 256;
    context.fillStyle = i % 3 === 0 ? "#f4cf84" : "#be8846";
    context.globalAlpha = 0.08 + (i % 5) * 0.012;
    context.fillRect(x, 0, 1 + (i % 4), 1024);
  }
  context.globalAlpha = 1;
  for (let board = 0; board < 16; board++) {
    const offset = (board * 97) % 240;
    context.fillStyle = "rgba(85,48,18,.15)";
    context.fillRect(board * 16, 0, 1, 1024);
    for (let z = offset; z < 1024; z += 240) {
      context.fillStyle = "rgba(93, 55, 24, .21)";
      context.fillRect(board * 16, z, 16, 1);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function box(
  scene: THREE.Group,
  width: number,
  height: number,
  length: number,
  color: number,
  x: number,
  y: number,
  z: number,
  material?: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, length),
    material ??
      new THREE.MeshStandardMaterial({
        color,
        roughness: 0.8,
        flatShading: true,
      }),
  );
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  if (height > 0.06) {
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(mesh.geometry, 35),
      new THREE.LineBasicMaterial({ color: 0x292434 }),
    );
    mesh.add(edges);
  }
  scene.add(mesh);
  return mesh;
}

function modelGeometry(model: typeof meshes.ball): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(model.indices);
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(model.positions, 3),
  );
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(model.uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}

export function BowlingArena({
  state,
  aim,
  curve,
  canAim,
}: {
  state: BowlingState;
  aim: number;
  curve: number;
  canAim: boolean;
}) {
  const mount = useRef<HTMLDivElement>(null);
  const [flat, setFlat] = useState(false);
  const redraw = useRef<(() => void) | null>(null);
  const live = useRef({ state, aim, curve, canAim });
  useEffect(() => {
    live.current = { state, aim, curve, canAim };
    redraw.current?.();
  }, [state, aim, curve, canAim]);

  useEffect(() => {
    const root = mount.current;
    if (!root) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      queueMicrotask(() => setFlat(true));
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.domElement.setAttribute(
      "aria-label",
      "Three-dimensional bowling lane with ball and ten pins",
    );
    renderer.domElement.setAttribute("role", "img");
    root.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x294956);
    scene.fog = new THREE.Fog(0x294956, 26, 61);
    const camera = new THREE.PerspectiveCamera(44, 1, 0.1, 80);
    camera.position.set(0, 5.3, 12.6);
    camera.lookAt(0, 0.1, -5.2);
    scene.add(new THREE.HemisphereLight(0xffeed6, 0x6a667a, 1.6));
    const sun = new THREE.DirectionalLight(0xffefd8, 2.1);
    sun.position.set(-3, 9, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.left = -8;
    sun.shadow.camera.right = 8;
    sun.shadow.camera.top = 12;
    sun.shadow.camera.bottom = -15;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    const stage = new THREE.Group();
    scene.add(stage);
    box(stage, 24, 0.16, 39, 0x466a69, 0, -0.26, -4);
    box(stage, 4.2, 0.15, 22, 0x181e2a, 0, -0.14, -4.6);
    const mural = new THREE.CanvasTexture(cometMural());
    mural.colorSpace = THREE.SRGBColorSpace;
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(44, 14),
      new THREE.MeshBasicMaterial({ map: mural, toneMapped: false }),
    );
    wall.position.set(0, 5.6, -20);
    stage.add(wall);
    const wood = woodTexture();
    box(
      stage,
      3.2,
      0.08,
      20.8,
      0xffffff,
      0,
      0,
      -4.35,
      new THREE.MeshStandardMaterial({
        map: wood,
        roughness: 0.51,
        metalness: 0.02,
      }),
    );
    box(
      stage,
      5.4,
      0.08,
      4,
      0xffffff,
      0,
      0,
      8.05,
      new THREE.MeshStandardMaterial({ map: wood, roughness: 0.65 }),
    );
    for (const side of [-1, 1]) {
      box(stage, 0.4, 0.045, 20.8, 0x111b27, side * 1.83, -0.04, -4.35);
      box(stage, 0.07, 0.12, 20.8, 0xeec375, side * 1.62, 0.07, -4.35);
      box(stage, 0.12, 0.28, 20.8, 0x5f6873, side * 2.1, 0.04, -4.35);
      box(stage, 0.5, 0.7, 21, 0x3c4650, side * 2.47, -0.06, -4.35);
    }
    box(stage, 5.5, 0.2, 2.9, 0x171c25, 0, -0.03, -12.8);
    box(stage, 5.5, 2.4, 0.3, 0x282b34, 0, 1.2, -14.25);
    box(stage, 5.5, 0.45, 1.55, 0x49444a, 0, 2.5, -13.65);
    box(stage, 4.8, 0.08, 0.4, 0xf0b45c, 0, 2.27, -13.5);
    for (const x of [-2.4, 2.4])
      box(stage, 0.25, 1.3, 2.4, 0x171c25, x, 0.65, -12.7);
    for (let i = 0; i < 7; i++) {
      box(stage, 0.035, 0.008, 0.045, 0x633a19, (i - 3) * 0.33, 0.047, -7.8);
    }
    box(stage, 3.2, 0.012, 0.035, 0x563a24, 0, 0.049, 4.5);
    const atlas = new THREE.TextureLoader().load(atlasUrl, () =>
      redraw.current?.(),
    );
    atlas.colorSpace = THREE.SRGBColorSpace;
    atlas.minFilter = THREE.NearestFilter;
    atlas.generateMipmaps = false;
    atlas.magFilter = THREE.NearestFilter;
    const pinGeometry = modelGeometry(meshes.pin);
    const pinMaterial = new THREE.MeshStandardMaterial({
      map: atlas,
      flatShading: true,
      roughness: 0.48,
    });
    const graphite = new THREE.MeshBasicMaterial({
      color: 0x241d2f,
      toneMapped: false,
    });
    function shell(model: typeof meshes.ball) {
      const g = new THREE.BufferGeometry();
      g.setIndex(model.outline.indices);
      g.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(model.outline.positions, 3),
      );
      return new THREE.Mesh(g, graphite);
    }
    const pinShell = shell(meshes.pin);
    const pins = PIN_POSITIONS.map(([x, z]) => {
      const pin = new THREE.Mesh(pinGeometry, pinMaterial);
      pin.add(pinShell.clone());
      pin.castShadow = true;
      pin.position.set(x, 0.06, z);
      stage.add(pin);
      return pin;
    });
    const ball = new THREE.Mesh(
      modelGeometry(meshes.ball),
      new THREE.MeshStandardMaterial({
        map: atlas,
        roughness: 0.29,
        metalness: 0.06,
        flatShading: true,
      }),
    );
    ball.add(shell(meshes.ball));
    ball.castShadow = true;
    stage.add(ball);
    const guidePositions = new Float32Array(48 * 3);
    const guideGeometry = new THREE.BufferGeometry();
    guideGeometry.setAttribute(
      "lineDistance",
      new THREE.Float32BufferAttribute(
        Array.from({ length: 48 }, (_, i) => (15.8 * i) / 47),
        1,
      ),
    );
    guideGeometry.setAttribute(
      "position",
      new THREE.BufferAttribute(guidePositions, 3),
    );
    const guide = new THREE.Line(
      guideGeometry,
      new THREE.LineDashedMaterial({
        color: 0xffdd86,
        dashSize: 0.2,
        gapSize: 0.18,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    );
    guide.frustumCulled = false;
    stage.add(guide);
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const resize = () => {
      const width = Math.max(root.clientWidth, 1);
      const height = Math.max(root.clientHeight, 1);
      camera.aspect = width / height;
      camera.fov = width < 560 ? 58 : 44;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
      redraw.current?.();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    resize();
    let frame = 0;
    let guideAim = NaN;
    let guideCurve = NaN;
    const animate = () => {
      const {
        state: current,
        aim: currentAim,
        curve: currentCurve,
        canAim: showGuide,
      } = live.current;
      const shot = current.lastThrow;
      const elapsed = shot ? (Date.now() - shot.startedAt) / 1000 : 10;
      const moving = shot && elapsed >= 0 && elapsed < 2.2;
      const travel = shot ? bowlingTravelSeconds(shot.power) : 1.28;
      const progress = moving ? Math.min(1, elapsed / travel) : 0;
      ball.visible = !moving || elapsed < travel;
      ball.position.set(
        moving
          ? bowlingBallX(shot.aim, shot.curve, progress)
          : currentAim * 0.65,
        0.44,
        moving ? 5.4 - progress * 15.8 : 5.4,
      );
      ball.rotation.x = moving ? progress * 23 : 0;
      guide.visible = showGuide && !moving && current.phase === "playing";
      if (
        guide.visible &&
        (guideAim !== currentAim || guideCurve !== currentCurve)
      ) {
        guideAim = currentAim;
        guideCurve = currentCurve;
        for (let i = 0; i < 48; i++) {
          const t = i / 47;
          guidePositions[i * 3] = bowlingBallX(currentAim, currentCurve, t);
          guidePositions[i * 3 + 1] = 0.065;
          guidePositions[i * 3 + 2] = 5.4 - t * 15.8;
        }
        guideGeometry.getAttribute("position").needsUpdate = true;
      }
      // Ease forward with the shot, then return before the next bowler can act.
      const follow =
        moving && !reducedMotion.matches
          ? Math.min(1, progress) *
            (1 - THREE.MathUtils.smoothstep(elapsed, 1.75, 2.2))
          : 0;
      camera.position.set(0, 2.9 - follow * 0.8, 10.6 - follow * 7.5);
      camera.lookAt(0, 0.1, -5.2 - follow * 5);
      pins.forEach((pin, id) => {
        const before = moving ? shot.standingBefore : current.standing;
        const impactAt = travel + id * 0.012;
        const hit = moving && shot.knocked.includes(id) && elapsed > impactAt;
        const fall = hit ? Math.min(1, (elapsed - impactAt) / 0.26) : 0;
        pin.visible = before.includes(id) && (!hit || elapsed < 2.05);
        pin.rotation.z = fall * 1.45 * (id % 2 ? -1 : 1);
        pin.position.set(
          PIN_POSITIONS[id]![0] + fall * (id % 2 ? -0.14 : 0.14),
          0.06,
          PIN_POSITIONS[id]![1] - fall * 0.28,
        );
      });
      renderer.render(scene, camera);
      frame = moving ? requestAnimationFrame(animate) : 0;
    };
    redraw.current = () => {
      if (!frame) frame = requestAnimationFrame(animate);
    };
    animate();
    return () => {
      redraw.current = null;
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((object) => {
        if (
          object instanceof THREE.Mesh ||
          object instanceof THREE.LineSegments
        ) {
          object.geometry.dispose();
          const materials = Array.isArray(object.material)
            ? object.material
            : [object.material];
          materials.forEach((material) => material.dispose());
        }
      });
      mural.dispose();
      wood.dispose();
      atlas.dispose();
      guideGeometry.dispose();
      guide.material.dispose();
      renderer.dispose();
      root.removeChild(renderer.domElement);
    };
  }, []);
  return flat ? (
    <FlatArena state={state} aim={aim} curve={curve} canAim={canAim} />
  ) : (
    <div ref={mount} className="h-full w-full" />
  );
}
