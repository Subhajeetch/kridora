import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  CircleHelp,
  Ellipsis,
  Maximize,
  Minimize,
  RotateCw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useFullscreenElement } from "@/hooks/useFullscreenElement";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useGameAudio, useInGameRoom } from "../hooks";
import { PresenceToasts } from "./PresenceToasts";
import css from "./tank.module.css";

type MobileElement = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};
type MobileDocument = Document & {
  webkitExitFullscreen?: () => Promise<void> | void;
};
type Orientation = ScreenOrientation & {
  lock?: (orientation: "landscape") => Promise<void>;
};

async function exit() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* Some browsers expose an unsupported orientation API. */
  }
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await (document as MobileDocument).webkitExitFullscreen?.();
  } catch {
    /* Already exited via the device back gesture. */
  }
}

export function Viewport({
  children,
  finished,
  palette,
}: {
  children: ReactNode;
  finished: boolean;
  palette?: Record<string, string>;
}) {
  const { room, game, onBackToRoom } = useInGameRoom();
  const { toggleMute, isMuted, audio, setMusicVolume, setSfxVolume } =
    useGameAudio();
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const info = useRef<HTMLDialogElement>(null);
  const backdropDown = useRef(false);
  const fullscreen = !!useFullscreenElement();
  const portrait = useMediaQuery("(orientation: portrait)");
  const [touch] = useState(
    () =>
      !matchMedia("(pointer:fine) and (hover:hover)").matches &&
      (navigator.maxTouchPoints > 0 ||
        "ontouchstart" in window ||
        matchMedia("(pointer:coarse)").matches),
  );
  const [entered, setEntered] = useState(false);
  const [unsupported, setUnsupported] = useState(false);
  const guard = touch && !finished && (portrait || (!entered && !fullscreen));
  const backLabel = room.matchmade ? "Leave match" : "Back to room";
  function back() {
    if (fullscreen) void exit().finally(onBackToRoom);
    else onBackToRoom();
  }
  useEffect(() => {
    if (!fullscreen) return;
    return () => {
      void exit();
    };
  }, [fullscreen]);
  async function enter() {
    const target: MobileElement | null = root.current;
    if (!target) return;
    try {
      if (!fullscreen) {
        const request =
          target.requestFullscreen ?? target.webkitRequestFullscreen;
        if (!request) setUnsupported(true);
        else await request.call(target);
      }
    } catch {
      setUnsupported(true);
    }
    if (touch) {
      try {
        await (screen.orientation as Orientation | undefined)?.lock?.(
          "landscape",
        );
      } catch {
        /* Keep the rotate hint visible until the device turns. */
      }
    }
    setEntered(true);
  }
  return (
    <div className={css.game} ref={root}>
      {children}
      {!finished && (
        <>
          <button className={css.back} aria-label={backLabel} onClick={back}>
            <ArrowLeft />
          </button>
          <button
            className={css.more}
            aria-label="Game menu"
            onClick={() => menu.current?.showModal()}
          >
            <Ellipsis />
          </button>
          <PresenceToasts palette={palette} />
          <dialog
            className={css.menu}
            ref={menu}
            aria-label="Game menu"
            onPointerDown={(e) => {
              backdropDown.current = e.target === e.currentTarget;
            }}
            onClick={(e) => {
              if (backdropDown.current && e.target === e.currentTarget) {
                menu.current?.close();
              }
              backdropDown.current = false;
            }}
          >
            <div className={css.menuBody}>
              <button onClick={toggleMute}>
                {isMuted ? <VolumeX /> : <Volume2 />}Sound{" "}
                {!isMuted && <Check />}
              </button>
              <label>
                Effects
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(audio.sfxVolume * 100)}
                  onChange={(e) => setSfxVolume(e.target.valueAsNumber / 100)}
                />
              </label>
              <label>
                Music
                <input
                  type="range"
                  min="0"
                  max="100"
                  value={Math.round(audio.musicVolume * 100)}
                  onChange={(e) => setMusicVolume(e.target.valueAsNumber / 100)}
                />
              </label>
              {!unsupported && (
                <button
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
              <button
                onClick={() => {
                  menu.current?.close();
                  info.current?.showModal();
                }}
              >
                <CircleHelp />
                How to play
              </button>
            </div>
          </dialog>
          <dialog ref={info} className={css.help} aria-label="How to play">
            <button aria-label="Close" onClick={() => info.current?.close()}>
              <X />
            </button>
            <h2>How to play</h2>
            {game.howToPlay?.map((step) => (
              <p key={step.step}>
                <b>{step.title}</b> {step.description}
              </p>
            ))}
            <p>
              Press 1–4 to switch abilities. Left and right aim, up and down
              change power. Hold Shift for fine adjustments. Press Enter or the
              crosshair to lock. From turn 16, every tank takes increasing
              damage.
            </p>
            <p>
              Drag up to raise a shot or down to lower it, even when facing
              left. The dots bunch up as the shot slows. The icon points in its
              direction of travel. Walls, decks and tanks can still block or
              deflect a shot. Drag toward the side you want Mirror to guard.
              Only the covered side blocks hits during this turn.
            </p>
            <p>
              A hit on any part of a tank counts, including the barrel.
              Basketball deals 24 damage. Repeat hits on the same tank within
              0.4 seconds lose 30% of their bounce each time and deal no extra
              damage.
            </p>
            <p>
              Blast beside a grounded mine to knock it toward a rival. It stays
              armed until contact. From round two, one pickup at a time can
              appear every 3–5 turns. Repair restores up to 50 HP instantly.
            </p>
            <p>
              The dots below a pickup icon count the turns left. Attack adds 10%
              damage and Shield reduces incoming damage by 30%. Both last three
              turns.
            </p>
            <p>
              Carry Poison or Freeze for three turns. Ram a rival to infect them
              for 10 damage per turn for four turns, or freeze two random
              abilities for the next two turns.
            </p>
          </dialog>
        </>
      )}
      {guard && (
        <div
          className={css.guard}
          role="dialog"
          aria-modal="true"
          aria-label="Landscape play"
        >
          {portrait && (
            <>
              <RotateCw />
              <h2>Rotate to landscape</h2>
            </>
          )}
          {!fullscreen && !unsupported && (
            <button className={css.cta} onClick={() => void enter()}>
              <Maximize />
              Play fullscreen
            </button>
          )}
          {!portrait && (
            <button onClick={() => setEntered(true)}>
              Continue in browser
            </button>
          )}
          <button onClick={back}>
            <ArrowLeft />
            {backLabel}
          </button>
        </div>
      )}
    </div>
  );
}
