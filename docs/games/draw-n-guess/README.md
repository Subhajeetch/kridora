# Draw N' Guess

Two to ten players take turns drawing or describing a word. Open `/draw-n-guess` in development or production. Choose rules in **Play → Advanced** or **Create room**. The owner can edit them in the room until launch. The first clue giver goes straight to word selection.

| Setting       | Choices                                 | Matchmaking and private defaults |
| ------------- | --------------------------------------- | -------------------------------- |
| Rounds        | 1–5                                     | 3                                |
| Time per word | 45, 60, 75, 90, 120, 150 or 180 seconds | 120 seconds                      |
| Word choices  | 2–6                                     | 3                                |
| Letter hints  | 0–3                                     | 2                                |
| Clue style    | Either, draw, write                     | Either                           |
| Custom words  | Off or on                               | Off                              |

## How turns work

Everyone gets one turn per round in join order. The clue giver has 20 seconds to pick. A timeout selects the first suggestion. All suggestions leave the pool immediately. Custom answers can have up to three words totaling 3–18 English letters. The server ignores case and spaces when checking for repeats.

In **Either** mode the clue giver starts with a blank canvas and can switch between **Draw** and **Write** throughout the turn. Both share one clock. The drawing and written clues survive a switch. Players see a sentence as it is typed. Enter finishes a clue, up to three per turn. The Worker checks drafts before sending them and holds back a trailing fragment that could spell the answer.

A hint reveals a single random letter position. With two hints on a two-minute turn, letters appear after 40 and 80 seconds. With three hints they appear after 30, 60 and 90 seconds. At least one letter stays blank until the reveal. Written clues are separate from hints.

Guessers earn 100 points plus up to 200 for time left. The clue giver earns 100 per solver. When everyone solves or time runs out, the three-second recap ranks players by points earned on that word and shows who missed it. The scoreboard tracks match totals. Shared first place counts as a tie. A scoreless player receives no XP or Rings. The platform handles account eligibility.

## Chat and privacy

- The Worker keeps the word bank, reserved words and future hint positions. Only the clue giver receives suggestions and the active answer. Reconnects and state requests use the same player-specific view as broadcasts.
- During play, guesses go to all seated players, including guests. A correct answer produces a solve notice. A longer message containing the answer stays on the sender’s device. Only the sender of a one-letter miss gets the “very close” hint, including on reconnect.
- During play and the recap, the drawer and solvers send green, lock-marked messages to their own group. Each message records its recipients at send time. A later solver cannot read earlier private messages. The game keeps the last 250 messages for reconnects and shows the authorized subset. An open client retains its earlier feed across turns.
- Guests and registered players can use room chat in the private lobby, during word selection and after private games. The game feed stays separate from room chat. Both use the same link filter. The Worker also checks written clues and draft previews.
- Each guesser can rate a drawing once. After voting, both thumbs are replaced with live totals. Reactions reset on the next turn and have no effect on points.

## Sound and motion

The game synthesizes short sound effects with Web Audio and follows the shared mute and effects volume settings. A pair of taps marks word selection. A rising sound starts the turn and a lighter tap signals each hint. A solve plays a bright pop with a checked avatar on phones or a hop on the player card on larger screens. Three pairs of ticks accompany the timer shake at ten seconds. The last solve has a short lead before the points cue and recap. Final standings get a longer flourish. Buttons and chat stay silent. Reduced motion replaces the moving badge with a fade and disables the hop and shake.

## Drawing and recovery

Drag a triangle from its tip height to its base. Drag upward for an inverted triangle. Open the rainbow swatch to choose a hue and shade or enter a six-digit hex color. The drawing uses a 960 × 600 coordinate system. The first stroke sets the aspect ratio for all viewers so the drawing keeps its proportions after a resize or reconnect. On phones the drawer has a taller canvas and compact chat. A stroke streams in pieces with the current turn ID and board revision. A continuation extends one undo step. The Worker rejects invalid edits and periodically saves the canvas for recovery. Undo also restores a cleared board.

An offline clue giver gets 30 seconds to reconnect when their turn arrives or their connection drops. Word selection, drawing and hints pause together. After the countdown the card dims and the game skips that seat until the player reconnects. Only connected guessers need to solve the word. A player who leaves forfeits their placement, XP and Rings. The room still has a 45-second solo grace period when only one player is connected.

## Verification

Run `node --test tests/games/draw-n-guess.test.mjs tests/integration/draw-n-guess.test.mjs` from the repo root. Integration tests need localhost access.

For a manual check, open three browser profiles. Chat while the host chooses a custom word. Fill a shape, undo and reconnect a guesser. Switch to Write and check that a draft arrives before Enter. Switch back and check that both guessers see the same drawing and masked letters. Solve from one profile, send a private message and check the other guesser cannot see it. On a phone, open Players, rotate during play, draw at each edge and focus the guess field with the keyboard open.
