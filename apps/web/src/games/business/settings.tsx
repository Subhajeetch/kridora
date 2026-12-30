import { defineSettings } from "../define-settings";
import { Options } from "../settings-controls";
const cash = (amount: number) => "$" + amount.toLocaleString("en-US");
export default defineSettings(
  "business",
  (s) => [
    cash(s.targetNetWorth) + " goal",
    cash(s.startingCash) + " starting cash",
  ],
  (s, change) => (
    <div className="space-y-4">
      <Options
        label="Target net worth"
        value={s.targetNetWorth}
        values={[3000, 5000, 7000, 10000] as const}
        format={(n) => "$" + n / 1000 + "k"}
        onChange={(targetNetWorth) => change({ ...s, targetNetWorth })}
      />
      <Options
        label="Starting cash"
        value={s.startingCash}
        values={[1000, 1500, 2000] as const}
        format={cash}
        onChange={(startingCash) => change({ ...s, startingCash })}
      />
    </div>
  ),
);
