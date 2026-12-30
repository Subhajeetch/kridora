# Adding a Game to Kridora

Adding a game to Kridora requires creating self-contained modules for your game logic and client screen. The platform handles accounts, authentication, private room codes, per-game matchmaking, ready-up states, host migration, start validation, and reconnects automatically.

---

## Strict Development Boundaries

Follow these core architecture rules when adding or modifying any game:

> [!IMPORTANT]
> **1. Never touch platform UI or room pages**
>
> - **Do NOT modify** `apps/web/src/pages/GameLobbyPage.tsx` (`/<gameSlug>`). The front door is generic and auto-generated from your game definition.
> - **Do NOT modify** `apps/web/src/pages/RoomPage.tsx` (`/<gameSlug>/room`). The room roster, invite links, ready toggles, and start validation are managed uniformly for all games.
> - **Do NOT modify** global layout components like `AppShell.tsx`, `PlayerHud.tsx`, or global CSS for game-specific styling.
> - All visuals, game audio, board renders, HUDs, and pause menus **must live strictly inside your game's directory**: `apps/web/src/games/<slug>/`.

> [!IMPORTANT]
> **2. Configure shared rules before launch**
>
> Play and Create room share one game editor. The room header shows the saved rules to everyone. Only the private room owner can edit between matches. Start opens gameplay immediately, except when players need a timed personal choice.

### Registering settings

1. Add a strict Zod object with defaults to `gameSettingsSchemas` in `packages/shared/src/games/settings.ts`. Use bounded integers, explicit choices and booleans. Only include public, shared rules. A game with fixed rules uses the empty strict schema. Keep secrets, shuffled decks, scores and character picks out of settings.
2. Put the editor and short summary in `apps/web/src/games/<slug>/settings.tsx`. Use `defineSettings` and register it in `components/games/GameSettings.tsx`. Register `null` for fixed rules. Reuse the native checkboxes, steppers and choice buttons in `games/settings-controls.tsx`. Open the same editor in a dialog on desktop and a drawer on phones. Edits stay local until submission. The editor should never import the board, physics engine or audio assets.
3. Use `gameSettings("your-slug", settings)` in `createInitialState(players, matchedRoomCode, settings)` for both private and matched games. Start the first playable turn there. The second argument is an internal identifier for matched games. Never expose it as an invite or room code. Do not add game actions that change rules after launch.
4. Check permission, input validation, stale saves, reconnects, game switching, host migration, custom matchmaking and rematches in tests. Verify the server state actually uses the chosen rules. Check the compact layout, keyboard access and result navigation in each mode.

**Private rooms.** `room:create` accepts `gameSlug` and optional `settings`. `room:settings` requires the current `gameSlug`, `settingsVersion` and a complete settings object. The server validates ownership and lobby status, rejects stale saves and broadcasts the new snapshot. A change clears optional ready signals. Switching games loads defaults for the new game. Launch requires the minimum roster and connected seats. Set `allPlayersReady: false` for the standard experience. Start a private rematch with `room:start` to use the latest settings and recheck the roster.

