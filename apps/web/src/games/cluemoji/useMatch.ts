import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { CluemojiAction, CluemojiView } from "@kridora/shared";
import { describeError, request, socket } from "@/lib/socket";
import { useSounds } from "./sound";

export function useMatch(userId: string) {
  const [state, setState] = useState<CluemojiView>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [solves, setSolves] = useState<string[]>([]);
  const last = useRef<CluemojiView | undefined>(undefined);
  const offset = useRef(0);
  const [now, setNow] = useState(Date.now);
  const play = useSounds();
  const receive = useCallback(
    (next: CluemojiView, restore = false) => {
      const prev = last.current;
      if (prev && prev.serverTime > next.serverTime) return;
      const live = prev && !restore && !document.hidden;
      if (live && prev.turn === next.turn && prev.phase === "playing") {
        const ids = next.players
          .filter(
            (p) =>
              p.gained &&
              prev.players.some((q) => q.userId === p.userId && !q.gained),
          )
          .map((p) => p.userId);
        if (ids.length) {
          play(ids.includes(userId) ? "mine" : "solve");
          setSolves((current) => [...current, ...ids]);
        }
      } else if (prev?.turn !== next.turn || restore) setSolves([]);
      if (live && prev.phase !== next.phase) {
        if (next.phase === "playing") play("turn");
        if (next.phase === "reveal") play("reveal", 0.52);
        if (next.phase === "finished") play("finish");
      }
      last.current = next;
      offset.current = next.serverTime - Date.now();
      setNow(next.serverTime);
      setState(next);
      setError("");
    },
    [play, userId],
  );
  useEffect(() => {
    if (!solves.length) return;
    const timer = setTimeout(() => setSolves([]), 1450);
    return () => clearTimeout(timer);
  }, [solves]);
  const refresh = useCallback(() => {
    void request("cluemoji:get-state", {})
      .then((data) => receive(data, true))
      .catch((err) => setError(describeError(err)));
  }, [receive]);
  useEffect(() => {
    socket.on("cluemoji:state", receive);
    socket.on("connect", refresh);
    refresh();
    return () => {
      socket.off("cluemoji:state", receive);
      socket.off("connect", refresh);
    };
  }, [receive, refresh]);
  useEffect(() => {
    if (
      !state?.deadline ||
      state.pausedAt !== null ||
      state.phase === "finished"
    )
      return;
    const timer = setInterval(() => setNow(Date.now() + offset.current), 150);
    return () => clearInterval(timer);
  }, [state]);
  const left = Math.max(0, (state?.deadline ?? 0) - (state?.pausedAt ?? now));
  const seconds = Math.ceil(left / 1000);
  useEffect(() => {
    if (
      state?.phase === "playing" &&
      state.pausedAt === null &&
      seconds > 0 &&
      seconds <= 3
    )
      play("tick");
  }, [state?.phase, state?.pausedAt, seconds, play]);
  const submit = async (action: CluemojiAction) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const reply = await request("cluemoji:action", action);
      if (reply === "miss") play("miss");
      return reply;
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
    }
  };
  return {
    state,
    submit,
    seconds,
    left,
    solves,
    busy,
    refresh,
    error,
    setError,
  };
}

export function useViewport() {
  const screen = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const el = screen.current;
    if (!viewport || !el) return;
    function fit() {
      if (!el || !viewport) return;
      el.style.height = viewport.height + "px";
      el.style.top = viewport.offsetTop + "px";
    }
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, []);
  return screen;
}
