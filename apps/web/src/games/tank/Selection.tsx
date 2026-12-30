import { useEffect, useRef } from "react";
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
import { landscape, platform } from "./scene";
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
      if (large && !reduced && kind !== "skip")
        exhaust(ctx, 210, 232, 5, time / 1000);
      machine(ctx, kind, 410, 264, 5, large ? 14 : 10, time / 1000);
      if (large && !reduced) id = requestAnimationFrame(paint);
    }
    paint(0);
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
  const kind = me?.kind ?? s.arena.players[0]!.kind;
  const tank = fleet[kind];
  const map = s.settings.map;
  const confirmed = !!me && s.ready.includes(me.id);
  useEffect(() => {
    const ctx = art.current!.getContext("2d")!;
    const ice = map === "drift";
    landscape(ctx, ice);
    for (const t of terrain(map)) platform(ctx, t, ice);
  }, [map]);
  function pick(next: Chassis, confirm = false) {
    if (!me || busy) return;
    play(next === kind ? "select" : "choose");
    void send({ type: "pick", kind: next, turn: s.turn, confirmed: confirm });
  }
  return (
    <div className={css.select}>
      <div className={css.floor} />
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
      <div className={css.pad} />
      <div className={css.hero} key={kind}>
        <Model large kind={kind} />
      </div>
      {[-1, 1].map((side) => {
        const next =
          chassis[
            (chassis.indexOf(kind) + side + chassis.length) % chassis.length
          ]!;
        return (
          <button
            key={side}
            className={side < 0 ? css.before : css.after}
            disabled={!me || busy}
            aria-label={
              (side < 0 ? "Previous tank, " : "Next tank, ") + fleet[next].name
            }
            onClick={() => pick(next)}
          >
            <Model kind={next} />
            {side < 0 ? <ChevronLeft /> : <ChevronRight />}
          </button>
        );
      })}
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
            disabled={busy || confirmed}
            onClick={() => pick(kind, true)}
          >
            {confirmed && <Check />}
            {confirmed ? "Confirmed" : "Confirm"}
          </button>
        )}
        <span>
          <Clock3 /> Starts in {seconds}s
        </span>
      </div>
    </div>
  );
}
