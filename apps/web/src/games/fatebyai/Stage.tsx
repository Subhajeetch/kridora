import {
  ArrowLeft,
  Maximize,
  Minimize,
  RotateCw,
  Settings2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFullscreenElement } from "@/hooks/useFullscreenElement";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useGameAudio, useInGameRoom } from "../hooks";
import css from "./game.module.css";

type ScreenLock = ScreenOrientation & {
  lock?: (direction: "landscape") => Promise<void>;
};
async function exit() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* Not supported on all phones. */
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else
      await (
        document as Document & { webkitExitFullscreen?: () => Promise<void> }
      ).webkitExitFullscreen?.();
  } catch {
    /* The OS can close fullscreen first. */
  }
}
export function Stage({
  children,
  finished,
  clock,
}: {
  children: ReactNode;
  finished: boolean;
  clock: ReactNode;
}) {
  const { room, game, onBackToRoom } = useInGameRoom();
  const { audio, isMuted, toggleMute, setMusicVolume, setSfxVolume } =
    useGameAudio();
  const [unsupported, setUnsupported] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const portrait = useMediaQuery("(orientation: portrait)");
  const touch = useMediaQuery("(pointer: coarse) and (hover: none)");
  const fullscreen = useFullscreenElement();
  const guarded =
    touch && !finished && (portrait || (!fullscreen && !unsupported));
  const label = room.matchmade
    ? finished
      ? "Back to game"
      : "Leave match"
    : "Back to room";
  const back = () => {
    if (fullscreen) void exit().finally(onBackToRoom);
    else onBackToRoom();
  };
  useEffect(() => {
    if (fullscreen)
      return () => {
        void exit();
      };
  }, [fullscreen]);
  async function enter() {
    const el = root.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => Promise<void> })
      | null;
    if (!el) return;
    const request = el.requestFullscreen ?? el.webkitRequestFullscreen;
    try {
      if (request) await request.call(el);
      else setUnsupported(true);
    } catch {
      setUnsupported(true);
    }
    if (touch)
      try {
        await (screen.orientation as ScreenLock | undefined)?.lock?.(
          "landscape",
        );
      } catch {
        /* Manual rotation still works. */
      }
  }
  // Keep the editor inside the visual viewport when a landscape keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !touch) return;
    function resize() {
      if (root.current)
        root.current.dataset.keyboard = String(
          window.innerHeight - (viewport?.height ?? window.innerHeight) > 70,
        );
      root.current?.style.setProperty(
        "--keyboard",
        Math.max(
          0,
          window.innerHeight - (viewport?.height ?? window.innerHeight),
        ) + "px",
      );
    }
    resize();
    viewport.addEventListener("resize", resize);
    return () => viewport.removeEventListener("resize", resize);
  }, [touch]);
  return (
    <div ref={root} className={css.stage}>
      <div className={css.sky} aria-hidden>
        <svg viewBox="0 0 1440 800" preserveAspectRatio="none">
          <path
            fill="#ffe7bf"
            d="M0 351C87 330 145 395 138 456Q218 436 264 527Q387 509 421 636L923 809Q961 551 1117 581Q1164 436 1298 476Q1318 329 1440 319V800H0Z"
          />
          <path
            fill="#fff3d9"
            d="M0 462Q95 447 119 542Q228 520 260 625Q370 578 443 689Q526 621 643 711Q726 652 814 712Q929 599 1021 685Q1081 580 1200 607Q1254 504 1342 553Q1362 459 1440 458V800H0Z"
          />
          <path
            fill="#fffcf0"
            d="M0 612Q83 550 154 661Q231 608 320 689Q402 659 481 724Q622 676 710 752Q807 698 899 730Q1034 638 1111 700Q1216 603 1292 674Q1353 564 1440 597V800H0Z"
          />
        </svg>
        {Array.from({ length: 10 }, (_, i) => (
          <i key={i} />
        ))}
      </div>
      <div className={css.play} inert={guarded}>
        <header className={css.header}>
          {clock}
          <div>
            <button
              className={css.tool}
              onClick={toggleMute}
              aria-label={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <VolumeX /> : <Volume2 />}
            </button>
            <button
              className={css.tool}
              aria-label="Game menu"
              onClick={() => menu.current?.showModal()}
            >
              <Settings2 />
            </button>
          </div>
        </header>
        {children}
        <dialog ref={menu} className={css.menu} aria-label="Game menu">
          <div>
            <button
              className={css.close}
              onClick={() => menu.current?.close()}
              aria-label="Close menu"
            >
              <X />
            </button>
            <h2>Game menu</h2>
            {!finished && (
              <button
                className={css.leave}
                onClick={() => {
                  menu.current?.close();
                  back();
                }}
              >
                <ArrowLeft />
                {label}
              </button>
            )}
            <label>
              Music
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audio.musicVolume * 100)}
                onChange={(e) => setMusicVolume(e.target.valueAsNumber / 100)}
              />
            </label>
            <label>
              Effects
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(audio.sfxVolume * 100)}
                onChange={(e) => setSfxVolume(e.target.valueAsNumber / 100)}
              />
            </label>
            {!unsupported && (
              <button
                className={css.primary}
                onClick={() => {
                  menu.current?.close();
                  if (fullscreen) void exit();
                  else void enter();
                }}
              >
                {fullscreen ? <Minimize /> : <Maximize />}
                {fullscreen ? "Exit fullscreen" : "Fullscreen"}
              </button>
            )}
            <h2>How to play</h2>
            {game.howToPlay?.map((step) => (
              <p key={step.step}>
                <strong>{step.title}. </strong>
                {step.description}
              </p>
            ))}
            <p>
              Everyone plays every round. Leave personal details out of text
              sent to the AI.
            </p>
          </div>
        </dialog>
      </div>
      {guarded && (
        <div className={css.guard} role="dialog" aria-label="Landscape play">
          <img alt="" src="/games/thumbs/fatebyai.webp" />
          {portrait && (
            <h2>
              <RotateCw /> Rotate to landscape
            </h2>
          )}
          {!fullscreen && !unsupported && (
            <button className={css.primary} onClick={() => void enter()}>
              <Maximize /> Play fullscreen
            </button>
          )}
          <button onClick={back}>
            <ArrowLeft />
            {label}
          </button>
        </div>
      )}
    </div>
  );
}
