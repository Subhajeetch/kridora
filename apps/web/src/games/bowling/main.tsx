import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, CircleHelp, LogOut, RotateCcw } from "lucide-react";
import {
  bowlingFrameScores,
  bowlingTotal,
  bowlingMarks,
  bowlingTravelSeconds,
  type BowlingState,
} from "@kridora/shared";
import { useInGameRoom } from "@/games/hooks";
import { describeError, request, socket } from "@/lib/socket";
import type { GameComponentProps } from "../types";
import { BowlingArena } from "./arena";
import styles from "./bowling.module.css";

export default function BowlingGame({ room, userId }: GameComponentProps) {
  const { onBackToRoom, onLeaveRoom, isLeaving, roomCode, owner } =
    useInGameRoom();
  const [state, setState] = useState<
    (BowlingState & { serverThrowAt: number }) | null
  >(null);
  const [aim, setAim] = useState(0);
  const [power, setPower] = useState(0.85);
  const [curve, setCurve] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(0);
  const [showHelp, setShowHelp] = useState(false);

  const receive = useCallback((next: BowlingState) => {
    const now = Date.now();
    const shot = next.lastThrow;
    const serverThrowAt = shot?.startedAt ?? 0;
    const age = Math.max(0, (next.serverTime ?? now) - serverThrowAt);
    setState((old) => {
      if (old && old.updatedAt > next.updatedAt) return old;
      const startedAt =
        old && old.serverThrowAt === serverThrowAt && old.lastThrow
          ? old.lastThrow.startedAt
          : now - age;
      return {
        ...next,
        serverThrowAt,
        lastThrow: shot && { ...shot, startedAt },
      };
    });
  }, []);
  const refresh = useCallback(() => {
    void request("bowling:get-state", {})
      .then(receive)
      .catch((cause: unknown) => setError(describeError(cause)));
  }, [receive]);
  useEffect(() => {
    socket.on("bowling:state", receive);
    socket.on("connect", refresh);
    refresh();
    return () => {
      socket.off("bowling:state", receive);
      socket.off("connect", refresh);
    };
  }, [refresh, receive]);
  const startedAt = state?.lastThrow?.startedAt;
  useEffect(() => {
    if (startedAt === undefined) return;
    const update = () => setClock(Date.now());
    const elapsed = Date.now() - startedAt;
    const first = window.setTimeout(update, 0);
    const impact = window.setTimeout(
      update,
      Math.max(
        0,
        1000 * bowlingTravelSeconds(state?.lastThrow?.power ?? 1) +
          160 -
          elapsed,
      ),
    );
    const settled = window.setTimeout(update, Math.max(0, 2201 - elapsed));
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(impact);
      window.clearTimeout(settled);
    };
  }, [startedAt, state?.lastThrow?.power]);

  const act = useCallback(
    async (event: "start" | "roll") => {
      if (busy) return;
      setBusy(true);
      setError("");
      try {
        const next =
          event === "start"
            ? await request("bowling:start-match", {})
            : await request("bowling:roll", {
                aim,
                power,
                curve,
                previousThrowAt: state?.serverThrowAt ?? 0,
              });
        receive(next);
      } catch (cause) {
        setError(describeError(cause));
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [aim, power, curve, busy, refresh, receive, state?.serverThrowAt],
  );

  const isHost = room.ownerId === userId || owner?.userId === userId;
  const returnAfterMatch = async () => {
    if (busy) return;
    if (isHost) {
      setBusy(true);
      try {
        await request("room:end-game", {});
      } catch (cause) {
        setError(describeError(cause));
        setBusy(false);
        return;
      }
    }
    onBackToRoom();
  };
  const active = state?.players[state.turnIndex];
  const myTurn = state?.phase === "playing" && active?.userId === userId;
  const animating =
    !!state?.lastThrow && clock - state.lastThrow.startedAt < 2200;
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.code !== "Space" ||
        event.repeat ||
        !myTurn ||
        animating ||
        busy ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLButtonElement
      )
        return;
      event.preventDefault();
      void act("roll");
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [act, myTurn, animating, busy]);

  if (!state)
    return <div className={styles.loading}>Setting up the lane… {error}</div>;
  const sorted = [...state.players].sort(
    (a, b) => bowlingTotal(b.frames) - bowlingTotal(a.frames),
  );
  const canAim = !!myTurn && !animating && !busy;
  const shot = state.lastThrow;
  const shotAge = shot ? (clock - shot.startedAt) / 1000 : 0;
  const showResult =
    shot && shotAge >= bowlingTravelSeconds(shot.power) + 0.15 && shotAge < 2.2;
  const thrower = state.players.find(
    (player) => player.userId === shot?.userId,
  );
  const lastFrame = shot && thrower?.frames[shot.frame];
  const shotMark =
    lastFrame &&
    shot &&
    bowlingMarks(lastFrame.rolls, shot.frame === 9)[shot.roll - 1];
  const shotLabel =
    shotMark === "X"
      ? "STRIKE!"
      : shotMark === "/"
        ? "SPARE!"
        : `${shot?.knocked.length ?? 0} PINS`;
  const aimAt = (clientX: number, target: HTMLDivElement) => {
    const bounds = target.getBoundingClientRect();
    setAim(
      Math.max(
        -1,
        Math.min(1, ((clientX - bounds.left) / bounds.width - 0.5) * 2),
      ),
    );
  };
  return (
    <div className={styles.game}>
      <header className={styles.header}>
        <button className={styles.headerButton} onClick={onBackToRoom}>
          <ArrowLeft size={17} /> Room
        </button>
        <div className={styles.brand}>
          <span className={styles.brandIcon}>●</span> KRIDORA{" "}
          <span>BOWLING</span>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.roomCode}>ROOM {roomCode}</span>
          <button
            className={styles.iconButton}
            onClick={() => setShowHelp((value) => !value)}
            aria-label="How to play"
          >
            <CircleHelp size={19} />
          </button>
          <button
            className={styles.iconButton}
            onClick={onLeaveRoom}
            disabled={isLeaving}
            aria-label="Leave room"
          >
            <LogOut size={19} />
          </button>
        </div>
      </header>

      <div className={styles.content}>
        <section className={styles.arenaPanel} aria-label="Bowling arena">
          <div
            className={`${styles.arena} ${canAim ? styles.aimingArea : ""}`}
            onPointerDown={(event) => {
              if (!canAim || event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              aimAt(event.clientX, event.currentTarget);
            }}
            onPointerMove={(event) => {
              if (
                !canAim ||
                !event.currentTarget.hasPointerCapture(event.pointerId)
              )
                return;
              aimAt(event.clientX, event.currentTarget);
            }}
          >
            <BowlingArena
              state={state}
              aim={aim}
              curve={curve}
              canAim={canAim}
            />
          </div>
          {canAim && (
            <div className={styles.aimHint}>DRAG ACROSS THE LANE TO AIM</div>
          )}
          {shot && showResult && (
            <div className={styles.shotResult} role="status">
              <small>
                FRAME {shot.frame + 1} / ROLL {shot.roll}
              </small>
              <strong>{shotLabel}</strong>
              <span>
                {
                  state.players.find((player) => player.userId === shot.userId)
                    ?.name
                }
              </span>
            </div>
          )}
          <div className={styles.arenaTop}>
            <span>LANE 01</span>
            <span>✦ TEN PIN CLASSIC</span>
          </div>
          <div className={styles.arenaBottom}>
            <span>FRAME {Math.min(state.frameIndex + 1, 10)} / 10</span>
            <span>
              {state.phase === "playing"
                ? `${active?.name ?? "Player"} AT THE LINE`
                : state.phase === "setup"
                  ? "READY TO BOWL"
                  : "MATCH COMPLETE"}
            </span>
          </div>
        </section>

        <aside className={styles.sidebar}>
          <div className={styles.panel}>
            <div className={styles.eyebrow}>THE MATCH</div>
            <h1>
              {state.phase === "setup"
                ? "Welcome to the lanes"
                : state.phase === "finished"
                  ? "Final scores"
                  : myTurn
                    ? "Your turn to roll"
                    : `${active?.name ?? "Player"} is up`}
            </h1>
            <p className={styles.subheading}>
              {state.phase === "setup"
                ? "Ten frames. One winner. Take your best shot."
                : state.phase === "finished"
                  ? state.winnerId
                    ? `${state.players.find((player) => player.userId === state.winnerId)?.name ?? "Player"} takes the win!`
                    : "It's a tie!"
                  : state.lastThrow && showResult
                    ? `${state.players.find((player) => player.userId === state.lastThrow?.userId)?.name ?? "Player"} knocked down ${state.lastThrow.knocked.length} pin${state.lastThrow.knocked.length === 1 ? "" : "s"}!`
                    : myTurn
                      ? "Adjust your shot and send it down the lane."
                      : "Watch the shot, then get ready for yours."}
            </p>
            {state.phase === "setup" &&
              (isHost ? (
                <button
                  className={styles.primary}
                  onClick={() => void act("start")}
                  disabled={busy}
                >
                  Start match <span>→</span>
                </button>
              ) : (
                <div className={styles.notice}>
                  Waiting for {owner?.name ?? "the host"} to start the match.
                </div>
              ))}
            {state.phase === "playing" && (
              <>
                <div className={styles.controls}>
                  <label>
                    AIM{" "}
                    <output>
                      {aim < -0.08 ? "LEFT" : aim > 0.08 ? "RIGHT" : "CENTER"}
                    </output>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.01"
                      value={aim}
                      onChange={(e) => setAim(Number(e.target.value))}
                      disabled={!myTurn || animating}
                    />
                  </label>
                  <label>
                    POWER <output>{Math.round(power * 100)}%</output>
                    <input
                      type="range"
                      min="0.35"
                      max="1"
                      step="0.01"
                      value={power}
                      onChange={(e) => setPower(Number(e.target.value))}
                      disabled={!myTurn || animating}
                    />
                  </label>
                  <label>
                    CURVE{" "}
                    <output>
                      {curve < -0.08
                        ? "LEFT"
                        : curve > 0.08
                          ? "RIGHT"
                          : "STRAIGHT"}
                    </output>
                    <input
                      type="range"
                      min="-1"
                      max="1"
                      step="0.01"
                      value={curve}
                      onChange={(e) => setCurve(Number(e.target.value))}
                      disabled={!myTurn || animating}
                    />
                  </label>
                </div>
                <button
                  className={styles.primary}
                  disabled={!myTurn || busy || animating}
                  onClick={() => void act("roll")}
                >
                  {" "}
                  {animating
                    ? "Pins settling…"
                    : myTurn
                      ? "Bowl now"
                      : "Waiting for your turn"}{" "}
                  <span>→</span>
                </button>
                <p className={styles.hint}>
                  Drag on the lane or use the sliders. Space or Bowl now
                  releases your shot.
                </p>
              </>
            )}
            {state.phase === "finished" && (
              <button
                className={styles.primary}
                disabled={busy}
                onClick={() => void returnAfterMatch()}
              >
                Back to room <span>→</span>
              </button>
            )}
            {error && (
              <div role="alert" className={styles.error}>
                {error}
              </div>
            )}
          </div>
          <div className={styles.panel}>
            <div className={styles.panelHeading}>
              <span className={styles.eyebrow}>SCOREBOARD</span>
              <span>{state.players.length} PLAYERS</span>
            </div>
            <div className={styles.scoreList}>
              {sorted.map((player, index) => {
                let subtotal = 0;
                const frameScores = bowlingFrameScores(player.frames).map(
                  (score) => (score === null ? null : (subtotal += score)),
                );
                return (
                  <div
                    className={`${styles.scoreRow} ${player.userId === active?.userId && state.phase === "playing" ? styles.current : ""}`}
                    key={player.userId}
                  >
                    <div className={styles.scoreIdentity}>
                      <span className={styles.rank}>
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className={styles.playerName}>
                        {player.name}
                        {player.userId === userId ? " · YOU" : ""}
                      </span>
                      <strong>{bowlingTotal(player.frames)}</strong>
                    </div>
                    <div className={styles.frames}>
                      {Array.from({ length: 10 }, (_, i) => (
                        <div className={styles.frame} key={i}>
                          <small>{i + 1}</small>
                          <span>
                            {bowlingMarks(
                              player.frames[i]?.rolls ?? [],
                              i === 9,
                            ).join(" ") || "·"}
                          </span>
                          <b>{frameScores[i] ?? ""}</b>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>
      {showHelp && (
        <div className={styles.help} role="dialog" aria-label="Bowling rules">
          <button onClick={() => setShowHelp(false)} aria-label="Close rules">
            ×
          </button>
          <h2>How to play</h2>
          <p>
            Aim with the first slider, set your power and curve, then bowl. Each
            player gets two rolls per frame unless the first clears all ten
            pins.
          </p>
          <p>
            A strike adds your next two rolls to that frame. A spare adds the
            next roll. The tenth frame has bonus rolls after a strike or spare.
          </p>
        </div>
      )}
      {state.phase === "finished" && (
        <div className={styles.finishBadge}>
          <RotateCcw size={15} /> Final frame complete
        </div>
      )}
    </div>
  );
}
