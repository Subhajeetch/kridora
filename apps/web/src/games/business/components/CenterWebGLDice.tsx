import { DIE_IMPACTS_MS, DIE_SETTLE_MS, DIE_ANIMATION_MS } from "../roll";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export interface CenterDiceRollTrigger {
  rollId: string;
  value: number; // 1..6
  fromSide: "left" | "right";
  rollerName: string;
}

interface CenterWebGLDiceProps {
  trigger: CenterDiceRollTrigger | null;
}

function createDiceFaceCanvas(value: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const grad = ctx.createRadialGradient(118, 114, 16, 128, 128, 170);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.75, "#f8fafc");
  grad.addColorStop(1, "#e2e8f0");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.strokeRect(4, 4, 248, 248);

  const isAccent = value === 1 || value === 6;
  const pipColor = isAccent ? "#ef4444" : "#1e293b";
  const pipHighlight = isAccent ? "#fca5a5" : "#64748b";
  const pipRadius = value === 1 ? 35 : 22;

  const drawPip = (x: number, y: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y + 2, pipRadius, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(x, y, pipRadius, 0, Math.PI * 2);
    ctx.fillStyle = pipColor;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(
      x - pipRadius * 0.3,
      y - pipRadius * 0.3,
      pipRadius * 0.32,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = pipHighlight;
    ctx.fill();
    ctx.restore();
  };

  const c = 128;
  const lo = 66;
  const hi = 190;

  switch (value) {
    case 1:
      drawPip(c, c);
      break;
    case 2:
      drawPip(lo, lo);
      drawPip(hi, hi);
      break;
    case 3:
      drawPip(lo, lo);
      drawPip(c, c);
      drawPip(hi, hi);
      break;
    case 4:
      drawPip(lo, lo);
      drawPip(hi, lo);
      drawPip(lo, hi);
      drawPip(hi, hi);
      break;
    case 5:
      drawPip(lo, lo);
      drawPip(hi, lo);
      drawPip(c, c);
      drawPip(lo, hi);
      drawPip(hi, hi);
      break;
    case 6:
      drawPip(lo, lo);
      drawPip(hi, lo);
      drawPip(lo, c);
      drawPip(hi, c);
      drawPip(lo, hi);
      drawPip(hi, hi);
      break;
  }

  return canvas;
}

function getTargetQuaternion(value: number): THREE.Quaternion {
  // Material order is +X, -X, +Y, -Y, +Z, -Z. Align the selected
  // face normal exactly with the camera and leave the pips upright.
  const quarter = Math.PI / 2;
  const turns = [
    [1, 0],
    [0, 0],
    [0, 1],
    [0, -1],
    [0, 2],
    [-1, 0],
  ];
  const [x, y] = turns[value - 1]!;
  return new THREE.Quaternion().setFromEuler(
    new THREE.Euler(x! * quarter, y! * quarter, 0),
  );
}

