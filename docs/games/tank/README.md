# Tank

## Implementation and acceptance plan

1. Register a development beta for 2–6 players. Share strict settings across Play, Create room, owner edits, room summary and rematches. Offer 1–10 rounds (default 3) and two maps. Leave production, room pages and the hub alone.
2. Give every seat a default tank and exactly 30 seconds to change it. Then take one private order per living seat each turn. Resolve on all locks or after 20 seconds. A missed order means idle. Preserve damage, seats and absolute deadlines on reconnect within the platform's seat grace. Spectators see readiness only during planning.
3. Resolve simultaneous orders on the Worker. Use fixed time steps, mass, gravity, friction, bounce, knockback and terrain collision. Share trajectory math with touch, mouse and keyboard previews. Replay the revealed turn locally from the same initial conditions. Persist the authoritative result and resume playback by time.
4. Build four original machines with different silhouettes, health and jump range. All have unlimited Jump and Missile. Give each two specials with two or three intervening turns of cooldown. Include a bouncing basketball with contact damage and a shield that sends incoming missiles back along their flight path.
5. Mirror cover and rotate spawn assignments. Explosives gouge decks and the floor. Raised stone foundations stay intact. Show violet portals on both edges of the wrap map. Require physical pickup contact for repair, poison and a two-slot freeze. Missiles may ambush a landing.
6. Warn with “Air Strike Next round” and an alarm one turn ahead. Strike after movement settles on turns 4–10, then at intervals of 5–10 turns. Include rockets, persistent contact mines and bouncing bombs with a shared 4.5 second fuse.
7. Illustrate both arenas, tanks, logo and banner. Animate turret idle, exhaust, arcs, portals, sparks, crumbling decks, fire, smoke, shake and harmless knockout blasts. Mix distinct ability, aim, ready, warning, landing, slide, collision, break and explosion cues with the shared mute and volume controls. Use room chat.
8. Show elimination notices after playback, round rankings, cumulative standings and the correct exit for each mode. Test validation, masking, late or duplicate orders, timing, reconnect, departure, rewards, maps, physics, abilities and strikes. Play in Chromium, check small screens, capture actual WebP gallery images and run all repository checks.

## Design references

