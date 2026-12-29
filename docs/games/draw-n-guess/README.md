# Draw N' Guess

Two to eight players take turns drawing or describing a word. Open `/draw-n-guess` in development or production. **Play** starts matchmaking. **Create room** lets the host set the rules after everyone enters the game.

| Setting       | Choices                       | Matchmaking and private defaults |
| ------------- | ----------------------------- | -------------------------------- |
| Rounds        | 1–5                           | 3                                |
| Time per word | 45, 60, 75, 90 or 120 seconds | 120 seconds                      |
| Word choices  | 2–6                           | 3                                |
| Letter hints  | 0–3                           | 2                                |
| Clue style    | Either, draw, write           | Either                           |
| Custom words  | Off or on                     | Off                              |

## How turns work

Everyone gets one turn per round in join order. The clue giver has 20 seconds to pick. A timeout selects the first suggestion. All suggestions leave the pool immediately. Custom answers can have up to three words totaling 3–18 English letters. The server ignores case and spaces when checking for repeats.

In **Either** mode the clue giver starts with a blank canvas and can switch between **Draw** and **Write** throughout the turn. Both share one clock. The drawing and written clues survive a switch. Players see a sentence as it is typed. Enter finishes a clue, up to three per turn. The Worker checks drafts before sending them and holds back a trailing fragment that could spell the answer.

A hint reveals a single random letter position. With two hints on a two-minute turn, letters appear after 40 and 80 seconds. With three hints they appear after 30, 60 and 90 seconds. At least one letter stays blank until the reveal. Written clues are separate from hints.

Guessers earn 100 points plus up to 200 for time left. The clue giver earns 100 per solver. When everyone solves or time runs out, the three-second recap ranks players by points earned on that word and shows who missed it. The scoreboard tracks match totals. Shared first place counts as a tie. A scoreless player receives no XP or Rings. The platform handles account eligibility.

## Chat and privacy

- The Worker keeps the word bank, reserved words and future hint positions. Only the clue giver receives suggestions and the active answer. Reconnects and state requests use the same player-specific view as broadcasts.
- Registered players can chat in setup, during word selection and after the game. While guessing, in-game submissions go to the Worker for answer checking before reaching room chat. A correct answer produces a solve event. Misses that contain the full answer stay private. The Worker marks a public guess that is one letter off by its chat ID so the notice appears directly below that guess. Guests can guess privately and receive their own feedback.
- During play and the recap, the drawer and solvers send green, lock-marked messages to their own group. Each message records its recipients at send time. It never goes to room chat or to a later solver. The chat feed keeps messages and solve notices across turns and on the results screen. An open match retains earlier messages in memory. Rejoining restores up to 250 room messages and the authorized subset of the last 250 solver messages. Guest guesses stay on the current client. The platform's separate room page remains public.
- Each guesser can like or dislike a drawing. Tap again to remove the vote or tap the opposite thumb to change it. The in-game feed shows each player’s current reaction with their name and a colored thumb. Changing or removing a vote updates the same notice. Reactions clear on the next turn. Votes do not affect points.

## Drawing and recovery

The drawing uses a 960 × 600 coordinate system. The first stroke sets the aspect ratio for all viewers so the drawing keeps its proportions after a resize or reconnect. On phones the drawer has a taller canvas and compact chat. A stroke streams in pieces with the current turn ID and board revision. A continuation extends one undo step. The Worker rejects invalid edits and periodically saves the canvas for recovery. Undo also restores a cleared board.

An offline clue giver gets 30 seconds to reconnect when their turn arrives or their connection drops. Word selection, drawing and hints pause together. After the countdown the card dims and the game skips that seat until the player reconnects. Only connected guessers need to solve the word. A player who leaves forfeits their placement, XP and Rings. The room still has a 45-second solo grace period when only one player is connected.

## Verification

Run `node --test tests/games/draw-n-guess.test.mjs tests/integration/draw-n-guess.test.mjs` from the repo root. Integration tests need localhost access.

For a manual check, open three browser profiles. Chat while the host chooses a custom word. Fill a shape, undo and reconnect a guesser. Switch to Write and check that a draft arrives before Enter. Switch back and check that both guessers see the same drawing and masked letters. Solve from one profile, send a private message and check the other guesser cannot see it. On a phone, open Players, rotate during play, draw at each edge and focus the guess field with the keyboard open.
