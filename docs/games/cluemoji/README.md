# Cluemoji

Open `/cluemoji` in development with two to ten players. **Play** starts a match with 25 rounds and 45 seconds per word. In **Create room**, everyone readies up first. Once the game opens, the owner can choose 15–50 rounds and 25–90 seconds per word. Other players see the selected settings.

![Five players guessing an emoji clue](../../../apps/web/public/games/ss/cluemoji/gameplay.webp)

## Playing

Read the category, then put the pictures together. A red square and a globe suggest the red planet, Mars. Each line stands for one letter. Type a single English word and use Enter or Guess. Capitalization doesn’t matter. Only you see your mistakes.

Chat uses the room conversation. Guests and registered players can send messages, and everyone sees green solve notices. Keep guesses on the answer lines. On phones, tap the player count to see the standings.

The first correct guess earns 50 bonus points. Every solve earns 100 points plus up to 200 for the fraction of time remaining, rounded up. If two solves would earn the same amount, the later one earns one point less. The game reserves enough points for everyone to earn at least 100, even if everyone solves in the final instant. The server orders guesses as they arrive. The five-second recap starts when time runs out or all connected players solve. Equal match totals share a place. In matchmaking, the final scoreboard stays up for six seconds before the shared results dialog opens.

<img width="260" alt="A checked avatar marks a solve on the phone" src="../../../apps/web/public/games/ss/cluemoji/phone.webp" /> <img width="260" alt="The phone scoreboard slides up over the game" src="../../../apps/web/public/games/ss/cluemoji/players.webp" />

## Server and client

- The Worker holds 800 clues, each with a unique answer and emoji combination. It shuffles without replacement and persists the selected deck with the room. A bounded in-memory history excludes the last 80 words seen by each player when dealing a new match. This history can reset after a Worker restart or eviction. The no-repeat guarantee within a match survives reconnects.
- The public view includes the current emojis, category and letter count. The answer first appears at recap. Reconnects, state requests and spectators use the same view. Guess acknowledgements carry only the outcome. A random turn ID rejects stale submissions. The Worker checks membership, phase, time, input format and one attempt per seat per 600 ms.
- A disconnect never pauses the round or the recap. Players can keep guessing, and reconnecting players rejoin on the current clock. The normal room rules still remove expired seats and end a match with fewer than two seats. Leaving forfeits placement. Normal completion uses the platform reward helpers. A player with no solves earns no rewards.
- Short Web Audio mallet sounds follow the shared mute and effects volume. A checked avatar appears on narrow screens. Reduced motion suppresses the card bounce.

## Verification

Run `node --test tests/games/cluemoji.test.mjs tests/integration/cluemoji.test.mjs` with Node 24 and localhost access. For manual checks, use two separate browser profiles. Change settings, submit a miss and a solve, reconnect during a round, then compare totals. Repeat via Play and check phone layout with the keyboard open.
