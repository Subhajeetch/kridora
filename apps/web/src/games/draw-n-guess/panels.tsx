import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  MessageSquareText,
  PenLine,
  WifiOff,
  Send,
  Trophy,
} from "lucide-react";
import {
  type DrawAction,
  type DrawReply,
  type DrawView,
} from "@kridora/shared";
import { useInGameRoom } from "@/games/hooks";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { describeError, request, socket } from "@/lib/socket";
import s from "./game.module.css";

export type Submit = (action: DrawAction) => Promise<DrawReply | null>;
export interface TurnProps {
  state: DrawView;
  submit: Submit;
  busy: boolean;
}
export function Face({ id }: { id: string }) {
  const { room } = useInGameRoom();
  const p = room.players.find((p) => p.userId === id);
  return (
    <Avatar className={s.face}>
      {p?.image && <AvatarImage src={p.image} alt="" />}
      <AvatarFallback>
        {p?.name.slice(0, 1).toUpperCase() ?? "?"}
      </AvatarFallback>
    </Avatar>
  );
}
export function Scoreboard({
  state,
  live,
}: {
  state: DrawView;
  live?: string[];
}) {
  const { room, userId } = useInGameRoom();
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const done = state.phase === "finished";
  return (
    <ol className={s.ranking}>
      {sorted.map((p) => {
        const player = room.players.find((m) => m.userId === p.userId);
        const artist = !done && p.userId === state.artist;
        const solved = !done && p.solvedAt !== null;
        const name = player?.name ?? "Left the room";
        return (
          <li
            key={p.userId}
            data-artist={artist}
            data-solved={solved}
            data-celebrate={live?.includes(p.userId)}
            data-skipped={p.skipped}
            title={
              p.skipped
                ? name + " missed a turn and will rejoin on reconnect"
                : name
            }
          >
            <small>
              {p.score || done
                ? 1 + sorted.findIndex((o) => o.score === p.score)
                : "–"}
            </small>
            <Face id={p.userId} />
            <span className={s.playerName}>
              {name}
              {!player?.connected && (
                <small className={s.connection}>
                  {p.skipped ? "Skipped" : "Offline"}
                </small>
              )}
            </span>
            {userId === p.userId && <small className={s.you}>you</small>}
            {!player?.connected ? null : artist ? (
              state.mode === "draw" ? (
                <PenLine aria-label="Drawing" />
              ) : (
                <MessageSquareText aria-label="Writing" />
              )
            ) : solved ? (
              <Check aria-label="Solved" />
            ) : null}
            <b>
              {p.score}
              {p.gained > 0 && !done && (
                <small className={s.points}>+{p.gained}</small>
              )}
            </b>
          </li>
        );
      })}
    </ol>
  );
}

export function Choose({ state, submit, busy }: TurnProps) {
  const { userId, room } = useInGameRoom();
  const [custom, setCustom] = useState("");
  const pick = (word: string) =>
    void submit({ type: "pick", word, turn: state.turn });
  const artist = room.players.find((p) => p.userId === state.artist);
  if (state.artistOfflineAt !== null)
    return (
      <div className={s.choice} role="status">
        <div className={s.picker}>
          <Face id={state.artist} />
          <WifiOff />
        </div>
        <h2>Waiting for {artist?.name ?? "the clue giver"} to reconnect</h2>
        <p>We’ll skip this turn if the timer runs out.</p>
      </div>
    );
  if (userId !== state.artist)
    return (
      <div className={s.choice}>
        <div className={s.picker}>
          <Face id={state.artist} />
          <PenLine />
        </div>
        <h2>{artist?.name ?? "The next player"} is choosing a word</h2>
        <p>Get ready to guess. Faster answers earn more points.</p>
      </div>
    );
  return (
    <div className={s.choice}>
      <h2>Pick your word</h2>
      <div className={s.words}>
        {state.choices.map((word) => (
          <button key={word} disabled={busy} onClick={() => pick(word)}>
            {word}
          </button>
        ))}
      </div>
      {state.settings.custom && (
        <form
          className={s.composer}
          onSubmit={(e) => {
            e.preventDefault();
            pick(custom);
          }}
        >
          <input
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            placeholder="Or type your own word"
            aria-label="Custom word"
            autoComplete="off"
            maxLength={20}
          />
          <button
            aria-label="Choose custom word"
            disabled={busy || custom.trim().length < 3}
          >
            <ArrowRight />
          </button>
        </form>
      )}
      <p>Time up? The first word is picked for you.</p>
    </div>
  );
}

