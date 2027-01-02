import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Dices,
  Ghost,
  Heart,
  LockKeyhole,
  PencilLine,
  Send,
  Sparkles,
  Star,
  Timer,
  Trophy,
  WifiOff,
} from "lucide-react";
import {
  FATE,
  fateSpeech,
  type FateAction,
  type FateIssue,
  type FatePlayer,
  type FateView,
} from "@kridora/shared";
import { useCountdown } from "@/hooks/useCountdown";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { RequestError, request, socket } from "@/lib/socket";
import { useRealtime } from "@/providers/realtime-context";
import { useInGameRoom } from "../hooks";
import { Pip } from "./Pip";
import { Stage } from "./Stage";
import { useMixer } from "./sound";
import css from "./game.module.css";

const issues: Record<FateIssue, string> = {
  NO_PLANS: "Time’s up. Nobody sent a plan.",
  AI_OFFLINE: "Pip is offline. No stars this round.",
  AI_TIMEOUT: "Pip ran out of time. Round skipped.",
  AI_BUSY: "Pip’s busy right now. Round skipped.",
  AI_INVALID: "Some verdicts were incomplete. Round skipped.",
  AI_UNAVAILABLE: "Pip lost connection. Round skipped.",
};
function message(error: unknown) {
  if (error instanceof RequestError) {
    if (error.code === "TIMEOUT" || error.code === "OFFLINE")
      return "Connection lost. Check your plan when you’re back.";
    if (error.code === "RATE_LIMITED") return "Give it a moment and try again.";
    if (
      error.code === "VALIDATION_ERROR" ||
      error.code === "CONFLICT" ||
      error.code === "FORBIDDEN"
    )
      return error.message;
  }
  return "Couldn’t sync the game. Try refreshing.";
}
function useGame() {
  const [state, setState] = useState<FateView>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const last = useRef<FateView | null>(null);
  const receive = useCallback((s: FateView) => {
    if (last.current && last.current.serverTime > s.serverTime) return;
    last.current = s;
    setState(s);
    setError("");
  }, []);
  const refresh = useCallback(() => {
    if (last.current?.phase === "finished") return;
    void request("fatebyai:get-state", {})
      .then(receive)
      .catch((err) => {
        if (last.current?.phase !== "finished") setError(message(err));
      });
  }, [receive]);
  useEffect(() => {
    socket.on("fatebyai:state", receive);
    socket.on("connect", refresh);
    refresh();
    return () => {
      socket.off("fatebyai:state", receive);
      socket.off("connect", refresh);
    };
  }, [receive, refresh]);
  async function send(action: FateAction) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("fatebyai:action", action);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return { state, busy, error, send, refresh };
}

function useDelivery(
  s: FateView | undefined,
  offset: number,
  speak: (word: string, i: number) => void,
) {
  const reveal = s?.reveal;
  const start = s?.startedAt;
  const reading = s?.phase === "reading";
  const script = useMemo(
    () => (reveal ? fateSpeech(reveal.lines, reveal.plan).words : []),
    [reveal],
  );
  const [time, setTime] = useState(0);
  useEffect(() => {
    if (!reading || !start) return;
    let id: number;
    let last = -1;
    function seek() {
      const now = Date.now() + offset;
      const index = script.findLastIndex(
        (w) => start !== undefined && w.at <= now - start,
      );
      const current = script[index];
      if (current && start && index !== last && now - start - current.at < 100)
        speak(current.word, index);
      last = index;
      setTime(now);
      if (start && now - start < (script.at(-1)?.at ?? 0) + 200)
        id = window.setTimeout(seek, 40);
    }
    id = window.setTimeout(seek, 0);
    return () => clearTimeout(id);
  }, [offset, reading, script, speak, start]);
  const elapsed = time - (start ?? 0);
  const at = script.findLastIndex((w) => w.at <= elapsed);
  const speaking = reading && at >= 0 && elapsed - script[at]!.at < 175;
  return { speaking, script, elapsed: reading ? elapsed : Infinity };
}

