import { defineSettings } from "../define-settings";
import { Options, Stepper } from "../settings-controls";

const modes = { choose: "Take turns picking", random: "Random" };
export default defineSettings(
  "fatebyai",
  (s) => [
    s.rounds + (s.rounds === 1 ? " round" : " rounds"),
    s.seconds + "s",
    modes[s.scenarios],
  ],
  (s, change) => (
    <div className="space-y-3">
      <Stepper
        label="Rounds"
        value={s.rounds}
        min={1}
        max={8}
        onChange={(rounds) => change({ ...s, rounds })}
      />
      <Options
        label="Time to write"
        values={[30, 45, 60, 90] as const}
        value={s.seconds}
        format={(v) => v + "s"}
        onChange={(seconds) => change({ ...s, seconds })}
      />
      <Options
        label="Scenarios"
        values={["choose", "random"] as const}
        value={s.scenarios}
        format={(v) => modes[v]}
        onChange={(scenarios) => change({ ...s, scenarios })}
      />
      <p className="text-xs text-muted-foreground">
        {s.scenarios === "choose"
          ? "Each round, one player has 25 seconds to pick a card or write a scenario."
          : "Pip deals a fresh scenario each round."}{" "}
        Scenarios and plans go to an AI judge. Leave personal details out.
      </p>
    </div>
  ),
);
