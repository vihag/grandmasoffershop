const assert = (condition, message = "Assertion failed") => { if (!condition) throw Error(message); };
const equal = (a, b) => assert(JSON.stringify(a) === JSON.stringify(b), `Got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`);
const near = (a, b, tolerance) => assert(Math.abs(a - b) <= tolerance, `${a} differs from ${b}`);
const { OFFERS, POLICIES, rng, beta, makeEnvironment, makePolicy, makeRun } =
  typeof require === "function" ? require("./bandit.js") : globalThis.OfferShop;
const report = typeof print === "function" ? print : console.log;
let passed = 0;
function test(name, check) { check(); passed++; report(`ok ${passed} - ${name}`); }

test("Unknown policy IDs fail before any random draws or simulation steps", () => {
  for (const id of ["contex", "", undefined, "toString"]) {
    let draws = 0, error;
    try { makePolicy(id, () => { draws++; return 0; }); } catch (caught) { error = caught; }
    assert(error instanceof RangeError && error.message === `Unknown policy: ${id}`);
    equal(draws, 0);
    error = null;
    try { makeRun(42, ["random", id]); } catch (caught) { error = caught; }
    assert(error instanceof RangeError && error.message === `Unknown policy: ${id}`);
  }
});

test("Duplicate policy IDs cannot silently collapse comparison entries", () => {
  for (const ids of [["random", "random"], ["context", "random", "context"]]) {
    let error;
    try { makeRun(42, ids); } catch (caught) { error = caught; }
    assert(error instanceof RangeError && error.message === "Policy IDs must be unique");
  }
});

test("Unknown symbols, objects, and sparse selections still fail with RangeError", () => {
  const rejects = (create, message) => {
    let error;
    try { create(); } catch (caught) { error = caught; }
    assert(error instanceof RangeError, `Expected RangeError, got ${error && error.name}`);
    equal(error.message, message);
  };
  const symbol = Symbol("typo");
  const nullToString = JSON.parse('{"toString":null}');
  const throwingToString = { toString() { throw Error("toString should not be called"); } };
  rejects(() => makePolicy(symbol, () => 0), "Unknown policy: Symbol(typo)");
  rejects(() => makeRun(42, [symbol]), "Unknown policy: Symbol(typo)");
  for (const [id, label] of [[nullToString, "object"], [throwingToString, "object"], [["random"], "object"],
    [() => "random", "function"], [null, "null"], [7, "7"]]) {
    rejects(() => makePolicy(id, () => 0), `Unknown policy: ${label}`);
    rejects(() => makeRun(42, ["random", id]), `Unknown policy: ${label}`);
  }
  rejects(() => makeRun(42, [, "random"]), "Unknown policy: undefined");
  rejects(() => makeRun(42, ["random", , "context"]), "Unknown policy: undefined");
  rejects(() => makeRun(42, Array(2)), "Policy IDs must be unique");
  rejects(() => makeRun(42, [, undefined]), "Policy IDs must be unique");
});

test("Valid subsets and reordered policies preserve each policy's seeded history", () => {
  const ids = POLICIES.map(policy => policy.id);
  const runs = [makeRun(42), makeRun(42, [...ids].reverse()), makeRun(42, ["context", "random"])];
  for (let t = 0; t < 100; t++) {
    runs.forEach(run => run.step());
    for (const run of runs.slice(1)) {
      equal(run.shopper, runs[0].shopper);
      for (const [id, entry] of Object.entries(run.entries)) {
        const expected = runs[0].entries[id];
        equal(entry.last, expected.last);
        equal(entry.purchases, expected.purchases);
        equal(entry.regret, expected.regret);
        equal(entry.policy.counts, expected.policy.counts);
        equal(entry.policy.wins, expected.policy.wins);
        equal(entry.policy.coefficients(), expected.policy.coefficients());
      }
    }
  }
  const empty = makeRun(42, []);
  empty.step();
  equal(empty.round, 1);
  equal(empty.entries, {});
});

test("RFM changes the best offer; probabilities stay in range at every extreme", () => {
  const winners = new Set();
  for (const r of [-1, 1]) for (const f of [-1, 1]) for (const m of [-1, 1]) {
    const probs = OFFERS.map(({ weights: [a, b, c, d] }) => a + b * r + c * f + d * m);
    assert(probs.every(p => p >= 0 && p <= 1));
    winners.add(probs.indexOf(Math.max(...probs)));
  }
  equal(winners.size, 4);
});

test("Environment is repeatable, seed-sensitive, in range, and binary", () => {
  const a = makeEnvironment(42), b = makeEnvironment(42), c = makeEnvironment(43);
  assert(JSON.stringify(a()) !== JSON.stringify(c()));
  b();
  for (let i = 0; i < 500; i++) {
    const customer = a();
    equal(customer, b());
    const { days, visits, spend } = customer.shopper;
    assert(days >= 1 && days <= 90 && visits >= 1 && visits <= 12 && spend >= 10 && spend <= 200);
    assert(customer.outcomes.every(x => x === 0 || x === 1));
    near(customer.x[1], (91 - 2 * days) / 89, 1e-14);
  }
});