function Face({ player }: { player: FatePlayer }) {
  return (
    <span className={css.face}>
      {player.image ? (
        <img src={player.image} alt="" />
      ) : (
        player.name.slice(0, 1).toUpperCase()
      )}
    </span>
  );
}
function StarCount({ count }: { count: number }) {
  return (
    <span className={css.stars}>
      <Star fill="currentColor" aria-label="stars" />
      {count}
    </span>
  );
}
function Crew({ s }: { s: FateView }) {
  const { userId, room } = useInGameRoom();
  return (
    <ol className={css.crew} aria-label="Players">
      {s.players.map((p) => {
        const active = s.chooser === p.userId || s.reveal?.userId === p.userId;
        const offline =
          room.players.find((other) => other.userId === p.userId)?.connected ===
          false;
        return (
          <li
            key={p.userId}
            data-active={active}
            data-me={userId === p.userId}
            title={p.name}
          >
            <Face player={p} />
            <strong>{p.userId === userId ? "You" : p.name}</strong>
            <StarCount count={p.score} />
            {offline ? (
              <i aria-label="Offline">
                <WifiOff />
              </i>
            ) : (
              p.ready &&
              s.phase === "write" && (
                <i aria-label="Locked in">
                  <Check />
                </i>
              )
            )}
          </li>
        );
      })}
    </ol>
  );
}

