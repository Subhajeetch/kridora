import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  CircleHelp,
  LogOut,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  bowlingFrameScores,
  bowlingStandings,
  bowlingMarks,
  bowlingTravelSeconds,
  type BowlingState,
} from "@kridora/shared";
import { useInGameRoom } from "@/games/hooks";
import { describeError, request, socket } from "@/lib/socket";
import type { GameComponentProps } from "../types";
import { ShotConsole } from "./shot-console";
import { useBowlingSound } from "./sound";
import { BowlingArena } from "./arena";
import styles from "./bowling.module.css";

export default function BowlingGame({ room, userId }: GameComponentProps) {
  const {
    onBackToRoom,
    isSpectator,
    onLeaveRoom,
    isLeaving,
    roomCode,
    owner,
    playerCount,
    maxPlayers,
  } = useInGameRoom();
  const [state, setState] = useState<
    (BowlingState & { serverThrowAt: number }) | null
  >(null);
  const [aim, setAim] = useState(0);
  const sound = useBowlingSound(state?.lastThrow ?? null);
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
  useEffect(() => {
    if (state?.completionPending) refresh();
  }, [state?.completionPending, refresh]);

  const startedAt = state?.lastThrow?.startedAt;
  const lastThrowPower = state?.lastThrow?.power ?? 1;
  useEffect(() => {
    if (startedAt === undefined) return;
    const update = () => setClock(Date.now());
    const elapsed = Date.now() - startedAt;
    const first = window.setTimeout(update, 0);
    const impact = window.setTimeout(
      update,
      Math.max(0, 1000 * bowlingTravelSeconds(lastThrowPower) + 160 - elapsed),
    );
    const settled = window.setTimeout(update, Math.max(0, 2201 - elapsed));
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(impact);
      window.clearTimeout(settled);
    };
  }, [startedAt, lastThrowPower]);

  const serverThrowAt = state?.serverThrowAt ?? 0;
  const act = useCallback(
    async (event: "start" | "roll", power = 0.85) => {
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
                previousThrowAt: serverThrowAt,
              });
        receive(next);
      } catch (cause) {
        setError(describeError(cause));
        refresh();
      } finally {
        setBusy(false);
      }
    },
    [aim, curve, busy, refresh, receive, serverThrowAt],
  );

  const isHost = room.ownerId === userId || owner?.userId === userId;
  const active = state?.players[state.turnIndex];
  const myTurn = state?.phase === "playing" && active?.userId === userId;
  const animating =
    !!state?.lastThrow && clock - state.lastThrow.startedAt < 2200;
  if (!state)
    return <div className={styles.loading}>Setting up the lane… {error}</div>;
  const standings = bowlingStandings(state.players);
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
    if (bounds.width <= 0) return;
    setAim(
      Math.max(
        -1,
        Math.min(1, ((clientX - bounds.left) / bounds.width - 0.5) * 2),
      ),
    );
  };
  return (
    <div
      className={styles.game}
      onPointerDownCapture={sound.unlock}
      onKeyDownCapture={sound.unlock}
    >
      <nav
        style={isSpectator ? { visibility: "hidden" } : undefined}
        className={styles.inGameNav}
        aria-label="Game navigation"
      >
        <div className={styles.navLeft}>
          {room.matchmade ? (
            <span className={styles.navPill}>Bowling</span>
          ) : (
            <>
              <button
                type="button"
                className={styles.navBtn}
                onClick={onBackToRoom}
                title="Return to room overview"
              >
                <ArrowLeft size={14} /> Room
              </button>
              <span className={`${styles.navPill} ${styles.navPillCode}`}>
                ROOM: {roomCode}
              </span>
            </>
          )}
        </div>
        <div className={styles.navRight}>
          <span
            className={styles.navPill}
            aria-label={`${playerCount} of ${maxPlayers} players`}
          >
            <Users size={14} /> {playerCount}/{maxPlayers}
          </span>
          <button
            type="button"
            className={styles.navBtn}
            onClick={sound.toggle}
            aria-pressed={!sound.muted}
            aria-label={
              sound.muted ? "Unmute bowling sounds" : "Mute bowling sounds"
            }
          >
            {sound.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => setShowHelp(true)}
            aria-label="How to play"
          >
            <CircleHelp size={14} />
          </button>
          <button
            type="button"
            className={`${styles.navBtn} ${styles.navBtnDanger}`}
            onClick={onLeaveRoom}
            disabled={isLeaving}
            aria-label={room.matchmade ? "Leave match" : "Leave room"}
          >
            <LogOut size={14} />
            <span>{isLeaving ? "Leaving…" : "Leave"}</span>
          </button>
        </div>
      </nav>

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
            <div className={styles.eyebrow}>SHOT CONSOLE</div>
            <h1>
              {state.phase === "setup"
                ? "Comet Lanes"
                : state.phase === "finished"
                  ? "Final scores"
                  : myTurn
                    ? "Your turn to roll"
                    : `${active?.name ?? "Player"} is up`}
            </h1>
            <p className={styles.subheading}>
              {state.phase === "setup"
                ? "Ten frames of ten-pin bowling. Highest score wins."
                : state.phase === "finished"
                  ? state.winnerId
                    ? `${state.players.find((player) => player.userId === state.winnerId)?.name ?? "Player"} takes the win!`
                    : "It's a tie!"
                  : state.lastThrow && showResult
                    ? `${state.players.find((player) => player.userId === state.lastThrow?.userId)?.name ?? "Player"} knocked down ${state.lastThrow.knocked.length} pin${state.lastThrow.knocked.length === 1 ? "" : "s"}!`
                    : myTurn
                      ? "Pick a board and hook, then time your release."
                      : isSpectator
                        ? "Watching the lane"
                        : "Watch the shot, then get ready for yours."}
            </p>
            {state.phase === "setup" &&
              (isHost ? (
                <button
                  type="button"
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
            {!isSpectator && state.phase === "playing" && (
              <ShotConsole
                key={state.serverThrowAt + ":" + String(canAim)}
                aim={aim}
                curve={curve}
                enabled={canAim && !showHelp}
                waiting={animating ? "Pins settling…" : "Lane in use"}
                onAim={setAim}
                onCurve={setCurve}
                onRoll={(power) => void act("roll", power)}
              />
            )}
            {state.phase === "finished" && (
              <button
                type="button"
                className={styles.primary}
                disabled={busy || state.completionPending}
                onClick={onBackToRoom}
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
              {standings.map(({ player, score, placement }) => {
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
                        {String(placement).padStart(2, "0")}
                      </span>
                      <span className={styles.playerName}>
                        {player.name}
                        {player.userId === userId ? " · YOU" : ""}
                      </span>
                      <strong>{score}</strong>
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
          <button
            type="button"
            onClick={() => setShowHelp(false)}
            aria-label="Close rules"
          >
            ×
          </button>
          <h2>How to play</h2>
          <p>
            Drag on the lane or use the arrows to aim. Pick your hook and start
            your swing. Press Release ball to lock in the power. Each player
            gets two rolls per frame unless the first clears all ten pins.
          </p>
          <p>
            A strike adds your next two rolls to that frame. A spare adds the
            next roll. The tenth frame has bonus rolls after a strike or spare.
          </p>
        </div>
      )}
    </div>
  );
}
