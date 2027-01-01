# Tank

## Implementation and acceptance plan

1. Register a development beta for 2–6 players. Share strict settings across Play, Create room, owner edits, room summary and rematches. Offer 1–10 rounds (default 3) and two maps. Leave production, room pages and the hub alone.
2. Give every seat a default tank and up to 30 seconds to change it. Deploy as soon as the last pilot confirms. Then take one private order per living seat each turn. Resolve on all locks or after 30 seconds. A missed order means idle. Preserve damage, seats and absolute deadlines on reconnect within the platform's seat grace. Spectators see readiness only during planning.
3. Resolve simultaneous orders on the Worker. Use fixed time steps, mass, gravity, friction, bounce, knockback and terrain collision. Share trajectory math with touch, mouse and keyboard previews. Replay the revealed turn locally from the same initial conditions. Persist the authoritative result and resume playback by time.
4. Build four original machines with different silhouettes, health and jump range. All have unlimited Jump and Missile. Give each two specials with two or three intervening turns of cooldown. Include a bouncing basketball with contact damage and a shield that sends incoming missiles back along their flight path.
5. Mirror cover and rotate spawn assignments. Explosives gouge decks and the floor. Raised stone foundations stay intact. Show violet portals on both edges of the wrap map. Require physical pickup contact for repair, poison and a two-slot freeze. Missiles may ambush a landing.
6. Warn with “Air strike next turn” and an alarm one turn ahead. Strike after movement settles on turns 4–10, then at intervals of 5–10 turns. Include rockets, persistent contact mines and bouncing bombs that explode individually when they settle.
7. Illustrate both arenas, tanks, logo and banner. Animate turret idle, exhaust, arcs, portals, sparks, crumbling decks, fire, smoke, shake and harmless knockout blasts. Mix distinct ability, aim, ready, warning, landing, slide, collision, break and explosion cues with the shared mute and volume controls. Use room chat.
8. Show elimination notices after playback, round rankings, cumulative standings and the correct exit for each mode. Test validation, masking, late or duplicate orders, timing, reconnect, departure, rewards, maps, physics, abilities and strikes. Play in Chromium, check small screens, capture actual WebP gallery images and run all repository checks.

## Design references

The game draws its original scenery, fleet, recoil, exhaust, smoke, fire and debris in canvas. The ability buttons use inline SVG with accessible names. The gallery shows a local six-player fixture running the game client.

