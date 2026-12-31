import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Check,
  Clock3,
  Info,
  X,
  Heart,
  Weight,
  ArrowUpRight,
} from "lucide-react";
import {
  chassis,
  fleet,
  HEIGHT,
  names,
  skills,
  terrain,
  WIDTH,
  type Chassis,
  type Skill,
} from "@kridora/shared/games/tank";
import { useInGameRoom } from "../hooks";
import { colors, machine } from "./art";
import { capturePointer } from "./aim";
import { useTap } from "./useTap";
import { landscape } from "./landscape";
import { platform, liquid } from "./scene";
import { exhaust } from "./render";
import { Ability } from "./Ability";
import type { Panel } from "./main";
import css from "./tank.module.css";

function Model({ kind, large = false }: { kind: Chassis; large?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let id = 0;
    function paint(time: number) {
      ctx.clearRect(0, 0, 900, 560);
      ctx.fillStyle = "#090e2380";
      ctx.beginPath();
      ctx.ellipse(408, 447, 245, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      if (large && !reduced) exhaust(ctx, 165, 290, 5, time / 1000);
      machine(
        ctx,
        kind,
        410,
        264,
        5,
        14 + (large && !reduced ? Math.sin(time / 1130) * 2 : 0),
        reduced ? 0 : time / 1000,
      );
      if (large && !reduced) id = requestAnimationFrame(paint);
    }
    paint(performance.now());
    return () => cancelAnimationFrame(id);
  }, [kind, large]);
  return <canvas aria-hidden ref={ref} width={900} height={560} />;
}
function Special({ skill, open }: { skill: Skill; open: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { name, tip, cool } = skills[skill];
  return (
    <>
      <button
        aria-label={name + " details"}
        onClick={() => {
          open();
          dialog.current?.showModal();
        }}
      >
        <Ability skill={skill} />
        <span>{cool} turns</span>
        <Info />
      </button>
      <dialog className={css.help} aria-label={name} ref={dialog}>
        <button aria-label="Close" onClick={() => dialog.current?.close()}>
          <X />
        </button>
        <div className={css.detail}>
          <Ability skill={skill} />
          <div>
            <h2>{name}</h2>
            <small>{cool} turn cooldown</small>
          </div>
        </div>
        <p>{tip}</p>
      </dialog>
    </>
  );
}
export function Selection({
  s,
  me,
  send,
  busy,
  play,
  seconds,
}: Panel & { seconds: number }) {
  const { room } = useInGameRoom();
  const art = useRef<HTMLCanvasElement>(null);
  const valley = useRef<HTMLCanvasElement>(null);
  const selected = me?.kind ?? s.arena.players[0]!.kind;
  const [index, setIndex] = useState(chassis.indexOf(selected));
  const at = (offset: number) =>
    chassis[((offset % chassis.length) + chassis.length) % chassis.length]!;
  // Keep a continuous index through the Forge -> Ranger seam. During
  // a request show the local choice, then reconcile to the server.
  if (!busy && at(index) !== selected) {
    const n = chassis.length;
    const step = (chassis.indexOf(selected) - (index % n) + n) % n;
    setIndex(index + (step > n / 2 ? step - n : step));
  }
  const kind = at(index);
  const swipe = useRef<{ id: number; x: number; y: number } | null>(null);
  const suppressClick = useRef(false);
  function clearSwipe(e: PointerEvent<HTMLDivElement>) {
    if (swipe.current?.id !== e.pointerId) return;
    swipe.current = null;
    delete e.currentTarget.dataset.drag;
    e.currentTarget.style.removeProperty("--drag");
  }
  const tank = fleet[kind];
  const map = s.settings.map;
  const confirmed = !!me && me.kind === kind && s.ready.includes(me.id);
  useEffect(() => {
    const ctx = art.current!.getContext("2d")!;
    const ice = map === "drift";
    landscape(ctx, ice);
    for (const t of terrain(map)) platform(ctx, t, ice);
    liquid(ctx, ice, 0, HEIGHT);
    const bg = valley.current!.getContext("2d")!;
    landscape(bg, ice);
    platform(bg, { x: 0, y: 451, w: WIDTH, h: 218, solid: true }, ice);
  }, [map]);
  function pick(next: Chassis, confirm = false) {
    if (!me || busy || !seconds) return;
    play(next === kind ? "select" : "choose");
    void send({ type: "pick", kind: next, turn: s.turn, confirmed: confirm });
  }
  const confirmTap = useTap(() => pick(kind, true));
  function step(side: number) {
    if (!me || busy || !seconds) return;
    setIndex(index + side);
    pick(at(index + side));
  }
  return (
    <div className={css.select}>
      <canvas
        className={css.valley}
        ref={valley}
        width={WIDTH}
        height={HEIGHT}
        aria-hidden
      />
      <div className={css.pilots}>
        {s.arena.players.map((p) => {
          const rp = room.players.find((r) => r.userId === p.id);
          return (
            <div key={p.id} title={p.name + " · " + fleet[p.kind].name}>
              <div style={{ borderColor: colors[p.color] }}>
                {rp?.image ? (
                  <img src={rp.image} alt="" />
                ) : (
                  p.name.slice(0, 1).toUpperCase()
                )}
                {s.ready.includes(p.id) ? (
                  <Check />
                ) : (
                  <i data-online={!!rp?.connected} />
                )}
              </div>
              <span style={{ color: p === me ? colors[p.color] : undefined }}>
                {p === me ? "You" : p.name}
              </span>
            </div>
          );
        })}
      </div>
      <div className={css.title}>
        <small>{tank.role}</small>
        <h1>{tank.name}</h1>
      </div>
      <div className={css.stats}>
        <span>
          <Heart /> HP <b>{tank.hp}</b>
        </span>
        <span>
          <Weight /> Weight <b>{tank.mass.toFixed(2)} t</b>
        </span>
        <span>
          <ArrowUpRight /> Jump <b>{Math.round(tank.jump ** 2 / 840)} m</b>
        </span>
      </div>
      <div
        className={css.carousel}
        onPointerDown={(e) => {
          if (
            !me ||
            busy ||
            !seconds ||
            swipe.current ||
            !e.isPrimary ||
            e.button !== 0 ||
            !capturePointer(e.currentTarget, e.pointerId)
          )
            return;
          suppressClick.current = false;
          swipe.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerMove={(e) => {
          const g = swipe.current;
          if (!g || g.id !== e.pointerId) return;
          if (!e.currentTarget.dataset.drag && Math.abs(e.clientX - g.x) < 3)
            return;
          e.currentTarget.dataset.drag = "true";
          const dx = (e.clientX - g.x) / e.currentTarget.clientWidth;
          e.currentTarget.style.setProperty(
            "--drag",
            String(Math.max(-0.31, Math.min(0.31, dx))),
          );
        }}
        onPointerUp={(e) => {
          const g = swipe.current;
          if (!g || g.id !== e.pointerId) return;
          const dx = e.clientX - g.x;
          const box = e.currentTarget.getBoundingClientRect();
          clearSwipe(e);
          suppressClick.current = true;
          if (Math.abs(e.clientY - g.y) > Math.max(22, Math.abs(dx))) return;
          if (Math.abs(dx) > Math.min(42, box.width * 0.045))
            step(-Math.sign(dx));
          else if (Math.abs(dx) < 9) {
            const rel = (g.x - box.left) / box.width;
            if (rel < 0.37 || rel > 0.63) step(rel < 0.5 ? -1 : 1);
          }
        }}
        onPointerCancel={clearSwipe}
        onLostPointerCapture={clearSwipe}
      >
        {[-2, -1, 0, 1, 2].map((side) => (
          <div
            key={index + side}
            className={css.model}
            data-center={side === 0}
            data-hidden={Math.abs(side) > 1}
            style={{ left: 50 + side * 35 + "%" }}
          >
            <Model large={side === 0} kind={at(index + side)} />
          </div>
        ))}
        {[-1, 1].map((side) => (
          <button
            key={side}
            className={side < 0 ? css.before : css.after}
            aria-label={
              (side < 0 ? "Previous tank, " : "Next tank, ") +
              fleet[at(index + side)].name
            }
            disabled={!me || busy || !seconds}
            onClick={(e) => {
              if (!e.detail || !suppressClick.current) step(side);
            }}
          >
            {side < 0 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        ))}
      </div>
      <div className={css.map}>
        <canvas ref={art} width={WIDTH} height={HEIGHT} aria-hidden />
        <b>{names[map]}</b>
      </div>
      <div className={css.specials}>
        {tank.skills.slice(2).map((k) => (
          <Special key={k} skill={k} open={() => play("select")} />
        ))}
      </div>
      <div className={css.confirm}>
        {me && (
          <button
            className={css.cta}
            aria-pressed={confirmed}
            disabled={busy || confirmed || !seconds}
            {...confirmTap}
          >
            {confirmed && <Check />}
            {confirmed ? "Confirmed" : "Confirm"}
          </button>
        )}
        <span key={seconds} data-low={seconds <= 10}>
          <Clock3 /> Starts in {seconds}s
        </span>
      </div>
    </div>
  );
}
