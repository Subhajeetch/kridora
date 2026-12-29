import { memo, useEffect, useRef, useState } from "react";
import {
  Check,
  CircleCheck,
  MessagesSquare,
  Send,
  Star,
  WifiOff,
} from "lucide-react";
import { ROOM_CHAT_MAX_LENGTH, type CluemojiView } from "@kridora/shared";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useInGameRoom, useRoomChat } from "../hooks";
import s from "./game.module.css";

export function Face({ id }: { id: string }) {
  const { room } = useInGameRoom();
  const player = room.players.find((p) => p.userId === id);
  return (
    <Avatar className={s.face}>
      {player?.image && <AvatarImage src={player.image} alt="" />}
      <AvatarFallback>
        {player?.name.slice(0, 1).toUpperCase() ?? "?"}
      </AvatarFallback>
    </Avatar>
  );
}

export const Scores = memo(function Scores({
  state,
  solves = [],
  round = false,
}: {
  state: CluemojiView;
  solves?: string[];
  round?: boolean;
}) {
  const { room, userId } = useInGameRoom();
  const field = round ? "gained" : "score";
  const ranked = [...state.players].sort((a, b) => b[field] - a[field]);
  return (
    <ol className={s.scores}>
      {ranked.map((p) => {
        const profile = room.players.find((other) => other.userId === p.userId);
        const rank = ranked.findIndex((q) => q[field] === p[field]) + 1;
        const solved = p.gained > 0 && state.phase !== "finished" && !round;
        return (
          <li
            key={p.userId}
            data-live={solves.includes(p.userId)}
            data-solved={solved}
            data-me={p.userId === userId}
          >
            <span className={s.rank}>{p[field] ? rank : "–"}</span>
            <div className={s.avatar}>
              <Face id={p.userId} />
              {solved && <Check aria-label="Solved" />}
            </div>
            <div className={s.name}>
              <strong>{profile?.name ?? "Left the room"}</strong>
              {userId === p.userId && <small>You</small>}
            </div>
            {!profile?.connected && <WifiOff size={16} aria-label="Offline" />}
            <b>
              {round ? "+" : <Star size={17} fill="#ffbc39" stroke="none" />}
              {p[field]}
            </b>
          </li>
        );
      })}
    </ol>
  );
});

export const Chat = memo(function Chat({
  notices,
}: Pick<CluemojiView, "notices">) {
  const { room, roomCode, isSpectator } = useInGameRoom();
  const chat = useRoomChat({
    roomCode: room.watchingFriend ? null : roomCode,
    isVisible: true,
  });
  const [text, setText] = useState("");
  const log = useRef<HTMLDivElement>(null);
  const sticky = useRef(true);
  useEffect(() => {
    const el = log.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (sticky.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const entries = [...chat.messages, ...notices].sort(
    (a, b) => a.timestamp - b.timestamp,
  );
  const latest = entries.at(-1);
  useEffect(() => {
    const el = log.current;
    if (el && sticky.current) el.scrollTop = el.scrollHeight;
  }, [latest]);
  return (
    <aside className={s.chat}>
      <h2>
        <MessagesSquare />
        Room chat
      </h2>
      <div
        role="log"
        ref={log}
        className={s.log}
        onScroll={(e) => {
          const el = e.currentTarget;
          sticky.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 40;
        }}
      >
        {!entries.length && (
          <div className={s.empty}>
            <MessagesSquare size={32} />
            {chat.canChat
              ? "Say hi to the room!"
              : "See who solves each clue here."}
          </div>
        )}
        {entries.map((entry) =>
          "text" in entry ? (
            <p key={entry.id}>
              <strong>{entry.name}</strong> {entry.text}
            </p>
          ) : (
            <p className={s.notice} key={entry.round + "-" + entry.userId}>
              <CircleCheck size={17} strokeWidth={3} />
              <span>{entry.name} guessed the word</span>
            </p>
          ),
        )}
      </div>
      {chat.error && <small role="alert">{chat.error}</small>}
      {chat.canChat && !isSpectator ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (chat.sending || !text.trim()) return;
            sticky.current = true;
            if (await chat.sendMessage(text))
              setText((curr) => (curr === text ? "" : curr));
          }}
        >
          <input
            aria-label="Room message"
            maxLength={ROOM_CHAT_MAX_LENGTH}
            placeholder="Message the room…"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              chat.clearError();
            }}
          />
          <button
            aria-label="Send message"
            disabled={!text.trim() || chat.sending}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Send size={19} />
          </button>
        </form>
      ) : (
        <div className={s.readOnly}>
          {isSpectator ? "Watching this match" : "Sign in to chat"}
        </div>
      )}
    </aside>
  );
});
