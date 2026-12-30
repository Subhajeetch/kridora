import { defineSettings } from "../define-settings";
import { Stepper, Options } from "../settings-controls";
const maps = { ridge: "Ember Ridge", drift: "Polar Drift" };
export default defineSettings(
  "tank",
  (s) => [s.rounds + (s.rounds === 1 ? " round" : " rounds"), maps[s.map]],
  (s, change) => (
    <div className="space-y-3">
      <Stepper
        label="Rounds"
        value={s.rounds}
        min={1}
        max={10}
        onChange={(rounds) => change({ ...s, rounds })}
      />
      <Options
        label="Map"
        values={["ridge", "drift"] as const}
        value={s.map}
        format={(map) => maps[map]}
        onChange={(map) => change({ ...s, map })}
      />
      <p className="text-xs text-muted-foreground">
        {s.map === "ridge"
          ? "Sheltered ledges and a breakable high bridge."
          : "Open ice fields. Cross either violet edge to emerge on the other side."}
      </p>
    </div>
  ),
);
