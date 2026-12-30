import { defineSettings } from "../define-settings";
import { CLUEMOJI_LIMITS } from "@kridora/shared";
import { Stepper } from "../settings-controls";
export default defineSettings(
  "cluemoji",
  (s) => [s.rounds + " rounds", s.seconds + "s per word"],
  (s, change) => (
    <div className="space-y-4">
      <Stepper
        slider
        label="Rounds"
        value={s.rounds}
        {...CLUEMOJI_LIMITS.rounds}
        onChange={(rounds) => change({ ...s, rounds })}
      />
      <Stepper
        slider
        label="Time per word"
        value={s.seconds}
        display={s.seconds + "s"}
        {...CLUEMOJI_LIMITS.seconds}
        onChange={(seconds) => change({ ...s, seconds })}
      />
    </div>
  ),
);