**Matchmaking.** `matchmaking:join` accepts `gameSlug`, `settings`, `joinAny` (default true) and `allowMinimum` (default false). Changing an advanced rule clears Join any match. Exact searches agree on all settings. Flexible searches accept one compatible exact group or use defaults together. Full groups take priority. Only willing players can start early. See [realtime rules](REALTIME.md#game-settings-and-matchmaking).

### Timed personal choices

A game that needs a character, loadout or color can open a short selection screen in both modes. Give each player a valid default immediately. Choose a duration suited to the decision. Pocket War gives everyone 15 seconds. Persist an absolute server deadline in match state. Show the remaining time with `useCountdown` and the realtime clock offset. Allow players to change only their own choice before the deadline. Use `nextWake` and `onTick` to launch once with each current or default choice, even if nobody interacts. Never wait for confirmations, launch early, or reset the clock on reconnect. Handle departures below the minimum without awarding a win.

```mermaid
sequenceDiagram
    actor Player
    participant Editor as Game settings
    participant Hub as RealtimeHub
    participant Game
    Player->>Editor: Play or Create room
    alt Private room
        Editor->>Hub: room:create with settings
        Hub-->>Player: Room header with rules
        opt Owner saves changes
            Editor->>Hub: room:settings with version
            Hub-->>Player: Updated rules for everyone
        end
        Player->>Hub: room:start
    else Matchmaking
        Editor->>Hub: matchmaking:join with preferences
        Hub->>Hub: Reserve compatible seats
    end
    Hub->>Game: Initialize with saved rules
    opt Personal choices
        Game-->>Player: Defaults and countdown
        Player->>Hub: Optional selection
        Hub->>Game: Launch at deadline
    end
    Game-->>Player: Active play
```

> [!WARNING]
> **3. Do not create unnecessary backend APIs or global hooks**
>
> - Do not add custom REST routes or modify `RealtimeHub.ts` or `room-manager.ts` for game-specific actions.
> - Modular game events (`<gameSlug>:*`) are dispatched directly to your `ServerGameModule` when `room.status === "in_progress"`.
> - Authoritative game state must remain on the server (`apps/api/src/games/<slug>.ts`). Never trust the client for dice rolls, card draws, money, or scores.

> [!TIP]
> **4. Third-party packages and dependencies**
>
> - It is completely fine to install new packages if your game requires them (e.g., 3D canvas renderers, physics engines, specialized math helpers).
> - **Security Requirement**: Any added dependency **must be popular, actively maintained, and verified safe without backdoors or unvetted scripts**. Avoid single-maintainer, unverified packages.

> [!CAUTION]
> **5. Never add your game to `config.production.ts`**
>
> - **NEVER** add your game slug to `packages/shared/src/games/config.production.ts`.
> - You should **ONLY** add your slug to `packages/shared/src/games/config.development.ts` while creating, developing, and testing your game.
> - Always set `isBeta: true` in `GAME_DEFINITIONS` for new games. Even if a maintainer later promotes a game to `config.production.ts` for public testing, `isBeta: true` ensures a `BETA` badge is shown across the platform until the game is fully complete (`isBeta: false`).
> - If your game is thoroughly tested, polished, and ready for public release, **let the repository owner or ask an active maintainer** to review it and promote it to production. PRs that modify `config.production.ts` directly will not be accepted.

---

## Step-by-Step Implementation

### Step 1: Describe It — `packages/shared/src/games/registry.ts`

Add your game definition to `GAME_DEFINITIONS`. Every entry is validated against `GameDefinition` (`packages/shared/src/games/types.ts`) and automatically configures game cards on `/` and `/games`, the front entrance on `/<gameSlug>`, invite previews, game switching, and start requirements:

```ts
export const GAME_DEFINITIONS = {
  monopoly: {
    slug: "monopoly", // URL: yourdomain.com/monopoly
    name: "Monopoly",
    tagline: "Buy, trade and bankrupt your friends.",
    description:
      "Roll the dice, buy properties, build houses and drive rivals into bankruptcy.",
    accent: "#f43f5e",
    playTime: "60-120 min",
    minPlayers: 2,
    maxPlayers: 6,
    isBeta: true, // Always true for new games; shows a BETA tag across the UI
    requirements: {
      allPlayersReady: false, // Ready is an optional signal
      allPlayersConnected: true, // nobody may be offline when owner presses Start
    },
    genre: ["Economic Strategy", "Board Game", "Turn-Based"],
    difficulty: "Strategic",
    overview: [
      "Monopoly is the classic board game of property acquisition and financial trading.",
    ],
    howToPlay: [
      {
        step: 1,
        title: "Roll & Move",
        description: "Roll dice to travel around the board.",
      },
      {
        step: 2,
        title: "Acquire Deeds",
        description: "Buy unowned properties you land on.",
      },
    ],
    rulesSummary: ["Passing GO collects a recurring salary bonus."],
    controls: [
      { key: "Click / Tap", action: "Roll dice and select properties" },
    ],
    banner: "/games/banners/monopoly.webp",
    screenshots: [
      {
        url: "/games/ss/monopoly/gameplay.webp",
        title: "Main Board",
        caption: "Live dice rolls, property deeds, and player turns.",
      },
    ],
  },
} satisfies Record<string, GameDefinition>;
```

#### `GameDefinition` Schema Reference

| Field               | Type                                                         | Required | Description                                                                                                                                                                 |
| ------------------- | ------------------------------------------------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `slug`              | `string`                                                     | Yes      | URL segment (`/<slug>`). Alphanumeric characters and dashes only; must not collide with reserved app routes.                                                                |
| `name`              | `string`                                                     | Yes      | Display title shown across game cards, lobbies, room headers, and invite previews.                                                                                          |
| `tagline`           | `string`                                                     | Yes      | Short pitch for game cards.                                                                                                                                                 |
| `description`       | `string`                                                     | Yes      | Concise game summary used on game cards and as fallback copy on the lobby page.                                                                                             |
| `accent`            | `string`                                                     | Yes      | CSS color value used for themed borders and accents.                                                                                                                        |
| `playTime`          | `string`                                                     | Yes      | Estimated match duration label (e.g. `"15-30 min"`).                                                                                                                        |
| `minPlayers`        | `number`                                                     | Yes      | Minimum players required before the host can start a match.                                                                                                                 |
| `maxPlayers`        | `number`                                                     | Yes      | Maximum players allowed in a room.                                                                                                                                          |
| `isBeta`            | `boolean`                                                    | Yes      | Displays a `BETA` badge across the platform (even in production) when `true`. Set `false` only when completely finished.                                                    |
| `requirements`      | `{ allPlayersReady: boolean; allPlayersConnected: boolean }` | Yes      | Standard platform start-gate rules enforced on both client and server.                                                                                                      |
| `extraRequirements` | `(ctx: StartContext) => UnmetRequirement[]`                  | No       | Optional custom start-gate validation hook.                                                                                                                                 |
| `overview`          | `string[]`                                                   | No       | Detailed paragraphs displayed in the **About** section of the game lobby page.                                                                                              |
| `genre`             | `string[]`                                                   | No       | Genre/category tags for the game.                                                                                                                                           |
| `difficulty`        | `string`                                                     | No       | Complexity rating displayed in the About tab.                                                                                                                               |
| `howToPlay`         | `{ step: number; title: string; description: string }[]`     | No       | Numbered step-by-step instructions shown on the lobby page.                                                                                                                 |
| `rulesSummary`      | `string[]`                                                   | No       | Quick bullet list of core match rules.                                                                                                                                      |
| `controls`          | `{ key: string; action: string }[]`                          | No       | Input control hints rendered as keybinding rows.                                                                                                                            |
| `banner`            | `string`                                                     | No       | Wide image used on the game info page. Keep the subject near the center for narrower screens.                                                                               |
| `screenshots`       | `{ url: string; title: string; caption: string }[]`          | No       | Gallery preview images shown in the lobby screenshot showcase and fullscreen lightbox. Must live strictly inside `/games/ss/<slug>/<name>.webp` (validated at import time). |

#### Game Artwork & Media Assets

Store platform-facing game images inside `apps/web/public/games/` so Vite serves them cleanly at `/games/...`:

| Asset                                | File Path                                                            | Recommended Format & Size                                      | Framing Notes                                                                                                                                                                                                                                                                             |
| ------------------------------------ | -------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Banner** (`game.banner`)           | `apps/web/public/games/banners/<slug>.webp`                          | WebP, **`1920×640`** (`3:1`) or `1920×720`, keep under ~250 KB | Keep the focal artwork centered horizontally and slightly above the bottom edge. The top-left holds the floating `All games` button, and the bottom edge fades smoothly into `#fff6ee` with the square thumbnail overlapping on the left. Avoid baking text or UI labels into the banner. |
| **Thumbnail**                        | `apps/web/public/games/thumbs/<slug>.webp`                           | WebP, **`512×512`** (`1:1` square)                             | Used on game cards (`/` and `/games`), the room header, invite previews, and the overlapping logo on `/<slug>`.                                                                                                                                                                           |
| **Screenshots** (`game.screenshots`) | `apps/web/public/games/ss/<slug>/<name>.webp` (e.g. `gameplay.webp`) | WebP, **`1920×1080`** or `1280×720` (`16:9` landscape)         | **Strict per-game folder rule**: put **only** `<slug>`'s own screenshots inside `apps/web/public/games/ss/<slug>/`. Never place files directly in `apps/web/public/games/ss/`, never mix games, and never list thumbnails (`/games/thumbs/...`) in `screenshots`.                         |

```text
apps/web/public/games/
├── banners/
│   └── <slug>.webp
├── thumbs/
│   └── <slug>.webp
└── ss/
    ├── business/
    │   └── gameplay.webp
    ├── fatebyai/
    │   └── gameplay.webp
    ├── ludo/
    │   ├── gameplay.webp
    │   └── <variant>.webp
    └── pocket-war/
        └── gameplay.webp
```

> [!IMPORTANT]
> **Strict Screenshot Folder Rule (Enforced at Runtime/Import Time)**
>
> `packages/shared/src/games/registry.ts` validates every entry in `game.screenshots` on load:
>
> - Every URL must start with `/games/ss/<slug>/` (matching that game's exact slug).
> - Filenames must be flat `<name>.webp` files using only letters, numbers, dashes, or underscores (no nested folders or traversal).
> - Duplicate screenshot URLs within the same game are rejected.

> [!TIP]
> **Banner fallback**. Set `banner` to a valid public asset. If it is missing or fails to load, the page uses a softened gameplay screenshot and falls back to the game’s accent color. See `apps/web/src/lib/game-art.ts` for path helpers.

### Step 2: Turn It On (Development Only) — `packages/shared/src/games/config.development.ts`

Add your slug **only** to `developmentGames` in `packages/shared/src/games/config.development.ts` to test and build it locally:

```ts
export const developmentGames: readonly GameSlug[] = [
  "bowling",
  "fatebyai",
  "ludo",
  "business",
  "pocket-war",
  // "your-game-slug",
];
```

> [!CAUTION]
> **Do NOT touch `config.production.ts`!** Never add your game directly to `packages/shared/src/games/config.production.ts`. When your game is completely finished, bug-free, and polished enough for players, let the repository owner or ask an active maintainer to add it to production.

### Step 3: Define Socket Events — `packages/shared/src/socket-events.ts`

Define Zod schemas and add event payloads to `ClientToServerEvents` and `ServerToClientEvents`:

```ts
// 1. Zod payload schemas
export const monopolyRollSchema = z.object({});
export const monopolyBuySchema = z.object({ propertyId: z.string() });

// 2. Types
export type MonopolyRollPayload = z.input<typeof monopolyRollSchema>;
export type MonopolyBuyPayload = z.input<typeof monopolyBuySchema>;

// 3. ClientToServerEvents
export interface ClientToServerEvents {
  // ...
  "monopoly:roll": (payload: EmptyPayload, ack: AckFn<MonopolyState>) => void;
  "monopoly:buy": (
    payload: MonopolyBuyPayload,
    ack: AckFn<MonopolyState>,
  ) => void;
}

// 4. ServerToClientEvents
export interface ServerToClientEvents {
  // ...
  "monopoly:state": (state: MonopolyState) => void;
}
```

### Step 4: Implement Server Module — `apps/api/src/games/<slug>.ts`

Implement `ServerGameModule<TState>` and register it in `apps/api/src/games/registry.ts`:

```ts
import { gameSettings } from "@kridora/shared";
import type { ServerGameModule } from "./types";
import { ApiError } from "../lib/errors";

export const monopolyGameModule: ServerGameModule<MonopolyState> = {
  slug: "monopoly",
  eventPrefix: "monopoly",
  stateEvent: "monopoly:state",

  createInitialState(players, _matchedRoomCode, settings) {
    return {
      players: players.map((p) => ({
        userId: p.userId,
        name: p.name,
        balance: 1500,
      })),
      phase: "playing",
      settings: gameSettings("monopoly", settings),
      turnIndex: 0,
      winnerId: null as string | null,
      updatedAt: Date.now(),
    };
  },

  isMatchEnded(state) {
    return state.phase === "game_over" || state.winnerId !== null;
  },

  handleAction(ctx, action, rawPayload) {
    const { state, user } = ctx;

    switch (action) {
      case "get-state":
        return state;

      case "roll": {
        if (state.players[state.turnIndex]?.userId !== user.id) {
          throw new ApiError("FORBIDDEN", "Not your turn.");
        }
        // Authoritative server-side roll
        const die1 = Math.floor(Math.random() * 6) + 1;
        const die2 = Math.floor(Math.random() * 6) + 1;
        // Mutate state & broadcast
        state.updatedAt = Date.now();
        ctx.setState(state);
        ctx.broadcastState();
        return state;
      }

      default:
        throw new ApiError("VALIDATION_ERROR", `Unknown action: ${action}`);
    }
  },

  onPlayerLeft(state, userId) {
    // Handle player departure mid-match
    return true;
  },
};
```

Register it in `apps/api/src/games/registry.ts`:

```ts
export const SERVER_GAME_MODULES: Record<GameSlug, ServerGameModule<any>> = {
  monopoly: monopolyGameModule,
  // ...
};
```

### Step 5: Implement Client Component — `apps/web/src/games/<slug>/main.tsx`

Default-export a component that takes `GameComponentProps`:

```tsx
import type { GameComponentProps } from "../types";
import { useInGameRoom, useGameAudio } from "@/games/hooks";
import { request, socket } from "@/lib/socket";

export default function MonopolyGame({ room, userId }: GameComponentProps) {
  const { onBackToRoom, onLeaveRoom, roomCode, playerCount, maxPlayers } =
    useInGameRoom();
  const { isMuted, toggleMute } = useGameAudio();

  return (
    <div className="flex h-full w-full flex-col items-center justify-between overflow-hidden">
      {/* Custom Game HUD */}
      <header className="flex w-full items-center justify-between p-3 border-b border-border/40">
        <button onClick={onBackToRoom} className="text-xs font-bold">
          {room.matchmade ? "Leave match" : "Back to room"} ({playerCount}/
          {maxPlayers})
        </button>
        {!room.matchmade && <span>Room {roomCode}</span>}
        <button onClick={toggleMute} className="text-xs">
          {isMuted ? "Unmute" : "Mute"}
        </button>
      </header>

      {/* Game Arena */}
      <main className="flex-1 w-full">{/* Your game board goes here */}</main>
    </div>
  );
}
```

Register it in `apps/web/src/games/registry.ts`:

```ts
const gameLoaders: Record<GameSlug, GameLoader> = {
  monopoly: () => import("./monopoly/main"),
  // ...
};

export const gameComponents: Record<
  GameSlug,
  LazyExoticComponent<ComponentType<GameComponentProps>>
> = {
  monopoly: lazy(gameLoaders.monopoly),
  // ...
};
```

---

## Match & Game Status Lifecycle (`room.status` & `room.gameStatus`)

In **matched games**, publish the final player-specific state before calling `ctx.completeMatch`. The server closes the temporary room and schedules rewards immediately. The mounted game keeps its own results screen until dismissal. Disable chat, rematch and host controls once the room closes. The shared result dialog handles abandonment and fallback results. A departure below the minimum ends the match without rewards. Clean up departing players in `onPlayerLeft` and supply `getOutcome` when the remaining roster can decide a winner.

Spectators receive the game’s public view and cannot send game actions. Use `isSpectator` from `useInGameRoom()` to hide player controls. Game modules must handle a viewer who is absent from the player list and keep hidden information out of that view.

In **private rooms**, Kridora separates **room availability** (`room.status: "lobby" | "in_progress"`) from **match lifecycle** (`room.gameStatus: "idle" | "playing" | "ended"`) so finished matches never leave a stale _"Match in progress / Return to game"_ banner in the room:

| `room.gameStatus` | `room.status`   | Behavior                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `"idle"`          | `"lobby"`       | No active or recently ended match. Players can join, ready up, switch games, and start.                                                                                                                                                                                                                                                                                                     |
| `"playing"`       | `"in_progress"` | A match is actively running. Clicking **← Room** or closing and reopening the tab preserves access to the live game and shows the _"match is live / Return to game"_ banner.                                                                                                                                                                                                                |
| `"ended"`         | `"lobby"`       | A winner was decided and results are ready. Players **currently watching** the match stay on the Victory / Final Scores screen until they click **Back to room**. Meanwhile, the room itself is back in lobby mode: players who return or reopen the room see the clean lobby with **no** _"Return to game"_ banner and can immediately ready up, join, switch games, or start a new match. |

```mermaid
stateDiagram-v2
    [*] --> idle
    idle --> playing: room:start (creates D1 match)
    playing --> ended: ctx.completeMatch() / ctx.markMatchEnded() / isMatchEnded on player leave
    playing --> idle: room:end-game / solo timeout
    ended --> playing: room:start or ctx.restartMatch(nextState) (new D1 match)
    ended --> idle: room:end-game / room:change-game
```

### Server Lifecycle Helpers (`GameActionContext` / `RealtimeTickContext`)

Pure action games need no clock. For timed modules implement `nextWake(state, players, now)` with `onTick`. Return an absolute millisecond deadline, `null` to sleep, or `"continuous"` only during active simulation. Keep deadlines in persisted game state and recheck them on wake. See [realtime scheduling](REALTIME.md).

| Helper / Hook                                     | When to Use                                                                                                                                                                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ctx.completeMatch({ winnerUserId, placements })` | Normal match completion. Persists the terminal transition and a retryable award job together. D1 settlement follows asynchronously.                                                                                |
| `ctx.markMatchEnded()`                            | Ending a match **without** awarding D1 Rings/XP (for example, debug instant-win scenarios). Transitions `gameStatus` to `"ended"` and `room.status` to `"lobby"` while keeping the victory screen visible.         |
| `ctx.restartMatch(nextState)`                     | Optional in-game **Play Again** action directly from a game-over screen. Creates a **new** D1 `matches` row, resets `matchCompleted = false`, transitions `gameStatus` back to `"playing"`, and syncs all players. |
| `ctx.endMatch()`                                  | Force-aborts an active match (or clears an ended match) and returns all players immediately to the lobby (`gameStatus: "idle"`).                                                                                   |
| `module.isMatchEnded(state)`                      | Declarative check on `ServerGameModule` returning `true` when `state` represents a finished match. Acts as a safeguard when synchronous hooks like `onPlayerLeft` push a match into its terminal state.            |

### Victory / Results Screen Guidelines (Client)

- Use one results screen for both modes. Call `onBackToRoom()` and label the button `room.matchmade ? "Back to game" : "Back to room"`. The provider chooses the destination. During live matchmaking this same handler requests confirmation before forfeiting.
- For realtime arenas, keep the final frame mounted while fading the scene and master audio together. Stop sending inputs immediately. Clean up timers on unmount. Pocket War fades for 1.2 seconds before showing standings.
- Do **not** call `room:end-game` from a post-match Victory Screen: `room.gameStatus` is already `"ended"` and `room.status` is already `"lobby"`, so `onBackToRoom()` returns that player cleanly to the lobby without kicking other players off the standings screen.
- Reserve `room:end-game` strictly for aborting a **live** match (for example, from an offline-player wait dialog).
- On a fresh page load or reconnect after a match has already reached `gameStatus === "ended"`, `RoomPage.tsx` automatically lands players in the clean room lobby instead of reopening the finished game.
- **Endless party games** should return `false` from `isMatchEnded()` so `gameStatus` remains `"playing"` until the host explicitly ends the session.

---

## In-Game Room Hooks (`@/games/hooks`)

Games have 100% full viewport ownership without an external platform header forced over the screen.
To build your in-game navigation, player badges, audio controls, or pause menu, import hooks from `@/games/hooks`:

| Hook                 | Returns                                                        | Description                                                                                                                                            |
| -------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `useInGameRoom()`    | `InGameRoomContextValue`                                       | Full in-game context: `{ room, userId, game, roomCode, playerCount, maxPlayers, onBackToRoom, onLeaveRoom, isLeaving, secondsLeft, owner, successor }` |
| `useBackToRoom()`    | `() => void`                                                   | Switches the view mode from the active game back to the room roster/settings lobby                                                                     |
| `useRoomCode()`      | `string`                                                       | The 4-letter room join code (e.g. `"ABCD"`)                                                                                                            |
| `useRoomPlayers()`   | `{ playerCount, maxPlayers, players }`                         | Room player counts and the array of `RoomPlayer` objects                                                                                               |
| `useCurrentGame()`   | `GameDefinition`                                               | Selected game definition (`name`, `slug`, `accent`, `isBeta`, etc.)                                                                                    |
| `useLeaveRoom()`     | `{ onLeaveRoom, isLeaving }`                                   | Handler to leave the room and return to the game lobby                                                                                                 |
| `useHostCountdown()` | `{ secondsLeft, owner, successor }`                            | Host disconnect countdown: seconds left until host migration if owner goes offline                                                                     |
| `useGameAudio()`     | `{ audio, isMuted, toggleMute, setSfxVolume, setMusicVolume }` | Game audio controller: mute/unmute and volume adjustment                                                                                               |

---

## What the Platform Does For You

| Feature                                                                   | Handled By                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------- |
| Game info (`/<game>`) with Play and Create room                           | `GameLobbyPage.tsx` (generic)                     |
| Private room code, player list, ready-up, kick, owner transfer, Start     | `RoomPage.tsx` (generic)                          |
| Start button disabled until requirements are met, reasons listed          | `evaluateStartRequirements`                       |
| Owner offline 40s -> ownership transfers to earliest-joined online player | RealtimeHub (`processDeadline`)                   |
| Private game screen mounted once `room.status === "in_progress"`          | `RoomPage.tsx` -> `<InGameRoomProvider>`          |
| Automatic launch at `/<game>/play`                                        | `MatchedGamePage.tsx` and `Matchmaking`           |
| A `matches` row + `match_players` rows created on start (`room.matchId`)  | `@kridora/db`                                     |
| End-of-match lifecycle & economy rewards (Rings & XP)                     | `ctx.completeMatch({ winnerUserId, placements })` |
| Non-rewarded match completion (e.g., debug instant-win)                   | `ctx.markMatchEnded()`                            |
| In-game "Play Again" with fresh D1 match row & rewards                    | `ctx.restartMatch(nextState)`                     |

---

## Game Module CI/CD Quality Checklist

Before submitting a pull request for a new game or game logic updates, verify that all CI pipeline checks pass locally:

1. **Format Check**: `pnpm format:check` (or `pnpm format` to auto-format files with Prettier).
2. **Type Safety**: `pnpm check-types` (0 errors across the monorepo; game socket events must be strictly typed using Zod and TypeScript interfaces in `@kridora/shared`).
3. **Lint Compliance**: `pnpm lint` (React 19 hook rules are strictly enforced: no synchronous `setState` in effect bodies, no ref mutation during render, complete dependency arrays).
4. **Production Build**: `pnpm build` (both Vite web client and Wrangler Worker dry-run must compile cleanly).
5. **Dependency Audit**: `pnpm audit --prod --audit-level=high` (0 high or critical vulnerabilities; any new CLI or build dependencies must be placed in `devDependencies`).
6. **Branch Rules**: Pull requests require the aggregate **`CI passed`** check to succeed before merging. Once merged into `main`, Cloudflare automatically deploys the platform.
