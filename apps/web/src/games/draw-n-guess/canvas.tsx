import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  applyInk,
  blankPaper,
  PAPER_WIDTH as W,
  PAPER_HEIGHT as H,
  type Ink,
  type InkPacket,
  type Paper,
} from "@kridora/shared";
import { Check } from "lucide-react";
import { ColorPicker } from "./color-picker";
import { ToolIcon } from "./tool-icons";
import { socket } from "@/lib/socket";
import { coordinate, paint, redraw } from "./paint";
import styles from "./game.module.css";

const tools = [
  ["pen", "Brush"],
  ["eraser", "Eraser"],
  ["fill", "Fill area"],
  ["line", "Line"],
  ["box", "Rectangle"],
  ["oval", "Ellipse"],
  ["triangle", "Triangle"],
] as const;
type Tool = (typeof tools)[number][0];
const colors = [
  ["Ink", "#282540"],
  ["White", "#ffffff"],
  ["Gray", "#9995a4"],
  ["Brown", "#925639"],
  ["Red", "#ef4457"],
  ["Orange", "#ff8a39"],
  ["Peach", "#ffbf98"],
  ["Yellow", "#ffd348"],
  ["Green", "#50bf66"],
  ["Sky", "#57c6f9"],
  ["Blue", "#4365eb"],
  ["Violet", "#8050dc"],
  ["Pink", "#f877ba"],
] as const;

interface Props {
  children: React.ReactNode;
  turn: string;
  paper: Paper;
  editable: boolean;
  resync: (message: string) => void;
}
interface Drag {
  id: number;
  ink: Ink;
  last: number;
  pending: number[];
  timer?: number;
}
const encoder = new TextEncoder();

function aspectOf(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect();
  return Math.min(4, Math.max(0.4, width / height));
}

