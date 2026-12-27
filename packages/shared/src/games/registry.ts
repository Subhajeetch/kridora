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
  business: {
    slug: "business",
    name: "Business",
    tagline: "Buy cities, collect rent and be the first to reach the goal.",
    description:
      "Play with 2 to 4 people. Buy places, swap properties at auction and see who can build up the most net worth.",
    accent: "#10b981",
    playTime: "15-25 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: true,
    requirements: { allPlayersReady: true, allPlayersConnected: true },
    genre: ["Board Game", "Strategy", "Multiplayer"],
    difficulty: "Easy",
    overview: [
      "Roll the die and travel from Rio to New York. Buy a place and anyone who lands there pays you rent. Buy all the cities of one color to charge more and start upgrading them.",
      "Missing a city? Once per game, you can call an auction before you roll. Put up one of your places and see what the others offer in return.",
      "Your net worth is your cash plus the value of your properties and upgrades. As soon as anyone reaches the goal, the game ends and everyone is ranked by net worth.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Set up the game",
        description:
          "The host picks how much cash everyone starts with and the net worth needed to win.",
      },
      {
        step: 2,
        title: "Roll and buy",
        description:
          "Tap Roll or press Space. If nobody owns the place you land on, you can buy it or pass.",
      },
      {
        step: 3,
        title: "Build up your cities",
        description:
          "Tap a place to check the rent or sell it. Own every city of one color and you can upgrade each one up to three times.",
      },
      {
        step: 4,
        title: "Call an auction",
        description:
          "Once you and another player each own a place, tap Call auction before you roll. Pick a place to offer, then accept a swap or close the auction. You still get to roll. Each player can do this once per game.",
      },
    ],
    rulesSummary: [
      "Pass or land on Start to collect $200. Roll a 6 to roll again. Three 6s in a row send you to jail.",
      "Pay $100 bail when you go to jail or miss your next three turns.",
      "At Mystery, you might get money from the bank, pay the bank, pay each other player $25 or travel to another property before Start. Occasionally you’ll go to jail.",
      "Both players get $100 when they swap. Landing on Auction gives you another chance to trade without using your one call. If there’s nobody to trade with, you get $100 instead.",
      "Harbor, Railway, Power and Airport go together. Rent rises from $50 to $110, $220 and $360 as you collect them.",
      "You can owe up to $599. If a payment would take you to −$600 or below, sell places to cover it. The bank pays back 75% of the price and upgrades, rounded to the nearest $10.",
      "If you go bankrupt or leave the room, your places go back on sale without upgrades.",
      "If two players finish with the same net worth, the one earlier in the turn order ranks higher. Players who went bankrupt or left finish behind everyone still playing.",
    ],
    controls: [
      { key: "Roll / Space", action: "Roll the die on your turn" },
      { key: "Tap a place", action: "Check rent, upgrade or sell" },
      { key: "Call auction", action: "Offer a property before you roll" },
      { key: "Chat bar", action: "Send a message to the room" },
    ],
    banner: "/games/banners/business.webp",
    screenshots: [
      {
        url: "/games/ss/business/buying-a-city.webp",
        title: "Buying a city",
        caption:
          "Land on an open spot and buy or pass right from the middle of the board.",
      },
      {
        url: "/games/ss/business/bought-property.webp",
        title: "Your new property",
        caption:
          "Your color and rent tag show up on the tile as soon as you buy it.",
      },
      {
        url: "/games/ss/business/upgrade-city.webp",
        title: "Upgrading a city",
        caption: "Check how much more rent you’ll earn before you upgrade.",
      },
      {
        url: "/games/ss/business/call-auction.webp",
        title: "Calling an auction",
        caption:
          "Before you roll, choose a place to offer. You get one call per game.",
      },
      {
        url: "/games/ss/business/auction-trade.webp",
        title: "Choosing an offer",
        caption:
          "Pick an offer you like or close the auction. If you swap, you both get $100.",
      },
      {
        url: "/games/ss/business/start-bonus.webp",
        title: "Passing Start",
        caption: "Collect $200 when you pass or land on Start.",
      },
      {
        url: "/games/ss/business/standings.webp",
        title: "Final standings",
        caption:
          "As soon as someone reaches the goal, everyone sees how they ranked by net worth.",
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
      "Fight for the last life in Canopy Rift, a jungle arena for two to eight players.",
      "Choose Rex or Nova, then use your jetpack to cross the falls and reach weapons on the upper ledges. Switch to a sidearm when your magazine runs dry.",
      "The host sets the rules before everyone confirms. A longer respawn shield gives you time to escape, while unlimited fuel keeps the fight in the air.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Find a landing spot",
        description:
          "Boost across gaps and release the jetpack to conserve fuel. Watch the blue gauge before committing to a long flight.",
      },
      {
        step: 2,
        title: "Pick up supplies",
        description:
          "Look for rifles, shotguns, rocket launchers, medkits and grenades on the platforms. Move close and use Pick Up.",
      },
      {
        step: 3,
        title: "Use the terrain",
        description:
          "Scope in for distant targets, bounce a grenade around cover or use a melee strike up close.",
      },
      {
        step: 4,
        title: "Keep your last heart",
        description:
          "Each death costs one heart. Run out and you are eliminated. The last player with lives remaining wins.",
      },
    ],
    rulesSummary: [
      "Each player starts with the same number of lives, from 5 to 30.",
      "The host can change the respawn delay, shield duration and starting grenades.",
      "Health regeneration and unlimited jetpack fuel are optional.",
      "A change to the rules clears everyone’s confirmation.",
    ],
    controls: [
      { key: "W / Space / Up", action: "Engage Jetpack Boost" },
      { key: "A / D / Left / Right", action: "Move Left / Right" },
      { key: "Mouse Aim + Left Click", action: "Aim weapon & Shoot" },
      { key: "Right Click / G", action: "Throw Grenade" },
      { key: "Q / 1 / 2", action: "Switch weapon" },
      { key: "E", action: "Melee strike" },
      { key: "X", action: "Pick up supplies" },
      { key: "R", action: "Reload" },
      { key: "F / Shift", action: "Toggle scope" },
      {
        key: "Touch Screen (Mobile)",
        action:
          "Use the left stick to move and fly, and the right stick to aim and fire",
      },
    ],
    screenshots: [
      {
        url: "/games/ss/pocket-war/gameplay.webp",
        title: "Canopy Rift",
        caption: "Take the high ground above the falls and fire from the air.",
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
