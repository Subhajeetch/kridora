# Pocket War

Choose **Create room** or open **Play → Advanced** to set the rules for two to eight players. Everyone sees the saved rules beside the private room code. Only the owner can edit them between matches. Play Again uses the latest saved rules.

Both modes give players 15 seconds to pick a character. Switch with the arrows or keep the initial pick. The server starts with everyone’s current character at the deadline. Reloading keeps the pick and remaining time. There is no confirmation or force-start button.

After the last elimination, the arena and all sound fade together for 1.2 seconds. The same standings screen offers **Back to room** for private rooms or **Back to game** for matchmaking.

| Setting            | Options               | Default     |
| ------------------ | --------------------- | ----------- |
| Lives per player   | 5–30 whole hearts     | 5           |
| Respawn delay      | 1, 3 or 5 seconds     | 3 seconds   |
| Spawn shield       | Off, 2.2 or 4 seconds | 2.2 seconds |
| Grenades per spawn | 0–3                   | 3           |
| Health recovery    | Off or on             | On          |
| Jetpack fuel       | Normal or infinite    | Normal      |

Starting grenades apply on every spawn. Ground pickups can still replenish grenades up to three. Attacking cancels spawn protection. The health bar shows damage in the current life. The heart count includes that life.

## Arena controls

On desktop, health, lives and fuel are at the bottom left. The two weapon slots and active magazine are at the bottom right. Use 1 or 2 to equip a slot, Q to switch, R to reload and Tab to see standings.

On a landscape phone, push the left stick up to boost or down to drop through a bridge. Move the right stick a little to aim and push farther to fire. Tap the weapon to switch or use another finger to throw a grenade while aiming. Releasing a stick leaves the other one active.

## Network model

- The Worker processes ordered MessagePack input packets in `apps/api/src/games/pocket-war.ts`. It owns movement, collision, weapon timing, inventories, hits, explosion damage, respawns and scoring. Clients send controls and an input sequence. The Worker derives the launch point from its own player position and the aim on that input.
- At each 50 ms tick, the Worker advances the shared Planck simulation in 1/60 second steps. An action fires after its input's movement steps. A zero-step action can follow a movement packet. The input queue caps buffered movement at 12 steps. During a gap, movement can continue for up to six steps and attacks never repeat from stale input.
- A snapshot acknowledges the last completed sequence for each player. An optional partial acknowledgement reports steps consumed within the next packet. The web client replays only outstanding steps. For hitscan shots the Worker limits position history lookup to four ticks.
- `NetClient.ts` predicts the local soldier and buffers remote snapshots by server time. The remote player delay adapts between 75 and 150 ms. `ProjectilePrediction.ts` previews grenades and rockets in a separate world. It matches a projectile by shooter, sequence and kind, then smooths corrections or retires the preview on rejection or impact. Only server events trigger damage and explosions.

## Arena and assets

Canopy Rift retains the `emerald_falls` map key. Edit the platforms, spawn points, pickup pads and cover in `packages/shared/src/games/pocket-war/constants.ts`. Both Planck and the terrain painter use `platformOutline`. Log bridges support upward traversal and dropping through. Scenery and vines have no collision.

The web renderer caches static shelves and parallax layers and animates waterfalls, characters and effects separately. Weapon and equipment artwork lives in `apps/web/public/assets/pocket-war/icons`. The map preview and registry screenshot are WebP captures of the game.

Only list bundled clips in the [audio manifest](../../../apps/web/public/assets/pocket-war/audio/manifest.json). [SoundFX](../../../apps/web/src/games/pocket-war/engine/SoundFX.ts) synthesizes the empty click, grenade bounce and low fuel beep.

The optional [collision generator](../../../tools/pocket-war-collision.mjs) needs a separate `layer3_terrain_platforms.png` in the target map directory. The current map uses the shared platform outlines and builds without that file.

## Verification

Follow the [usage guide](../../USAGE.md) for workspace setup. Run `node --test tests/games/pocket-war.test.mjs` from the repository root and the [standard CI checks](../../CONTRIBUTING.md#required-quality-checks). The tests use the workspace's Vite loader and an in-memory transport. They require no Cloudflare credentials.

For a release, test the Worker and Pages build together in a fresh room. The map, rules and projectile tuple fields changed together. Avoid changing builds during an active match.

1. Join in two sessions. Confirm a guest can inspect rules and only the owner can save them. Set 30 hearts and verify the counter after respawn and rematch. Let one player keep their default character, reconnect the other during selection and check the original deadline.
2. Introduce network delay and jitter. Boost, throw, and immediately reverse aim. Verify one projectile leaves the current player, followed by one explosion. Repeat beside a wall.
3. On a landscape phone, move, aim and throw with three fingers. Check weapon-specific zoom and touch target alignment.
4. Test leaving, reconnecting, a final elimination and a simultaneous exit. Confirm a completed match pays out once.