export function CenterWebGLDice({ trigger }: CenterWebGLDiceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const engineRef = useRef<{
    startAnim: (t: CenterDiceRollTrigger) => void;
    stopAnim: () => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }
    container.dataset.webgl = "true";
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 50);
    camera.position.set(0, 0, 6.8);
    camera.lookAt(0, 0, 0);

    let rafId: number | null = null;

    const resize = () => {
      const w = Math.max(120, container.clientWidth);
      const h = Math.max(120, container.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (rafId === null) {
        renderer.clear();
      }
    };
    resize();

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    scene.add(new THREE.AmbientLight(0xffffff, 1.8));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.55);
    keyLight.position.set(4, 8, 6);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
    rimLight.position.set(-5, 2, 4);
    scene.add(rimLight);

    const faceValues = [4, 3, 1, 6, 2, 5];
    const materials = faceValues.map((val) => {
      const tex = new THREE.CanvasTexture(createDiceFaceCanvas(val));
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.colorSpace = THREE.SRGBColorSpace;
      return new THREE.MeshStandardMaterial({
        map: tex,
        roughness: 0.2,
        metalness: 0.03,
      });
    });

    const geometry = new RoundedBoxGeometry(1.12, 1.12, 1.12, 5, 0.16);
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.visible = false;
    scene.add(mesh);

    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = 128;
    shadowCanvas.height = 128;
    const sCtx = shadowCanvas.getContext("2d");
    if (sCtx) {
      const sg = sCtx.createRadialGradient(64, 64, 6, 64, 64, 56);
      sg.addColorStop(0, "rgba(15, 23, 42, 0.34)");
      sg.addColorStop(0.55, "rgba(15, 23, 42, 0.12)");
      sg.addColorStop(1, "rgba(15, 23, 42, 0)");
      sCtx.fillStyle = sg;
      sCtx.fillRect(0, 0, 128, 128);
    }
    const shadowTex = new THREE.CanvasTexture(shadowCanvas);
    const shadowGeo = new THREE.PlaneGeometry(1.35, 1.35);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
    shadowMesh.rotation.x = -1.22;
    shadowMesh.position.y = -0.52;
    shadowMesh.visible = false;
    scene.add(shadowMesh);

    const stopAnim = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      mesh.visible = false;
      shadowMesh.visible = false;
      renderer.clear();
    };

    const startAnim = (t: CenterDiceRollTrigger) => {
      stopAnim();

      const sign = t.fromSide === "left" ? -1 : 1;
      const target = getTargetQuaternion(t.value);
      const spinAxis = new THREE.Vector3(0.76, -sign, 0.42 * sign).normalize();
      const startTime = performance.now();
      mesh.visible = true;
      shadowMesh.visible = true;

      const tick = (now: number) => {
        const elapsed = Math.max(0, now - startTime);
        if (elapsed >= DIE_ANIMATION_MS) {
          stopAnim();
          return;
        }
        const remaining = Math.max(0, 1 - elapsed / DIE_SETTLE_MS);
        const impact = DIE_IMPACTS_MS.findIndex((ms) => ms > elapsed);
        let height = 0;
        if (impact > 0) {
          const start = DIE_IMPACTS_MS[impact - 1]!;
          const end = DIE_IMPACTS_MS[impact]!;
          height = (elapsed - start) * (end - elapsed) * 0.000032;
        }
        const x = sign * 2.45 * remaining ** 2;
        const fade = Math.max(0, (elapsed - DIE_ANIMATION_MS + 130) / 130);
        mesh.quaternion
          .setFromAxisAngle(spinAxis, remaining ** 1.65 * Math.PI * 4.3)
          .multiply(target);
        mesh.position.set(x, height, 0);
        mesh.scale.setScalar(1 - 0.25 * remaining - fade ** 2);
        shadowMesh.position.set(x, -0.58, -0.24);
        shadowMesh.scale.setScalar(1.3 - height * 0.35);
        shadowMat.opacity = (0.88 - height * 0.65) * (1 - fade);

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      };

      rafId = requestAnimationFrame(tick);
    };

    engineRef.current = { startAnim, stopAnim };

    return () => {
      stopAnim();
      resizeObserver.disconnect();
      geometry.dispose();
      shadowGeo.dispose();
      shadowTex.dispose();
      shadowMat.dispose();
      materials.forEach((m) => {
        m.map?.dispose();
        m.dispose();
      });
      delete container.dataset.webgl;
      renderer.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (!trigger) {
      engine.stopAnim();
      return;
    }
    engine.startAnim(trigger);
  }, [trigger]);

  return (
    <div
      ref={containerRef}
      className="group pointer-events-none absolute inset-0 z-50 grid place-items-center overflow-hidden"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full"
        aria-hidden="true"
      />
      {trigger && (
        <>
          <span role="status" className="sr-only">
            {trigger.rollerName} rolled {trigger.value}
          </span>
          <svg
            className="w-[26%] drop-shadow-lg group-data-[webgl=true]:hidden"
            aria-hidden="true"
            viewBox="0 0 60 60"
            fill="#19334c"
          >
            <rect width="60" height="60" rx="10" fill="white" />
            {trigger.value % 2 === 1 && <circle cx="30" cy="30" r="5" />}
            {trigger.value >= 2 && (
              <>
                <circle cx="15" cy="15" r="5" />
                <circle cx="45" cy="45" r="5" />
              </>
            )}
            {trigger.value >= 4 && (
              <>
                <circle cx="45" cy="15" r="5" />
                <circle cx="15" cy="45" r="5" />
              </>
            )}
            {trigger.value === 6 && (
              <>
                <circle cx="15" cy="30" r="5" />
                <circle cx="45" cy="30" r="5" />
              </>
            )}
          </svg>
        </>
      )}
    </div>
  );
}
