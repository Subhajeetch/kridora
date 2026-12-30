import {
  applyInk,
  CHAT_LINK_ERROR,
  containsChatLink,
  ARTIST_GRACE_MS,
  blankPaper,
  DRAW_DEFAULTS,
  drawActionSchema,
  emptySchema,
  inkPacketSchema,
  sanitizeRoomChatText,
  DRAW_HISTORY_LIMIT,
  type DrawUpdate,
  type DrawingReaction,
  type DrawingVotes,
  type DrawMessage,
  type DrawReply,
  type DrawView,
  type InkPacket,
} from "@kridora/shared";
import { ApiError } from "../lib/errors";
import type { GameActionContext, ServerGameModule } from "./types";

interface Game extends Omit<DrawView, "serverTime" | "votes" | "messages"> {
  reactions: DrawingReaction[];
  chat: { message: DrawMessage; recipients: string[]; close?: boolean }[];
  reserved: string[];
  remaining: string[];
  positions: number[];
  lastGuess: Record<string, number>;
  checkpointAt: number;
  dirty: boolean;
  matched: boolean;
}

function normalized(text: string) {
  return text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

// Compare the suffix after the first mismatch. One edit can consume
// one letter on either side (insertion/deletion) or both (substitution).
function oneLetterOff(a: string, b: string) {
  if (!a || Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return (
    a.slice(i + Number(a.length >= b.length)) ===
    b.slice(i + Number(b.length >= a.length))
  );
}

function takeRandom<T>(items: T[]): T {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  const i = Math.floor((n! / 2 ** 32) * items.length);
  const picked = items[i]!;
  items[i] = items[items.length - 1]!;
  items.pop();
  return picked;
}

function votes(s: Game, id: string): DrawingVotes {
  const reactions = s.reactions ?? [];
  const likes = reactions.filter((r) => r.vote === "like").length;
  return {
    likes,
    dislikes: reactions.length - likes,
    mine: reactions.find((r) => r.userId === id)?.vote ?? null,
    reactions,
  };
}

// Project every outbound field explicitly. Rejoins, broadcasts and get-state
// all pass through this function. The deck, history and hint order stay here.
function view(s: Game, userId: string): DrawView {
  const artist = userId === s.artist;
  const hidden = s.phase === "play" && !artist;
  const visible = s.positions.slice(0, s.hints);
  return {
    phase: s.phase,
    players: s.players,
    settings: s.settings,
    artist: s.artist,
    round: s.round,
    turn: s.turn,
    mode: s.mode,
    startedAt: s.startedAt,
    deadline: s.deadline,
    pausedAt: s.pausedAt,
    artistOfflineAt: s.artistOfflineAt,
    solves: s.solves ?? [],
    serverTime: Date.now(),
    paper: s.paper,
    choices: artist && s.phase === "choose" ? s.choices : [],
    hints: s.hints,
    hintLimit: s.hintLimit,
    clues: s.clues,
    draft: s.draft,
    votes: votes(s, userId),
    messages: s.chat
      .filter((entry) => entry.recipients.includes(userId))
      .map((entry) => messageFor(entry, userId)),
    word: hidden
      ? [...s.word]
          .map((c, i) => (c === " " || visible.includes(i) ? c : "_"))
          .join("")
      : s.word,
  };
}

function finished(s: Game) {
  return s.phase === "finished";
}

function nextTurn(s: Game, now: number, online: readonly string[]) {
  // Check skipped seats only when their turn comes up. A player who
  // reconnects earlier in the round keeps their place in the queue.
  const skipped = new Set(
    s.players.filter((p) => p.skipped).map((p) => p.userId),
  );
  while (true) {
    if (!s.remaining.length) {
      if (s.round === s.settings.rounds) {
        s.phase = "finished";
        s.deadline = now + (s.matched ? 7000 : 0);
        return;
      }
      s.round++;
      s.remaining = s.players.map((p) => p.userId);
    }
    const next = s.remaining.shift()!;
    if (skipped.has(next)) continue;
    s.artist = next;
    break;
  }
  s.turn = crypto.randomUUID();
  s.startedAt = now;
  s.deadline = now + 20000;
  s.phase = "choose";
  s.artistOfflineAt = null;
  s.mode = s.settings.mode === "write" ? "write" : "draw";
  s.word = "";
  s.positions = [];
  s.hints = 0;
  s.hintLimit = 0;
  s.clues = [];
  s.draft = "";
  s.reactions = [];
  s.lastGuess = {};
  s.paper = blankPaper();
  s.dirty = false;
  for (const p of s.players) {
    p.gained = 0;
    p.solvedAt = null;
  }
  const reserved = new Set(s.reserved);
  const pool = WORDS.filter((word) => !reserved.has(normalized(word)));
  s.choices = Array.from({ length: s.settings.choices }, () =>
    takeRandom(pool),
  );
  s.reserved.push(...s.choices.map(normalized));
  syncPresence(s, online, now);
}

function pick(s: Game, word: string, now: number) {
  const key = normalized(word);
  if (!s.choices.includes(word)) {
    if (!s.settings.custom)
      throw new ApiError("FORBIDDEN", "Choose one of the suggested words.");
    if (
      !/^[a-z]+(?: [a-z]+){0,2}$/.test(word) ||
      key.length < 3 ||
      key.length > 18
    )
      throw new ApiError(
        "VALIDATION_ERROR",
        "Use 3–18 English letters in up to three words.",
      );
    if (s.reserved.includes(key))
      throw new ApiError(
        "CONFLICT",
        "That word has already appeared. Try a different one.",
      );
    s.reserved.push(key);
  }
  s.word = word;
  s.choices = [];
  s.phase = "play";
  s.startedAt = now;
  s.deadline = now + s.settings.seconds * 1000;
  s.hintLimit = Math.min(s.settings.hints, key.length - 1);
  const slots = [...word].flatMap((c, i) => (c === " " ? [] : [i]));
  s.positions = Array.from({ length: s.hintLimit }, () => takeRandom(slots));
}

function reveal(s: Game, now: number) {
  s.phase = "reveal";
  s.artistOfflineAt = null;
  s.pausedAt = null;
  s.deadline = now + 3000;
  s.choices = [];
}

// Solo and missing-artist pauses can overlap. Freeze the game clock once,
// but let the artist's independent reconnect deadline keep running.
function syncPresence(s: Game, online: readonly string[], now: number) {
  if (s.phase === "setup" || finished(s)) return false;
  let changed = false;
  const artist = s.players.find((p) => p.userId === s.artist);
  if (
    s.artistOfflineAt !== null &&
    now >= s.artistOfflineAt + ARTIST_GRACE_MS
  ) {
    if (artist) artist.skipped = true;
    reveal(s, now);
    changed = true;
  }
  for (const player of s.players) {
    if (player.skipped && online.includes(player.userId)) {
      player.skipped = false;
      changed = true;
    }
  }
  if (s.phase === "reveal") return changed;

  const missing = !online.includes(s.artist);
  if (missing !== (s.artistOfflineAt !== null)) {
    s.artistOfflineAt = missing ? now : null;
    changed = true;
  }
  if (missing || online.length < 2) {
    if (s.pausedAt === null) {
      s.pausedAt = now;
      changed = true;
    }
  } else if (s.pausedAt !== null) {
    s.deadline += now - s.pausedAt;
    s.pausedAt = null;
    changed = true;
  }
  if (
    !missing &&
    online.length >= 2 &&
    s.phase === "play" &&
    allSolved(s, online)
  ) {
    reveal(s, now);
    changed = true;
  }
  return changed;
}

function requireTurn(s: Game, turn: string, now: number) {
  if (s.pausedAt !== null)
    throw new ApiError("CONFLICT", "Wait for another player to reconnect.");
  if (
    turn !== s.turn ||
    now >= s.deadline ||
    (s.phase !== "choose" && s.phase !== "play")
  )
    throw new ApiError(
      "CONFLICT",
      "This turn has ended. Wait for the next one.",
    );
}

function requireArtist(s: Game, id: string) {
  if (id !== s.artist)
    throw new ApiError("FORBIDDEN", "Only the current clue giver can do that.");
}

function connected(players: GameActionContext<Game>["players"]) {
  return players.filter((p) => p.connected).map((p) => p.userId);
}

function allSolved(s: Game, online: readonly string[]) {
  return s.players.every(
    (p) =>
      p.userId === s.artist ||
      p.solvedAt !== null ||
      !online.includes(p.userId),
  );
}

function sendUpdate(
  ctx: GameActionContext<Game>,
  userId: string,
  update: DrawUpdate,
) {
  ctx.sendToPlayer(userId, "draw-n-guess:update", update);
}

// Project the same private hint on live delivery and on reconnect. The
// public message never carries a clue about how close the guess was.
function messageFor(entry: Game["chat"][number], id: string): DrawMessage {
  return entry.close && entry.message.userId === id
    ? { ...entry.message, close: true }
    : entry.message;
}

function postMessage(
  ctx: GameActionContext<Game>,
  text: string,
  time: number,
  audience: DrawMessage["audience"],
  close = false,
) {
  const { state: s, user } = ctx;
  // Freeze the audience so later solvers can't read earlier private messages.
  const recipients = s.players
    .filter(
      (p) =>
        audience === "everyone" || p.solvedAt !== null || p.userId === s.artist,
    )
    .map((p) => p.userId);
  if (!recipients.includes(user.id))
    throw new ApiError("FORBIDDEN", "Guess the word before joining this chat.");
  const message = {
    id: crypto.randomUUID(),
    userId: user.id,
    text,
    time,
    audience,
  };
  const entry = { recipients, message, close };
  s.chat.push(entry);
  if (s.chat.length > DRAW_HISTORY_LIMIT) s.chat.shift();
  for (const id of recipients)
    sendUpdate(ctx, id, {
      type: "chat",
      turn: s.turn,
      message: messageFor(entry, id),
    });
  ctx.setState(s);
}

function rejectLinks(text: string) {
  if (containsChatLink(text))
    throw new ApiError("VALIDATION_ERROR", CHAT_LINK_ERROR);
}

function privateChat(
  ctx: GameActionContext<Game>,
  raw: string,
  now: number,
): DrawReply {
  const { user, state: s } = ctx;
  if (s.phase !== "play" && s.phase !== "reveal")
    throw new ApiError("CONFLICT", "Solver chat is closed.");
  const text = sanitizeRoomChatText(raw);
  rejectLinks(text);
  if (!text)
    throw new ApiError("VALIDATION_ERROR", "Enter a message before sending.");
  const recent = s.chat.findLast(
    (entry) =>
      entry.message.audience === "solvers" && entry.message.userId === user.id,
  );
  if (recent && now - recent.message.time < 700)
    throw new ApiError(
      "RATE_LIMITED",
      "Wait a moment before sending another message.",
    );
  postMessage(ctx, text, now, "solvers");
  return "ok";
}

function rateDrawing(
  ctx: GameActionContext<Game>,
  vote: DrawingReaction["vote"],
): DrawReply {
  const { user, state: s } = ctx;
  if (
    s.mode !== "draw" ||
    user.id === s.artist ||
    !s.players.some((p) => p.userId === user.id)
  )
    throw new ApiError("FORBIDDEN", "Only guessers can rate a drawing.");
  const existing = s.reactions.find((r) => r.userId === user.id);
  if (existing) {
    if (existing.vote === vote) return "ok";
    throw new ApiError("CONFLICT", "You already rated this drawing.");
  }
  s.reactions.push({ userId: user.id, vote, time: Date.now() });
  for (const { userId } of s.players) {
    sendUpdate(ctx, userId, {
      type: "votes",
      turn: s.turn,
      votes: votes(s, userId),
    });
  }
  s.dirty = true;
  return "ok";
}

// Hold a trailing answer prefix back while the writer types. Completed
// answers, including words split by punctuation, are rejected before relay.
function safePreview(text: string, answer: string) {
  const key = normalized(text);
  for (
    let length = Math.min(answer.length - 1, key.length);
    length > 0;
    length--
  ) {
    if (!key.endsWith(answer.slice(0, length))) continue;
    let end = text.length;
    while (length && end > 0) {
      if (/[a-z]/i.test(text[--end]!)) length--;
    }
    return text.slice(0, end).trimEnd();
  }
  return text;
}

function writeClue(s: Game, id: string, raw: string, preview: boolean) {
  requireArtist(s, id);
  if (s.mode !== "write")
    throw new ApiError("FORBIDDEN", "Switch to Write before sending a clue.");
  if (s.clues.length >= 3)
    throw new ApiError("CONFLICT", "All three clues have been sent.");
  const text = sanitizeRoomChatText(raw.normalize("NFKC"));
  const answer = normalized(s.word);
  if (normalized(s.clues.join("") + text).includes(answer))
    throw new ApiError(
      "VALIDATION_ERROR",
      "You can’t write the secret word. Try describing it instead.",
    );
  rejectLinks(text);
  if (
    (!preview && normalized(text).length < 3) ||
    text.length > 120 ||
    !/^[a-zA-Z0-9 .,!?'"’():-]*$/.test(text)
  )
    throw new ApiError(
      "VALIDATION_ERROR",
      "Write a short clue using English letters and basic punctuation.",
    );
  return preview ? safePreview(text, answer) : text;
}

function action(ctx: GameActionContext<Game>, raw: unknown): DrawReply {
  const { state: s, user } = ctx;
  const parsed = drawActionSchema.safeParse(raw);
  if (!parsed.success)
    throw new ApiError(
      "VALIDATION_ERROR",
      "Check your settings, word or clue and try again.",
    );
  const a = parsed.data;
  const now = Date.now();
  let reply: DrawReply = "ok";
  if (a.type === "settings" || a.type === "start") {
    if (ctx.matchmade || s.matched)
      throw new ApiError(
        "MATCH_RESTRICTED",
        "Matched games use standard rules.",
      );
    if (user.id !== ctx.ownerId)
      throw new ApiError(
        "NOT_ROOM_OWNER",
        "Only the host can set up the match.",
      );
    if (s.phase !== "setup")
      throw new ApiError("CONFLICT", "The match has already started.");
    if (a.type === "settings") s.settings = a.settings;
    else {
      if (ctx.players.filter((p) => p.connected).length < 2)
        throw new ApiError(
          "START_REQUIREMENTS_NOT_MET",
          "At least two players must be online.",
        );
      nextTurn(s, now, connected(ctx.players));
    }
  } else {
    // Bind the intended audience to each request. A delayed message must
    // never cross a turn boundary or fall back to a public broadcast.
    if (a.type === "room" || a.type === "chat") {
      if (a.turn !== s.turn)
        throw new ApiError(
          "CONFLICT",
          "The turn changed. Check who can see your message.",
        );
      if (a.type === "chat") return privateChat(ctx, a.text, now);
      const player = s.players.find((p) => p.userId === user.id);
      if (
        !player ||
        s.phase === "play" ||
        (s.phase === "reveal" &&
          (user.id === s.artist || player.solvedAt !== null))
      )
        throw new ApiError(
          "CONFLICT",
          "The chat audience changed. Check your message and try again.",
        );
      ctx.sendRoomChat(a.text);
      return "ok";
    }
    requireTurn(s, a.turn, now);
    if (a.type === "pick") {
      requireArtist(s, user.id);
      if (s.phase !== "choose")
        throw new ApiError("CONFLICT", "A word is already in play.");
      pick(s, a.word.toLowerCase().replace(/ +/g, " "), now);
    } else {
      if (s.phase !== "play")
        throw new ApiError("CONFLICT", "Wait for a word to be chosen.");
      if (a.type === "vote") return rateDrawing(ctx, a.vote);
      if (a.type === "mode") {
        requireArtist(s, user.id);
        if (s.settings.mode !== "either")
          throw new ApiError(
            "FORBIDDEN",
            "The host locked the clue style for this match.",
          );
        if (s.mode === a.mode) return "ok";
        s.mode = a.mode;
      } else if (a.type === "preview") {
        if (a.index !== s.clues.length)
          throw new ApiError("CONFLICT", "That clue has already been sent.");
        const text = writeClue(s, user.id, a.text, true);
        if (text !== s.draft) {
          s.draft = text;
          s.dirty = true;
          ctx.broadcastEvent("draw-n-guess:update", {
            type: "draft",
            turn: s.turn,
            index: a.index,
            text,
          } satisfies DrawUpdate);
        }
        return "ok";
      } else if (a.type === "clue") {
        s.clues.push(writeClue(s, user.id, a.text, false));
        s.draft = "";
      } else {
        const text = sanitizeRoomChatText(a.text.normalize("NFKC"));
        rejectLinks(text);
        const key = normalized(text);
        const answer = normalized(s.word);
        const player = s.players.find((p) => p.userId === user.id);
        if (!player || user.id === s.artist || player.solvedAt !== null)
          throw new ApiError(
            "FORBIDDEN",
            "You already know this word. Let the others guess.",
          );
        if (!text)
          throw new ApiError(
            "VALIDATION_ERROR",
            "Type a message or guess a word.",
          );
        if (now - (s.lastGuess[user.id] ?? -Infinity) < 500)
          throw new ApiError(
            "RATE_LIMITED",
            "Give it half a second before guessing again.",
          );
        s.lastGuess[user.id] = now;
        if (key !== answer) {
          // Never echo an answer embedded in a longer guess, even in chat history.
          if (key.includes(answer)) return "private";
          postMessage(ctx, text, now, "everyone", oneLetterOff(key, answer));
          return "miss";
        }
        player.solvedAt = now;
        (s.solves ??= []).push({ userId: user.id, time: now });
        player.gained =
          100 +
          Math.round(
            200 * Math.min(1, (s.deadline - now) / (s.settings.seconds * 1000)),
          );
        player.score += player.gained;
        const artist = s.players.find((p) => p.userId === s.artist)!;
        artist.score += 100;
        artist.gained += 100;
        if (allSolved(s, connected(ctx.players))) reveal(s, now);
        reply = "correct";
      }
    }
  }
  ctx.setState(s);
  ctx.broadcastState();
  return reply;
}

function checkInk(s: Game, packet: InkPacket) {
  const { paper } = s;
  const { op } = packet;
  if (s.phase !== "play" || s.mode !== "draw")
    throw new ApiError("FORBIDDEN", "The canvas is closed.");
  if (packet.revision !== paper.revision)
    throw new ApiError("CONFLICT", "The drawing changed. Syncing the canvas.");
  if (op.type === "stroke" || op.type === "extend") {
    const ink = op.type === "stroke" ? op.ink : null;
    const points = op.type === "stroke" ? op.ink.points : op.points;
    if (
      ink &&
      ink.tool !== "pen" &&
      points.length !== (ink.tool === "fill" ? 1 : 2)
    )
      throw new ApiError("VALIDATION_ERROR", "Invalid shape coordinates.");
    const active = paper.strokes.slice(0, paper.cursor);
    if (
      ink?.tool === "fill" &&
      active.filter((i) => i?.tool === "fill").length >= 24
    )
      throw new ApiError("CONFLICT", "Fill limit reached. Try the brush.");
    if (
      (op.type === "stroke" && paper.cursor >= 320) ||
      active.reduce((n, i) => n + (i?.points.length ?? 0), points.length) >
        11000
    )
      throw new ApiError(
        "CONFLICT",
        "Canvas full. Undo a stroke to make space.",
      );
  }
  if (
    op.type === "clear" &&
    (!paper.cursor || !paper.strokes[paper.cursor - 1] || paper.cursor >= 320)
  )
    throw new ApiError("CONFLICT", "Cannot clear this canvas again.");
  if (!applyInk(paper, op))
    throw new ApiError("CONFLICT", "That edit is no longer available.");
}

function outcome(s: Game) {
  const sorted = [...s.players].sort((a, b) => b.score - a.score);
  const winnerUserId =
    sorted[0]?.score === sorted[1]?.score ? null : (sorted[0]?.userId ?? null);
  return {
    winnerUserId,
    placements: sorted.map((p) => ({
      userId: p.userId,
      placement: sorted.findIndex((other) => other.score === p.score) + 1,
      xpReward: p.score ? (p.userId === winnerUserId ? 120 : 40) : 0,
      ringsReward: p.score ? (p.userId === winnerUserId ? 25 : 5) : 0,
    })),
  };
}

function pendingArtist(s: Game) {
  return (
    s.phase === "reveal" &&
    s.remaining.some((id) =>
      s.players.some((p) => p.userId === id && !p.skipped),
    )
  );
}

export const drawGameModule: ServerGameModule<Game> = {
  slug: "draw-n-guess",
  eventPrefix: "draw-n-guess",
  stateEvent: "draw-n-guess:state",
  soloWaitGraceMs: 45000,
  createInitialState(players, matchedRoomCode) {
    const s: Game = {
      phase: "setup",
      matched: Boolean(matchedRoomCode),
      settings: { ...DRAW_DEFAULTS },
      players: players.map(({ userId }) => ({
        userId,
        score: 0,
        gained: 0,
        solvedAt: null,
        skipped: false,
      })),
      round: 0,
      turn: crypto.randomUUID(),
      artist: "",
      mode: "draw",
      word: "",
      choices: [],
      reserved: [],
      remaining: [],
      hints: 0,
      hintLimit: 0,
      positions: [],
      clues: [],
      draft: "",
      reactions: [],
      chat: [],
      solves: [],
      paper: blankPaper(),
      lastGuess: {},
      startedAt: 0,
      deadline: 0,
      pausedAt: null,
      artistOfflineAt: null,
      dirty: false,
      checkpointAt: 0,
    };
    if (s.matched) nextTurn(s, Date.now(), connected(players));
    return s;
  },
  isMatchEnded: finished,
  getOutcome: outcome,
  serializeStateForPlayer: view,
  handleAction(ctx, event, raw) {
    if (event === "get-state") {
      emptySchema.parse(raw);
      return view(ctx.state, ctx.user.id);
    }
    if (event !== "action")
      throw new ApiError("VALIDATION_ERROR", "Unknown game action.");
    return action(ctx, raw);
  },
  handleBinaryFrame(ctx, bytes) {
    const s = ctx.state;
    try {
      requireArtist(s, ctx.user.id);
      const packet = inkPacketSchema.parse(
        JSON.parse(new TextDecoder().decode(bytes)),
      );
      requireTurn(s, packet.turn, Date.now());
      checkInk(s, packet);
      s.dirty = true;
      ctx.broadcastEvent("draw-n-guess:ink", packet);
    } catch (err) {
      ctx.sendToPlayer(
        ctx.user.id,
        "draw-n-guess:ink-error",
        err instanceof ApiError
          ? err.toPayload()
          : {
              code: "VALIDATION_ERROR",
              message: "Invalid drawing data. Syncing the canvas.",
            },
      );
    }
  },
  onPlayerLeft(s, id) {
    if (finished(s) && !s.matched) return false;
    s.players = s.players.filter((p) => p.userId !== id);
    s.reactions = s.reactions?.filter((r) => r.userId !== id) ?? [];
    s.remaining = s.remaining.filter((uid) => uid !== id);
    if ((s.phase === "play" || s.phase === "choose") && s.artist === id)
      reveal(s, Date.now());
    return true;
  },
  onRoomPresenceChanged: syncPresence,
  nextWake(s, players, now) {
    if (s.players.length < 2) return now;
    if (s.phase === "setup") return null;
    if (s.phase === "finished") return s.deadline || null;
    if (s.artistOfflineAt !== null) return s.artistOfflineAt + ARTIST_GRACE_MS;
    const online = connected(players);
    if (s.pausedAt !== null || (online.length < 2 && !pendingArtist(s)))
      return null;
    let next = s.deadline;
    if (s.phase === "play" && s.hints < s.hintLimit) {
      const duration = s.settings.seconds * 1000;
      next = Math.min(
        next,
        s.deadline -
          duration +
          Math.ceil((duration * (s.hints + 1)) / (s.settings.hints + 1)),
      );
    }
    return s.dirty ? Math.min(next, s.checkpointAt || s.startedAt) : next;
  },
  async onTick(ctx, now) {
    const s = ctx.state;
    if (s.players.length < 2) {
      await ctx.endMatch();
      return;
    }
    if (s.phase === "setup") return;
    if (s.phase === "finished") {
      if (s.deadline && now >= s.deadline) {
        s.deadline = 0;
        await ctx.completeMatch(outcome(s));
      }
      return;
    }
    const online = connected(ctx.players);
    const changed = syncPresence(s, online, now);
    // A disconnect during the recap must not prevent the next artist's
    // countdown. Keep a solo room from advancing through multiple rounds.
    if (
      s.pausedAt !== null ||
      !online.length ||
      (online.length === 1 && !pendingArtist(s))
    ) {
      if (!changed) return;
    } else if (now >= s.deadline) {
      if (s.phase === "choose") pick(s, s.choices[0]!, now);
      else if (s.phase === "play") reveal(s, now);
      else nextTurn(s, now, online);
    } else {
      const duration = s.settings.seconds * 1000;
      const elapsed = duration - (s.deadline - now);
      const hints = Math.min(
        s.hintLimit,
        Math.floor((elapsed * (s.settings.hints + 1)) / duration),
      );
      if (!changed && (s.phase !== "play" || hints <= s.hints)) {
        if (s.dirty && now >= s.checkpointAt) {
          s.dirty = false;
          s.checkpointAt = now + 3000;
          await ctx.persistState();
        }
        return;
      }
      if (s.phase === "play") s.hints = Math.max(s.hints, hints);
    }
    ctx.setState(s);
    ctx.broadcastState();
    if (finished(s) && !s.matched) {
      s.deadline = 0;
      await ctx.completeMatch(outcome(s));
    } else await ctx.persistState();
  },
};

// Only the Worker imports the word bank. Spaces within a prompt are encoded
// with a dash here so the list stays easy to review by topic.
const WORDS = `
cat dog mouse rat puppy kitten hamster rabbit bunny horse cow goat sheep pig donkey pony lamb calf bull chicken rooster duck goose turkey hen chick
lion tiger bear zebra giraffe monkey gorilla elephant panda camel kangaroo wolf fox deer squirrel hippo rhino leopard cheetah koala sloth bat hedgehog raccoon skunk beaver
otter seal walrus whale dolphin shark fish goldfish starfish jellyfish seahorse crab lobster shrimp squid octopus shell clam coral turtle frog toad snake lizard crocodile dinosaur dragon
penguin eagle owl parrot crow pigeon sparrow peacock flamingo swan ostrich woodpecker seagull robin hummingbird nest feather wing beak paw tail horn claw fur whiskers hoof
ant bee butterfly moth fly spider ladybug snail worm mosquito grasshopper beetle caterpillar dragonfly bug web hive cocoon firefly unicorn mermaid monster alien ghost
apple banana orange lemon lime mango grape pear peach plum cherry berry strawberry watermelon pineapple coconut kiwi blueberry raspberry melon avocado papaya pomegranate raisin
carrot potato tomato corn onion cucumber broccoli cabbage lettuce garlic pumpkin pea bean pepper mushroom chili spinach ginger olive pickle radish peanut nut seed
bread butter milk cheese egg rice noodle pasta pizza burger sandwich fries hot-dog taco soup salad sushi curry chicken-soup meatball sausage bacon steak fish-stick toast
pancake waffle omelet cereal popcorn biscuit cookie cake cupcake muffin pie donut candy chocolate ice-cream jelly honey jam sugar salt flour syrup cream marshmallow
yogurt cheese-cake lollipop pretzel cracker bubble-gum cotton-candy birthday-cake chocolate-bar fruit-salad lemonade juice water tea coffee soda milkshake hot-chocolate smoothie
fork spoon knife chopsticks bowl plate cup mug glass bottle straw kettle pot pan lid tray oven stove fridge freezer microwave toaster blender sink tap teapot lunch-box
apron recipe menu napkin tablecloth cutting-board rolling-pin lunch breakfast dinner snack picnic barbecue restaurant cafe bakery kitchen cook waiter chef
house roof wall door window stairs gate fence path garden lawn yard garage chimney balcony tent cabin castle tower palace bridge ladder floor ceiling brick wood stone
bedroom bathroom attic basement front-door mailbox doorbell key lock mat carpet rug sofa armchair chair table desk shelf drawer closet bed blanket pillow mattress curtain
lamp mirror clock alarm-clock fan heater candle vase photo frame painting basket box bag bucket broom mop sponge soap toothbrush toothpaste towel comb shampoo shower
bathtub toilet tissue brush hairbrush glue tape rope string button pin needle thread scissors ruler hammer nail saw drill screw toolbox shovel rake hose wheelbarrow
trash-can laundry washing-machine vacuum iron light-bulb flashlight battery plug wire remote bell match umbrella suitcase coin wallet purse money card receipt gift ribbon
phone laptop computer screen pixel keyboard speaker camera radio television headphones microphone printer robot watch tablet charger cable switch video-game joystick internet
book notebook paper pencil pen marker crayon eraser chalk blackboard paint paintbrush ink paint-bucket puzzle backpack school-bus school classroom teacher student
library globe map flag letter stamp envelope calendar homework test report-card paper-plane paper-clip lunch-bag bookmark story comic newspaper magazine dictionary
number circle square triangle rectangle heart star diamond arrow cross plus minus question-mark check-mark dot line curve wave spiral rainbow pattern stripe zigzag
red blue yellow green pink purple black white brown gray gold silver color shadow light dark bright shiny small big tall short long wide round straight empty full
sun moon cloud sky rain snow wind storm thunder lightning tornado fog snowflake puddle ice icicle snowman snowball sunny sunset sunrise night morning day midnight
summer winter autumn spring beach sand island ocean sea lake pond river waterfall mountain hill cliff cave forest jungle desert rock mud grass leaf tree flower rose
sunflower cactus pine-tree palm-tree branch root log bush pebble volcano fire smoke flame ash planet earth space rocket astronaut comet meteor telescope
car bus van truck train plane boat ship bicycle bike scooter motorcycle taxi tractor ambulance police-car fire-truck race-car helicopter subway truck-driver sailboat
submarine canoe skateboard roller-skates sled parachute hot-air-balloon spaceship speedboat ferry airport station bus-stop road street tunnel track wheel tire engine
seat-belt traffic-light stop-sign parking-lot helmet license-plate gas-station steering-wheel traffic speed ticket passport train-track harbor lighthouse anchor
school-bag hat cap crown scarf shirt jeans pants shorts skirt dress coat jacket sweater hoodie sock shoe boot slipper sandal glove belt pocket tie suit uniform
swimsuit raincoat sunglasses glasses ring necklace bracelet earring mask costume zipper shoelace cape bow-tie diamond-ring
head face hair eye eyebrow ear nose mouth lip tooth tongue chin cheek beard mustache neck arm hand finger thumb leg knee foot toe back shoulder elbow
stomach brain bone smile tear wink laugh cry angry happy sad sleepy scared surprised tired hungry thirsty sick strong weak hot cold dizzy dirty clean wet dry
baby child boy girl mother father sister brother family friend grandma grandpa twins king queen prince princess knight wizard witch fairy pirate cowboy clown superhero
farmer doctor nurse dentist pilot police firefighter builder dancer singer artist actor driver sailor scientist photographer detective magician baker soldier coach player
hospital store shop bank hotel park zoo farm city village market museum theater stadium playground pool factory church temple post-office pet-shop grocery-store mall
ball tennis football soccer basketball baseball cricket volleyball golf hockey bowling swimming boxing running jumping dancing fishing camping skating skiing surfing
goal net racket whistle trophy medal team race kite swing slide seesaw sandcastle toy doll teddy-bear balloon bubbles marble blocks drum guitar piano violin flute trumpet
music song band concert party birthday wedding holiday vacation parade circus magic show movie cartoon game chess dice cards dominoes yo-yo spinning-top trampoline
run walk jump climb sleep dream eat drink read write draw sing dance swim fall sit stand kick throw catch push pull hug kiss clap shake shout whisper listen
look smell taste hold hide open close carry build dig drive ride play fight win lose stop start grow cut wash sweep pour mix bake melt freeze blow bounce roll spin
bend stretch lift drop break fix wrap knock point count think learn teach help wait share save travel hunt sneeze cough yawn snore float splash dive
rainbow-cake rubber-duck rocking-chair rocking-horse treasure treasure-map treasure-chest magic-wand flying-saucer pirate-ship campfire sleeping-bag snow-globe
sandwich-box ice-cube ice-skates sand-bucket swimming-pool garden-hose flower-pot shopping-cart water-bottle water-gun fishing-rod tooth-fairy washing-line
door-handle frying-pan popcorn-bag beach-ball chess-board beach-umbrella race-track pencil-case egg-shell tree-house bird-house dog-house fish-tank
`
  .trim()
  .split(/\s+/)
  .map((word) => word.replaceAll("-", " "));
