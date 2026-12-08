/* Run with Node.js or macOS's jsc, as described in README.md. */
const { POLICIES, makeRun } = typeof require === "function" ? require("./bandit.js") : globalThis.OfferShop;
const output = typeof print === "function" ? print : console.log;
const seeds = [7, 13, 21, 34, 42, 55, 89, 144, 233, 377, 610, 987];
const horizon = 2000;
const args = typeof process === "object" ? process.argv.slice(2) : globalThis.arguments ?? [];
const baselineOnly = args.includes("--baseline");
const summary = args.includes("--summary");
const ids = baselineOnly ? ["random"] : ["random", ...POLICIES.filter(p => p.id !== "random").map(p => p.id)];
const values = Object.fromEntries(ids.map(id => [id, []]));
const f = n => n.toFixed(2);
if (!summary) output("seed,policy,purchases,purchases_per_100,total_expected_regret");
for (const seed of seeds) {
  const run = makeRun(seed, ids);
  while (run.round < horizon) run.step();
  for (const id of ids) {
    const { purchases, regret } = run.entries[id];
    const rate = 100 * purchases / horizon;
    values[id].push({ rate, regret });
    if (!summary) output([seed, id, purchases, f(rate), f(regret)].join(","));
  }
}
const mean = ns => ns.reduce((sum, v) => sum + v, 0) / ns.length;
if (summary) {
  output("policy,mean_purchases_per_100,min,max,mean_paired_delta_vs_random,mean_total_expected_regret");
  for (const id of ids) {
    const rates = values[id].map(v => v.rate);
    const deltas = rates.map((n, i) => n - values.random[i].rate);
    output([id, mean(rates), Math.min(...rates), Math.max(...rates), mean(deltas), mean(values[id].map(v => v.regret))].map(v =>
      typeof v === "number" ? f(v) : v).join(","));
  }
}
