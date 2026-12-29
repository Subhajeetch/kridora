import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
  Fragment,
  memo,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Check,
  Flame,
  LockKeyhole,
  MessagesSquare,
  Send,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import {
  ROOM_CHAT_MAX_LENGTH,
  type RoomChatMessage,
  type SolverMessage,
  type DrawView,
} from "@kridora/shared";
import { useInGameRoom, useRoomChat } from "@/games/hooks";
import { Face, type TurnProps } from "./panels";
import s from "./game.module.css";

interface LocalGuess {
  text: string;
  time: number;
  close: boolean;
}

// The server bounds reconnect payloads. Keep earlier messages in memory
// for the lifetime of this match, including when the chat dialog is closed.
function useHistory<T extends { id: string }>(recent: T[]) {
  const [history, setHistory] = useState({ recent, all: recent });
  if (history.recent !== recent) {
    const ids = new Set(history.all.map((message) => message.id));
    setHistory({
      recent,
      all: [
        ...history.all,
        ...recent.filter((message) => !ids.has(message.id)),
      ],
    });
  }
  return history.all;
}

const History = createContext<{
  canChat: boolean;
  messages: RoomChatMessage[];
  solverMessages: SolverMessage[];
  privateGuesses: LocalGuess[];
  onPrivate: (entry: LocalGuess) => void;
} | null>(null);

export function MatchChat({
  children,
  state,
}: {
  children: ReactNode;
  state: DrawView | null;
}) {
  const { roomCode } = useInGameRoom();
  const chat = useRoomChat({ roomCode, isVisible: true });
  const [privateGuesses, setPrivateGuesses] = useState<LocalGuess[]>([]);
  const messages = useHistory(chat.messages);
  const solverMessages = useHistory(state?.messages ?? emptyMessages);
  const value = useMemo(
    () => ({
      canChat: chat.canChat,
      messages,
      solverMessages,
      privateGuesses,
      onPrivate: (entry: LocalGuess) =>
        setPrivateGuesses((old) => [...old, entry]),
    }),
    [chat.canChat, messages, solverMessages, privateGuesses],
  );
  return <History.Provider value={value}>{children}</History.Provider>;
}
const emptyMessages: SolverMessage[] = [];

type Audience = "guess" | "room" | "chat";
function Composer({
  audience,
  busy,
  submit,
  state,
  onPrivate,
}: TurnProps & { audience: Audience; onPrivate: (entry: LocalGuess) => void }) {
  const [text, setText] = useState("");
  const privateChat = audience === "chat";
  const guessing = audience === "guess";
  async function send() {
    if (!text.trim() || busy) return;
    const result = await submit({ type: audience, turn: state.turn, text });
    if (result === "private" || result === "private-close") {
      onPrivate({ time: Date.now(), text, close: result === "private-close" });
    }
    if (result) setText((current) => (current === text ? "" : current));
  }
  return (
    <>
      {privateChat && (
        <small className={s.audience}>
          <LockKeyhole size={13} />
          {state.players.some((p) => p.solvedAt !== null)
            ? "Drawer & solvers only"
            : "Only you until someone solves"}
        </small>
      )}
      <form
        className={s.composer}
        data-private={privateChat}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-label={
            privateChat
              ? "Private chat"
              : guessing
                ? "Guess the word"
                : "Room chat"
          }
          placeholder={
            privateChat
              ? "Chat with solvers…"
              : guessing
                ? "Guess or chat…"
                : "Message everyone…"
          }
          autoComplete="off"
          autoCorrect="off"
          enterKeyHint="send"
          maxLength={ROOM_CHAT_MAX_LENGTH}
        />
        <button
          type="submit"
          onPointerDown={(e) => e.preventDefault()}
          disabled={!text.trim() || busy}
          aria-label={
            privateChat
              ? "Send private message"
              : guessing
                ? "Send guess"
                : "Send message"
          }
        >
          <Send />
        </button>
      </form>
    </>
  );
}

