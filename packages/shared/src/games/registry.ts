import { RESERVED_SLUGS } from "../constants";
import type { GameDefinition } from "./types";

/**
 * Every game that exists in the codebase. Whether a game is actually visible to players is decided by
 * `config.development.ts` / `config.production.ts`, not by this file.
 *
 * Each definition also declares `isBeta`: when `true`, the UI displays a BETA badge even in production.
 *
 * To add a game: add its definition here, add its slug to the config file(s), and register its
 * React component in apps/web/src/games/registry.ts.
 */
export const GAME_DEFINITIONS = {
  bowling: {
    slug: "bowling",
    name: "Bowling",
    tagline: "Line it up. Let it roll.",
    description:
      "A low-poly ten-pin bowling showdown with friends in a shared 3D lane.",
    accent: "#f4ae50",
    playTime: "10-20 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: ["Sports", "3D", "Turn-Based", "Multiplayer"],
    difficulty: "Easy to learn",
    overview: [
      "Take turns on a warm wooden lane and compete over ten frames. Aim, set your power and curve, then watch the pins fall together in real time.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Aim the ball",
        description:
          "Drag on the lane or tap the board arrows to line up your shot.",
      },
      {
        step: 2,
        title: "Time your swing",
        description:
          "Pick a hook, start the swing, and release as the needle reaches your chosen power.",
      },
      {
        step: 3,
        title: "Score ten frames",
        description:
          "A strike clears all ten pins; a spare clears the rest on your second roll. Bonus rolls count toward your score.",
      },
    ],
    rulesSummary: [
      "Each player gets two rolls per frame, unless the first roll is a strike.",
      "Strikes add the next two rolls; spares add the next roll.",
      "The tenth frame grants bonus rolls after a strike or spare.",
    ],
    controls: [
      {
        key: "Drag / Arrows",
        action: "Move the ball across the release boards",
      },
      {
        key: "Swing button / Space",
        action: "Start your swing, then press again to release",
      },
    ],
  },
  fatebyai: {
    slug: "fatebyai",
    name: "Fate by AI",
    tagline: "An AI narrator decides how your story ends.",
    description:
      "Everyone makes a choice, the AI weaves them into one story, and fate decides who comes out on top.",
    accent: "#8b5cf6",
    playTime: "20-40 min",
    minPlayers: 2,
    maxPlayers: 8,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: [
      "AI Narrative",
      "Interactive Story",
      "Role-Playing",
      "Social Party",
      "Sci-Fi / Fantasy",
    ],
    difficulty: "Imaginative & Accessible",
    overview: [
      "Fate by AI is an experimental multiplayer narrative game where an artificial intelligence dungeon master scripts an unpredictable cinematic journey tailored specifically to your room's decisions.",
      "Every turn presents an emergent dilemma: moral quandaries, sci-fi expeditions, or high-fantasy combat. Each player secretly votes or submits their action, and the neural storyteller synthesizes your chaotic choices into an illustrated branching saga.",
      "Will your party work in unison to overcome impossible cosmic odds, or will betrayal and rogue choices splinter your crew? No two games are ever identical.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Hear the Scenario",
        description:
          "The AI Narrator presents a new chapter predicament to the entire party.",
      },
      {
        step: 2,
        title: "Lock In Your Choice",
        description:
          "Select your tactical or moral path before the round timer expires.",
      },
      {
        step: 3,
        title: "Witness the Verdict",
        description:
          "The AI resolves the group's actions, determining survival, loot, or unforeseen disasters.",
      },
      {
        step: 4,
        title: "Reach the Finale",
        description:
          "Survive multiple narrative arcs to receive your personalized group legacy epilogue.",
      },
    ],
    rulesSummary: [
      "Player votes are revealed simultaneously once all decisions are locked in.",
      "Ties or contradictory decisions force high-risk chaotic fate rolls.",
      "Player character stats and inventory persist across chapters until match completion.",
      "Rogue individual actions can either save the team or drag everyone into peril.",
    ],
    controls: [
      {
        key: "Click / Tap",
        action: "Select story choices or submit custom player actions",
      },
      {
        key: "Number Keys 1-4",
        action: "Quickly vote on available choices from your keyboard",
      },
    ],
    screenshots: [
      {
        url: "/games/ss/fatebyai/gameplay.webp",
        title: "Encounter & Voting Deck",
        caption:
          "Live scenario exposition, real-time player votes, and interactive decision branches.",
      },
    ],
  },
  ludo: {
    slug: "ludo",
    name: "Ludo",
    tagline: "A little luck. A lot of friendly rivalry.",
    description:
      "Race four pieces around the board, send rivals back to their yards and be the first to bring every piece home.",
    accent: "#fb7185",
    playTime: "15-30 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: false,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: [
      "Classic Board Game",
      "Turn-Based",
      "Dice Rolling",
      "Multiplayer Battle",
    ],
    difficulty: "Casual & Fast-Paced",
    overview: [
      "Ludo is the legendary cross-and-circle strategy board game originating from the ancient Indian game Pachisi. In this turbocharged arcade edition, players roll the dice to bring their four tokens onto the battlefield, navigating treacherous tracks where one wrong step sends your token crashing back home.",
      "Compete against your friends in high-stakes multiplayer rooms. Roll a six to launch your tokens into action, form safe alliances on starred sanctuary tiles, and hunt down your rivals to knock them out just squares away from victory.",
      "Featuring authentic retro sound effects, animated dice throws, dynamic board cameras, and real-time turn synchronization, Kridora Ludo brings board night directly to your browser with zero latency.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Roll a 1 or 6 to Deploy",
        description:
          "Roll a 1 or 6 to move a token from your yard onto the starting square.",
      },
      {
        step: 2,
        title: "Circle the Track",
        description:
          "Navigate clock-wise around the main perimeter path based on your dice roll values.",
      },
      {
        step: 3,
        title: "Strike Rival Tokens",
        description:
          "Land directly on an opponent's token to capture it and banish it back to their yard!",
      },
      {
        step: 4,
        title: "Enter the Home Column",
        description:
          "Guide all 4 of your tokens into the colored center triangle to claim first place.",
      },
    ],
    rulesSummary: [
      "Rolling a 6 grants a bonus turn. Rolling a 1 or 6 allows releasing a token from your yard.",
      "Three consecutive rolls of 6 will forfeit your turn.",
      "Landing on a tile occupied by an opponent sends their token back to base (except on starred safe tiles).",
      "Exact roll count is required to enter the home triangle finish line.",
    ],
    controls: [
      {
        key: "Click / Tap",
        action: "Roll dice or select eligible token to move",
      },
      {
        key: "Spacebar",
        action: "Quick roll dice when it is your turn",
      },
    ],
    banner: "/games/ludo/bg.webp",
    screenshots: [
      {
        url: "/games/ss/ludo/look-with-4-players.webp",
        title: "Full 4-Player Match",
        caption:
          "All four yards active with live player cards, piece progress dots, and quick emotes.",
      },
      {
        url: "/games/ss/ludo/game-shows-whose-turn-it-is.webp",
        title: "Clear Turn Indicators",
        caption:
          "The board and side panel highlight whose turn it is while you wait for the next roll.",
      },
      {
        url: "/games/ss/ludo/select-tokens-to-move.webp",
        title: "Select Tokens to Move",
        caption:
          "After rolling, eligible pieces and their landing tile light up so you can tap your next move.",
      },
      {
        url: "/games/ss/ludo/react-with-emojis.webp",
        title: "React with Emojis",
        caption:
          "Send instant emoji reactions right over player cards during the match.",
      },
      {
        url: "/games/ss/ludo/gameplay.webp",
        title: "2-Player Match View",
        caption:
          "Jump in with as few as two players—unoccupied yards clear out automatically.",
      },
    ],
  },
  truthAndDare: {
    slug: "truthAndDare",
    name: "Truth and Dare",
    tagline: "Round the table. Spin for a story.",
    description:
      "Choose your character, set an age-friendly prompt pack, then spin the bottle, a magic wand, or a compass to pick who plays next.",
    accent: "#f472b6",
    playTime: "10-30 min",
    minPlayers: 2,
    maxPlayers: 8,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: ["Party Game", "Social Icebreaker", "Casual Fun", "Turn-Based"],
    difficulty: "Casual & Good Vibes",
    overview: [
      "Truth and Dare brings the classic party circle directly into your browser with zero awkwardness and 100% good vibes.",
      "Gather your friends around a retro-styled interactive table, choose between a bottle, magic wand, or compass centerpiece, and take turns spinning to select who takes the floor.",
      "The host configures age packs and content vibes (from chill and family-friendly to teen and spicy adult modes), with full control to answer truthfully or take on lighthearted dares with a 30-second live timer.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Join the Table & Pick a Character",
        description:
          "Gather your party in the room and choose your custom character look.",
      },
      {
        step: 2,
        title: "Host Sets the Vibe",
        description:
          "The room host enters the game and selects the age pack, content mode, and spinner.",
      },
      {
        step: 3,
        title: "Spin the Centerpiece",
        description:
          "Take turns spinning the bottle, wand, or compass to select the next player.",
      },
      {
        step: 4,
        title: "Truth or Dare?",
        description:
          "The selected player picks Truth or Dare, completes the prompt, or skips with zero penalty.",
      },
    ],
    rulesSummary: [
      "Good vibes only: prompts are playful, respectful, and completely optional to answer or perform.",
      "Anyone can skip a prompt at any time without penalty.",
      "Adult and spicy packs require explicit 18+ confirmation.",
      "Turns rotate clockwise after each completed or skipped prompt.",
    ],
    controls: [
      {
        key: "Click / Tap",
        action: "Spin the bottle, select Truth or Dare, or pick your character",
      },
    ],
  },
  business: {
    slug: "business",
    name: "Business",
    tagline:
      "Roll the die, buy world cities, and hit the target net worth first!",
    description:
      "A fast, clean multiplayer real-estate board game. Roll a single die, hop across 28 global tiles, buy iconic cities, upgrade rent tiers, and race to the target net worth.",
    accent: "#10b981",
    playTime: "15-25 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: ["Board Game", "Strategy", "Economy"],
    difficulty: "Easy",
    overview: [
      "Compete on a vibrant 28-tile global board featuring iconic cities from Rio and Delhi to Tokyo and New York.",
      "Roll a single die (1–6) and watch your token hop automatically around the board.",
      "Buy unowned cities directly in the center of the board, upgrade properties when you revisit them, and collect rent from rivals.",
      "First player to reach the Target Net Worth ($5,000, $7,000, or $10,000) or last solvent player wins!",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Pick Target Net Worth & Capital",
        description:
          "The host selects the Target Net Worth and Starting Capital, then launches the match.",
      },
      {
        step: 2,
        title: "Roll the Die",
        description:
          "Click 'Roll the Die' on the right panel. Rolling a 6 grants an extra bonus roll!",
      },
      {
        step: 3,
        title: "Buy & Upgrade in the Center",
        description:
          "When your puck lands on an open city, buy or pass right in the center of the board.",
      },
      {
        step: 4,
        title: "Reach the Net Worth Goal",
        description:
          "Every city you own adds to your Net Worth. Hit the target Net Worth first to win!",
      },
    ],
    rulesSummary: [
      "Passing START awards a +$200 salary bonus.",
      "Rolling a 6 gives you a bonus turn unless you land in Jail.",
      "Completing an Auction trade awards +$100 to both players who traded (or +$100 solo bonus if no rival has deeds to trade).",
      "Harbor, Railway, Electricity, and Airport form a 4-tile color set whose rent scales with how many you own ($50, $110, $220, $360).",
      "Owning all places in a city color set lets you upgrade their rent level.",
      "If you owe more rent than your cash on hand, sell a property back to the bank at ~75% value (rounded to $10) to clear your debt.",
    ],
    controls: [
      { key: "Click / Space", action: "Roll the Die" },
      {
        key: "Center Prompt",
        action: "Buy or Pass when landing on a property",
      },
      {
        key: "Click Owned Tile",
        action: "Inspect rent or sell property if in debt",
      },
    ],
    screenshots: [
      {
        url: "/games/ss/business/gameplay.webp",
        title: "In-Game Isometric Action",
        caption:
          "Live dice roll action, token hops, and multiplayer HUD indicators.",
      },
    ],
  },
  "pocket-war": {
    slug: "pocket-war",
    name: "Pocket War",
    tagline: "Fly, shoot, survive. Pure 2D arena combat.",
    description:
      "Battle your friends in fast-paced 2D gravity-defying combat! Equip jetpacks, grab powerful weapons, dodge rockets, and fight for glory.",
    accent: "#f97316",
    playTime: "5-10 min",
    minPlayers: 2,
    maxPlayers: 8,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: [
      "2D Shooter",
      "Multiplayer Action",
      "Arcade Arena",
      "Real-Time Combat",
    ],
    difficulty: "Fast-Paced & Tactical",
    overview: [
      "Pocket War is an adrenaline-fueled 2D side-scrolling multiplayer shooter inspired by classic mobile combat games like Mini Militia.",
      "Take flight with jetpacks, master dual-stick controls or mouse aiming, and scavenge for an arsenal of lethal firearms—from snipers and shotguns to rocket launchers and plasma rifles.",
      "Fly through interconnected tunnels, hide in foliage, master vertical platforming, and out-maneuver your friends in intense Free-For-All deathmatches or tactical squad skirmishes.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Master the Jetpack",
        description:
          "Use your boost to hover, fly across gaps, and dodge incoming projectiles. Watch your fuel gauge!",
      },
      {
        step: 2,
        title: "Scavenge Weapons & Ammo",
        description:
          "Pick up snipers, shotguns, rocket launchers, and grenades scattered across floating platforms and crates.",
      },
      {
        step: 3,
        title: "Aim & Fire",
        description:
          "Use precision crosshair aiming and fire in bursts or throw timed grenades around corners.",
      },
      {
        step: 4,
        title: "Eliminate & Dominate",
        description:
          "Outlast your rivals, rack up kills, and top the leaderboard before the match timer expires.",
      },
    ],
    rulesSummary: [
      "Jetpack fuel regenerates automatically when grounded or resting.",
      "Players spawn with basic secondary sidearms; tier-2 and explosive weapons spawn at fixed arena drop points.",
      "Direct rocket and grenade hits cause splash area damage and knockback.",
      "Health regenerates slowly after breaking line of sight and avoiding damage for 5 seconds.",
    ],
    controls: [
      { key: "W / Space / Up", action: "Engage Jetpack Boost" },
      { key: "A / D / Left / Right", action: "Move Left / Right" },
      { key: "Mouse Aim + Left Click", action: "Aim weapon & Shoot" },
      { key: "Right Click / G", action: "Throw Grenade" },
      { key: "Q / E", action: "Switch Weapon / Melee Strike" },
      {
        key: "Touch Screen (Mobile)",
        action: "Left Virtual Stick: Move/Fly, Right Virtual Stick: Aim/Fire",
      },
    ],
    screenshots: [
      {
        url: "/games/ss/pocket-war/gameplay.webp",
        title: "Intense 2D Dogfights",
        caption:
          "Jetpack boost skirmishes, bullet tracers, and platform tactical combat.",
      },
    ],
  },
} satisfies Record<string, GameDefinition>;