test("ε-Greedy tries each arm, explores on low draw, otherwise picks empirically best", () => {
  let value = 0;
  const p = makePolicy("epsilon", () => value);
  for (let i = 0; i < 4; i++) {
    equal(p.choose([]).arm, i);
    p.update(i, [], Number(i === 1));
  }
  let draws = [0.05, 0.74];
  const explore = makePolicy("epsilon", () => draws.shift());
  for (let i = 0; i < 4; i++) explore.update(i, [], Number(i === 1));
  equal(explore.choose([]).arm, 2);
  value = 0.15;
  equal(p.choose([]).arm, 1);
});

test("UCB1 bonus favors less-tried arms when rates are equal", () => {
  const p = makePolicy("ucb", () => 0);
  for (let i = 0; i < 4; i++) {
    equal(p.choose([]).arm, i);
    p.update(i, [], 0);
  }
  for (let i = 0; i < 3; i++) p.update(i, [], 0);
  equal(p.choose([]).arm, 3);
});

test("Beta sampler agrees with analytical moments; Thompson responds to real binary updates", () => {
  const next = rng(1035);
  for (const [a, b] of [[1, 1], [2, 5], [18, 3]]) {
    const draws = Array.from({ length: 20000 }, () => beta(a, b, next));
    assert(draws.every(x => x > 0 && x < 1));
    const mean = draws.reduce((s, v) => s + v, 0) / draws.length;
    const variance = draws.reduce((s, v) => s + (v - mean) ** 2, 0) / draws.length;
    near(mean, a / (a + b), .007);
    near(variance, a * b / ((a + b) ** 2 * (a + b + 1)), .003);
  }
  const p = makePolicy("thompson", rng(299));
  for (let i = 0; i < 30; i++) for (let j = 0; j < 4; j++) p.update(j, [], Number(j === 2));
  assert(Array.from({ length: 100 }, () => p.choose([]).arm).filter(i => i === 2).length >= 99);
});

test("LinUCB learns opposite preferences for two synthetic contexts", () => {
  const p = makePolicy("context", rng(55));
  const recent = [1, 1, 0, 0], lapsed = [1, -1, 0, 0];
  p.coefficients().forEach(weights => equal(weights, [0, 0, 0, 0]));
  p.update(0, recent, 1);
  // Direct solution for I + xxᵀ when x = [1,1,0,0].
  const weights = p.coefficients();
  near(weights[0][0], 1 / 3, 1e-14);
  near(weights[0][1], 1 / 3, 1e-14);
  equal(weights[1], [0, 0, 0, 0]);
  for (let i = 0; i < 30; i++) {
    p.update(0, recent, 1); p.update(0, lapsed, 0);
    p.update(1, recent, 0); p.update(1, lapsed, 1);
  }
  equal(p.choose(recent).arm, 0);
  equal(p.choose(lapsed).arm, 1);
});

test("Random allocation remains uniform despite lopsided past feedback", () => {
  const p = makePolicy("random", rng(7444)), counts = [0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) {
    const { arm } = p.choose([1, .5, 1, 0]);
    counts[arm]++; p.update(arm, [], Number(arm === 0));
  }
  counts.forEach(n => near(n, 5000, 240));
});

test("Parallel runs consume the same potential outcomes and update one arm per policy per shopper", () => {
  const run = makeRun(42), randomOnly = makeRun(42, ["random"]), replay = makeRun(42);
  const customer = makeEnvironment(42);
  const ids = POLICIES.map(p => p.id);
  const sums = Object.fromEntries(ids.map(id => [id, 0]));
  for (let t = 1; t <= 2000; t++) {
    run.step(); randomOnly.step(); replay.step();
    const { outcomes, probabilities, shopper } = customer();
    equal(run.shopper, shopper);
    equal(run.entries.random.last, randomOnly.entries.random.last);
    ids.forEach(id => {
      const e = run.entries[id];
      equal(e.last, replay.entries[id].last);
      equal(e.last.reward, outcomes[e.last.arm]);
      equal(e.policy.counts.reduce((s, x) => s + x, 0), t);
      equal(e.policy.wins.reduce((s, x) => s + x, 0), e.purchases);
      sums[id] += Math.max(...probabilities) - probabilities[e.last.arm];
      near(e.regret, sums[id], 1e-10);
    });
  }
  equal(run.entries.random.purchases, 564);
  assert(run.entries.context.purchases > run.entries.random.purchases);
});

report(`${passed} numerical and simulation checks passed`);
