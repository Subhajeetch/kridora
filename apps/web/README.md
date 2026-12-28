# Kridora web app

The React client uses Vite. Run `pnpm dev` from the repository root to start the client and API together. For setup and environment variables, see the [usage guide](../../docs/USAGE.md).

## Where to make changes

| Path                                                       | Contents                                                                     |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [src/pages/](src/pages/)                                   | Route screens, including the shared game lobby and room                      |
| [src/components/](src/components/)                         | Platform components grouped by feature and shared UI primitives in `ui/`     |
| [src/games/](src/games/)                                   | Game screens, boards, controls and game-specific code                        |
| [src/hooks/](src/hooks/), [src/providers/](src/providers/) | Reusable hooks and React context providers                                   |
| [src/lib/](src/lib/)                                       | API, WebSocket, media and other client utilities                             |
| [public/](public/)                                         | Files served directly from the site root, including avatars and game artwork |
| [../../tests/web/](../../tests/web/)                       | Browser client logic tested in Node                                          |
| [../../tests/games/](../../tests/games/)                   | Game rules and client/server behavior                                        |

The `@/` import alias resolves to [src/](src/). Follow the [game developer guide](../../docs/ADDING_A_GAME.md) for game boundaries and asset paths. Game-specific notes cover [Ludo audio](../../docs/games/ludo/audio.md) and [Pocket War](../../docs/games/pocket-war/README.md).

## Local checks

From the repository root, run `node --test "tests/web/*.test.mjs"` for client tests or `pnpm test` for the entire suite. Run `pnpm --filter web build` to type-check and build the web app into `apps/web/dist/`.
