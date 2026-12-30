import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import {
  ArrowLeft,
  Check,
  Crosshair,
  MessagesSquare,
  Plane,
  Send,
  Snowflake,
  Trophy,
  X,
} from "lucide-react";
import { ROOM_CHAT_MAX_LENGTH } from "@kridora/shared";
import {
  fleet,
  skillAt,
  skills,
  stationary,
  type Move,
  type Pilot,
  type TankAction,
  type TankView,
} from "@kridora/shared/games/tank";
import { describeError, request, socket } from "@/lib/socket";
import { useCountdown } from "@/hooks/useCountdown";
import { useRealtime } from "@/providers/realtime-context";
import { useInGameRoom, useRoomChat } from "../hooks";
import { colors } from "./art";
import { Selection } from "./Selection";
import { Ability } from "./Ability";
import { Viewport } from "./Viewport";
import { projection, renderer } from "./render";
import { useMixer, type Play } from "./sound";
import css from "./tank.module.css";

function useBattle(play: Play) {
  const [state, setState] = useState<TankView>();
  const prev = useRef<TankView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const receive = useCallback(
    (s: TankView) => {
      const old = prev.current;
      if (old && old.serverTime > s.serverTime) return;
      if (s.warning && !old?.warning) play("alarm");
      if (s.phase === "plan" && old?.phase !== s.phase) play("start");
      if (s.phase === "finished" && old?.phase !== s.phase) play("finish");
      if (old?.turn === s.turn && s.ready.length > old.ready.length)
        play("ready");
      prev.current = s;
      setState(s);
      setError("");
    },
    [play],
  );
  const refresh = useCallback(() => {
    if (prev.current?.phase === "finished") return;
    void request("tank:get-state", {})
      .then(receive)
      .catch((e) => setError(describeError(e)));
  }, [receive]);
  useEffect(() => {
    socket.on("tank:state", receive);
    socket.on("connect", refresh);
    refresh();
    return () => {
      socket.off("tank:state", receive);
      socket.off("connect", refresh);
    };
  }, [receive, refresh]);
  const send = async (action: TankAction) => {
    if (busy) return;
    setBusy(true);
    try {
      await request("tank:action", action);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };
  return { state, error, busy, send, refresh };
}
export type Panel = {
  s: TankView;
  me?: Pilot;
  play: Play;
  send: (input: TankAction) => Promise<void>;
  busy: boolean;
};
function Chat() {
  const { roomCode, isSpectator, room } = useInGameRoom();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const chat = useRoomChat({
    roomCode: room.watchingFriend ? null : roomCode,
    isVisible: open,
  });
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [open, chat.messages]);
  if (!chat.canChat) return null;
  return (
    <>
      <button
        className={css.chatToggle}
        aria-label="Room chat"
        onClick={() => setOpen(!open)}
      >
        <MessagesSquare />
        {chat.unreadCount || null}
      </button>
      {open && (
        <aside className={css.chat}>
          <strong>
            Room chat
            <button aria-label="Close chat" onClick={() => setOpen(false)}>
              <X />
            </button>
          </strong>
          <div ref={log}>
            {!chat.messages.length && "No messages yet."}
            {chat.messages.map((m) => (
              <p key={m.id}>
                <b>{m.name} </b>
                {m.text}
              </p>
            ))}
          </div>
          {chat.error && <small role="alert">{chat.error}</small>}
          {!isSpectator && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (
                  !chat.sending &&
                  text.trim() &&
                  (await chat.sendMessage(text))
                )
                  setText((curr) => (curr === text ? "" : curr));
              }}
            >
              <input
                placeholder="Message the room…"
                aria-label="Room message"
                maxLength={ROOM_CHAT_MAX_LENGTH}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <button aria-label="Send">
                <Send />
              </button>
            </form>
          )}
        </aside>
      )}
    </>
  );
}
function Field({
  s,
  move,
  aim,
  play,
}: {
  s: TankView;
  move: Move;
  aim?: (m: Move) => void;
  play: Play;
}) {
  const { userId } = useInGameRoom();
  const { clockOffset } = useRealtime();
  const canvas = useRef<HTMLCanvasElement>(null);
  const current = useRef(move);
  useLayoutEffect(() => {
    current.current = move;
  }, [move]);
  useLayoutEffect(() => {
    const element = canvas.current!;
    function resize() {
      const { width, height } = element.getBoundingClientRect();
      const ratio = Math.min(devicePixelRatio, 2560 / width, 1600 / height);
      element.width = Math.max(1, Math.round(width * ratio));
      element.height = Math.max(1, Math.round(height * ratio));
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const draw = renderer(ctx, s, userId, play, clockOffset);
    let id = 0;
    function frame(ms: number) {
      draw(current.current, ms);
      id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [s, userId, play, clockOffset]);
  function pointer(e: PointerEvent<HTMLCanvasElement>) {
    const me = s.arena.players.find((p) => p.id === userId);
    if (!aim || !me || !e.isPrimary || stationary(skillAt(me, move))) return;
    const b = e.currentTarget.getBoundingClientRect();
    const { scale, top } = projection(b.width, b.height);
    const dx = e.clientX - b.left - me.x * scale,
      dy = me.y * scale + top - e.clientY + b.top;
    if (Math.hypot(dx, dy) < 4) return;
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (Math.abs(current.current.angle - angle) < 0.04) return;
    current.current = { ...move, angle };
    aim(current.current);
  }
  return (
    <canvas
      ref={canvas}
      className={css.field}
      data-aiming={!!aim}
      aria-label="Battlefield. Tap or drag to aim."
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0 || !aim) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        pointer(e);
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pointer(e);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) pointer(e);
      }}
    />
  );
}
function Battle({
  s,
  me,
  play,
  busy,
  send,
  seconds,
}: Panel & { seconds: number }) {
  const [choice, set] = useState<Move>(() => ({
    angle: (me?.x ?? 0) < 720 ? 24 : 156,
    slot: 1,
  }));
  const usable = (i: number) => !!me && !me.cool[i] && !me.frozen.includes(i);
  const move =
    s.own ??
    (usable(choice.slot)
      ? choice
      : { ...choice, slot: [1, 0, 2, 3].find(usable) ?? -1 });
  const active = !!me?.hp && s.phase === "plan" && !s.own && !busy;
  const aim = (m: Move) => {
    play("aim");
    set(m);
  };
  const choose = (slot: number) => {
    if (!active || !usable(slot)) return;
    play("select");
    set({ ...move, slot });
  };
  function lock() {
    if (active && move.slot >= 0)
      void send({ type: "lock", turn: s.turn, ...move });
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !active ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector("dialog[open]") ||
        e.target instanceof HTMLInputElement
      )
        return;
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) lock();
      else if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (
        e.key.startsWith("Arrow") &&
        me &&
        move.slot >= 0 &&
        !stationary(skillAt(me, move))
      ) {
        e.preventDefault();
        const change = e.key === "ArrowLeft" || e.key === "ArrowUp" ? 1 : -1;
        aim({
          ...move,
          angle:
            ((move.angle + change * (e.shiftKey ? 0.1 : 1) + 540) % 360) - 180,
        });
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  return (
    <>
      <Field
        s={s}
        move={move}
        aim={active && move.slot >= 0 ? aim : undefined}
        play={play}
      />
      {(s.phase === "plan" || s.phase === "play") && (
        <div className={css.timer}>
          {s.phase === "plan" && <b data-low={seconds <= 5}>{seconds}</b>}
          <span>
            Round {s.round}/{s.settings.rounds}
          </span>
        </div>
      )}
      {s.warning && (
        <div role="alert" className={css.warning}>
          <Plane />
          Air Strike Next round
        </div>
      )}
      {s.phase === "plan" && !!s.eliminated.length && (
        <Notice key={s.turn} s={s} />
      )}
      {s.phase === "plan" && !!me?.hp && (
        <div className={css.controls} data-locked={!!s.own}>
          {fleet[me.kind].skills.map((k, i) => {
            const frozen = me.frozen.includes(i);
            return (
              <button
                key={k}
                aria-pressed={i === move.slot}
                aria-label={
                  skills[k].name +
                  (frozen
                    ? ", frozen"
                    : me.cool[i]
                      ? ", " + me.cool[i] + " turns left"
                      : "")
                }
                onClick={(e) => {
                  choose(i);
                  if (e.detail) e.currentTarget.blur();
                }}
                disabled={!active || !usable(i)}
              >
                <Ability skill={k} />
                {(frozen || !!me.cool[i]) && (
                  <span>{frozen ? <Snowflake /> : me.cool[i]}</span>
                )}
              </button>
            );
          })}
          <button
            className={css.fire}
            aria-label={s.own ? "Move locked" : "Lock in"}
            onClick={lock}
            disabled={!active || move.slot < 0}
          >
            {s.own ? <Check /> : <Crosshair />}
          </button>
        </div>
      )}
    </>
  );
}
function Notice({ s }: { s: TankView }) {
  const { userId } = useInGameRoom();
  return (
    <div role="status" className={css.notice}>
      {s.eliminated
        .map((id) =>
          id === userId
            ? "You were eliminated"
            : (s.arena.players.find((p) => p.id === id)?.name ?? "Pilot") +
              " was eliminated",
        )
        .join(" · ")}
    </div>
  );
}
function Results({ s, seconds }: { s: TankView; seconds: number }) {
  const { room, onBackToRoom, userId } = useInGameRoom();
  const final = s.phase === "finished";
  const k = final ? "score" : "gain";
  const sorted = [...s.arena.players].sort((a, b) => b[k] - a[k]);
  const winner = sorted[0]!;
  const title =
    sorted[1]?.[k] === winner[k]
      ? "Draw"
      : winner.id === userId
        ? "You win!"
        : winner.name + " wins!";
  return (
    <div className={css.overlay}>
      <section role="dialog" aria-label="Standings" className={css.results}>
        <Trophy />
        <small>
          {final ? "Final standings" : "Round " + s.round + " results"}
        </small>
        <h2>{title}</h2>
        {sorted.map((p) => (
          <div key={p.id}>
            <b>#{1 + sorted.findIndex((q) => q[k] === p[k])}</b>
            <i style={{ background: colors[p.color] }} />
            <strong>{p.name}</strong>
            {!final && <em>+{p.gain}</em>}
            <b>{p.score} pts</b>
          </div>
        ))}
        {final ? (
          <button className={css.cta} onClick={onBackToRoom}>
            <ArrowLeft />
            {room.matchmade ? "Back to game" : "Back to room"}
          </button>
        ) : (
          <p>
            {s.round === s.settings.rounds ? "Final standings" : "Next round"}{" "}
            in {seconds}s
          </p>
        )}
      </section>
      {!final && !!s.eliminated.length && <Notice s={s} />}
    </div>
  );
}
export default function Tank() {
  const { userId, isSpectator, onBackToRoom } = useInGameRoom();
  const { clockOffset } = useRealtime();
  const play = useMixer();
  const { state: s, error, refresh, ...actions } = useBattle(play);
  const seconds = Math.min(
    s?.phase === "select" ? 30 : s?.phase === "recap" ? 7 : 20,
    useCountdown(s?.deadline || null, clockOffset) ?? 0,
  );
  const me = isSpectator
    ? undefined
    : s?.arena.players.find((p) => p.id === userId);
  return (
    <Viewport finished={s?.phase === "finished"}>
      {s ? (
        <>
          {s.phase !== "finished" && <Chat />}
          {s.phase === "select" ? (
            <Selection
              seconds={seconds}
              s={s}
              me={me}
              play={play}
              {...actions}
            />
          ) : (
            <Battle
              seconds={seconds}
              key={s.round}
              s={s}
              me={me}
              play={play}
              {...actions}
            />
          )}
          {(s.phase === "recap" || s.phase === "finished") && (
            <Results s={s} seconds={seconds} />
          )}
        </>
      ) : (
        <button onClick={onBackToRoom}>
          <ArrowLeft /> Connecting…
        </button>
      )}
      {error && (
        <button className={css.error} onClick={refresh}>
          {error} · Retry
        </button>
      )}
    </Viewport>
  );
}
