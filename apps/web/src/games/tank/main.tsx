import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
  type RefObject,
} from "react";
import {
  ArrowLeft,
  Check,
  Crosshair,
  MessagesSquare,
  Send,
  Snowflake,
  Trophy,
  X,
} from "lucide-react";
import { ROOM_CHAT_MAX_LENGTH } from "@kridora/shared";
import {
  fleet,
  eliminationNoticeMs,
  skillAt,
  skills,
  stationary,
  type Move,
  type Pilot,
  type TankAction,
  type TankView,
} from "@kridora/shared/games/tank";
import { describeError, request, socket } from "@/lib/socket";
import { useRealtime } from "@/providers/realtime-context";
import { useInGameRoom, useRoomChat } from "../hooks";
import { colors } from "./art";
import { Selection } from "./Selection";
import { Ability } from "./Ability";
import { Viewport } from "./Viewport";
import { adjust, beginDrag, capturePointer, drag, type Gesture } from "./aim";
import { renderer } from "./render";
import { useTap } from "./useTap";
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
      if (old && s.warning && !old.warning) play("alarm");
      if (s.phase === "plan" && old && old.phase !== s.phase && !s.warning)
        play("start");
      if (s.phase === "finished" && old?.phase !== s.phase) play("finish");
      if (s.own && !old?.own && old?.turn === s.turn) play("ready");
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
        aria-label={
          chat.unreadCount
            ? `Room chat, ${chat.unreadCount} unread`
            : "Room chat"
        }
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MessagesSquare />
        {chat.unreadCount > 0 && (
          <span aria-hidden className={css.unread}>
            {chat.unreadCount > 99 ? "99+" : chat.unreadCount}
          </span>
        )}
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
  slot,
  moveRef,
  aim,
  mirror,
  play,
}: {
  s: TankView;
  slot: number;
  moveRef: RefObject<Move>;
  aim?: (m: Move) => void;
  mirror: boolean;
  play: Play;
}) {
  const { userId } = useInGameRoom();
  const { clockOffset } = useRealtime();
  const canvas = useRef<HTMLCanvasElement>(null);
  const offset = useRef(clockOffset);
  useLayoutEffect(() => {
    offset.current = clockOffset;
  }, [clockOffset]);
  const cursor = useRef({ start: 0, time: -1 });
  const gesture = useRef<Gesture | null>(null);
  const release = useCallback((id?: number) => {
    const g = gesture.current;
    if (!g || (id !== undefined && g.id !== id)) return;
    gesture.current = null;
    const el = canvas.current;
    if (el?.hasPointerCapture(g.id)) el.releasePointerCapture(g.id);
  }, []);
  const enabled = !!aim;
  useLayoutEffect(() => () => release(), [release, enabled, s.turn, slot]);

  useLayoutEffect(() => {
    const element = canvas.current!;
    function resize() {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = Math.min(devicePixelRatio, 2, 2560 / width, 1600 / height);
      if (
        element.width === Math.round(width * ratio) &&
        element.height === Math.round(height * ratio)
      )
        return;
      release();
      element.width = Math.max(1, Math.round(width * ratio));
      element.height = Math.max(1, Math.round(height * ratio));
    }
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    const cancel = () => release();
    function focus(e: FocusEvent) {
      if (
        gesture.current &&
        e.target instanceof Element &&
        e.target.closest('dialog[open], [aria-modal="true"]')
      )
        cancel();
    }
    document.addEventListener("focusin", focus);
    document.addEventListener("visibilitychange", cancel);
    element.addEventListener("wheel", wheel, { passive: false });
    function wheel(e: WheelEvent) {
      if (
        !aim ||
        mirror ||
        gesture.current ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open], [aria-modal="true"]')
      )
        return;
      e.preventDefault();
      const units = e.deltaMode === 0 ? e.deltaY / 100 : Math.sign(e.deltaY);
      aim(adjust(moveRef.current, 0, -units * (e.shiftKey ? 0.005 : 0.04)));
    }
    window.addEventListener("blur", cancel);
    document.addEventListener("fullscreenchange", resize);
    return () => {
      window.removeEventListener("blur", cancel);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("visibilitychange", cancel);
      element.removeEventListener("wheel", wheel);
      document.removeEventListener("fullscreenchange", resize);
      observer.disconnect();
    };
  }, [release, aim, mirror, moveRef]);
  useEffect(() => {
    const ctx = canvas.current!.getContext("2d")!;
    const draw = renderer(ctx, s, userId, play, cursor.current);
    let id = 0;
    function frame(ms: number) {
      draw(moveRef.current, ms, offset.current, !!gesture.current);
      id = requestAnimationFrame(frame);
    }
    id = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(id);
  }, [s, userId, play, moveRef]);
  function pointer(e: PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    if (
      !g ||
      !aim ||
      !e.isPrimary ||
      g.id !== e.pointerId ||
      !e.currentTarget.hasPointerCapture(g.id)
    )
      return;
    if (moveRef.current !== g.latest) return release();
    // Preserve the direction of a quick reversal at full power even
    // when the browser batches several samples into one frame.
    const samples = e.nativeEvent.getCoalescedEvents?.();
    let next = g.latest;
    if (samples?.length) {
      for (const sample of samples)
        next = drag(g, sample.clientX, sample.clientY);
    } else next = drag(g, e.clientX, e.clientY);
    const current = moveRef.current;
    if (next.angle === current.angle && next.power === current.power) return;
    g.latest = next;
    aim(next);
  }
  return (
    <canvas
      ref={canvas}
      className={css.field}
      data-aiming={enabled}
      aria-label={
        enabled && mirror
          ? "Battlefield. Drag toward the side you want Mirror to guard. Lock to guard this side during the action."
          : enabled
            ? "Battlefield. Drag anywhere in the direction of your shot. Drag farther for more power, or use the mouse wheel. Lift to keep your aim. Use the crosshair or Enter to lock."
            : "Battlefield"
      }
      onPointerDown={(e) => {
        if (
          !aim ||
          gesture.current ||
          !e.isPrimary ||
          e.button !== 0 ||
          document.querySelector('dialog[open], [aria-modal="true"]')
        )
          return;
        const { width, height } = e.currentTarget.getBoundingClientRect();
        if (!width || !height) return;
        if (!capturePointer(e.currentTarget, e.pointerId)) return;
        gesture.current = beginDrag(
          e.pointerId,
          e.clientX,
          e.clientY,
          width,
          height,
          moveRef.current,
          e.pointerType !== "mouse",
          mirror,
        );
      }}
      onPointerMove={pointer}
      onContextMenu={(e) => e.preventDefault()}
      onPointerUp={(e) => {
        pointer(e);
        release(e.pointerId);
      }}
      onPointerCancel={(e) => release(e.pointerId)}
      onLostPointerCapture={(e) => release(e.pointerId)}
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
  const opening = s.settings.map === "ridge" ? 18 : 24;
  const initialAngle = (me?.x ?? 0) < 720 ? opening : 180 - opening;
  const [selectedSlot, setSlot] = useState(1);
  // Keep angle and power in a ref so pointer drags never trigger React
  // re-renders, while lock() always commits the exact displayed selection.
  const moveRef = useRef<Move>({
    angle: initialAngle,
    slot: 1,
    power: 0.75,
  });
  const usable = (i: number) => !!me && !me.cool[i] && !me.frozen.includes(i);
  const slot = s.own
    ? s.own.slot
    : usable(selectedSlot)
      ? selectedSlot
      : ([1, 0, 2, 3].find(usable) ?? -1);
  const move: Move = s.own ?? {
    angle: initialAngle,
    slot,
    power: 0.75,
  };
  useLayoutEffect(() => {
    moveRef.current = s.own ?? { ...moveRef.current, slot };
  }, [s.own, slot]);
  const active =
    !!me?.hp && s.phase === "plan" && !s.own && !busy && seconds > 0;
  const skill = active && slot >= 0 ? skillAt(me, move) : null;
  const mirror = skill === "mirror";
  const directional = !!skill && (mirror || !stationary(skill));
  const lastCue = useRef<Move>({
    angle: initialAngle,
    slot: 1,
    power: 0.75,
  });
  const aim = useCallback(
    (m: Move) => {
      moveRef.current = m;
      if (
        Math.abs(lastCue.current.angle - m.angle) >= 3 ||
        Math.abs(lastCue.current.power - m.power) >= 0.04
      ) {
        play("aim");
        lastCue.current = m;
      }
    },
    [play],
  );
  const choose = useCallback(
    (nextSlot: number) => {
      if (!active || !me || me.cool[nextSlot] || me.frozen.includes(nextSlot))
        return;
      play("select");
      moveRef.current = { ...moveRef.current, slot: nextSlot };
      setSlot(nextSlot);
    },
    [active, me, play],
  );
  const lock = useCallback(() => {
    const current = moveRef.current;
    if (active && current.slot >= 0)
      void send({ type: "lock", turn: s.turn, ...current });
  }, [active, send, s.turn]);
  const fireTap = useTap(lock);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !active ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        document.querySelector('dialog[open], [aria-modal="true"]') ||
        e.defaultPrevented ||
        e.isComposing ||
        (e.target instanceof Element &&
          e.target.closest(
            "input, textarea, select, button, [contenteditable], [role=dialog], [role=menu], aside",
          ))
      )
        return;
      if (e.key === "Enter" && !e.repeat) lock();
      else if (/^[1-4]$/.test(e.key)) choose(Number(e.key) - 1);
      else if (e.key.startsWith("Arrow") && directional) {
        e.preventDefault();
        const step = e.shiftKey ? 0.1 : 1;
        const horizontal =
          e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
        const vertical =
          e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
        aim(
          adjust(
            moveRef.current,
            horizontal * step,
            mirror ? 0 : vertical * step * 0.02,
          ),
        );
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [active, aim, choose, directional, lock, mirror]);
  return (
    <>
      <Field
        s={s}
        slot={slot}
        moveRef={moveRef}
        aim={directional ? aim : undefined}
        mirror={mirror}
        play={play}
      />
      {(s.phase === "plan" || s.phase === "play") && (
        <div className={css.timer}>
          {s.phase === "plan" && (
            <b key={seconds} data-low={seconds <= 10}>
              {seconds}
            </b>
          )}
          <span>
            Round {s.round}/{s.settings.rounds}
          </span>
        </div>
      )}
      {s.warning && (
        <div role="alert" className={css.warning}>
          <svg aria-hidden viewBox="0 0 48 32" fill="none">
            <path
              d="M2 5l16 5L24 1l6 9 16-5-5 13-11 4-6 9-6-9-11-4z"
              fill="#ffb52d"
              stroke="#101c2b"
              strokeWidth="2"
            />
            <path
              d="M5 8l14 5 5-8 5 8 14-5-3 5-11 4-5 10-5-10-11-4z"
              fill="#fff6c6"
            />
            <path d="M21 14l3-5 3 5-3 7z" fill="#b32a21" />
          </svg>
          Air strike next turn
        </div>
      )}
      {s.phase === "play" && !!s.eliminated.length && (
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
                    ? ", frozen for " +
                      (me.freeze ?? 1) +
                      ((me.freeze ?? 1) === 1 ? " turn" : " turns")
                    : me.cool[i]
                      ? ", " + me.cool[i] + " turns left"
                      : "")
                }
                onPointerDown={(e) => {
                  // Select on contact. A browser can suppress the synthetic
                  // click when a tap follows a fast aim swipe.
                  if (
                    e.pointerType !== "mouse" &&
                    e.isPrimary &&
                    e.button === 0
                  ) {
                    e.preventDefault();
                    choose(i);
                  }
                }}
                onClick={(e) => {
                  if (i !== moveRef.current.slot) choose(i);
                  if (e.detail) e.currentTarget.blur();
                }}
                disabled={!active || !usable(i)}
              >
                <Ability skill={k} />
                {(frozen || !!me.cool[i]) && (
                  <span className={frozen ? css.frozen : undefined}>
                    {frozen ? (
                      <>
                        <Snowflake />
                        {me.freeze ?? 1}
                      </>
                    ) : (
                      me.cool[i]
                    )}
                  </span>
                )}
              </button>
            );
          })}
          <button
            className={css.fire}
            aria-label={s.own ? "Move locked" : "Lock in"}
            {...fireTap}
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
  const { clockOffset } = useRealtime();
  const [visible, show] = useState(false);
  useEffect(() => {
    const remaining = s.deadline - (Date.now() + clockOffset);
    if (remaining <= 0) return;
    const delay = remaining - eliminationNoticeMs;
    const timeout = window.setTimeout(() => show(true), Math.max(0, delay));
    return () => window.clearTimeout(timeout);
  }, [s.deadline, clockOffset]);
  if (!visible) return null;
  const names = s.eliminated.map((id) =>
    id === userId
      ? "You"
      : (s.arena.players.find((p) => p.id === id)?.name ?? "Pilot"),
  );
  return (
    <div role="status" className={css.notice}>
      {new Intl.ListFormat("en").format(names)}{" "}
      {names.length > 1 || s.eliminated[0] === userId ? "were" : "was"}{" "}
      eliminated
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
    </div>
  );
}
export default function Tank() {
  const { userId, isSpectator, onBackToRoom } = useInGameRoom();
  const { clockOffset } = useRealtime();
  const { play, scene } = useMixer();
  const { state: s, error, refresh, ...actions } = useBattle(play);
  const phase = s?.phase,
    map = s?.settings.map,
    session = s?.session;
  useEffect(() => {
    if (phase && map && session !== undefined) scene({ phase, map, session });
  }, [scene, phase, map, session]);
  // Align the digits, input cutoff and final ten audio cues to the same
  // server-clock boundaries, including after the tab resumes.
  const [now, setNow] = useState(Date.now);
  const seconds = Math.max(
    0,
    Math.min(
      phase === "recap" ? 7 : 30,
      Math.ceil(((s?.deadline ?? 0) - clockOffset - now) / 1000),
    ),
  );
  const deadline = s?.deadline;
  useEffect(() => {
    if (!deadline || phase === "finished") return;
    let id: number;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const remaining = deadline - clockOffset - time;
      const left = Math.ceil(remaining / 1000);
      if (
        (phase === "plan" || phase === "select") &&
        left >= 0 &&
        left <= 10 &&
        remaining > left * 1000 - 175
      )
        play("countdown", left);
      if (left > 0)
        id = window.setTimeout(tick, remaining - (left - 1) * 1000 + 2);
    };
    function restart() {
      window.clearTimeout(id);
      id = window.setTimeout(tick, 0);
    }
    restart();
    document.addEventListener("visibilitychange", restart);
    return () => {
      window.clearTimeout(id);
      document.removeEventListener("visibilitychange", restart);
    };
  }, [phase, deadline, clockOffset, play]);
  const me = isSpectator
    ? undefined
    : s?.arena.players.find((p) => p.id === userId);
  const palette = s
    ? Object.fromEntries(
        s.arena.players.map((p) => [p.id, colors[p.color] ?? "#c4d3e6"]),
      )
    : undefined;
  return (
    <Viewport finished={s?.phase === "finished"} palette={palette}>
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
