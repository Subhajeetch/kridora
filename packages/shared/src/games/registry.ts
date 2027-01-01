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
  tank: {
    slug: "tank",
    name: "Tank",
    tagline: "Line up a shot. Everyone fires at once.",
    description:
      "Pick your tank, read the terrain and lock in a secret move. Leap over a missile, return it with a shield or smash through the bridge beneath your rivals.",
    accent: "#db5527",
    playTime: "5–25 min",
    minPlayers: 2,
    maxPlayers: 6,
    isBeta: true,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: ["Artillery", "Strategy", "Turn-based"],
    difficulty: "Strategic",
    banner: "/games/banners/tank.webp",
    overview: [
      "Two to six pilots fight for the last tank standing. Set one to ten rounds and choose a battlefield in Create room or Play → Advanced. The default is three rounds on Ember Ridge.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Choose a tank",
        description:
          "Swipe to compare tanks. Heavy armor trades jump range for health. Battle starts when everyone confirms or after 30 seconds.",
      },
      {
        step: 2,
        title: "Plan in secret",
        description:
          "Choose an ability and drag anywhere to steer your shot. Lift and drag again to refine it. Drag farther for more power, or pull back for a shorter shot. Lock in within 30 seconds or sit out this turn.",
      },
      {
        step: 3,
        title: "Use the terrain",
        description:
          "Break the ground under a rival to drop them into lava or freezing water. Collect repairs, attack or shield boosts. Carry poison or frost into a collision to affect a rival. Violet edges connect on Polar Drift.",
      },
      {
        step: 4,
        title: "Survive the strike",
        description:
          "Watch for a warning one turn before an air strike. Mines stay until touched. Each bouncing bomb explodes when it comes to rest. Outlast your rivals for the most points.",
      },
    ],
    rulesSummary: [
      "Jump and Missile have no cooldown. Specials recharge after two or three turns.",
      "Earn a point per rival outlasted and two extra for surviving alone. Highest total wins. Equal scores tie.",
    ],
    controls: [
      { key: "1–4", action: "Select ability" },
      {
        key: "Drag",
        action:
          "Steer your shot and adjust power. The mouse wheel fine-tunes power.",
      },
      {
        key: "Arrows",
        action:
          "Left/right to aim, up/down for power. Hold Shift for precision.",
      },
      { key: "Enter", action: "Lock move" },
    ],
    screenshots: [
      {
        url: "/games/ss/tank/hangar.webp",
        title: "Choose your tank",
        caption: "Compare armor, range and special moves before deployment.",
      },
      {
        url: "/games/ss/tank/ridge.webp",
        title: "Ember Ridge",
        caption: "Arc a missile across the mountain pass.",
      },
      {
        url: "/games/ss/tank/drift.webp",
        title: "Polar Drift",
        caption: "Jump through a violet edge to flank the other side.",
      },
    ],
  },
  cluemoji: {
    slug: "cluemoji",
    name: "Cluemoji",
    tagline: "A few emojis. One word. Who sees it first?",
    description:
      "Turn emoji clues into everyday words in a race against your friends. Every second counts, and the first solve earns a bonus.",
    accent: "#2384df",
    playTime: "5–21 min",
    minPlayers: 2,
    maxPlayers: 10,
    isBeta: true,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: ["Word game", "Puzzle", "Party"],
    difficulty: "Easy",
    banner: "/games/banners/cluemoji.webp",
    overview: [
      "What do a red square and a globe have in common? Think red planet and you’ve got Mars. Sometimes you’ll join the pictures into a word. Other times they’ll describe a place, a person or a thing.",
      "Everyone gets the same clue at once. Choose 15–50 rounds and 25–90 seconds per word in Create room or under Play → Advanced. The defaults are 25 rounds and 45 seconds. A round wraps up early when everyone online has solved it.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Read the pictures",
        description:
          "Look at the category and the emojis together. Count the lines to see how many letters you need.",
      },
      {
        step: 2,
        title: "Try a word",
        description:
          "Type on the lines and press Enter or tap Guess. Misses stay private. Try again as often as the clock allows.",
      },
      {
        step: 3,
        title: "Beat the clock",
        description:
          "Earn 100 points plus up to 200 for time left. The first solver earns 50 extra. Check the answer and your points after each round.",
      },
      {
        step: 4,
        title: "Top the table",
        description:
          "Points add up across rounds. The highest total wins and equal totals share a place.",
      },
    ],
    rulesSummary: [
      "Each answer is one English word. Capital letters make no difference. No answer repeats in a match.",
      "You can score once per round. Earlier solves always earn more.",
      "Green chat notices show who solved the clue. Keep answers out of room chat.",
      "Guests can guess and send room messages.",
      "The clock keeps running when players disconnect. Leaving forfeits your place.",
    ],
    controls: [
      { key: "Click / Tap", action: "Select the answer lines or the chat box" },
      { key: "Enter", action: "Submit your guess or send a chat message" },
      { key: "Players", action: "Open the scoreboard on a small screen" },
    ],
    screenshots: [
      {
        url: "/games/ss/cluemoji/gameplay.webp",
        title: "Make the connection",
        caption:
          "Use the pictures, category and letter count to solve the word.",
      },
      {
        url: "/games/ss/cluemoji/solve.webp",
        title: "First to solve",
        caption:
          "See your points on the board and watch for green solve notices in chat.",
      },
      {
        url: "/games/ss/cluemoji/recap.webp",
        title: "The big reveal",
        caption: "Compare scores before the next clue appears.",
      },
      {
        url: "/games/ss/cluemoji/settings.webp",
        title: "Set the pace",
        caption:
          "Pick the number of rounds and the time per word before starting.",
      },
    ],
  },
  "draw-n-guess": {
    slug: "draw-n-guess",
    name: "Draw N' Guess",
    tagline: "A doodle or a sentence. Can they guess your word?",
    description:
      "Sketch a secret word or describe it in a sentence. Race your friends to solve each clue before the clock runs out.",
    accent: "#7352de",
    playTime: "10–45 min",
    minPlayers: 2,
    maxPlayers: 10,
    isBeta: false,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: ["Drawing", "Word game", "Party", "Guessing"],
    difficulty: "Easy",
    banner: "/games/banners/draw-n-guess.webp",
    overview: [
      "A few circles and a wobbly line might be all it takes. Each round, everyone gets a turn to give clues. Pick a word in private, then draw it live or tell the group what it does, where it lives or how it feels.",
      "The default game has three rounds, three choices and two minutes per turn, with hints at 40 and 80 seconds. Use Create room or Play → Advanced to change the pace, clue style and word choices.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Pick a secret",
        description:
          "You have 20 seconds to pick a word. If time runs out, the first suggestion is selected.",
      },
      {
        step: 2,
        title: "Give a clue",
        description:
          "Switch between Draw and Write while the clock runs. Try the fill bucket, draw a shape or write up to three clues. Everyone sees your words as you type.",
      },
      {
        step: 3,
        title: "Guess in the chat",
        description:
          "Everyone sees your guesses. Only you see “very close” hints. After you solve, green messages go only to the drawer and other solvers.",
      },
      {
        step: 4,
        title: "Collect points",
        description:
          "A quick solve earns up to 300 points. The clue giver earns 100 points for each solver. Highest total wins.",
      },
    ],
    rulesSummary: [
      "Everyone gives one clue per round. A turn ends when everyone solves it or time runs out.",
      "A word offered once stays out of the deck for the rest of the match.",
      "Up to three letters appear as time passes. Short words always keep at least one letter hidden.",
      "Spaces and capitalization do not affect guesses. Never spell out the answer on the canvas.",
      "If the clue giver goes offline, the clock pauses for up to 30 seconds. Missed turns are skipped until they reconnect.",
      "Chat while the next player picks a word. You can rate each drawing once. Votes are final and don’t affect scores.",
    ],
    controls: [
      { key: "Drag / Touch", action: "Draw a line or stretch a shape" },
      { key: "Tap", action: "Pick or mix a color, or fill an area" },
      { key: "Ctrl / ⌘ + Z", action: "Undo the last mark. Add Shift to redo." },
      { key: "Enter", action: "Send a guess or a written clue" },
    ],
    screenshots: [
      {
        url: "/games/ss/draw-n-guess/gameplay.webp",
        title: "Your turn to draw",
        caption: "Build a picture with brushes, shapes and a splash of color.",
      },
      {
        url: "/games/ss/draw-n-guess/guess.webp",
        title: "Beat the clock",
        caption:
          "Watch the sketch come together and send a guess in the game chat.",
      },
      {
        url: "/games/ss/draw-n-guess/write.webp",
        title: "Say it another way",
        caption:
          "Follow each sentence live and guess before the writer finishes.",
      },
      {
        url: "/games/ss/draw-n-guess/recap.webp",
        title: "See who solved it",
        caption: "Check the points earned on this word before the next turn.",
      },
      {
        url: "/games/ss/draw-n-guess/chat.webp",
        title: "Between turns",
        caption:
          "Scroll back through guesses and solver chat while the next player picks a word.",
      },
      {
        url: "/games/ss/draw-n-guess/settings.webp",
        title: "Match settings",
        caption:
          "Set the pace, choose a clue style and allow custom words before starting.",
      },
    ],
  },
  bowling: {
    slug: "bowling",
    name: "Bowling",
    banner: "/games/banners/bowling.webp",
    tagline: "Line it up. Let it roll.",
    description:
      "Play ten frames on a shared 3D lane. Line up each shot, put a little spin on the ball and aim for a perfect game.",
    accent: "#f4ae50",
    playTime: "10-20 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: true,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: ["Sports", "3D", "Turn-Based", "Multiplayer"],
    difficulty: "Easy to learn",
    overview: [
      "Take turns on the same lane at Comet Lanes. Each player has ten frames to put up the highest score. A strike or spare gives you a chance to add bonus points on your next rolls.",
      "Slide the ball across the lane to line up your shot. You can roll straight or add a hook to reach the pins at an angle. Watch the power meter and release just as the needle reaches the gold band.",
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
    screenshots: [
      {
        url: "/games/ss/bowling/gameplay.webp",
        title: "Your turn at Comet Lanes",
        caption: "Line up your shot, choose a hook and time your swing.",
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
    requirements: { allPlayersReady: false, allPlayersConnected: true },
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
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: [
      "Classic Board Game",
      "Turn-Based",
      "Dice Rolling",
      "Multiplayer Battle",
    ],
    difficulty: "Casual & Fast-Paced",
    overview: [
      "Race your four tokens around the board and be the first to bring them all home. Roll a 1 or 6 to bring a token out of your yard. From there, decide whether to bring another token out or move one closer to home.",
      "Starred squares keep your tokens safe. On any other shared square, an opponent can land on your token and send it back to the yard.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Bring a token into play",
        description:
          "Roll a 1 or 6 to move a token from your yard onto the starting square.",
      },
      {
        step: 2,
        title: "Circle the board",
        description:
          "Move clockwise by the number you roll. If several tokens can move, choose one.",
      },
      {
        step: 3,
        title: "Capture a rival’s token",
        description:
          "Land on an opponent’s token to send it back to their yard. Tokens on starred squares are safe.",
      },
      {
        step: 4,
        title: "Bring all four tokens home",
        description:
          "Roll the exact number you need to reach the center. The first player to get all four tokens home wins.",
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
      "Buy cities, collect rent and trade properties at auction. Be the first to reach the net worth goal.",
    accent: "#10b981",
    playTime: "15-25 min",
    minPlayers: 2,
    maxPlayers: 4,
    isBeta: false,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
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
          "Choose starting cash and a net worth goal under Play → Advanced or Create room.",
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
    banner: "/assets/pocket-war/maps/emerald-falls/canopy-rift.webp",
    tagline: "Fly, shoot, survive. Pure 2D arena combat.",
    description:
      "Use your jetpack to reach higher ground, grab a weapon and dodge incoming rockets. The last player standing wins.",
    accent: "#f97316",
    playTime: "5-10 min",
    minPlayers: 2,
    maxPlayers: 8,
    isBeta: true,
    requirements: { allPlayersReady: false, allPlayersConnected: true },
    genre: [
      "2D Shooter",
      "Multiplayer Action",
      "Arcade Arena",
      "Real-Time Combat",
    ],
    difficulty: "Fast-Paced & Tactical",
    overview: [
      "Fight for the last life in Canopy Rift, a jungle arena for two to eight players.",
      "Use your jetpack to cross the falls and reach weapons on the upper ledges. Switch to a sidearm when your magazine runs dry.",
      "Set your rules in Create room or Play → Advanced. A longer respawn shield gives you time to escape, while unlimited fuel keeps the fight in the air.",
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
      "Respawn delay, shield duration and starting grenades are set before the match.",
      "Health regeneration and unlimited jetpack fuel are optional.",
      "You have 15 seconds to choose your character. The match starts automatically with your current pick.",
    ],
    controls: [
      { key: "W / Space / Up", action: "Engage Jetpack Boost" },
      { key: "A / D / Left / Right", action: "Move Left / Right" },
      { key: "S / Down", action: "Drop through a bridge" },
      { key: "Tab", action: "Hold for standings" },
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
          "Use the left stick to move or boost upward. Aim with the right stick and push past halfway to fire.",
      },
    ],
    screenshots: [
      {
        url: "/games/ss/pocket-war/gameplay.webp",
        title: "Canopy Rift",
        caption:
          "Check the weapon preview before picking up a shotgun on the ledge.",
      },
      {
        url: "/games/ss/pocket-war/touch.webp",
        title: "Twin-stick controls",
        caption:
          "Boost with your left thumb and aim with your right. Push farther to fire.",
      },
      {
        url: "/games/ss/pocket-war/loadout.webp",
        title: "Choose your fighter",
        caption:
          "Compare weapons, health and jetpack time during character selection.",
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
