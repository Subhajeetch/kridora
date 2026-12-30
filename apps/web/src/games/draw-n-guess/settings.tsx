import { defineSettings } from "../define-settings";
import { GUESS_SECONDS } from "@kridora/shared";
import { Stepper, Options, Toggle } from "../settings-controls";
const styles = { either: "Either", draw: "Draw", write: "Write" };
const count = (n: number, label: string) =>
  n + " " + label + (n === 1 ? "" : "s");
export default defineSettings(
  "draw-n-guess",
  (s) => [
    count(s.rounds, "round"),
    s.seconds + "s per word",
    count(s.choices, "choice"),
    count(s.hints, "hint"),
    s.mode === "either" ? "Draw or write" : styles[s.mode] + " only",
    s.custom ? "Custom words on" : "Custom words off",
  ],
  (s, change) => (
    <div className="space-y-2">
      <Stepper
        label="Rounds"
        value={s.rounds}
        min={1}
        max={5}
        onChange={(rounds) => change({ ...s, rounds })}
      />
      <Stepper
        label="Time per word"
        value={GUESS_SECONDS.indexOf(s.seconds)}
        min={0}
        max={GUESS_SECONDS.length - 1}
        display={s.seconds + "s"}
        onChange={(i) => change({ ...s, seconds: GUESS_SECONDS[i]! })}
      />
      <Stepper
        label="Word choices"
        value={s.choices}
        min={2}
        max={6}
        onChange={(choices) => change({ ...s, choices })}
      />
      <Stepper
        label="Letter hints"
        value={s.hints}
        min={0}
        max={3}
        hint={
          s.hints
            ? "Every " + Number((s.seconds / (s.hints + 1)).toFixed(2)) + "s"
            : ""
        }
        onChange={(hints) => change({ ...s, hints })}
      />
      <Options
        label="Clue style"
        values={["either", "draw", "write"] as const}
        value={s.mode}
        format={(mode) => styles[mode]}
        onChange={(mode) => change({ ...s, mode })}
      />
      <Toggle
        label="Allow custom words"
        checked={s.custom}
        onChange={(custom) => change({ ...s, custom })}
      />
    </div>
  ),
);