export function Drawing({ turn, paper, editable, resync, children }: Props) {
  const base = useRef<HTMLCanvasElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const local = useRef<Paper>(blankPaper());
  const replacePaper = useRef(true);
  const drag = useRef<Drag | null>(null);
  const [history, setHistory] = useState({
    aspect: paper.aspect,
    undo: false,
    redo: false,
    clear: false,
  });
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState<string>(colors[0][1]);
  const [size, setSize] = useState(8);

  function updateButtons(p: Paper) {
    setHistory({
      aspect: p.cursor ? (p.aspect ?? W / H) : undefined,
      undo: p.cursor > 0,
      redo: p.cursor < p.strokes.length,
      clear: !!p.strokes[p.cursor - 1],
    });
  }
  const resetDrag = useCallback(() => {
    clearTimeout(drag.current?.timer);
    drag.current = null;
    preview.current?.getContext("2d")?.clearRect(0, 0, W, H);
  }, []);

  useLayoutEffect(() => {
    // A hint or solve can arrive mid-stroke. Don't replace local ink that is
    // already up to date or awaiting its echo from the Worker.
    if (
      editable &&
      !replacePaper.current &&
      paper.revision <= local.current.revision
    )
      return;
    replacePaper.current = false;
    resetDrag();
    const board = base.current!.getContext("2d", { willReadFrequently: true })!;
    local.current = structuredClone(paper);
    redraw(board, local.current);
    queueMicrotask(() => updateButtons(local.current));
  }, [paper, resetDrag, editable]);

  useLayoutEffect(() => {
    function disconnected() {
      replacePaper.current = true;
      resetDrag();
    }
    socket.on("disconnect", disconnected);
    return () => {
      socket.off("disconnect", disconnected);
      resetDrag();
    };
  }, [resetDrag]);

  const apply = useCallback(
    (packet: InkPacket, alreadyDrawn = false) => {
      const p = local.current;
      const { op } = packet;
      if (packet.turn !== turn || packet.revision < p.revision) return false;
      const last = p.strokes[p.cursor - 1];
      const prev = last?.points.at(-1);
      if (packet.revision !== p.revision || !applyInk(p, op)) {
        resync("The canvas changed. Restoring the latest drawing.");
        return false;
      }
      if (!alreadyDrawn) {
        const board = base.current!.getContext("2d")!;
        if (op.type === "stroke") paint(board, op.ink, p.aspect);
        else if (op.type === "extend" && last && prev !== undefined)
          paint(board, { ...last, points: [prev, ...op.points] }, p.aspect);
        else redraw(board, p);
      }
      if (op.type !== "extend") updateButtons(p);
      return true;
    },
    [turn, resync],
  );

  const send = useCallback(
    (op: InkPacket["op"], alreadyDrawn = false) => {
      if (
        !editable ||
        !socket.connected ||
        (drag.current && op.type !== "extend" && op.type !== "stroke")
      )
        return;
      if (op.type === "stroke" && !local.current.cursor && preview.current)
        op = { ...op, aspect: aspectOf(preview.current) };
      const packet = { turn, revision: local.current.revision, op };
      if (apply(packet, alreadyDrawn))
        socket.sendBinary(encoder.encode(JSON.stringify(packet)));
    },
    [apply, editable, turn],
  );

  useLayoutEffect(() => {
    const receive = (packet: InkPacket) => apply(packet);
    const reject = ({ message, code }: { message: string; code: string }) => {
      replacePaper.current = true;
      resetDrag();
      resync(message + " (" + code + ")");
    };
    socket.on("draw-n-guess:ink", receive);
    socket.on("draw-n-guess:ink-error", reject);
    return () => {
      socket.off("draw-n-guess:ink", receive);
      socket.off("draw-n-guess:ink-error", reject);
    };
  }, [apply, resetDrag, resync]);
  useEffect(() => {
    if (!editable) return;
    function key(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        drag.current ||
        !(e.metaKey || e.ctrlKey) ||
        e.key.toLowerCase() !== "z"
      )
        return;
      e.preventDefault();
      if (e.shiftKey ? history.redo : history.undo)
        send({ type: e.shiftKey ? "redo" : "undo" });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [send, editable, history]);

  function chooseColor(value: string) {
    setColor(value);
    if (tool === "eraser") setTool("pen");
  }
  function start(e: PointerEvent<HTMLCanvasElement>) {
    if (
      !editable ||
      drag.current ||
      e.button !== 0 ||
      !e.isPrimary ||
      !socket.connected
    )
      return;
    e.preventDefault();
    const canvas = e.currentTarget;
    const a = coordinate(canvas, e.clientX, e.clientY);
    const ink: Ink = {
      tool: tool === "eraser" ? "pen" : tool,
      color: tool === "eraser" ? "#ffffff" : color,
      size,
      points: [a],
    };
    if (ink.tool === "fill") {
      send({ type: "stroke", ink });
      return;
    }
    canvas.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, ink, last: a, pending: [] };
    if (ink.tool === "pen") send({ type: "stroke", ink });
    else ink.points.push(a);
  }
  function flush(d: Drag) {
    clearTimeout(d.timer);
    d.timer = undefined;
    if (d.pending.length)
      send({ type: "extend", points: d.pending.splice(0) }, true);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const canvas = e.currentTarget;
    if (d.ink.tool !== "pen") {
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, W, H);
      d.ink.points[1] = coordinate(canvas, e.clientX, e.clientY);
      paint(ctx, d.ink, history.aspect ?? aspectOf(canvas));
      return;
    }
    const samples = e.nativeEvent.getCoalescedEvents?.();
    const points = [d.last];
    for (const event of samples?.length ? samples : [e]) {
      const point = coordinate(canvas, event.clientX, event.clientY);
      if (point === d.last) continue;
      d.last = point;
      d.pending.push(point);
      points.push(point);
      if (d.pending.length >= 256) flush(d);
    }
    if (points.length > 1) {
      paint(
        base.current!.getContext("2d")!,
        { ...d.ink, points },
        local.current.aspect,
      );
      d.timer ??= window.setTimeout(() => flush(d), 65);
    }
  }
  function end(e: PointerEvent<HTMLCanvasElement>) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (e.type === "pointerup") move(e);
    if (d.ink.tool === "pen") flush(d);
    else if (e.type === "pointerup") send({ type: "stroke", ink: d.ink });
    resetDrag();
  }
  return (
    <>
      <div
        className={styles.sheet}
        data-editable={editable}
        data-sized={history.aspect !== undefined}
        style={{ "--aspect": history.aspect } as CSSProperties}
      >
        <canvas ref={base} width={W} height={H} aria-label="Live drawing" />
        {editable && (
          <canvas
            ref={preview}
            width={W}
            height={H}
            aria-label="Draw here"
            onPointerDown={start}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onContextMenu={(e) => e.preventDefault()}
          />
        )}
        {children}
      </div>
      {editable && (
        <section aria-label="Drawing tools" className={styles.tools}>
          <div className={styles.instruments}>
            {tools.map(([key, name]) => (
              <button
                key={key}
                title={name}
                aria-label={name}
                aria-pressed={tool === key}
                onClick={() => setTool(key)}
              >
                <ToolIcon name={key} />
              </button>
            ))}
          </div>
          <label className={styles.size} title="Brush width">
            <span
              style={{
                width: Math.min(26, size + 2),
                background: tool === "eraser" ? "#fff" : color,
              }}
            />
            <input
              type="range"
              min={2}
              max={48}
              value={size}
              aria-label="Brush width"
              onChange={(e) => setSize(Number(e.target.value))}
            />
            <b>{size}</b>
          </label>
          <div className={styles.edits}>
            <button
              aria-label="Undo"
              title="Undo"
              disabled={!history.undo}
              onClick={() => send({ type: "undo" })}
            >
              <ToolIcon name="undo" />
            </button>
            <button
              aria-label="Redo"
              title="Redo"
              disabled={!history.redo}
              onClick={() => send({ type: "redo" })}
            >
              <ToolIcon name="redo" />
            </button>
            <button
              aria-label="Clear canvas"
              title="Clear canvas"
              disabled={!history.clear}
              onClick={() => send({ type: "clear" })}
            >
              <ToolIcon name="clear" />
            </button>
          </div>
          <div className={styles.swatches}>
            {colors.map(([name, hex]) => (
              <button
                aria-label={name}
                title={name}
                aria-pressed={color === hex}
                key={hex}
                onClick={() => chooseColor(hex)}
              >
                <span style={{ background: hex }}>
                  {color === hex && (
                    <Check
                      color={
                        hex === "#ffffff" ||
                        hex === "#ffd348" ||
                        hex === "#ffbf98"
                          ? "#272442"
                          : "white"
                      }
                      strokeWidth={3}
                    />
                  )}
                </span>
              </button>
            ))}
            <ColorPicker
              color={color}
              custom={!colors.some(([, hex]) => color === hex)}
              choose={chooseColor}
            />
          </div>
        </section>
      )}
    </>
  );
}