// Keep draft updates out of the chat render path.
export const Guesses = memo(
  function Guesses({ state, submit, busy }: TurnProps) {
    const { userId, room, isSpectator } = useInGameRoom();
    const chat = useContext(History)!;
    const feed = useRef<HTMLDivElement>(null);
    const me = state.players.find((p) => p.userId === userId);
    const artist = userId === state.artist;
    const playing = state.phase === "play";
    const privateChat =
      (playing || state.phase === "reveal") && (artist || !!me?.solvedAt);
    const audience = privateChat ? "chat" : playing ? "guess" : "room";
    const name = (id: string) =>
      room.players.find((p) => p.userId === id)?.name ?? "Someone";
    const closeIds = new Set(state.closeIds);
    const entries: {
      key: string;
      id: string;
      text: string;
      time: number;
      kind: string;
      name?: string;
    }[] = [
      ...chat.messages.map((m) => ({
        key: m.id,
        id: m.userId,
        text: m.text,
        time: m.timestamp,
        name: m.name,
        kind: closeIds.has(m.id) ? "close" : "room",
      })),
      ...chat.privateGuesses.map((m) => ({
        key: String(m.time),
        id: userId,
        text: m.text,
        time: m.time,
        kind: m.close ? "local-close" : "local",
      })),
      ...state.solves.map((solve, index) => ({
        key: "solve-" + index,
        id: solve.userId,
        text: "got it!",
        time: solve.time,
        kind: "solve",
      })),
      ...state.votes.reactions.map((reaction) => ({
        key: "reaction-" + reaction.userId,
        id: reaction.userId,
        text:
          reaction.vote === "like"
            ? "liked the drawing"
            : "didn’t like the drawing",
        time: reaction.time,
        kind: reaction.vote,
      })),
      ...chat.solverMessages.map((m) => ({
        key: m.id,
        id: m.userId,
        text: m.text,
        time: m.time,
        kind: "chat",
      })),
      ...(playing
        ? [
            {
              key: state.turn,
              id: state.artist,
              text:
                (artist ? "You’re" : name(state.artist) + " is") +
                (state.mode === "draw" ? " drawing now" : " writing clues now"),
              time: state.startedAt,
              kind: "event",
            },
          ]
        : []),
    ].sort((a, b) => a.time - b.time);
    const last = entries.at(-1);
    const follow = useRef(true);
    useEffect(() => {
      const el = feed.current;
      if (!el) return;
      const bottom = () => {
        el.style.visibility = el.clientHeight < 36 ? "hidden" : "";
        if (follow.current) el.scrollTop = el.scrollHeight;
      };
      const observer = new ResizeObserver(bottom);
      observer.observe(el);
      bottom();
      return () => observer.disconnect();
    }, [last?.key, last?.kind, entries.length]);
    return (
      <section className={s.guesses}>
        <h3>
          <MessagesSquare /> {playing ? "Guesses" : "Chat"}
          {!isSpectator && !chat.canChat && <small>Private guesses</small>}
        </h3>
        <div
          className={s.feed}
          ref={feed}
          onScroll={(e) => {
            const el = e.currentTarget;
            follow.current =
              el.scrollHeight - el.scrollTop - el.clientHeight < 28;
          }}
          role="log"
          aria-label="Chat messages"
        >
          {entries.map((m) =>
            m.kind === "event" ? (
              <p className={s.event} key={m.key}>
                {m.text}
              </p>
            ) : m.kind === "like" || m.kind === "dislike" ? (
              <p className={s.reaction} data-reaction={m.kind} key={m.key}>
                {m.kind === "like" ? (
                  <ThumbsUp aria-hidden="true" />
                ) : (
                  <ThumbsDown aria-hidden="true" />
                )}
                <span>
                  <b>{m.id === userId ? "You" : (m.name ?? name(m.id))}</b>{" "}
                  {m.text}
                </span>
              </p>
            ) : (
              <Fragment key={m.key}>
                <p
                  data-solved={m.kind === "solve"}
                  data-private={m.kind === "chat" || m.kind.startsWith("local")}
                >
                  <Face id={m.id} />
                  <span>
                    <b>{m.id === userId ? "You" : (m.name ?? name(m.id))}</b>{" "}
                    {m.text}
                  </span>
                  {m.kind === "solve" && <Check />}
                  {m.kind.startsWith("local") && (
                    <LockKeyhole aria-label="Only you can see this guess" />
                  )}
                  {m.kind === "chat" && (
                    <LockKeyhole aria-label="Private message" />
                  )}
                </p>
                {(m.kind === "close" || m.kind === "local-close") && (
                  <p className={s.closeGuess}>
                    <Flame fill="#ffbc51" />
                    <span>{m.text} is very close</span>
                  </p>
                )}
              </Fragment>
            ),
          )}
        </div>
        {isSpectator ? null : chat.canChat || audience === "guess" ? (
          <Composer
            key={state.turn + audience}
            state={state}
            submit={submit}
            busy={busy}
            audience={audience}
            onPrivate={chat.onPrivate}
          />
        ) : (
          <div className={s.status}>
            {me?.solvedAt ? (
              <>
                <Check />
                You got it! +{me.gained}
              </>
            ) : artist && playing ? (
              "You’re giving clues"
            ) : (
              "Sign in to chat"
            )}
          </div>
        )}
      </section>
    );
  },
  (prev, next) =>
    prev.busy === next.busy &&
    prev.submit === next.submit &&
    chatKeys.every((key) => prev.state[key] === next.state[key]),
);

const chatKeys = [
  "turn",
  "phase",
  "artist",
  "players",
  "mode",
  "solves",
  "votes",
  "closeIds",
  "startedAt",
] as const satisfies readonly (keyof DrawView)[];