type Panel = {
  s: FateView;
  seconds: number;
  busy: boolean;
  send: (input: FateAction) => Promise<void>;
};
function Editor({
  s,
  seconds,
  busy,
  send,
  back,
}: Panel & { back?: () => void }) {
  const [text, setText] = useState("");
  const max = back ? FATE.scenario : FATE.plan;
  const valid = text.trim().length >= (back ? 10 : 2);
  return (
    <form
      className={css.editor}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy)
          void send({ type: back ? "custom" : "plan", turn: s.turn, text });
      }}
    >
      <div>
        <textarea
          aria-label={back ? "Custom scenario" : "Survival plan"}
          value={text}
          placeholder={
            back
              ? "The last bus just turned into a dragon…"
              : "How do you survive?"
          }
          onChange={(e) => setText(e.target.value)}
          maxLength={max}
          rows={3}
          onKeyDown={(e) => {
            if (
              e.key === "Enter" &&
              !e.shiftKey &&
              !e.nativeEvent.isComposing
            ) {
              e.preventDefault();
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <span>
          <b className={css.timeLeft}>{seconds}s left · </b>
          {text.length} / {max}
        </span>
      </div>
      <footer onMouseDown={(e) => e.preventDefault()}>
        {back ? (
          <button type="button" onClick={back}>
            <ArrowLeft />
            Cards
          </button>
        ) : (
          <small>
            <LockKeyhole />
            Private until judging
          </small>
        )}
        <button type="submit" className={css.primary} disabled={!valid || busy}>
          {back ? "Start round" : "Lock in"} <Send />
        </button>
      </footer>
    </form>
  );
}
function Choose({ s, ...props }: Panel) {
  const { userId, isSpectator } = useInGameRoom();
  const [custom, setCustom] = useState(false);
  const picking = s.chooser === userId && !isSpectator;
  const owner = s.players.find((p) => p.userId === s.chooser);
  if (picking && custom)
    return (
      <>
        <div className={css.tag}>
          <PencilLine />
          Your scenario
        </div>
        <h2>What could go wrong?</h2>
        <p>Give everyone the same problem. Use at least 10 characters.</p>
        <Editor s={s} {...props} back={() => setCustom(false)} />
      </>
    );
  return (
    <>
      <div className={css.tag}>
        <Dices />
        Scenario
      </div>
      <h2>
        {picking ? "Pick a disaster" : (owner?.name ?? "Pip") + " is picking…"}
      </h2>
      <div className={css.choices}>
        {s.options.map((label, index) => (
          <button
            key={label}
            disabled={!picking || props.busy}
            onClick={() =>
              void props.send({ type: "pick", turn: s.turn, index })
            }
          >
            <b>{index + 1}</b>
            <span>{label}</span>
            {picking && <ChevronRight />}
          </button>
        ))}
      </div>
      {picking ? (
        <button className={css.custom} onClick={() => setCustom(true)}>
          <PencilLine /> Write your own
        </button>
      ) : (
        <small>First card wins if time runs out.</small>
      )}
    </>
  );
}

function Write({ s, ...props }: Panel) {
  const { isSpectator } = useInGameRoom();
  const count = s.players.filter((p) => p.ready).length;
  return (
    <>
      <div className={css.tag}>
        <Sparkles />
        The scenario
      </div>
      <h2 className={css.scenario}>{s.scenario}</h2>
      <p className={css.item}>
        In your pocket <b>{s.item}</b>
        <span>
          +1 <Star fill="currentColor" /> if it helps
        </span>
      </p>
      {isSpectator || s.own ? (
        <div className={css.locked}>
          {s.own && <blockquote>{s.own}</blockquote>}
          <strong>
            {s.own ? (
              <>
                <Check /> Plan locked
              </>
            ) : (
              "Spectating"
            )}
          </strong>
          <span>
            {count} of {s.players.length} ready
          </span>
        </div>
      ) : (
        <Editor s={s} {...props} />
      )}
    </>
  );
}

function Verdict({
  s,
  delivery,
  still,
}: {
  s: FateView;
  delivery: ReturnType<typeof useDelivery>;
  still: boolean;
}) {
  const v = s.reveal!;
  const player = s.players.find((p) => p.userId === v.userId);
  return (
    <>
      <div className={css.tag}>
        Verdict {v.index} / {v.total}
      </div>
      <div className={css.quote}>
        {player && <Face player={player} />}
        <div>
          <strong>{player?.name ?? "Player left"}</strong>
          <blockquote>{v.plan}</blockquote>
        </div>
      </div>
      <div className={css.words} aria-live="polite" aria-atomic>
        {v.lines.map((line, row) => (
          <p key={row} aria-label={line}>
            {delivery.script
              .filter((w) => w.row === row)
              .map((w) => (
                <span
                  key={w.at}
                  aria-hidden
                  data-visible={still || delivery.elapsed >= w.at}
                >
                  {w.word}{" "}
                </span>
              ))}
          </p>
        ))}
      </div>
      <div className={css.decision}>
        {v.survived !== null ? (
          <strong data-live={v.survived} role="status">
            {v.survived ? (
              <>
                <Heart fill="currentColor" />
                Survived!
                {player?.gained ? (
                  <span>
                    +{player.gained}
                    <Star fill="currentColor" />
                  </span>
                ) : null}
              </>
            ) : (
              <>
                <Ghost /> Didn’t make it!
              </>
            )}
          </strong>
        ) : (
          <span className={css.dots} aria-label="Speaking">
            <i />
            <i />
            <i />
          </span>
        )}
      </div>
    </>
  );
}

function Board({ s }: { s: FateView }) {
  const { userId, room, onBackToRoom } = useInGameRoom();
  const ordered = [...s.players].sort((a, b) => b.score - a.score);
  const done = s.phase === "finished";
  const tie = ordered[0]?.score === ordered[1]?.score;
  return (
    <>
      <div className={css.tag}>
        <Trophy />
        {done ? "Final scores" : "Round " + s.round}
      </div>
      <h2>
        {!done
          ? "Standings"
          : !ordered[0]?.score
            ? "No stars this time"
            : tie
              ? "It’s a tie!"
              : ordered[0].name + " wins!"}
      </h2>
      {s.issue && (
        <p role="status" className={css.issue}>
          {issues[s.issue]}
        </p>
      )}
      <ol className={css.board}>
        {ordered.map((p) => (
          <li key={p.userId} data-me={p.userId === userId}>
            <b>{ordered.findIndex((q) => p.score === q.score) + 1}</b>
            <Face player={p} />
            <strong>
              {p.name}
              {p.userId === userId ? " (you)" : ""}
            </strong>
            {!done && <small>{p.ready ? "+" + p.gained : "No plan"}</small>}
            <StarCount count={p.score} />
          </li>
        ))}
      </ol>
      {done ? (
        <button className={css.primary} onClick={onBackToRoom}>
          <ArrowLeft />
          {room.matchmade ? "Back to game" : "Back to room"}
        </button>
      ) : (
        <small>
          {s.round === s.settings.rounds ? "Final scores" : "Next round"}{" "}
          <ArrowRight />
        </small>
      )}
    </>
  );
}

function Intro({ s, offset }: { s: FateView; offset: number }) {
  const [delay] = useState(() =>
    Math.max(0, Date.now() + offset - s.startedAt),
  );
  if (delay >= FATE.introMs) return null;
  return (
    <div className={css.intro} style={{ animationDelay: -delay + "ms" }}>
      <h2 style={{ animationDelay: -delay + "ms" }}>
        {s.phase === "pick" || s.settings.scenarios === "random"
          ? "Round " + s.round
          : "Scenario!"}
      </h2>
    </div>
  );
}

export default function FateByAI() {
  const { state: s, busy, error, send, refresh } = useGame();
  const { clockOffset } = useRealtime();
  const { play, speak } = useMixer(s);
  const still = useMediaQuery("(prefers-reduced-motion: reduce)");
  const delivery = useDelivery(s, clockOffset, speak);
  const timed = s?.phase === "pick" || s?.phase === "write";
  const remaining = useCountdown(timed ? s.deadline : null, clockOffset);
  const seconds = timed
    ? Math.min(
        remaining ?? 0,
        s.phase === "pick" ? FATE.pickMs / 1000 : s.settings.seconds,
      )
    : 0;
  const own = s?.own;
  useEffect(() => {
    if (timed && seconds > 0 && seconds <= 5 && !own) play("tick");
  }, [timed, seconds, play, own]);
  useEffect(() => {
    if (own && timed) play("lock");
  }, [own, play, timed]);
  const clock = s && (
    <>
      <strong className={css.round}>
        Round {s.round}
        <span> / {s.settings.rounds}</span>
      </strong>
      {timed && (
        <b className={css.clock} data-hurry={seconds <= 5}>
          <Timer />
          {seconds}s
        </b>
      )}
    </>
  );
  const results = s?.phase === "finished" || s?.phase === "recap";
  return (
    <Stage finished={s?.phase === "finished"} clock={clock}>
      {s ? (
        <>
          <main className={css.scene}>
            <Pip state={s} speaking={delivery.speaking} still={still} />
            <section
              className={css.panel}
              data-phase={s.phase}
              data-long={
                s.reveal
                  ? s.reveal.plan.length + s.reveal.lines.join(" ").length > 170
                  : s.scenario.length > 105
              }
              key={s.turn + (s.reveal?.userId ?? s.phase)}
            >
              {s.phase === "pick" && (
                <Choose s={s} seconds={seconds} send={send} busy={busy} />
              )}
              {s.phase === "write" && (
                <Write s={s} seconds={seconds} send={send} busy={busy} />
              )}
              {s.phase === "judging" && (
                <div className={css.thinking} role="status">
                  <span className={css.dots}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <h2>Pip is judging…</h2>
                  <p>Checking the odds of getting out of this one.</p>
                </div>
              )}
              {s.reveal && <Verdict s={s} delivery={delivery} still={still} />}
              {results && <Board s={s} />}
            </section>
          </main>
          {!results && <Crew s={s} />}
          {timed && <Intro s={s} offset={clockOffset} key={s.turn + s.phase} />}
          {s.issue === "AI_OFFLINE" && !results && (
            <div className={css.error}>Offline rehearsal · No points</div>
          )}
        </>
      ) : (
        <div className={css.connect}>Joining the game…</div>
      )}
      {error && (
        <div className={css.error} role="alert">
          {error} <button onClick={refresh}>Refresh</button>
        </div>
      )}
    </Stage>
  );
}
