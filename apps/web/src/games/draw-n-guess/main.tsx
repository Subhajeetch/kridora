import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  CircleHelp,
  Check,
  Flag,
  Lightbulb,
  PenLine,
  MessageSquareText,
  ThumbsUp,
  ThumbsDown,
  Users,
  MessagesSquare,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  ARTIST_GRACE_MS,
  DRAW_HISTORY_LIMIT,
  type DrawUpdate,
  type DrawAction,
  type DrawView,
} from "@kridora/shared";
import { AnimatePresence } from "framer-motion";
import { useGameAudio, useInGameRoom } from "@/games/hooks";
import { describeError, request, RequestError, socket } from "@/lib/socket";
import { PlaySound, useDrawAudio } from "./sound";
import type { GameComponentProps } from "../types";
import { Drawing } from "./canvas";
import { Guesses, MatchChat } from "./chat";
import {
  Choose,
  Clues,
  Face,
  Scoreboard,
  Setup,
  Standings,
  TurnResults,
  type TurnProps,
} from "./panels";

import s from "./game.module.css";

type Popup = "How to play" | "Players" | "Chat";

function GameDialog({
  title,
  close,
  children,
}: {
  title: Popup;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      aria-label={title}
      ref={ref}
      onClose={close}
      className={s.help}
      onClick={(event) => {
        if (event.target !== event.currentTarget) return;
        const r = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < r.left ||
          event.clientX > r.right ||
          event.clientY < r.top ||
          event.clientY > r.bottom
        )
          close();
      }}
    >
      <button aria-label="Close dialog" onClick={close}>
        <X />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

function Votes({ turn }: { turn: TurnProps }) {
  const { userId, isSpectator } = useInGameRoom();
  const { state } = turn;
  const artist = state.artist === userId;
  if (state.phase !== "play" || state.mode !== "draw") return null;
  if (artist || isSpectator || state.votes.mine)
    return (
      <div className={s.counts} aria-label="Drawing reactions">
        <ThumbsUp aria-label="Likes" />
        {state.votes.likes}
        <ThumbsDown aria-label="Dislikes" />
        {state.votes.dislikes}
      </div>
    );
  return (
    <div className={s.votes} role="group" aria-label="Rate drawing">
      {(["like", "dislike"] as const).map((vote) => {
        const liked = vote === "like";
        const label = liked ? "Like drawing" : "Dislike drawing";
        const count = liked ? state.votes.likes : state.votes.dislikes;
        return (
          <button
            key={vote}
            title={label}
            aria-label={label}
            disabled={turn.busy}
            onClick={() =>
              void turn.submit({
                type: "vote",
                turn: state.turn,
                vote,
              })
            }
          >
            {liked ? <ThumbsUp /> : <ThumbsDown />}
            {count > 0 && <span>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

function Controls({ turn, live = [] }: { turn?: TurnProps; live?: string[] }) {
  const { room, userId, game, onBackToRoom, isSpectator } = useInGameRoom();
  const { isMuted, toggleMute } = useGameAudio();
  const [popup, setPopup] = useState<Popup | null>(null);
  const state = turn?.state;
  const artist = state?.artist === userId;
  const playing = state?.phase === "play";
  const active = state && state.phase !== "setup" && state.phase !== "finished";
  if (isSpectator) return <div className="h-12 shrink-0" />;
  const back = room.matchmade ? "Back to game page" : "Back to room";
  return (
    <>
      <nav className={s.controls} aria-label="Game controls">
        {active && (
          <div
            className={s.round}
            aria-label={"Round " + state.round + " of " + state.settings.rounds}
          >
            <Flag size={17} fill="#ffdc61" />
            <span>Round</span> {state.round} / {state.settings.rounds}
          </div>
        )}
        {turn && playing && artist && state.settings.mode === "either" && (
          <div className={s.modes} role="group" aria-label="Clue style">
            {(["draw", "write"] as const).map((mode) => (
              <button
                key={mode}
                title={mode === "draw" ? "Draw" : "Write a clue"}
                aria-label={mode === "draw" ? "Draw" : "Write a clue"}
                aria-pressed={state.mode === mode}
                disabled={turn.busy}
                onClick={() =>
                  void turn.submit({ type: "mode", turn: state.turn, mode })
                }
              >
                {mode === "draw" ? <PenLine /> : <MessageSquareText />}
                <span>{mode === "draw" ? "Draw" : "Write"}</span>
              </button>
            ))}
          </div>
        )}
        <div className={s.actions}>
          {active && (
            <div className={s.playerAnchor}>
              <button
                className={s.playerButton}
                title="Players"
                aria-label="Players"
                aria-haspopup="dialog"
                onClick={() => setPopup("Players")}
              >
                <Users />
                <span>{state.players.length}</span>
              </button>
              <div className={s.bursts} aria-hidden="true">
                {live.map((id) => (
                  <div className={s.burst} key={id}>
                    <Face id={id} />
                    <Check />
                  </div>
                ))}
              </div>
            </div>
          )}
          {state &&
            (!active || (playing && artist && state.mode === "draw")) && (
              <button
                className={active ? s.chatButton : undefined}
                aria-label="Chat"
                title="Chat"
                onClick={() => setPopup("Chat")}
              >
                <MessagesSquare />
              </button>
            )}
          <button
            aria-label="How to play"
            title="How to play"
            onClick={() => setPopup("How to play")}
          >
            <CircleHelp />
          </button>
          <button
            aria-label={isMuted ? "Unmute" : "Mute"}
            title={isMuted ? "Unmute" : "Mute"}
            onClick={toggleMute}
          >
            {isMuted ? <VolumeX /> : <Volume2 />}
          </button>
          <button aria-label={back} title={back} onClick={onBackToRoom}>
            <ArrowLeft />
            <span>{room.matchmade ? "Back" : "Room"}</span>
          </button>
        </div>
      </nav>
      {popup && state?.phase !== "reveal" && (
        <GameDialog title={popup} close={() => setPopup(null)}>
          {turn && popup === "Players" && <Scoreboard state={turn.state} />}
          {turn && popup === "Chat" && <Guesses {...turn} />}
          {popup === "How to play" && (
            <>
              {game.howToPlay?.map((step) => (
                <div key={step.step}>
                  <h3>{step.title}</h3>
                  <p>{step.description}</p>
                </div>
              ))}
              <p>
                Hints appear automatically. Spaces and capital letters don’t
                affect guesses.
              </p>
              <button className={s.primary} onClick={() => setPopup(null)}>
                Got it
              </button>
            </>
          )}
        </GameDialog>
      )}
    </>
  );
}

type Synced = DrawView & {
  offset: number;
  live: string[];
  finalSolve: boolean;
};
function Clock({ state }: { state: Synced }) {
  const [time, setTime] = useState(() => Date.now());
  useEffect(() => {
    const interval = setInterval(() => setTime(Date.now()), 200);
    return () => clearInterval(interval);
  }, []);
  const seconds = Math.max(
    0,
    Math.ceil(
      (state.artistOfflineAt !== null
        ? state.artistOfflineAt + ARTIST_GRACE_MS - time - state.offset
        : state.deadline - (state.pausedAt ?? time + state.offset)) / 1000,
    ),
  );
  const play = useContext(PlaySound);
  const timer = useRef<HTMLDivElement>(null);
  const warned = useRef(false);
  useEffect(() => {
    if (
      warned.current ||
      state.phase !== "play" ||
      state.pausedAt !== null ||
      seconds !== 10
    )
      return;
    warned.current = true;
    play("warning");
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      timer.current?.animate?.(
        [
          { transform: "rotate(0deg)" },
          { transform: "rotate(-5deg) translateX(-2px)" },
          { transform: "rotate(5deg) translateX(2px)" },
          { transform: "rotate(0deg)" },
        ],
        { duration: 230, iterations: 3, easing: "ease-in-out" },
      );
    }
  }, [play, seconds, state.phase, state.pausedAt]);
  return (
    <div ref={timer} className={s.clock} data-urgent={seconds <= 10}>
      <Timer />
      {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
    </div>
  );
}

function WordMask({ word }: { word: string }) {
  const description = word
    .split(" ")
    .map((part) =>
      [...part].map((letter) => (letter === "_" ? "blank" : letter)).join(", "),
    )
    .join(", space, ");
  return (
    <strong
      className={s.mask}
      data-long={word.length > 10}
      role="img"
      aria-label={description}
    >
      {[...word].map((letter, index) => (
        <span key={index} aria-hidden="true" data-blank={letter === "_"}>
          {letter === "_" ? null : letter}
        </span>
      ))}
    </strong>
  );
}

function BoardHeader({ state }: { state: Synced }) {
  const { room, userId } = useInGameRoom();
  const artist = room.players.find((p) => p.userId === state.artist);
  const mine = userId === state.artist;
  const reveal = state.phase === "reveal";
  const choosing = state.phase === "choose";
  const label =
    state.artistOfflineAt !== null
      ? "Offline"
      : reveal
        ? "Clue giver"
        : choosing
          ? "Choosing"
          : state.mode === "draw"
            ? "Drawing"
            : "Writing";
  return (
    <div className={s.info}>
      <div className={s.artist}>
        <Face id={state.artist} />
        <div>
          <small>{label}</small>
          <b>{mine ? "You" : (artist?.name ?? "Left")}</b>
        </div>
      </div>
      {choosing ? (
        <b>Word pick</b>
      ) : (
        <div className={s.prompt}>
          <small>
            {reveal
              ? "The word was"
              : mine
                ? state.mode === "draw"
                  ? "Draw this"
                  : "Describe this"
                : "Guess the word"}
          </small>
          {!mine && !reveal ? (
            <WordMask word={state.word} />
          ) : (
            <strong data-long={state.word.length > 10}>
              {state.word || "Turn skipped"}
            </strong>
          )}
        </div>
      )}
      <div className={s.time}>
        {!choosing && !reveal && state.hintLimit > 0 && (
          <span
            title="Letters revealed"
            aria-label={state.hints + " of " + state.hintLimit + " hints"}
          >
            <Lightbulb fill="#ffdc61" />
            {state.hints}/{state.hintLimit}
          </span>
        )}
        <Clock state={state} key={state.phase} />
      </div>
    </div>
  );
}

function Table({
  state,
  submit,
  busy,
  resync,
}: { state: Synced; resync: (message: string) => void } & TurnProps) {
  const { userId, room } = useInGameRoom();
  const turnProps = { state, submit, busy: busy || state.pausedAt !== null };
  const editable =
    state.pausedAt === null &&
    state.phase === "play" &&
    state.mode === "draw" &&
    state.artist === userId;
  const choosing = state.phase === "choose";
  const waiting = state.artistOfflineAt !== null;
  const solo = room.players.filter((p) => p.connected).length < 2;
  return (
    <div className={s.table} data-drawing={editable}>
      <Controls turn={turnProps} live={state.live} key={state.turn} />
      <div className={s.arena} data-drawing={editable}>
        <main className={s.stage} key={state.turn}>
          <BoardHeader state={state} />
          {choosing && <Choose {...turnProps} />}
          {!choosing && (
            <div className={s.pad} hidden={state.mode !== "write"}>
              <Clues {...turnProps} key={state.clues.length} />
            </div>
          )}
          {!choosing &&
            (state.mode === "draw" ||
              (state.artist === userId &&
                state.settings.mode === "either")) && (
              <div className={s.pad} hidden={state.mode !== "draw"}>
                <Drawing
                  turn={state.turn}
                  paper={state.paper}
                  editable={editable}
                  resync={resync}
                >
                  <Votes turn={turnProps} />
                </Drawing>
              </div>
            )}
          {((waiting && !choosing) || (solo && !waiting)) && (
            <div className={s.away} role="status">
              {waiting
                ? "Clue giver offline. We’ll skip this turn if the timer runs out."
                : "Waiting for another player to reconnect…"}
            </div>
          )}
        </main>
        <aside className={s.rail}>
          <section className={s.scores}>
            <h3>
              <Trophy fill="#ffdc61" />
              Players <small>{state.players.length}</small>
            </h3>
            <Scoreboard state={state} live={state.live} />
          </section>
          <Guesses
            {...turnProps}
            busy={busy || (state.phase === "play" && state.pausedAt !== null)}
          />
        </aside>
      </div>
    </div>
  );
}

export default function DrawGame({ room }: GameComponentProps) {
  const [state, setState] = useState<Synced | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const play = useDrawAudio();
  const last = useRef<DrawView | null>(null);
  const receive = useCallback(
    (next: DrawView, restore = false) => {
      const prev = last.current;
      const sameTurn = prev?.turn === next.turn;
      const changed = !sameTurn || prev.phase !== next.phase;
      const liveUpdate = prev && !restore && !document.hidden;
      const solves =
        liveUpdate && sameTurn && prev.phase === "play"
          ? next.solves.slice(prev.solves.length)
          : [];
      const finalSolve = next.phase === "reveal" && solves.length > 0;
      if (liveUpdate) {
        solves.forEach((_, i) => play("solve", i * 0.09));
        if (changed) {
          if (next.phase === "choose") play("choose");
          if (next.phase === "play") play("start");
          if (next.phase === "reveal") play("points", finalSolve ? 0.48 : 0);
          if (next.phase === "finished") play("finish");
        } else if (next.phase === "play" && next.hints > prev.hints)
          play("hint");
      }
      last.current = next;
      const offset = next.serverTime - Date.now();
      setState((previous) => {
        const live = previous?.turn === next.turn ? previous.live : [];
        return {
          ...next,
          offset,
          finalSolve,
          live: solves.length
            ? [...live, ...solves.map((solve) => solve.userId)]
            : live,
        };
      });
    },
    [play],
  );
  // Remove expired badges even when a hidden roster never ran its CSS
  // animation. Rotating the device must not celebrate old solves again.
  const live = state?.live;
  useEffect(() => {
    if (!live?.length) return;
    const timeout = setTimeout(() => {
      setState((current) =>
        current?.live === live ? { ...current, live: [] } : current,
      );
    }, 1450);
    return () => clearTimeout(timeout);
  }, [live]);
  const refresh = useCallback(() => {
    void request("draw-n-guess:get-state", {})
      .then((next) => receive(next, true))
      .catch((err) => setError(describeError(err)));
  }, [receive]);
  const resync = useCallback(
    (msg: string) => {
      setError(msg);
      refresh();
    },
    [refresh],
  );
  useEffect(() => {
    const update = (delta: DrawUpdate) => {
      setState((previous) => {
        if (!previous || previous.turn !== delta.turn) return previous;
        switch (delta.type) {
          case "draft":
            return previous.phase === "play" &&
              previous.mode === "write" &&
              delta.index === previous.clues.length
              ? { ...previous, draft: delta.text }
              : previous;
          case "votes":
            return { ...previous, votes: delta.votes };
          case "chat":
            if (previous.messages.some((m) => m.id === delta.message.id))
              return previous;
            return {
              ...previous,
              messages: [...previous.messages, delta.message].slice(
                -DRAW_HISTORY_LIMIT,
              ),
            };
        }
      });
    };
    socket.on("draw-n-guess:update", update);
    socket.on("draw-n-guess:state", receive);
    socket.on("connect", refresh);
    refresh();
    return () => {
      socket.off("draw-n-guess:update", update);
      socket.off("draw-n-guess:state", receive);
      socket.off("connect", refresh);
    };
  }, [receive, refresh]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(timer);
  }, [error]);
  // Keep the input and canvas in the visible viewport above a mobile keyboard.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const el = screen.current;
    if (!viewport || !el) return;
    const fit = () => {
      el.style.setProperty("--visible", viewport.height + "px");
      el.style.height = "var(--visible)";
      el.style.top = viewport.offsetTop + "px";
      el.dataset.keyboard = String(viewport.height < window.innerHeight * 0.8);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);
  const submit = useCallback(
    async (action: DrawAction) => {
      if (busy) return null;
      if (!socket.connected) {
        setError(
          "Reconnecting. Send your action again when you’re back online. (OFFLINE)",
        );
        return null;
      }
      setBusy(true);
      setError("");
      try {
        return await request("draw-n-guess:action", action);
      } catch (cause) {
        setError(describeError(cause));
        if (
          cause instanceof RequestError &&
          ["TIMEOUT", "CONFLICT"].includes(cause.code)
        )
          refresh();
        return null;
      } finally {
        setBusy(false);
      }
    },
    [busy, refresh],
  );
  const showRecap =
    state?.phase === "reveal" &&
    room.players.filter((p) => p.connected).length >= 2;
  return (
    <PlaySound.Provider value={play}>
      <MatchChat state={state}>
        <div ref={screen} className={s.game}>
          {(!state ||
            state.phase === "setup" ||
            state.phase === "finished") && (
            <Controls turn={state ? { state, submit, busy } : undefined} />
          )}
          <div className={s.play} inert={showRecap}>
            {!state ? (
              <button className={s.primary} onClick={refresh}>
                Connecting · Retry
              </button>
            ) : state.phase === "setup" ? (
              <Setup state={state} submit={submit} busy={busy} />
            ) : state.phase === "finished" ? (
              <Standings state={state} />
            ) : (
              <Table
                state={state}
                submit={submit}
                busy={busy}
                resync={resync}
              />
            )}
          </div>
          <AnimatePresence>
            {showRecap && (
              <TurnResults
                key={state.turn}
                state={state}
                finalSolve={state.finalSolve}
              />
            )}
          </AnimatePresence>
          {error && (
            <button
              className={s.error}
              role="alert"
              onClick={() => setError("")}
            >
              {error}
              <X />
            </button>
          )}
        </div>
      </MatchChat>
    </PlaySound.Provider>
  );
}
