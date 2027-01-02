# Fate by AI

Open `/fatebyai` in development with two to eight players. The default match has three rounds with one minute to write each plan. Before launch, choose 1–8 rounds, 30, 45, 60 or 90 seconds, and either rotating picks or random scenarios.

![A player writing an escape plan](../../../apps/web/public/games/ss/fatebyai/gameplay.webp)

## Playing

The picker has 25 seconds to choose a card or describe a danger in 10–150 characters. If they run out of time, Pip takes the first card. Random rooms go straight to writing. Everyone sees the same pocket item. Lock in one plan of up to 180 characters. The other players and spectators can see who is ready, but each plan stays private until its reveal.

Pip judges the plans in a shuffled order. Survival earns a star. Name the item and put it to good use in a successful escape for a second star. Everyone plays again next round, even after a failed escape. Ties share a place. Missing plans and skipped rounds earn no stars.

![Pip delivering a verdict](../../../apps/web/public/games/ss/fatebyai/verdict.webp)

On a phone, rotate to landscape and tap **Play fullscreen**. Where the browser denies fullscreen, landscape still works. The music softens for judging and speech. The game menu has separate music and effects levels. Reduced motion shows the complete text at the start of each reading.

## Running the judge

Add `GEMINI_API_KEY` and `GROQ_API_KEY` to `apps/api/.dev.vars` and restart the API. Either key works alone. Store deployed keys as Worker secrets. Keep both out of the web environment. For zero spend, use projects on the free plans. The model names alone cannot enforce billing. Review [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing) and [Groq plan limits](https://console.groq.com/docs/rate-limits) before changing accounts.

| Attempt | Provider | Model                   |
| ------- | -------- | ----------------------- |
| 1       | Google   | `gemini-3.1-flash-lite` |
| 2       | Groq     | `openai/gpt-oss-20b`    |
| 3       | Google   | `gemini-3.5-flash-lite` |
| 4       | Groq     | `openai/gpt-oss-120b`   |

Only the server's timed transition starts judging. It reserves one batch for the round, skips providers without a key and stops at the first complete, valid reply. Each attempt has up to six seconds within a shared 21-second budget. Authentication failures skip the rest of that provider. A failed batch skips the round and shows a short explanation. With no keys, local development offers a labelled rehearsal without points or rewards. Production skips the round.

The Worker sends the scenario, pocket item and numbered plan texts. Keep personal details out of these fields. The client cannot supply a prompt, account identifiers for other seats, provider settings or rewards. The Worker checks the seat, turn, phase, deadline, input length and one submission per seat. It validates the response size, slot coverage, booleans and two to four short lines per plan. Text filters reduce abuse, but a model can still misjudge an answer. Only the server assigns points and computes placements.

Each warm hub permits three concurrent batches, up to 12 batches per minute and four per seat per minute. These limits reset on eviction. Use provider quotas for persistent limits. If the hub loses an in-flight request, the round times out without repeating the batch. Reconnecting players rejoin the shared clock, including pauses in a verdict already being read.

## Verification

Run `node --test tests/games/fatebyai.test.mjs tests/integration/fatebyai.test.mjs` with Node 24 and localhost access. The tests exercise the judge with simulated responses and check room behaviour in an isolated Worker. For a live check, open separate browser profiles, write a custom scenario, lock in two plans and refresh one browser during judging. Compare scores and return to the room. Repeat via matchmaking with random scenarios.
