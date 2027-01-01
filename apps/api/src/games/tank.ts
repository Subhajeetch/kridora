import { emptySchema, gameSettings } from "@kridora/shared";
import {
  deploy,
  defeatDelay,
  eliminationNoticeMs,
  planDurationMs,
  fleet,
  simulate,
  tankActionSchema,
  type TankView,
  type Order,
  type Pilot,
  type Strike,
  supplyTypes,
} from "@kridora/shared/games/tank";
import type { ServerGameModule } from "./types";
import { ApiError } from "../lib/errors";

type Game = Omit<TankView, "own" | "ready" | "warning" | "serverTime"> & {
  orders: Order[];
  nextStrike: number;
  nextSupply?: number;
  offset: number;
  picks: { id: string; at: number; confirmed: boolean }[];
  active: string[];
};
const random = (n: number) =>
  Math.floor((crypto.getRandomValues(new Uint32Array(1))[0]! / 4294967296) * n);
function view(s: Game, id: string): TankView {
  const {
    settings,
    phase,
    round,
    session,
    turn,
    deadline,
    arena,
    replay,
    eliminated,
  } = s;
  const mine = s.orders.find((o) => o.id === id);
  return {
    settings,
    phase,
    round,
    session,
    turn,
    deadline,
    arena,
    replay,
    eliminated,
    ready:
      s.phase === "select"
        ? s.picks.filter((p) => p.confirmed).map((p) => p.id)
        : s.orders.map((o) => o.id),
    own: mine
      ? { slot: mine.slot, angle: mine.angle, power: mine.power ?? 1 }
      : null,
    warning: phase === "plan" && session + 1 === s.nextStrike,
    serverTime: Date.now(),
  };
}
function alive(s: Game) {
  return s.arena.players.filter((p) => p.hp > 0);
}
function allReady(s: Game) {
  // Frost can lock both basic actions while both specials are cooling down.
  return alive(s).every(
    (p) =>
      s.orders.some((o) => o.id === p.id) ||
      p.cool.every((turns, slot) => turns > 0 || p.frozen.includes(slot)),
  );
}
function confirmedRoster(s: Game) {
  return (
    s.phase === "select" &&
    s.arena.players.length >= 2 &&
    s.arena.players.every((p) =>
      s.picks.some((pick) => pick.id === p.id && pick.confirmed),
    )
  );
}
function startRound(s: Game, now: number) {
  deploy(s.arena, s.offset + s.round - 1);
  s.session = 0;
  s.eliminated = [];
  plan(s, now);
}
function plan(s: Game, now: number) {
  s.phase = "plan";
  s.session++;
  s.turn = crypto.randomUUID();
  s.deadline = now + planDurationMs;
  s.orders = [];
  s.replay = null;
  // Round one is supply-free. Store the next draw privately so restoring
  // a room never rerolls it or replaces an unclaimed pickup.
  if (s.round === 1) return;
  if (s.session === 1 || s.nextSupply === undefined)
    s.nextSupply = s.session + 2 + random(3);
  if (s.session < s.nextSupply || s.arena.supplies.length) return;

  const spots = [
    { x: 720, y: 190 },
    { x: 348, y: 315 },
    { x: 1092, y: 315 },
    ...(s.arena.map === "ridge"
      ? [
          { x: 625, y: 438 },
          { x: 815, y: 438 },
        ]
      : [
          { x: 555, y: 355 },
          { x: 885, y: 355 },
        ]),
  ].filter(
    ({ x, y }) =>
      !s.arena.players.some((p) => p.hp && Math.hypot(p.x - x, p.y - y) < 75) &&
      !s.arena.mines.some((m) => Math.hypot(m.x - x, m.y - y) < 48),
  );
  if (!spots.length) return;
  const spot = spots[random(spots.length)]!;
  s.arena.supplies.push({
    ...spot,
    type: supplyTypes[random(supplyTypes.length)]!,
  });
  s.nextSupply = s.session + 3 + random(3);
}
function resolve(s: Game, now: number) {
  const strike: Strike | null =
    s.session === s.nextStrike
      ? (["rocket", "mine", "bomb"] as const)[random(3)]!
      : null;
  const replay = {
    initial: s.arena,
    orders: s.orders,
    start: now + 180,
    turn: s.session,
    seed: random(2 ** 32),
    strike,
  };
  const result = simulate(replay);
  if (strike) s.nextStrike += 5 + random(6);
  s.arena = result.arena;
  s.phase = "play";
  s.replay = replay;
  s.eliminated = s.arena.players
    .filter((p) => p.out === s.session)
    .map((p) => p.id);
  const hold = s.eliminated.length
    ? defeatDelay * 1000 + 180 + eliminationNoticeMs
    : 1300;
  s.deadline = replay.start + Math.ceil(result.duration * 1000) + hold;
}
function recap(s: Game, now: number) {
  s.phase = "recap";
  s.replay = null;
  s.orders = [];
  s.deadline = now + 6500;
  for (const p of s.arena.players) {
    p.gain =
      s.arena.players.filter((q) => q.out && (!p.out || p.out > q.out)).length +
      (p.hp ? 2 : 0);
    p.score += p.gain;
  }
}
function outcome(s: Game) {
  const sorted = [...s.arena.players].sort((a, b) => b.score - a.score);
  const first = sorted[0];
  const winnerUserId =
    first && first.score !== sorted[1]?.score ? first.id : null;
  return {
    winnerUserId,
    placements: sorted.map((p) => {
      const active = s.active.includes(p.id);
      return {
        userId: p.id,
        placement: sorted.findIndex((q) => q.score === p.score) + 1,
        xpReward: active ? (p.id === winnerUserId ? 120 : 40) : 0,
        ringsReward: active ? (p.id === winnerUserId ? 25 : 5) : 0,
      };
    }),
  };
}
export const tankGameModule: ServerGameModule<Game> = {
  slug: "tank",
  eventPrefix: "tank",
  stateEvent: "tank:state",
  createInitialState(roster, _code, rules) {
    const settings = gameSettings("tank", rules);
    const players = roster.map(({ userId, name }, color): Pilot => ({
      id: userId,
      name,
      color,
      kind: "ranger",
      hp: fleet.ranger.hp,
      rotation: 0,
      turret: 14,
      facesLeft: false,
      x: 0,
      y: 0,
      score: 0,
      gain: 0,
      out: 0,
      cool: [0, 0, 0, 0],
      boosts: {},
      poison: 0,
      freeze: 0,
      frozen: [],
    }));
    return {
      settings,
      arena: {
        map: settings.map,
        players,
        mines: [],
        supplies: [],
        ground: [],
      },
      round: 1,
      phase: "select",
      session: 0,
      deadline: Date.now() + 30000,
      turn: crypto.randomUUID(),
      orders: [],
      picks: [],
      active: [],
      nextStrike: 4 + random(7),
      offset: random(players.length),
      replay: null,
      eliminated: [],
    };
  },
  serializeStateForPlayer: view,
  getOutcome: outcome,
  isMatchEnded: (s) => s.phase === "finished",
  onPlayerRenamed(s, id, name) {
    const player = s.arena.players.find((p) => p.id === id);
    if (!player) return false;
    player.name = name;
    return true;
  },
  onPlayerLeft(s, id) {
    if (s.phase === "finished") return false;
    s.arena.players = s.arena.players.filter((p) => p.id !== id);
    s.orders = s.orders.filter((o) => o.id !== id);
    s.picks = s.picks.filter((pick) => pick.id !== id);
    return true;
  },
  handleAction(ctx, event, raw) {
    const {
      state: s,
      user: { id },
    } = ctx;
    if (event === "get-state") {
      emptySchema.parse(raw);
      return view(s, id);
    }
    if (event !== "action")
      throw new ApiError("VALIDATION_ERROR", "Unknown Tank action.");
    const input = tankActionSchema.parse(raw);
    const p = s.arena.players.find((q) => q.id === id);
    if (!p || !p.hp)
      throw new ApiError("FORBIDDEN", "Only a surviving pilot can act.");
    const now = Date.now();
    if (
      input.turn !== s.turn ||
      now >= s.deadline ||
      s.phase !== (input.type === "pick" ? "select" : "plan")
    )
      throw new ApiError("CONFLICT", "That turn has ended.");
    if (input.type === "pick") {
      const last = s.picks.find((t) => t.id === id);
      const confirmed = input.confirmed ?? false;
      if (p.kind === input.kind && !!last?.confirmed === confirmed) return null;
      if (last && now - last.at < 120 && (!confirmed || p.kind !== input.kind))
        throw new ApiError(
          "RATE_LIMITED",
          "Wait a moment before switching tanks.",
        );
      if (last) Object.assign(last, { at: now, confirmed });
      else s.picks.push({ id, at: now, confirmed });
      p.kind = input.kind;
      p.hp = fleet[p.kind].hp;
      if (confirmedRoster(s)) startRound(s, now);
    } else {
      if (s.orders.some((o) => o.id === id))
        throw new ApiError("CONFLICT", "Your move is already locked.");
      const { slot, angle, power } = input;
      if (p.cool[slot] || p.frozen.includes(slot))
        throw new ApiError(
          "CONFLICT",
          "This ability is unavailable this turn.",
        );
      s.orders.push({ id, slot, angle, power });
      if (!s.active.includes(id)) s.active.push(id);
      if (allReady(s)) resolve(s, now);
    }
    ctx.setState(s);
    ctx.broadcastState();
    return null;
  },
  nextWake(s, _players, now) {
    if (s.phase === "finished") return null;
    if (
      s.arena.players.length < 2 ||
      confirmedRoster(s) ||
      (s.phase === "plan" && (allReady(s) || alive(s).length <= 1))
    )
      return now;
    return s.deadline;
  },
  async onTick(ctx, now) {
    const s = ctx.state;
    if (s.phase === "finished") return;
    if (s.arena.players.length < 2) return ctx.endMatch();
    if (
      now < s.deadline &&
      !confirmedRoster(s) &&
      !(s.phase === "plan" && (allReady(s) || alive(s).length <= 1))
    )
      return;
    if (s.phase === "recap" && s.round === s.settings.rounds) {
      s.phase = "finished";
      s.deadline = 0;
      ctx.setState(s);
      ctx.broadcastState();
      return ctx.completeMatch(outcome(s));
    }
    if (s.phase === "select" || s.phase === "recap") {
      if (s.phase === "recap") {
        s.round++;
        s.nextStrike = 4 + random(7);
      }
      startRound(s, now);
    } else if (alive(s).length <= 1) recap(s, now);
    else if (s.phase === "plan") resolve(s, now);
    else plan(s, now);
    ctx.setState(s);
    ctx.broadcastState();
    await ctx.persistState();
  },
};