[ShellShock Live](https://store.steampowered.com/app/326460/ShellShock_Live/) informed the emphasis on weapon choice and terrain. [Frozen Synapse](https://store.steampowered.com/app/98200/Frozen_Synapse/) illustrates simultaneous planning. [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/) explains why the simulation clock is independent of rendering.

## Controls and scoring

Open `/tank` in development. On phones, tap Play fullscreen and rotate to landscape if needed. Swipe the carousel, tap a neighboring tank or use the arrows. Tap a special icon for its description. Confirm marks your avatar. Changing tanks clears that confirmation. The server deploys everyone immediately when all remaining players confirm, or deploys the current choices at the 30-second limit.

Plan one ability within 30 seconds. A visual pulse and an audible tick mark the last ten seconds of selection and planning through zero. Everyone acts as soon as all surviving players lock. An expired order is idle.

- Tap an ability or press 1–4. Start with the turret aimed inward at 75% power. Drag anywhere on the battlefield. Drag up to raise the shot, down to lower it or sideways to steer it. This works on both sides of the map and when aiming below horizontal. Lift to preserve the aim and start another drag anywhere.
- The drag moves a launch vector. Only the first few pixels of movement are filtered as a potential tap. Its direction sets the turret angle and its length sets power. Small corrections use gentler sensitivity. The origin moves at full extension so reversing a long drag has an immediate effect. A tap alone leaves the shot alone. Only the primary pointer controls the drag. Cancellation, a lost capture, a resized canvas or switching abilities ends the gesture.
- Drag farther along the direction of your shot to increase power, or drag back to shorten it. Use the mouse wheel to change range without steering. Left and right arrows turn by one degree. Up and down adjust power by two percentage points. Hold Shift for finer keyboard or wheel steps. The red crosshair or Enter locks your move.
- For Mirror, swipe toward the side to protect. Drag up for overhead cover or diagonally to tilt the canopy. Pulse and Quake need no aim.

The guide overlays the terrain, walls, supplies, mines, tanks and shields. It shows the launch arc up to half the map width. Real obstacles can intercept the shot before the symbol. The guide places 14 fixed-size dots at equal intervals of flight time. They bunch up where the shot slows near the peak and spread out again on the descent. Lowering the power keeps every dot. Small screens enlarge the dots. The ability symbol turns to follow the flight direction at the end of the guide. A green guide confirms the lock. Salvo previews its three paths. Basketball shows a growing shell, Mirror opens its canopy and Pulse and Quake show the affected area. A high arc can leave the screen and curve back into view. The camera holds still during a drag. After release it follows a high aim while keeping the ground visible. Once shots are airborne it can follow the flight higher with slower movement in the background.

Jump speed decreases with chassis mass. Aim straight up and the Jump guide stops at the peak for that tank and power. As you tilt away from vertical, the guide gradually shows the descending arc again. Short angled hops still curve down. The Jump guide ends at the water or lava if it reaches that depth. Missile has the same launch speed for all four tanks.

| Tank   |  HP | Mass | Special 1            | Special 2            |
| ------ | --: | ---: | -------------------- | -------------------- |
| Ranger | 145 | 1.22 | Three-shot Salvo     | Cover-piercing Drill |
| Skip   | 125 |    1 | Basketball tackle    | Radial Pulse         |
| Aegis  | 165 | 1.55 | Missile Mirror       | Contact Mine         |
| Forge  | 180 | 1.82 | Two-second Fuse bomb | Quake                |

The first special skips two planning turns and the second skips three. Swipe or use the left and right arrow keys to aim Aegis’s Mirror. Locking confirms the angle. The canopy glows violet during the action and covers 136 degrees centered on that world direction, even if the tank rolls. It repels incoming tanks, missiles, bombs and mines at its rim and blocks blast damage and knockback from that side. A near-vertical strike returns at a slant according to the canopy tilt. Repeated reflections lose energy. Reflected Forge bombs keep their two-second fuse. Reflected air strike bombs still wait for rest. The uncovered side, poison and overtime remain dangerous.

Skip’s Basketball forms a yellow mesh around the tank. A tackle deals 24 damage. Each repeat against the same tank within 400 ms of the previous contact reduces the rebound by another 30% and deals no extra damage. A longer break restores the full tackle. The ball can come to rest, then bounce again when the ground breaks or an explosion launches it. Both Basketball and Mirror stay active through any scheduled air strike. The cage retracts once the field settles. Mirror stays up until the hulls finish settling.

Round one has no pickups, including in single-round matches. In later rounds the Worker chooses a random first pickup on turn 3–5 and schedules the next one 3–5 turns after each appearance. A pickup waits at its spawn position during planning. In playback it falls, bounces, reacts to explosions and can fall through holes. A surviving pickup delays the next drop until collected or lost. The Worker chooses the type and an open location when the drop is due.

The crate symbol appears beside the collector’s HP bar for everyone, including spectators. Each dot underneath it represents one remaining planning turn. A pickup works immediately, including on a collision during collection, then lasts for the next three full turns. Collecting the same type again refreshes its timer. Repair is instant.

| Pickup | Effect                                                                                                                                                                                                          |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repair | Restores up to 50 HP, capped at the chassis maximum.                                                                                                                                                            |
| Attack | Adds 10% to damage against rivals from direct attacks, area blasts, Basketball and owned ordnance. Mines use the owner’s boost at detonation. A reflected shot belongs to the defender.                         |
| Shield | A violet mesh follows the hull and barrel. It reduces all incoming damage by 30%, including poison and overtime. Falling into liquid is still lethal. This pickup is independent of Aegis’s directional Mirror. |
| Poison | Tank contact infects the other pilot. Green residue marks the victim. Infection deals 10 damage at the end of the contact turn and each of the next three turns.                                                |
| Freeze | Tank contact locks two distinct random abilities for the victim’s next two planning turns. Frost covers the chassis and locked slots show their remaining turns.                                                |

Poison and Freeze spread through direct hull and Basketball contact. Mirror can repel a tackle before contact. A carrier can affect several rivals. A victim cannot pass on an infection without a pickup of their own. Further contacts while affected do not stack, prolong the effect or reroll slots. The shared replay seed determines the frozen slots. Cooldowns continue during a freeze. If no ability is available, the player sits out automatically. Damage modifiers multiply before rounding once to whole HP. Redeployment clears all pickups and conditions.

A turn is one simultaneous exchange. A round ends with at most one surviving tank. From turn 16, all survivors lose an additional 12 HP per turn, increasing by 12 each time to bound stalemates. Eliminations in the same exchange share rank. Each rival outlasted is worth one point, with a two-point survival bonus. Highest cumulative score wins. Tied leaders share first. Players who never locked a move receive no match rewards.

## Simulation and compatibility

- The Worker stores the turn ID, deadline, orders, next strike and the arena. Only a pilot's own lock and public readiness cross the socket during planning. A disconnected pilot retains their tank during normal seat grace. An explicit departure forfeits the seat. A match abandoned below two seats has no winner.
- The shared simulator runs at 120 Hz with rounded hulls and a bounded settling window. Impacts transfer spin. Each chassis has its own roof height when inverted. A gun trapped in the floor after a flip pivots clear. Body rotation persists until redeployment. Skip expands its basketball shell over 16 simulation steps before launching. Worker and browser use the same seed and revealed orders. The Worker persists the result and a compact replay during playback. The browser generates the frames. The browser interpolates between 60 samples per second for playback and uses the server clock to seek on reconnect.
- A new lock needs a slot, angle and finite power from 0 through 1. Only the final lock travels over the socket. Speed is the ability maximum multiplied by `0.16 + 0.84 * power`. The minimum gives a short toss. Mirror, Pulse and Quake ignore power. Persisted orders missing power use 1, the previous full-speed behavior. Refresh an older client before sending a new lock. A legacy replay uses the current contact solver, so its reconstructed motion can differ from the old version. The saved Worker result governs the next turn.
- Wall and landing responses use the contact normal. Tracks, hull, turret and rotating barrel share a set of rounded contact shapes for pickups, tank collisions, blasts and ordnance. The full Basketball cage uses a circle. A projectile must clear its own tank before a return hit can count. Pair impulses use inverse chassis mass and tangential slip. Basketball contact rearms after half a world unit of separation so solver jitter cannot score another hit. A settled tank or mine wakes when its supporting terrain changes. Bombs rebound off moving hulls and transfer an impulse according to relative velocity and chassis mass. Contacts across the Polar Drift seam use the shorter horizontal distance.

The simulator waits for 22 consecutive quiet steps. It tracks changes in position and rotation, outstanding projectiles, active fuses and falling supplies. The initial exchange, air strike and cage retraction have separate 18-second safety limits for pathological contact loops. A long exchange cannot consume the remaining stages.

A pilot at zero HP immediately stops colliding, collecting supplies and taking orders. An ordinary knockout leaves a smoking hull until 320 ms after settling. A tank that reaches the liquid splashes and leaves play immediately. It loses its remaining HP at settlement and explodes with the other knockouts. Wreckage follows gravity, bounces off terrain and can cross portals. Simultaneous exits share a sound cue. Each wreck gets its own animated “ELIMINATED” label. The local player sees “YOU’RE ELIMINATED”. Labels share the clock with the explosion and spread out for simultaneous knockouts. Screen readers announce the pilots’ names. Round starts, air strike warnings, incoming strikes, pickups, poison, freeze, overtime and results use the same squash and stretch motion. Reduced motion keeps the words still. The Worker reserves 1.9 seconds after settling on elimination turns and 1.3 seconds otherwise. Reconnects use the same replay clock and absolute deadline.

### Air strikes

An animated warning appears one planning turn ahead. The strike type is revealed in playback. Once the exchange settles, look for the entry markers at the top of the field. Nine finned rockets detonate on impact, six bouncing bombs explode as each comes to rest, or four mines drop and stay live until contact. The simulator checks support and motion for each bomb so a pause in midair cannot trigger it. A bomb trapped between surfaces can settle despite small vibrations. Only Forge’s Fuse bomb has a countdown dial. A deployed mine spreads its feet along the surviving surface. Rockets can still reflect and mines can drop again if their support is cut away.

Aim a Missile just beside a grounded mine to knock it away from the blast. Close impacts launch it farther. It can bounce off terrain, tumble off a platform onto a rival or land somewhere new. Both air-strike and Aegis mines remain armed until tank contact.

The simulator tags the local launch, bounce and blast effects with the hazard type. Only the existing replay crosses the socket. The client schedules fuse ticks only for Forge, shares a particle budget across impacts and renders tanks over the bursts. Reduced motion removes shake, pressure waves and pulsing lights while retaining the fuse and active sensor. Smoke clears in 1.2 seconds and terrain dust in 2.45 seconds.

### Terrain

The original map rectangles define the material bounds. `terrain.ts` samples floor height every four world units. A damaged floor needs 361 characters, including both ends. At depth 60, adjacent open samples expose lava on Ember Ridge or freezing water on Polar Drift. A body must fit between the surviving edges to fall in. Submerged supplies and ordnance are removed. The two edges of Polar Drift share cuts across the portal. Permanent foundations protect their footprints.

Each shaped shelf or damaged wooden deck stores a mask of four-unit cells packed six per character. A circular cut can pass through either face. Small chips crumble and severed towers lose unsupported pieces. Surviving spans of suspended decks remain in play. Collision, trajectory prediction and canvas clipping use the same smoothed contours. The simulator replaces affected tiles on impact so earlier replay samples retain their old shape. Plain and legacy rectangles require no mask. Redeployment restores the map.

### Sound

The Tank menu has separate effects and music levels plus the shared mute. Browser audio may need a tap or keypress. The mixer combines the existing project effects with Web Audio synthesis. It schedules contacts from the replay clock and drops stale cues after a seek. One local loop continues through turns, fades into silence during planning, ducks under warnings and heavy impacts, and fades out for results.

[CoMiGo's Short Music Loops](https://comigo.itch.io/music-loops) by Cosmo Myzrail Gorynych is dedicated under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). The recordings used for visual reference supply no game audio or art.

| Map         | Original download          | Local file in `apps/web/src/games/tank/audio/`                                               |
| ----------- | -------------------------- | -------------------------------------------------------------------------------------------- |
| Ember Ridge | `StaringAtReflections.wav` | `ember.mp3`, stereo 112 kbps with 2 dB attenuation before encoding                           |
| Polar Drift | `EuropaIce Extended.wav`   | `polar.mp3` is optional. The map keeps effects and plays no music while the asset is absent. |

To add the missing track, run `ffmpeg -i "EuropaIce Extended.wav" -af volume=-2dB -c:a libmp3lame -b:a 112k -map_metadata -1 polar.mp3` in a scratch directory. Copy only the MP3 to the Tank audio folder and rebuild. The mixer discovers the asset at build time.

## Checks

| Visual cue                        | Implementation                                                                 | Verification                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Continuous compressed dotted arcs | Screen-space launch vector, initial tap threshold and direct ballistic overlay | Tap, restart, cancel, resize, diagonal drag, keyboard and private lock         |
| Rolling and wall-side contact     | Damped spin, surface friction and mass-aware impulses                          | Wall hit, glancing tackle, roof rest, shell expansion and retraction           |
| Falling ordnance and rounded cuts | Local flash, material debris, persistent contours and lethal liquid            | Overlapping blasts, deck fall, prediction, replay, hibernation and round reset |

- Run `node --test tests/games/tank.test.mjs tests/integration/tank.test.mjs` with Node 24 and localhost access. Verify both room modes in separate browser profiles. Refresh after locking, let a deadline pass without a move, check a returning missile, and dismiss the final results in both modes.
