# Tank

## Implementation and acceptance plan

1. Register a development beta for 2–6 players. Share strict settings across Play, Create room, owner edits, room summary and rematches. Offer 1–10 rounds (default 3) and two maps. Leave production, room pages and the hub alone.
2. Give every seat a default tank and exactly 30 seconds to change it. Then take one private order per living seat each turn. Resolve on all locks or after 20 seconds. A missed order means idle. Preserve damage, seats and absolute deadlines on reconnect within the platform's seat grace. Spectators see readiness only during planning.
3. Resolve simultaneous orders on the Worker. Use fixed time steps, mass, gravity, friction, bounce, knockback and terrain collision. Share trajectory math with touch, mouse and keyboard previews. Replay the revealed turn locally from the same initial conditions. Persist the authoritative result and resume playback by time.
4. Build four original machines with different silhouettes, health and jump range. All have unlimited Jump and Missile. Give each two specials with two or three intervening turns of cooldown. Include a bouncing basketball with contact damage and a shield that sends incoming missiles back along their flight path.
5. Mirror cover, rotate spawn assignments, distinguish breakable decks from permanent foundations. Show violet portals on both edges of the wrap map. Require physical pickup contact for repair, poison and a two-slot freeze. Missiles may ambush a landing.
6. Warn with “Air Strike Next round” and an alarm one turn ahead. Strike after movement settles on turns 4–10, then at intervals of 5–10 turns. Include rockets, persistent contact mines and bouncing bombs with a shared 4.5 second fuse.
7. Illustrate both arenas, tanks, logo and banner. Animate turret idle, exhaust, arcs, portals, sparks, crumbling decks, fire, smoke, shake and harmless knockout blasts. Mix distinct ability, aim, ready, warning, landing, slide, collision, break and explosion cues with the shared mute and volume controls. Use room chat.
8. Show elimination notices after playback, round rankings, cumulative standings and the correct exit for each mode. Test validation, masking, late or duplicate orders, timing, reconnect, departure, rewards, maps, physics, abilities and strikes. Play in Chromium, check small screens, capture actual WebP gallery images and run all repository checks. Leave changes uncommitted on game/tank.

## Design references

[ShellShock Live](https://store.steampowered.com/app/326460/ShellShock_Live/) informed the emphasis on weapon choice and terrain. [Frozen Synapse](https://store.steampowered.com/app/98200/Frozen_Synapse/) illustrates simultaneous planning. [Fix Your Timestep](https://gafferongames.com/post/fix_your_timestep/) explains why the simulation clock is independent of rendering.

## Controls and scoring

Open `/tank` in development. On phones, tap Play fullscreen and rotate to landscape if needed. Use the arrows beside the tank to browse and tap either special icon for its description. Confirm shows a check by your avatar. You can still switch until the 30-second deadline.

Choose one of the four buttons on the battlefield or press 1–4. Tap or drag anywhere on the field to point the turret. Arrow keys adjust aim by one degree, or a tenth of a degree with Shift. Every launch uses the full speed of that ability. The dotted line predicts first contact with the current battlefield. A moving opponent or collapsing bridge can change the outcome. The red crosshair or Enter locks your move for this turn.

| Tank   |  HP | Mass | Special 1            | Special 2            |
| ------ | --: | ---: | -------------------- | -------------------- |
| Ranger | 145 | 1.22 | Three-shot Salvo     | Cover-piercing Drill |
| Skip   | 125 |    1 | Basketball tackle    | Radial Pulse         |
| Aegis  | 165 | 1.55 | Missile Mirror       | Contact Mine         |
| Forge  | 180 | 1.82 | Two-second Fuse bomb | Quake                |

The first special skips two planning turns and the second skips three. A mirror deflects rockets and shells. Mines, timed bombs and close attacks can still hurt a defender. Repair restores up to 50 HP. Venom damages the nearest opponent for 9 HP three times, starting immediately. Frost blocks two distinct random slots for the next turn. Special timers keep counting while frozen.

A turn is one simultaneous exchange. A round ends with at most one surviving tank. From turn 16, all survivors lose an additional 12 HP per turn, increasing by 12 each time to bound stalemates. Eliminations in the same exchange share rank. Each rival outlasted is worth one point, with a two-point survival bonus. Highest cumulative score wins. Tied leaders share first. Players who never locked a move receive no match rewards.

## Runtime and checks

- The Worker stores the turn ID, deadline, orders, next strike and the arena. Only a pilot's own lock and public readiness cross the socket during planning. A disconnected pilot retains their tank during normal seat grace. An explicit departure forfeits the seat. A match abandoned below two seats has no winner.
- The shared simulator runs at 120 Hz with rounded hulls, static rectangles and a bounded settling window. Impacts transfer spin, and a tank can settle on its roof. Body rotation persists until redeployment. Skip expands its basketball shell over 16 simulation steps before launching. Worker and browser use the same seed and revealed orders. Only the Worker result persists. The browser interpolates between 60 samples per second for playback and uses the server clock to seek on reconnect.
- Artwork uses the game canvas painters. The lobby gallery contains Chromium captures. The audio folder carries local copies of the project's Pocket War MP3 effects. The mixer layers them with original Web Audio transients, sweeps and alarms. Browser audio may need a tap or keypress to start.
- Run `node --test tests/games/tank.test.mjs tests/integration/tank.test.mjs` with Node 24 and localhost access. Verify both room modes in separate browser profiles. Refresh after locking, let a deadline pass without a move, check a returning missile, and dismiss the final results in both modes.