[ShellShock Live](https://store.steampowered.com/app/326460/ShellShock_Live/) informed the emphasis on weapon choice and terrain. [Frozen Synapse](https://store.steampowered.com/app/98200/Frozen_Synapse/) illustrates simultaneous planning. [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/) explains why the simulation clock is independent of rendering.

## Controls and scoring

Open `/tank` in development. On phones, tap Play fullscreen and rotate to landscape if needed. Use the arrows beside the tank to browse and tap either special icon for its description. Confirm shows a check by your avatar. You can still switch until the 30-second deadline.

Choose one of the four buttons on the battlefield or press 1–4. Start with the turret aimed inward at 75% power. Drag sideways to turn it. Drag up to increase power or down to decrease it. Move diagonally to change both. A tap leaves your aim alone. Lift and drag again anywhere to refine the same shot.

Left and right arrows adjust direction by one degree. Up and down adjust power by two percentage points. Hold Shift for one tenth of either step. The red crosshair or Enter locks your move for this turn.

The dotted guide renders above terrain, walls, decks, supplies, mines, tanks and shields as an intentional visual overlay. It does not stop at obstacles or predict exact hits; it ends at a power-scaled limit (up to 50% of the map width) with the selected ability icon, turns green on lock, and compresses its dots smoothly at lower power. High arcs may pass above the top edge of the screen and curve back into view without zooming out. Actual collisions, damage and movement remain unchanged. Pulse and Quake show their area around the hull.

Jump speed decreases with chassis mass. Missile has the same launch speed for all four tanks. The camera pans smoothly upward a short distance for high aims and launches while keeping the map scale and bottom terrain visible.

| Tank   |  HP | Mass | Special 1            | Special 2            |
| ------ | --: | ---: | -------------------- | -------------------- |
| Ranger | 145 | 1.22 | Three-shot Salvo     | Cover-piercing Drill |
| Skip   | 125 |    1 | Basketball tackle    | Radial Pulse         |
| Aegis  | 165 | 1.55 | Missile Mirror       | Contact Mine         |
| Forge  | 180 | 1.82 | Two-second Fuse bomb | Quake                |

The first special skips two planning turns and the second skips three. Drag sideways or use left and right to rotate Aegis’s grey Mirror. Locking confirms the angle. The canopy glows violet during the action and covers 136 degrees centered on that world direction, even if the tank rolls. It reflects incoming shells and rockets and blocks blasts and basketball damage from that side. Mines and timed bombs are checked at detonation. The uncovered side, poison and overtime remain dangerous. Mirror expires when this action settles.

Round one has no pickups, including in single-round matches. In later rounds the Worker chooses a random first pickup on turn 3–5 and schedules the next one 3–5 turns after each appearance. An unclaimed pickup stays in place and delays the next drop. The Worker chooses the type and an open location when the drop is due.

Repair restores up to 50 HP. Venom damages the nearest opponent for 9 HP three times, starting immediately. Frost blocks two distinct random slots for the next turn. Special timers keep counting while frozen.

A turn is one simultaneous exchange. A round ends with at most one surviving tank. From turn 16, all survivors lose an additional 12 HP per turn, increasing by 12 each time to bound stalemates. Eliminations in the same exchange share rank. Each rival outlasted is worth one point, with a two-point survival bonus. Highest cumulative score wins. Tied leaders share first. Players who never locked a move receive no match rewards.

## Simulation and compatibility

- The Worker stores the turn ID, deadline, orders, next strike and the arena. Only a pilot's own lock and public readiness cross the socket during planning. A disconnected pilot retains their tank during normal seat grace. An explicit departure forfeits the seat. A match abandoned below two seats has no winner.
- The shared simulator runs at 120 Hz with rounded hulls and a bounded settling window. Impacts transfer spin, and a tank can settle on its roof. Body rotation persists until redeployment. Skip expands its basketball shell over 16 simulation steps before launching. Worker and browser use the same seed and revealed orders. The Worker persists the result and a compact replay during playback. The browser generates the frames. The browser interpolates between 60 samples per second for playback and uses the server clock to seek on reconnect.
- A new lock needs a slot, angle and finite power from 0 through 1. Only the final lock travels over the socket. Speed is the ability maximum multiplied by `0.16 + 0.84 * power`. The minimum gives a short toss. Mirror, Pulse and Quake ignore power. Persisted orders missing power use 1, the previous full-speed behavior. Refresh an older client before sending a new lock. A legacy replay uses the current contact solver, so its reconstructed motion can differ from the old version. The saved Worker result governs the next turn.
- Wall and landing responses use the contact normal. Pair impulses use inverse chassis mass and tangential slip. A continuous basketball contact deals damage once until there is a gap of more than five world units. A settled tank or mine wakes when its supporting terrain changes.

A pilot at zero HP immediately stops colliding, collecting supplies and taking orders. Their disabled hull stays visible until 320 ms after the simulation settles. All exits share a sound cue. One announcement follows during playback, including on the last action of a round. The Worker reserves 1.9 seconds after settling on elimination turns and 1.3 seconds otherwise. Reconnects use the same replay clock and absolute deadline.

### Air strikes

A winged warning appears one planning turn ahead. The strike type is revealed in playback. Once the exchange settles, look for the entry markers at the top of the field. Nine finned rockets detonate on impact, six bouncing bombs share a 4.5-second fuse, or four mines drop and stay live until contact. The last second lights up the bomb dial. A deployed mine spreads its feet along the surviving surface. Rockets can still reflect and mines can drop again if their support is cut away.

Aim a Missile just beside a grounded mine to knock it away from the blast. Close impacts launch it farther. It can bounce off terrain, tumble off a platform onto a rival or land somewhere new. Both air-strike and Aegis mines remain armed until tank contact.

The simulator tags the local launch, bounce and blast effects with the hazard type. Only the existing replay crosses the socket. The client schedules a single countdown for each detonation time, shares a particle budget across impacts and renders tanks over the bursts. Reduced motion removes shake, pressure waves and pulsing lights while retaining the fuse and active sensor. Smoke clears in 1.2 seconds and terrain dust in 2.45 seconds.

### Terrain

The original map rectangles define the material bounds. `terrain.ts` samples floor height every four world units. A damaged floor needs 361 characters, including both ends. Depth stops at 52, leaving 18 units of bedrock. The two edges of Polar Drift share cuts across the portal. Permanent foundations protect their footprints.

Each damaged striped deck stores a mask of four-unit cells packed six per character. A circular cut can pass through either face. Small chips crumble and severed towers lose unsupported pieces. Surviving spans of suspended decks remain in play. Collision, trajectory prediction and canvas clipping use the same smoothed contours. The simulator replaces affected tiles on impact so earlier replay samples retain their old shape. Undamaged and legacy rectangles require no mask. Redeployment restores the map.

### Sound

The Tank menu has separate effects and music levels plus the shared mute. Browser audio may need a tap or keypress. The mixer combines the existing project effects with Web Audio synthesis. It schedules contacts from the replay clock and drops stale cues after a seek. One local loop continues through turns, fades into silence during planning, ducks under warnings and heavy impacts, and fades out for results.

[CoMiGo's Short Music Loops](https://comigo.itch.io/music-loops) by Cosmo Myzrail Gorynych is dedicated under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The recordings used for visual reference supply no game audio or art.

| Map         | Original download          | Local file in `apps/web/src/games/tank/audio/`                                               |
| ----------- | -------------------------- | -------------------------------------------------------------------------------------------- |
| Ember Ridge | `StaringAtReflections.wav` | `ember.mp3`, stereo 112 kbps with 2 dB attenuation before encoding                           |
| Polar Drift | `EuropaIce Extended.wav`   | `polar.mp3` is optional. The map keeps effects and plays no music while the asset is absent. |

To add the missing track, run `ffmpeg -i "EuropaIce Extended.wav" -af volume=-2dB -c:a libmp3lame -b:a 112k -map_metadata -1 polar.mp3` in a scratch directory. Copy only the MP3 to the Tank audio folder and rebuild. The mixer discovers the asset at build time.

## Checks

| Visual cue                        | Implementation                                                                                 | Verification                                                                   |
| --------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Continuous compressed dotted arcs | Relative displacement, per-axis dead zones, ~8% sensitivity boost and direct ballistic overlay | Tap, restart, cancel, resize, diagonal drag, keyboard and private lock         |
| Rolling and wall-side contact     | Damped spin, surface friction and mass-aware impulses                                          | Wall hit, glancing tackle, roof rest, shell expansion and retraction           |
| Falling ordnance and rounded cuts | Local flash, material debris, persistent contours and a lower boundary                         | Overlapping blasts, deck fall, prediction, replay, hibernation and round reset |

- Run `node --test tests/games/tank.test.mjs tests/integration/tank.test.mjs` with Node 24 and localhost access. Verify both room modes in separate browser profiles. Refresh after locking, let a deadline pass without a move, check a returning missile, and dismiss the final results in both modes.