export type GameSlug = keyof typeof GAME_DEFINITIONS;

const GAME_SLUG_RE = /^[a-zA-Z0-9-]+$/;
const SCREENSHOT_FILENAME_RE = /^[a-zA-Z0-9_-]+\.webp$/;

// Fail fast (at import time) on invalid slugs, route collisions, or misplaced screenshot paths.
for (const slug of Object.keys(GAME_DEFINITIONS)) {
  if (!GAME_SLUG_RE.test(slug)) {
    throw new Error(
      `Invalid game slug "${slug}": use alphanumeric characters and dashes only.`,
    );
  }
  if ((RESERVED_SLUGS as readonly string[]).includes(slug)) {
    throw new Error(`Game slug "${slug}" is reserved by the app router.`);
  }

  const def: GameDefinition =
    GAME_DEFINITIONS[slug as keyof typeof GAME_DEFINITIONS];
  if (def.screenshots) {
    const expectedPrefix = `/games/ss/${slug}/`;
    const seenUrls = new Set<string>();
    for (const shot of def.screenshots) {
      if (!shot.url.startsWith(expectedPrefix)) {
        throw new Error(
          `Invalid screenshot path "${shot.url}" for game "${slug}": screenshots must live strictly under "${expectedPrefix}".`,
        );
      }
      const filename = shot.url.slice(expectedPrefix.length);
      if (!SCREENSHOT_FILENAME_RE.test(filename)) {
        throw new Error(
          `Invalid screenshot filename "${filename}" for game "${slug}": use flat "<name>.webp" files (alphanumeric, dashes, underscores) inside "${expectedPrefix}".`,
        );
      }
      if (seenUrls.has(shot.url)) {
        throw new Error(
          `Duplicate screenshot URL "${shot.url}" in game "${slug}".`,
        );
      }
      seenUrls.add(shot.url);
    }
  }
}

export function isKnownGameSlug(slug: string): slug is GameSlug {
  return Object.hasOwn(GAME_DEFINITIONS, slug);
}
