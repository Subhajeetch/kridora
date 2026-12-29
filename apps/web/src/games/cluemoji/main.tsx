import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CircleHelp,
  CornerDownLeft,
  Flag,
  Minus,
  Plus,
  Tag,
  Timer,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { CLUEMOJI_LIMITS, type CluemojiView } from "@kridora/shared";
import { useGameAudio, useInGameRoom } from "../hooks";
import type { GameComponentProps } from "../types";
import { useMatch, useViewport } from "./useMatch";
import { Chat, Face, Scores } from "./Social";
import s from "./game.module.css";
import "@fontsource/noto-color-emoji";

type Match = ReturnType<typeof useMatch>;
type PanelProps = { state: CluemojiView; match: Match };

function Popup({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={s.popup}
      onClose={close}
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
      <button className={s.close} aria-label="Close" onClick={close}>
        <X />
      </button>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

function Header({ state, solves }: Pick<Match, "state" | "solves">) {
  const { room, game, onBackToRoom, isSpectator } = useInGameRoom();
  const { isMuted, toggleMute } = useGameAudio();
  const [popup, setPopup] = useState<"Players" | "How to play">();
  if (isSpectator) return <div className={s.watching} />;
  return (
    <header className={s.header}>
      <h1>
        <Flag aria-hidden />
        {state?.round ? (
          <>
            Round {state.round} <span>/ {state.settings.rounds}</span>
          </>
        ) : state ? (
          String(state.settings.rounds) + " rounds"
        ) : (
          "Connecting…"
        )}
      </h1>
      {state && (
        <div className={s.mobile}>
          <button
            aria-label={`Players (${state.players.length})`}
            onClick={() => setPopup("Players")}
          >
            <Users />
            {state.players.length}
          </button>
          <div className={s.bursts} aria-hidden>
            {solves.map((id) => (
              <div key={id} className={s.avatar}>
                <Face id={id} />
                <Check />
              </div>
            ))}
          </div>
        </div>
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
      <button
        onClick={onBackToRoom}
        aria-label={room.matchmade ? "Leave match" : "Back to room"}
      >
        <ArrowLeft />
        <span>{room.matchmade ? "Leave" : "Room"}</span>
      </button>
      {popup && state && (
        <Popup title={popup} close={() => setPopup(undefined)}>
          {popup === "Players" ? (
            <Scores state={state} solves={solves} />
          ) : (
            game.howToPlay?.map((step) => (
              <section key={step.step}>
                <h3>{step.title}</h3>
                <p>{step.description}</p>
              </section>
            ))
          )}
        </Popup>
      )}
    </header>
  );
}

function Setup({ state, match }: PanelProps) {
  const { room, owner, userId, isSpectator } = useInGameRoom();
  const host = !isSpectator && !room.matchmade && room.ownerId === userId;
  const [draft, setDraft] = useState<CluemojiView["settings"]>();
  const settings = host && draft ? draft : state.settings;
  function save(updated = settings) {
    if (match.busy) return;
    setDraft(undefined);
    if (
      updated.rounds === state.settings.rounds &&
      updated.seconds === state.settings.seconds
    )
      return;
    void match.submit({ type: "settings", settings: updated });
  }
  return (
    <section className={s.setup}>
      <h2>Match settings</h2>
      {(["rounds", "seconds"] as const).map((key) => {
        const label = key === "rounds" ? "Rounds" : "Seconds per word";
        const { min, max } = CLUEMOJI_LIMITS[key];
        const adjust = (change: number) =>
          save({ ...settings, [key]: settings[key] + change });
        return (
          <div key={key} className={s.rule}>
            <label htmlFor={key}>
              {key === "rounds" ? <Flag /> : <Timer />}
              {label}
              <b>{settings[key]}</b>
            </label>
            {host && (
              <div>
                <button
                  aria-label={"Decrease " + label}
                  disabled={settings[key] === min || match.busy}
                  onClick={() => adjust(-1)}
                >
                  <Minus />
                </button>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={settings[key]}
                  style={
                    {
                      "--fill":
                        (100 * (settings[key] - min)) / (max - min) + "%",
                    } as CSSProperties
                  }
                  id={key}
                  disabled={match.busy}
                  onChange={(e) =>
                    setDraft({ ...settings, [key]: e.target.valueAsNumber })
                  }
                  onPointerUp={() => save()}
                  onPointerCancel={() => setDraft(undefined)}
                  onKeyUp={() => save()}
                  onBlur={() => save()}
                />
                <button
                  aria-label={"Increase " + label}
                  disabled={settings[key] === max || match.busy}
                  onClick={() => adjust(1)}
                >
                  <Plus />
                </button>
              </div>
            )}
          </div>
        );
      })}
      {host ? (
        <button
          className={s.primary}
          disabled={match.busy || state.pausedAt !== null}
          onClick={() => void match.submit({ type: "start" })}
        >
          Start match <ArrowRight />
        </button>
      ) : (
        <p>Waiting for {owner?.name ?? "the host"} to start…</p>
      )}
      {state.pausedAt !== null && <p>Waiting for a player to reconnect…</p>}
    </section>
  );
}

function Guess({ state, match }: PanelProps) {
  const { userId, isSpectator } = useInGameRoom();
  const [word, setWord] = useState("");
  const [miss, setMiss] = useState("");
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const gained = state.players.find((p) => p.userId === userId)?.gained;
  const locked =
    state.phase !== "playing" ||
    !!gained ||
    isSpectator ||
    state.pausedAt !== null ||
    !match.seconds;
  useEffect(() => {
    if (
      !locked &&
      window.matchMedia("(pointer:fine)").matches &&
      document.activeElement === document.body
    )
      input.current?.focus({ preventScroll: true });
  }, [locked]);
  return (
    <form
      className={s.guess}
      data-correct={!!gained}
      onSubmit={async (e) => {
        e.preventDefault();
        if (locked || match.busy) return;
        input.current?.focus();
        if (word.length !== state.letters) {
          setMiss("Try a " + state.letters + "-letter word.");
          return;
        }
        const reply = await match.submit({
          type: "guess",
          turn: state.turn,
          word,
        });
        if (reply === "miss") {
          setMiss(word.toUpperCase() + " is incorrect. Try again!");
          setWord("");
          setCursor(0);
        }
      }}
    >
      <label className={s.letters} data-miss={!!miss}>
        {Array.from({ length: state.letters }, (_, i) => (
          <span
            key={i}
            aria-hidden
            data-next={i === cursor}
            data-filled={!!word[i]}
          >
            {word[i]}
          </span>
        ))}
        <input
          ref={input}
          aria-label={"Guess a " + state.letters + "-letter word"}
          value={word}
          onSelect={(e) =>
            setCursor(e.currentTarget.selectionStart ?? word.length)
          }
          maxLength={state.letters}
          disabled={locked}
          readOnly={match.busy}
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          enterKeyHint="go"
          onChange={(e) => {
            const letters = e.target.value.replace(/[^a-z]/gi, "");
            setWord(letters);
            setCursor(e.target.selectionStart ?? letters.length);
            setMiss("");
            match.setError("");
          }}
        />
      </label>
      <div className={s.feedback} role="status" data-error={!!miss && !gained}>
        {gained
          ? "You guessed it!"
          : isSpectator
            ? "Spectating"
            : miss || "Type your guess"}
      </div>
      {gained ? (
        <div className={s.solved}>
          <Check /> +{gained} points
        </div>
      ) : (
        !isSpectator && (
          <button
            className={s.primary}
            disabled={locked || match.busy}
            onMouseDown={(e) => e.preventDefault()}
          >
            Guess <CornerDownLeft size={20} />
          </button>
        )
      )}
    </form>
  );
}

function Puzzle({ state, match }: PanelProps) {
  const { seconds, left } = match;
  return (
    <section className={s.puzzle}>
      <div
        className={s.clock}
        data-low={seconds <= 8 && state.phase === "playing"}
      >
        <div>
          <i
            style={{
              transform:
                "scaleX(" +
                (state.phase === "playing"
                  ? left / (state.settings.seconds * 1000)
                  : 0) +
                ")",
            }}
          />
        </div>
        <strong>
          <Timer />
          {state.phase === "playing" ? seconds : 0}s
        </strong>
      </div>
      <div className={s.clue} key={state.turn}>
        <h2>
          <Tag size={16} />
          {state.category}
        </h2>
        <div className={s.tiles} data-count={state.emojis.length}>
          {state.emojis.map((emoji, i) => (
            <span key={i}>{emoji}</span>
          ))}
        </div>
        {state.pausedAt !== null ? (
          <p role="status">Waiting for another player to reconnect…</p>
        ) : (
          <Guess state={state} match={match} />
        )}
      </div>
    </section>
  );
}

function Results({ state, match }: PanelProps) {
  const { userId, isSpectator, room, onBackToRoom } = useInGameRoom();
  const finished = state.phase === "finished";
  const best = Math.max(...state.players.map((p) => p.score));
  const winners = state.players.filter((p) => p.score === best);
  const winner = room.players.find((p) => p.userId === winners[0]?.userId);
  const gained = state.players.find((p) => p.userId === userId)?.gained;
  return (
    <div
      className={s.overlay}
      aria-live="polite"
      key={state.phase}
      role="dialog"
      aria-modal="true"
      aria-label={finished ? "Final scores" : "Round results"}
    >
      <section className={s.results}>
        {finished ? (
          <>
            <Trophy size={52} fill="#ffce38" />
            <h2>
              {winners.length > 1
                ? "It’s a tie!"
                : winner?.userId === userId
                  ? "You win!"
                  : (winner?.name ?? "Player") + " wins!"}
            </h2>
            <p>Final scores</p>
          </>
        ) : (
          <>
            <p className={s.roundNumber}>Round {state.round}</p>
            <h2>
              <span className="sr-only">The word was </span>
              {state.answer}
            </h2>
            {!isSpectator && <strong>You earned +{gained ?? 0} points</strong>}
          </>
        )}
        <Scores state={state} round={!finished} />
        {finished ? (
          !room.matchmade && (
            <button className={s.primary} onClick={onBackToRoom}>
              Return to room <ArrowRight />
            </button>
          )
        ) : (
          <p>
            {state.round === state.settings.rounds
              ? "Final scores"
              : "Next round"}{" "}
            in {match.seconds}s
          </p>
        )}
      </section>
    </div>
  );
}

export default function Cluemoji({ userId, room }: GameComponentProps) {
  const match = useMatch(userId);
  const { state, error } = match;
  const screen = useViewport();
  const results =
    state &&
    (state.phase === "finished" ||
      (state.phase === "reveal" && state.pausedAt === null));
  return (
    <div ref={screen} className={s.game}>
      <div className={s.frame} inert={!!results}>
        <Header
          key={results ? "recap" : "play"}
          state={state}
          solves={match.solves}
        />
        {state ? (
          <div className={s.grid}>
            <aside className={s.players}>
              <h2>
                <Users />
                Players <span>{state.players.length}</span>
              </h2>
              <Scores state={state} solves={match.solves} />
            </aside>
            {state.phase === "setup" ? (
              <Setup key={room.ownerId} state={state} match={match} />
            ) : (
              <Puzzle state={state} match={match} />
            )}
            <Chat notices={state.notices} />
          </div>
        ) : (
          <button className={s.primary} onClick={match.refresh}>
            Connecting · Retry
          </button>
        )}
      </div>
      {results && <Results state={state} match={match} />}
      {error && (
        <button className={s.error} role="alert" onClick={match.refresh}>
          {error} · Refresh
        </button>
      )}
    </div>
  );
}
