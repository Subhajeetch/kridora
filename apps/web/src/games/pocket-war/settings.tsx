import { defineSettings } from "../define-settings";
import { POCKET_WAR_LIMITS } from "./types";
import { Stepper, Options, Toggle } from "../settings-controls";
const time = (ms: number) => (ms ? ms / 1000 + "s" : "Off");
export default defineSettings(
  "pocket-war",
  (s) => [
    s.lives + " lives",
    time(s.respawnMs) + " respawn",
    s.shieldMs ? time(s.shieldMs) + " shield" : "No shield",
    s.startingGrenades + (s.startingGrenades === 1 ? " grenade" : " grenades"),
    s.regenerateHealth ? "Health recovery on" : "Health recovery off",
    s.infiniteFuel ? "Infinite fuel" : "Normal fuel",
  ],
  (s, change) => (
    <div className="space-y-3">
      <Stepper
        slider
        label="Lives per player"
        min={POCKET_WAR_LIMITS.MIN_LIVES}
        max={POCKET_WAR_LIMITS.MAX_LIVES}
        value={s.lives}
        onChange={(lives) => change({ ...s, lives })}
      />
      <Options
        label="Respawn delay"
        values={[1000, 3000, 5000] as const}
        value={s.respawnMs}
        format={time}
        onChange={(respawnMs) => change({ ...s, respawnMs })}
      />
      <Options
        label="Spawn shield"
        values={[0, 2200, 4000] as const}
        value={s.shieldMs}
        format={time}
        onChange={(shieldMs) => change({ ...s, shieldMs })}
      />
      <Stepper
        label="Grenades per spawn"
        min={0}
        max={POCKET_WAR_LIMITS.MAX_GRENADES}
        value={s.startingGrenades}
        onChange={(startingGrenades) => change({ ...s, startingGrenades })}
      />
      <div className="divide-y divide-border border-t border-border">
        <Toggle
          label="Health recovery"
          checked={s.regenerateHealth}
          onChange={(regenerateHealth) => change({ ...s, regenerateHealth })}
        />
        <Toggle
          label="Infinite jetpack fuel"
          checked={s.infiniteFuel}
          onChange={(infiniteFuel) => change({ ...s, infiniteFuel })}
        />
      </div>
    </div>
  ),
);
