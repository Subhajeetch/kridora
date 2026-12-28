# Ludo sound effects

Ludo generates its sound effects with the Web Audio API. [sounds.ts](../../../apps/web/src/games/ludo/sounds.ts) maps each event to a method in [audio.ts](../../../apps/web/src/games/ludo/audio.ts). That engine handles the player's mute setting and effects volume.

| Event     | Engine method | When it plays                 |
| --------- | ------------- | ----------------------------- |
| `turn`    | `unlockBase`  | Your turn begins              |
| `roll`    | `diceRoll`    | A player rolls                |
| `step`    | `hop`         | A token lands on a square     |
| `unlock`  | `unlockBase`  | A token leaves its yard       |
| `capture` | `captureHit`  | A rival token is captured     |
| `home`    | `homeFinish`  | A token reaches the finish    |
| `win`     | `victory`     | The game ends with a winner   |
| `invalid` | `invalid`     | A move is invalid             |
| `safe`    | `safeZone`    | A token reaches a safe square |
