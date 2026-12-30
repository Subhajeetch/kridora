// Node 24. Override assumptions with a JSON object as the first argument.
const a = {
  hours: 3,
  minutes: 15,
  players: 4,
  busyFraction: 0.2,
  inputHz: 30,
  lightHz: 0.04,
  heartbeatSeconds: 25,
  reconnects: 0.15,
  lobbyFrames: 5,
  chat: 6,
  deadlines: 20,
  checkpointsSeconds: 15,
  controlCalls: 2,
  routeCalls: 3,
  lightPollFraction: 0.5,
  handlerMs: 5,
  coldStartsPerHour: 4,
  roomKB: 64,
  d1ReadsPerSeat: 40,
  d1WritesPerSeat: 14,
  historyKB: 12,
  ...JSON.parse(process.argv[2] ?? "{}"),
};
console.log(a);
const limits = {
  worker: 100000,
  doReq: 100000,
  GBs: 13000,
  read: 5e6,
  write: 1e5,
  doMB: 5000,
  largestObjectMB: 1000,
  d1Read: 5e6,
  d1Write: 1e5,
  d1MB: 500,
  d1AccountMB: 5000,
};
const result = [];
for (const peak of [1, 5, 10, 25, 50]) {
  const seconds = a.hours * 3600,
    length = a.minutes * 60,
    rounds = seconds / length;
  const busy = Math.round(peak * a.busyFraction),
    light = peak - busy,
    matches = peak * rounds,
    seats = matches * a.players;
  const inputs = Math.round(
    seconds * a.players * (busy * a.inputHz + light * a.lightHz),
  );
  for (const policy of "ABCD") {
    const legacy = policy === "A";
    const isolated = policy === "D" ? peak : policy === "C" ? busy : 0;
    // Isolated clients retain their social socket and upgrade a second one.
    const routedSeats = isolated * rounds * a.players;
    const extraUpgrades = Math.ceil(routedSeats * (1 + a.reconnects));
    const upgrades = Math.ceil(seats * (1 + a.reconnects)) + extraUpgrades;
    const beats =
      (seats + routedSeats) * Math.floor(length / a.heartbeatSeconds);
    const frames = inputs + beats + seats * a.lobbyFrames + a.chat * matches;
    const rpc =
      matches * (a.controlCalls + a.players) +
      isolated * rounds * a.routeCalls +
      (legacy ? upgrades : 0);
    const wakes = light * rounds * a.deadlines;
    const alarms = matches + (legacy ? 0 : wakes);
    const checkpoints = legacy ? 0 : (busy * seconds) / a.checkpointsSeconds;
    const mutations =
      matches * (a.players * 2 + 3) +
      seconds * a.players * light * a.lightHz +
      wakes +
      matches; // One maintenance mutation per match
    const write = legacy
      ? 2 * mutations + alarms
      : mutations +
        checkpoints +
        matches * (a.chat + 2) +
        upgrades * 2 +
        alarms +
        2 * matches;
    const owners = 1 + isolated;
    const read = Math.ceil(
      a.coldStartsPerHour * a.hours * (legacy ? 2 : peak + owners * 3) +
        (legacy ? 0 : 2 * upgrades),
    );
    const continuous = legacy
      ? Number(busy > 0 || light * a.lightPollFraction > 0)
      : isolated
        ? busy
        : Number(busy > 0);
    const overhead =
      ((frames - beats + upgrades + rpc + alarms) * a.handlerMs) / 1000;
    const row = {
      policy,
      peak,
      busy,
      matches,
      seats,
      upgrades,
      inputs,
      beats,
      frames,
      rpc,
      alarms,
      checkpoints,
      worker: 2 * upgrades + matches * a.controlCalls,
      doReq: Math.ceil(frames / 20 + upgrades + rpc + alarms),
      GBs: Math.ceil(
        0.128 *
          Math.min(
            owners * 86400,
            continuous * seconds +
              (continuous
                ? Math.max(
                    0,
                    overhead -
                      (busy * seconds * a.players * a.inputHz * a.handlerMs) /
                        1000,
                  )
                : overhead),
          ),
      ),
      read,
      write,
      doMB: (peak * a.roomKB) / 1000,
      largestObjectMB: (Math.max(1, peak - isolated) * a.roomKB) / 1000,
      d1Read: seats * a.d1ReadsPerSeat + extraUpgrades,
      d1Write: seats * a.d1WritesPerSeat,
      d1MB: (matches * a.historyKB) / 1000,
      d1AccountMB: (matches * a.historyKB) / 1000,
    };
    result.push(row);
  }
}
console.log(
  "Daily ceilings (MB columns show live DO estimate / daily D1 growth against one empty DB)",
  limits,
);
console.table(result);
console.table(
  result.map((r) => ({
    policy: r.policy,
    peak: r.peak,
    ...Object.fromEntries(
      Object.entries(limits).map(([k, v]) => [
        k,
        +((100 * r[k]) / v).toFixed(2),
      ]),
    ),
  })),
);
