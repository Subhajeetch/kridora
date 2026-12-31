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
          ? "Solid borders and a high bridge. Blast through the ground to expose lava."
          : "Thin ice over freezing water. Cross either violet edge to emerge on the other side."}
      </p>
    </div>
  ),
);
