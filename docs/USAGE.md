# Kridora Usage & Local Development Guide

This guide walks you through setting up, running, debugging, and deploying Kridora on your local machine and to production.

---

## Table of Contents

- [System Requirements](#system-requirements)
- [Local Development Setup](#local-development-setup)
  - [1. Clone the Repository](#1-clone-the-repository)
  - [2. Install Dependencies](#2-install-dependencies)
  - [3. Configure Environment Variables](#3-configure-environment-variables)
  - [4. Apply Local Database Migrations](#4-apply-local-database-migrations)
  - [5. Run Development Servers](#5-run-development-servers)
- [Monorepo Workspace Structure](#monorepo-workspace-structure)
- [Running Tests](#running-tests)
- [Real-Time Engine & Local Durable Objects](#real-time-engine--local-durable-objects)
- [Cloudflare R2 & Image Uploads](#cloudflare-r2--image-uploads)
- [Database Management with Drizzle & D1](#database-management-with-drizzle--d1)
- [Available Monorepo Scripts](#available-monorepo-scripts)
- [Running Individual Applications](#running-individual-applications)
- [Production Deployment](#production-deployment)
  - [1. Database Provisioning & Remote Migrations](#1-database-provisioning--remote-migrations)
  - [2. Provision R2 Bucket & Custom Domain](#2-provision-r2-bucket--custom-domain)
  - [3. Deploy the API Worker & Durable Objects](#3-deploy-the-api-worker--durable-objects)
  - [4. Deploy the Web Frontend](#4-deploy-the-web-frontend)
- [Troubleshooting & Common Questions](#troubleshooting--common-questions)

---

## System Requirements

Before you begin, ensure you have the following installed on your machine:

- **Node.js**: `v24.0.0` or later
- **pnpm**: `v11.0.0` or later
- **Git**: Modern version installed
- **Cloudflare Wrangler CLI**: Bundled inside workspace `devDependencies`, accessible via `pnpm` or `npx`

---

## Local Development Setup

### 1. Clone the Repository

Clone your fork or the main repository and navigate to the project root:

```bash
git clone https://github.com/Subhajeetch/kridora.git
cd kridora
```

### 2. Install Dependencies

Install all dependencies across all monorepo packages using `pnpm`:

```bash
pnpm install
```

### 3. Configure Environment Variables

Kridora requires configuration for both the root workspace and the Cloudflare Worker API.

1. **Root environment configuration**:

   ```bash
   cp .env.example .env
   ```

2. **API Worker local secrets (`apps/api/.dev.vars`)**:

   ```bash
   cp apps/api/.dev.vars.example apps/api/.dev.vars
   ```

3. **Generate a secure `BETTER_AUTH_SECRET`**:
   Generate a cryptographic 32-byte secret:

   ```bash
   openssl rand -base64 32
   ```

4. Open both `.env` and `apps/api/.dev.vars` in your editor and paste the generated string into `BETTER_AUTH_SECRET`:
   ```env
   BETTER_AUTH_SECRET=your_generated_32_byte_secret_here
   ```

> [!NOTE]
> Google OAuth sign-in is optional. For local testing, guest login and email/password authentication work out-of-the-box without configuring OAuth credentials. If you wish to enable Google OAuth, provide `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` and register `http://localhost:5173/api/auth/callback/google, http://localhost:2020/api/auth/callback/google` in Google Cloud Console.

> For [Fate by AI](games/fatebyai/README.md), add `GEMINI_API_KEY` and/or `GROQ_API_KEY` to `apps/api/.dev.vars`. Use free-tier projects and restart the API. With both keys empty, development rooms use a scoreless rehearsal.

### 4. Apply Local Database Migrations

Kridora uses Cloudflare D1 (SQLite) managed via Drizzle ORM. Apply pending migrations to your local Cloudflare D1 environment:

```bash
pnpm db:migrate
```

This runs `wrangler d1 migrations apply kridora --local` and creates the local SQLite schema under `.wrangler/state/`.

### 5. Run Development Servers

Start both the Web frontend and Cloudflare Worker API concurrently via Turborepo:

```bash
pnpm dev
```

Once running, access the services:

- **Frontend Web App**: [http://localhost:5173](http://localhost:5173)
- **API Worker & WebSockets**: [http://localhost:2020](http://localhost:2020)

> [!TIP]
> **Vite Proxy in Development**: The Vite development server automatically proxies all `/api` and `/ws` traffic to `http://localhost:2020`. You can test authentication, guest accounts, and multiplayer WebSockets directly from `http://localhost:5173` without encountering CORS or cookie isolation hurdles.

---

## Monorepo Workspace Structure

```text
kridora/
├── apps/
│   ├── api/                 # Cloudflare Worker API (Hono, Better Auth, Durable Objects)
│   └── web/                 # React 19 + Vite frontend (Tailwind CSS v4, Lucide, Framer Motion)
├── docs/                    # Architecture and developer documentation
│   ├── games/               # Game-specific guides and design references
│   ├── images/              # README images and design references
│   ├── ADDING_A_GAME.md     # Comprehensive guide for building new game modules
│   ├── CONTRIBUTING.md      # Contribution workflow and coding standards
│   └── USAGE.md             # Local setup and deployment instructions
├── packages/
│   ├── db/                  # Drizzle ORM schemas, D1 migrations, atomic Rings ledger
│   ├── shared/              # Shared TypeScript types, Zod schemas, game definitions
│   └── typescript-config/   # Centralized tsconfig configurations
├── tests/                   # Node test suites and shared test helpers
│   ├── api/                 # In-memory API logic
│   ├── games/               # Game rules, simulation and client/server behavior
│   ├── helpers/             # Vite loader and isolated Worker setup
│   ├── integration/         # Local Worker, WebSocket, D1 and R2 tests
│   └── web/                 # Browser client logic
├── tools/                   # Standalone developer utilities
├── package.json             # Root monorepo configuration and Turbo scripts
├── pnpm-workspace.yaml      # Monorepo workspace definitions
└── turbo.json               # Turborepo task pipeline configuration
```

Game notes cover [Ludo audio](games/ludo/audio.md) and [Pocket War](games/pocket-war/README.md). Keep documentation images in `docs/images/` and site assets in `apps/web/public/`. The root `temp/` directory is ignored for local scratch files.

---

## Running Tests

From the repository root, run `pnpm install` and then `pnpm test` with Node.js 24 or newer. The runner discovers `tests/**/*.test.mjs`. Each integration test file starts an isolated local Worker and applies D1 migrations automatically. It needs permission to listen on localhost. No running dev server, personal database or Cloudflare credentials are required.

To run a subset, pass file paths or a quoted glob to Node.

```bash
# In-memory suites
node --test "tests/{api,games,web}/*.test.mjs"

# Worker integration suites
node --test "tests/integration/*.test.mjs"

# One game
node --test tests/games/business.test.mjs
```

---

## Real-Time Engine & Local Durable Objects

See the [realtime architecture decision, calculator and rollback procedure](REALTIME.md) before changing hub storage or scheduling.

Kridora's multiplayer features rely on Cloudflare Durable Objects using the **WebSocket Hibernation API**:

1. **Authentication & Ticket Generation**: When a client requests a WebSocket upgrade, it first sends a `POST /api/ws-ticket` request carrying its session cookie.
2. **HMAC Signing**: The API generates an HMAC-SHA256 signed ticket with a 30-second TTL and a single-use cryptographic nonce.
3. **Upgrading** — The client connects to `/ws?ticket=<token>`. The Worker verifies the signature and current session. `RealtimeHub` durably consumes the nonce in the upgrade request. The hub sends any restored room and game state before its `ready` frame. The client uses `ready.hasRoom` to clear stale room membership.
4. **Reconnecting** — The client checks the connection on focus, page restore, returning to a visible tab and network recovery. An open socket gets a heartbeat with a two-second response deadline on resume. The client replaces an unresponsive socket with a fresh authenticated connection. Failed attempts back off with jitter and respect rate limits. Interrupted game actions are never replayed automatically.
5. **Local testing** — Run `node --test tests/web/realtime.test.mjs` for the browser socket lifecycle tests. With Wrangler and Vite running, open a room in two browser windows and switch one offline and back online. The profile ring should spin while reconnecting, turn green briefly when ready and disappear without losing the room.

### Play and private rooms

**Play** opens a dialog on desktop or a bottom drawer on phones. **Join any match** is checked by default. Open **Advanced** to choose exact rules. Changing a value unchecks Join any match. Check it again to accept other rules. **Join with minimum players** is off by default. When enabled, a smaller group can start if every selected player opted in. Press **Start** to search.

The hub fills compatible seats in arrival order. A full group starts automatically. Flexible players can fill an exact group. A group of flexible players uses game defaults. The search panel shows a compatible group count and lets you change the minimum-player preference. Searches end after four minutes, cancellation, sign-out or loss of the last socket.

**Create room** opens the same game controls before creating a private code and invite link. Everyone in the room can see the saved rules by the code. Only the owner can edit them between games. Starting requires the minimum number of players and all seated players online. Ready is optional. Rules persist for rematches and reset when changing games. Use Home or Join to enter a friend’s code. Cancel an active search first.

Both modes launch directly. In Pocket War everyone gets 15 seconds to choose a character. The current selection applies automatically when time runs out.

Matched games open at `/<slug>/play`. Reloading restores a live seat. Leaving voluntarily gives it up. Falling below the minimum abandons the match without rewards. Normal completion uses the usual XP and Rings rules. The same game standings stay visible until **Back to game** returns a matched player to the game page or **Back to room** returns a private player to the room.

Each private room supports the game's player limit plus 30 spectators. The grid shows one seat per player the game supports. Select an empty seat to invite someone. When every seat is taken, new members join as spectators below the grid. Switching to a smaller game keeps the host and the earliest seated players. A switch that would exceed the spectator limit is rejected without changing the room. Use the menu on a member’s card between matches to move them or swap a spectator with a seated player. Spectators share the room lobby and can use **Back to room** while watching. Spectators do not ready up, take turns, affect disconnect timers for players or earn match rewards.

Under **Profile → Game activity**, choose Off, Friends (default) or Public. **Let friends spectate** is on by default. Only friends who can see the activity can start watching from a profile. Appearing offline hides activity. Watching from a profile grants access to the current match only and never shares the private room code or room chat. Changing these preferences does not affect existing room members. Preferences use the existing profile settings JSON, so no database migration is needed.

To test locally, use separate browser profiles for different players. Tabs in the same session share a seat. Run `node --test tests/api/matchmaking.test.mjs tests/integration/matchmaking.test.mjs` for queue and WebSocket integration tests.

---

## Cloudflare R2 & Image Uploads

Kridora uses **Cloudflare R2** (bound as `ASSETS_BUCKET`) to store optimized player profile avatars, profile banners, and general uploaded images.

### 1. Local Development vs. Production Domains

- **Local Development**: Wrangler automatically emulates R2 locally under `.wrangler/state/`. If `ASSETS_PUBLIC_URL` is set to `http://localhost:2020/assets` (or left unset while `BETTER_AUTH_URL=http://localhost:2020`), uploaded images resolve to `http://localhost:2020/assets/<key>` and are served directly by `GET /assets/*` on the API server with `ETag` and `Cache-Control: immutable` headers.
- **Production**: Connect a custom domain (for example `assets.kridora.org`) to your R2 bucket in the Cloudflare Dashboard, then set `ASSETS_PUBLIC_URL=https://assets.kridora.org` on the `kridora-api` Worker. Uploaded images will immediately resolve to `https://assets.kridora.org/<key>` and be served directly from R2's CDN edge without hitting the Worker.

### 2. R2 Configuration (`apps/api/wrangler.jsonc`)

Create your R2 buckets in the Cloudflare Dashboard (or via Wrangler CLI) and ensure `apps/api/wrangler.jsonc` matches your bucket names:

```jsonc
"r2_buckets": [
  {
    "binding": "ASSETS_BUCKET",
    "bucket_name": "kridora-assets",
    "preview_bucket_name": "kridora-assets-preview"
  }
]
```

### 3. API Endpoints & Server Utilities

- `POST /api/uploads/image` (`apps/api/src/routes/api/uploads.ts`):
  - Accepts `multipart/form-data` with `file` and `kind` (`"avatar" | "banner" | "general"`).
  - Only registered accounts can upload images. Guest uploads of any kind return HTTP 403 before the Worker parses the request body or writes to R2.
  - Validates magic bytes (`WebP`, `JPEG`, `PNG`, `AVIF`), file size limits, and pixel dimensions (`apps/api/src/lib/r2.ts`).
  - For `avatar` and `banner`, atomically updates `user.image` or `player_profiles.banner_image`, rolls back the new R2 object if the DB write fails, and deletes the previous R2 object once saved (external OAuth URLs like Google photos are left untouched in R2).
- `DELETE /api/uploads/image`:
  - Accepts `{ kind: "avatar" | "banner" }` or `{ key }` / `{ url }`, verifies ownership (`avatars/<userId>/`, `banners/<userId>/`, `uploads/<userId>/`), clears any matching profile column, and removes the object from R2.
- `GET /assets/*` (`apps/api/src/routes/api/assets.ts`):
  - Serves R2 objects by key for local development and fallback delivery.
- `PATCH /api/me/profile` accepts a gallery `avatarUrl`, a six-digit hex `bannerColor`, and `removeBannerImage`. Set the avatar or color to `null` to reset it. Guests use this endpoint for profile customization. Better Auth rejects direct guest `image` updates. Older guest uploads stay hidden while the account is anonymous.

#### Guest permissions

- Guests can play games, share a room link, join by code and earn XP. Match rewards use the stored account type. Guests receive no new Rings, even for games with custom placement rewards. Creating a new account keeps their XP and game history. Registered users still need a verified email to earn more XP.
- Guests can send and receive room messages and read the current room’s history in the lobby and during play, including in matched games. The same message limits and link filter apply to everyone. Watching a friend from their profile does not grant access to room chat.
- Friends, private chat, typing, reactions, status updates and direct invites require a registered account. The Chats tab stays visible and offers sign-up and login. Existing guest conversations and friendships are hidden while the account is anonymous.
- Protected API routes return HTTP 401 (`UNAUTHENTICATED`) without a session and HTTP 403 (`ACCOUNT_REQUIRED`) for guests. A direct request to add, message or invite a guest returns HTTP 403 (`GUEST_TARGET`). WebSocket acknowledgements use the same error codes.

Run `node --test tests/integration/guest-profile.test.mjs` to check guest permissions and rewards with an isolated local Worker, D1 database and R2 bucket.

### 4. Frontend Image Hooks (`apps/web/src/hooks/`)

- **`useOptimizeImage()`**: Resizes, center-crops (`cover` for avatars/banners, `contain` for general images), and compresses images in the browser to WebP (with JPEG fallback) via `optimizeImageFile` (`apps/web/src/lib/image-optimize.ts`).
- **`useUploadImage()`**: Optimizes (by default) and uploads a `File` to `/api/uploads/image` with `AbortController` cancellation and automatic profile/session cache invalidation.
- **`useDeleteImage()`**: Deletes an R2 image by `kind`, `key`, or `url` and refreshes session/profile state.
- **`useProfileMedia()`**: High-level hook for profile avatars and banners:

```tsx
import { useProfileMedia } from "@/hooks/useProfileMedia";

const {
  uploadAvatar,
  removeAvatar,
  uploadBanner,
  removeBanner,
  avatarBusy,
  bannerBusy,
  error,
} = useProfileMedia();

// Automatically optimizes -> uploads to R2 -> updates profile -> deletes previous R2 image
await uploadAvatar(file);
await uploadBanner(bannerFile);
```

---

## Database Management with Drizzle & D1

Database schemas live in `packages/db/src/schema/`.

### Generating New Migrations

After modifying table definitions or relationships in `packages/db/src/schema/`:

```bash
pnpm db:generate
```

This updates SQL migration files inside `packages/db/drizzle/`.

### Applying Migrations Locally

```bash
pnpm db:migrate
```

### Visualizing Database Records (Drizzle Studio)

To inspect local database rows, user accounts, and balance ledgers:

```bash
pnpm db:studio
```

---

## Available Monorepo Scripts

| Command                                | Description                                                                   |
| :------------------------------------- | :---------------------------------------------------------------------------- |
| `pnpm dev`                             | Starts the Vite web client and Wrangler API worker concurrently in watch mode |
| `pnpm build`                           | Builds production bundles for the web app and runs dry-run API build          |
| `pnpm test`                            | Runs the Node test suites, including isolated Worker integration tests        |
| `pnpm check-types`                     | Runs TypeScript type-checks across all apps and packages in the workspace     |
| `pnpm lint`                            | Runs ESLint across all workspace packages                                     |
| `pnpm format`                          | Formats all code and markdown files with Prettier                             |
| `pnpm format:check`                    | Checks formatting of all code and markdown files without modifying them       |
| `pnpm audit --prod --audit-level=high` | Audits production dependencies for high and critical vulnerabilities          |
| `pnpm db:generate`                     | Generates new SQL migration files from Drizzle schema alterations             |
| `pnpm db:migrate`                      | Applies pending migrations to the local Cloudflare D1 database                |
| `pnpm db:migrate:remote`               | Applies pending migrations to the production Cloudflare D1 database           |
| `pnpm db:studio`                       | Launches Drizzle Studio browser visualizer for D1 schema/data                 |

---

## Running Individual Applications

If you only want to run or test a single service:

### Web Frontend Only

```bash
pnpm --filter web dev
```

### API Worker Only

```bash
pnpm --filter @kridora/api dev
```

### Database Package Only

```bash
pnpm --filter @kridora/db check-types
```

---

## Production Deployment

### 1. Database Provisioning & Remote Migrations

1. Ensure your Cloudflare account is authenticated:

   ```bash
   npx wrangler login
   ```

2. Create a Cloudflare D1 database:

   ```bash
   npx wrangler d1 create kridora
   ```

3. Update the `database_id` in `apps/api/wrangler.jsonc` with the ID returned by the creation command.

4. Apply migrations to the production D1 database:
   ```bash
   pnpm db:migrate:remote
   ```

### 2. Provision R2 Bucket & Custom Domain

1. Create your production (and optional preview) R2 buckets in the Cloudflare Dashboard or via Wrangler:

   ```bash
   npx wrangler r2 bucket create kridora-assets
   npx wrangler r2 bucket create kridora-assets-preview
   ```

2. Update `bucket_name` and `preview_bucket_name` inside `apps/api/wrangler.jsonc` if you used different names.
3. In the Cloudflare Dashboard under **R2 -> kridora-assets -> Settings -> Custom Domains**, connect your asset domain (e.g., `assets.kridora.org`).
4. Set `ASSETS_PUBLIC_URL` on the `kridora-api` Worker (via Cloudflare Dashboard **Settings -> Variables and Secrets** or `wrangler.jsonc` `"vars"`):

   ```env
   ASSETS_PUBLIC_URL=https://assets.kridora.org
   ```

### 3. Deploy the API Worker & Durable Objects

1. Set your production `BETTER_AUTH_SECRET`:

   ```bash
   npx wrangler secret put BETTER_AUTH_SECRET --name kridora-api
   ```

2. If using Google OAuth, set client credentials:

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID --name kridora-api
   npx wrangler secret put GOOGLE_CLIENT_SECRET --name kridora-api
   ```

3. Deploy the worker and Durable Object bindings:
   ```bash
   pnpm --filter @kridora/api deploy
   ```

### 4. Deploy the Web Frontend

The React frontend compiles to static assets in `apps/web/dist`:

```bash
pnpm --filter web build
```

You can deploy `apps/web/dist` directly to **Cloudflare Pages**, **Vercel**, or **Netlify**:

- **Build command**: `pnpm --filter web build`
- **Output directory**: `apps/web/dist`
- **Environment variables**:
  - `VITE_API_URL`: Your deployed API Worker domain (e.g., `https://api.kridora.org`)

---

## Troubleshooting & Common Questions

### `BETTER_AUTH_SECRET` is missing or invalid

- Make sure `BETTER_AUTH_SECRET` is set in both `.env` and `apps/api/.dev.vars`.
- The secret must be at least 32 characters long. Generate one with `openssl rand -base64 32`.

### Port 2020 or 5173 is already in use

- Stop existing background Node processes or configure custom ports in `.env` and `apps/api/package.json`.

### Local D1 database state corruption

If your local dev state becomes corrupt or desynchronized:

1. Stop any running dev servers.
2. Remove `.wrangler/` state directories:
   ```bash
   rm -rf apps/api/.wrangler
   ```
3. Re-apply migrations:
   ```bash
   pnpm db:migrate
   ```

### Rings Economy Invariants

Remember that all ring adjustments must pass through `@kridora/db` transaction functions (`grantRings`, `spendRings`, `applyRingTransaction`) with unique idempotency keys. Direct database `UPDATE` queries on `rings_balance` bypass ledger validation and will cause balance discrepancies.
