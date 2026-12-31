import { useEffect, useRef, useState } from "react";
import type { RoomSnapshot } from "@kridora/shared";
import { socket } from "@/lib/socket";
import { useInGameRoom } from "../hooks";
import { presenceChanges, type PresenceEvent } from "./presence";
import css from "./tank.module.css";

type ToastItem = PresenceEvent & { seq: number };

const TOAST_DURATION_MS = 2000;
const FALLBACK_COLOR = "#c4d3e6";

function ToastAvatar({
  name,
  image,
  color,
}: {
  name: string;
  image: string | null;
  color: string;
}) {
  const [failed, setFailed] = useState(false);
  const letter = Array.from(name.trim())[0]?.toUpperCase() || "?";
  return (
    <span className={css.toastAvatar} style={{ background: color }} aria-hidden>
      {image && !failed ? (
        <img
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        letter
      )}
    </span>
  );
}

export function PresenceToasts({
  palette,
}: {
  palette?: Record<string, string>;
}) {
  const { room, roomCode, userId } = useInGameRoom();
  const [items, setItems] = useState<ToastItem[]>([]);
  const previous = useRef<Map<string, boolean> | null>(null);
  const timers = useRef(new Map<string, number>());
  const nextSeq = useRef(1);

  useEffect(() => {
    previous.current ??= new Map(
      room.players.map((p) => [p.userId, p.connected]),
    );
  }, [room.players]);

  useEffect(() => {
    const activeTimers = timers.current;
    function onRoomState(snapshot: RoomSnapshot) {
      if (snapshot.code !== roomCode) return;
      const prev = previous.current;
      const next = new Map(
        snapshot.players.map((p) => [p.userId, p.connected]),
      );
      previous.current = next;
      if (!prev) return;
      const changes = presenceChanges(prev, snapshot.players, userId);
      if (!changes.length) return;
      const stamped = changes.map((event) => ({
        ...event,
        seq: nextSeq.current++,
      }));
      setItems((current) => [
        ...current.filter(
          (item) => !stamped.some((e) => e.userId === item.userId),
        ),
        ...stamped,
      ]);
      for (const entry of stamped) {
        const existing = activeTimers.get(entry.userId);
        if (existing !== undefined) window.clearTimeout(existing);
        const timer = window.setTimeout(() => {
          activeTimers.delete(entry.userId);
          setItems((current) =>
            current.filter(
              (item) =>
                !(item.userId === entry.userId && item.seq === entry.seq),
            ),
          );
        }, TOAST_DURATION_MS + 80);
        activeTimers.set(entry.userId, timer);
      }
    }
    socket.on("room:state", onRoomState);
    return () => {
      socket.off("room:state", onRoomState);
    };
  }, [roomCode, userId]);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      for (const timer of activeTimers.values()) window.clearTimeout(timer);
      activeTimers.clear();
    };
  }, []);

  if (!items.length) return null;

  return (
    <div className={css.presenceToasts} aria-live="polite" aria-atomic="false">
      {items.map((item) => (
        <div
          key={`${item.userId}-${item.seq}`}
          role="status"
          className={css.presenceToast}
        >
          <ToastAvatar
            key={`${item.userId}-${item.image ?? ""}`}
            name={item.name}
            image={item.image}
            color={palette?.[item.userId] ?? FALLBACK_COLOR}
          />
          <span className={css.presenceText}>
            <b>{item.name}</b>{" "}
            <span>{item.connected ? "reconnected" : "disconnected"}</span>
          </span>
          <i
            aria-hidden
            className={css.presenceDot}
            data-online={item.connected}
          />
        </div>
      ))}
    </div>
  );
}