// Send the latest edit at most once per interval, even during continuous
// typing. Draft traffic never locks the guess, chat or drawing controls.
function Writer({ state, submit, busy }: TurnProps) {
  const [text, setText] = useState(state.draft);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const version = useRef(0);
  function cancel() {
    clearTimeout(timer.current);
    timer.current = undefined;
    version.current++;
  }
  const index = state.clues.length;
  const schedule = useCallback(() => {
    if (timer.current !== undefined) return;
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      if (!input.current) return;
      if (!socket.connected) {
        setError("Reconnecting. Your draft hasn’t been shared. (OFFLINE)");
        return;
      }
      const editVersion = version.current;
      void request("draw-n-guess:action", {
        type: "preview",
        index,
        turn: state.turn,
        text: input.current.value,
      }).catch((cause) => {
        if (version.current === editVersion) setError(describeError(cause));
      });
    }, 220);
  }, [index, state.turn]);
  useEffect(() => {
    if (state.mode !== "write" || state.pausedAt !== null) return;
    // A switch to drawing can interrupt the last scheduled edit. Resume it
    // when the writer returns or reconnects with the same unfinished clue.
    const resume = () => {
      if (input.current?.value || version.current) schedule();
    };
    if (version.current) resume();
    socket.on("connect", resume);
    return () => {
      socket.off("connect", resume);
      cancel();
    };
  }, [state.mode, state.pausedAt, schedule]);
  function edit(value: string) {
    setText(value);
    setError("");
    version.current++;
    schedule();
  }
  return (
    <>
      <form
        className={s.composer}
        onSubmit={(e) => {
          e.preventDefault();
          if (busy || text.trim().length < 3) return;
          cancel();
          void submit({ type: "clue", turn: state.turn, text });
        }}
      >
        <input
          autoComplete="off"
          ref={input}
          maxLength={120}
          aria-label="Written clue"
          disabled={state.pausedAt !== null}
          value={text}
          onChange={(e) => edit(e.target.value)}
          placeholder={"Write clue " + (state.clues.length + 1) + " of 3"}
        />
        <button
          disabled={busy || text.trim().length < 3}
          aria-label="Send clue"
        >
          <Send />
        </button>
      </form>
      <small className={s.liveNote} role="status" data-error={!!error}>
        {error ||
          "Everyone sees your words as you type. Press Enter to finish."}
      </small>
    </>
  );
}

export function Clues(props: TurnProps) {
  const { state } = props;
  const { userId } = useInGameRoom();
  const artist = userId === state.artist;
  const writing = artist && state.phase === "play" && state.clues.length < 3;
  const showDraft = (!artist || state.phase === "reveal") && !!state.draft;
  return (
    <div className={s.clues}>
      <h2>
        <MessageSquareText /> Written clues
      </h2>
      {state.clues.map((text, i) => (
        <blockquote key={i}>{text}</blockquote>
      ))}
      {showDraft && (
        <blockquote
          aria-live="polite"
          className={state.phase === "play" ? s.draft : undefined}
        >
          {state.draft}
        </blockquote>
      )}
      {!state.clues.length && !showDraft && (
        <p>
          {artist
            ? "Describe the word without spelling it out."
            : "Waiting for the first clue…"}
        </p>
      )}
      {writing && <Writer {...props} />}
    </div>
  );
}

export function TurnResults({
  state,
  finalSolve,
}: {
  state: DrawView;
  finalSolve: boolean;
}) {
  const { room, userId } = useInGameRoom();
  const reduced = useReducedMotion();
  const sorted = [...state.players].sort((a, b) => b.gained - a.gained);
  const delay = finalSolve && !reduced ? 0.48 : 0;
  const everyone = state.players.every(
    (p) => p.userId === state.artist || p.solvedAt !== null,
  );
  const skipped =
    !state.word && state.players.some((p) => p.userId === state.artist);
  const title = skipped
    ? "Clue giver offline"
    : !state.word
      ? "Turn skipped"
      : everyone
        ? "Everyone got it!"
        : "The word was";
  return (
    <motion.div
      role="status"
      className={s.recap}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduced ? 0 : 0.18 } }}
      transition={{ duration: reduced ? 0 : 0.22, delay }}
    >
      <motion.section
        initial={reduced ? false : { scale: 0.95, y: 18 }}
        animate={{ scale: 1, y: 0 }}
        exit={
          reduced ? {} : { scale: 0.98, y: -8, transition: { duration: 0.18 } }
        }
        transition={{ delay, duration: 0.3, ease: [0.21, 0.85, 0.25, 1] }}
      >
        <p>{title}</p>
        <h2>{state.word || (skipped ? "Turn skipped" : "Clue giver left")}</h2>
        <ol className={s.ranking} aria-label="Points this turn">
          {sorted.map((p) => {
            const artist = p.userId === state.artist;
            const name =
              room.players.find((player) => player.userId === p.userId)?.name ??
              "Left the room";
            const status = artist
              ? state.mode === "draw"
                ? "Drawer"
                : "Writer"
              : !state.word
                ? "Skipped"
                : p.solvedAt !== null
                  ? "Guessed"
                  : "Missed";
            return (
              <li
                key={p.userId}
                data-artist={artist}
                data-solved={p.solvedAt !== null}
              >
                <small>
                  {p.gained
                    ? 1 + sorted.findIndex((other) => other.gained === p.gained)
                    : "–"}
                </small>
                <Face id={p.userId} />
                <span className={s.playerName}>{name}</span>
                {userId === p.userId && <small>you</small>}
                <small className={s.resultStatus}>{status}</small>
                <b>+{p.gained}</b>
              </li>
            );
          })}
        </ol>
      </motion.section>
    </motion.div>
  );
}

export function Standings({ state }: { state: DrawView }) {
  const { room, onBackToRoom } = useInGameRoom();
  const best = Math.max(...state.players.map((p) => p.score));
  const winners = state.players.filter((p) => p.score === best);
  return (
    <div className={s.center}>
      <section className={s.results}>
        <Trophy fill="#ffda53" size={52} />
        <h1>
          {!best
            ? "No words solved"
            : winners.length === 1
              ? (room.players.find((p) => p.userId === winners[0].userId)
                  ?.name ?? "Top scorer") + " wins!"
              : "It’s a tie!"}
        </h1>
        <p>Final scores</p>
        <Scoreboard state={state} />
        <button className={s.primary} onClick={onBackToRoom}>
          {room.matchmade ? "Back to game" : "Back to room"} <ArrowRight />
        </button>
      </section>
    </div>
  );
}
