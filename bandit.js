(function (root) {
  "use strict";
  const OFFERS = [
    { id: "tea", name: "Tea & Shortbread", pitch: "A warm welcome back", weights: [0.29, 0.20, -0.035, -0.045] },
    { id: "stamp", name: "Double Stamps", pitch: "A little extra for regulars", weights: [0.30, -0.04, 0.20, -0.045] },
    { id: "bundle", name: "Pantry Bundle", pitch: "A deal for bigger spenders", weights: [0.28, -0.045, -0.035, 0.19] },
    { id: "jam", name: "Jam on the House", pitch: "A perk to tempt shoppers back", weights: [0.27, -0.10, -0.085, -0.07] },
  ];
  const POLICIES = [
    { id: "epsilon", label: "ε-Greedy", title: "Mostly stick with what works.",
      description: "Try each offer once. After that, choose the best observed purchase rate 90% of the time. On the other 10%, pick any offer at random." },
    { id: "ucb", label: "UCB1", title: "Give less-tested offers a chance.",
      description: "After one try per offer, add an uncertainty bonus to each observed purchase rate. The bonus shrinks as that offer gets more trials. Pick the largest score." },
    { id: "thompson", label: "Thompson", title: "Draw a plausible rate for each offer.",
      description: "Start each offer with a uniform Beta(1,1) prior. A purchase raises its first count; a non-purchase raises its second. Sample each updated distribution and pick the highest draw." },
    { id: "context", label: "Contextual", title: "Match the offer to the shopper.",
      description: "Disjoint LinUCB estimates a purchase rate for each offer using recency, frequency and spending. It adds a bonus where that offer has little evidence for a similar shopper." },
    { id: "random", label: "Random", title: "Choose blindly, every time.",
      description: "Every offer has the same chance each round. This baseline ignores both the shopper and past purchases." },
  ];
  const EPSILON = 0.10, ALPHA = 0.35, D = 4;
  const size = OFFERS.length;
  const zeros = n => Array(n).fill(0);
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
  const mv = (matrix, x) => matrix.map(row => dot(row, x));

  function rng(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), state | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeEnvironment(seed) {
    const next = rng(seed ^ 0xABC27D1F);
    return () => {
      const shopper = {
        days: 1 + Math.floor(next() * 90),
        visits: 1 + Math.floor(next() * 12),
        spend: 10 + Math.floor(next() * 191),
      };
      const x = [1, 1 - 2 * (shopper.days - 1) / 89, 2 * (shopper.visits - 1) / 11 - 1, 2 * (shopper.spend - 10) / 190 - 1];
      const probabilities = OFFERS.map(offer => dot(offer.weights, x));
      // One independent potential outcome per offer. Every policy sees the
      // same shopper and the same draw if it picks the same offer.
      const outcomes = probabilities.map(probability => Number(next() < probability));
      return { shopper, x, probabilities, outcomes };
    };
  }

  // Marsaglia-Tsang Gamma draws; their normalized ratio is a Beta draw.
  function gamma(shape, next) {
    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      const z = Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
      const base = 1 + c * z;
      if (base <= 0) continue;
      const v = base ** 3;
      const u = 1 - next();
      if (u < 1 - 0.0331 * z ** 4 || Math.log(u) < 0.5 * z ** 2 + d * (1 - v + Math.log(v))) return d * v;
    }
  }

  function beta(a, b, next) {
    const numerator = gamma(a, next);
    return numerator / (numerator + gamma(b, next));
  }

  function highest(scores, next) {
    const best = Math.max(...scores);
    const ties = scores.flatMap((score, i) => score === best ? [i] : []);
    return ties.length === 1 ? ties[0] : ties[Math.floor(next() * ties.length)];
  }

  function makePolicy(id, next) {
    if (!POLICIES.some(policy => policy.id === id)) {
      // Objects may have throwing or non-callable toString, and symbols reject implicit coercion.
      const label = id !== null && (typeof id === "object" || typeof id === "function") ? typeof id : String(id);
      throw new RangeError(`Unknown policy: ${label}`);
    }
    const counts = zeros(size), wins = zeros(size);
    const inverse = Array.from({ length: size }, () =>
      Array.from({ length: D }, (_, i) => Array.from({ length: D }, (_, j) => Number(i === j))));
    const b = Array.from({ length: size }, () => zeros(D));
    let total = 0;
    const randomArm = () => Math.floor(next() * size);
    return {
      counts, wins,
      coefficients: () => id === "context" ? inverse.map((matrix, i) => mv(matrix, b[i])) : null,
      choose(x) {
        if (id === "random") return { arm: randomArm(), why: "Uniform random pick" };
        if (id === "context") {
          const scores = inverse.map((matrix, i) => {
            const direction = mv(matrix, x);
            return dot(b[i], direction) + ALPHA * Math.sqrt(Math.max(0, dot(x, direction)));
          });
          return { arm: highest(scores, next), why: "Highest shopper-specific score" };
        }
        if (id === "thompson") {
          const scores = wins.map((n, i) => beta(1 + n, 1 + counts[i] - n, next));
          return { arm: highest(scores, next), why: "Highest sampled purchase rate" };
        }
        const untried = counts.flatMap((n, i) => n === 0 ? [i] : []);
        if (untried.length) return { arm: untried[Math.floor(next() * untried.length)], why: "Opening trials · untried offer" };
        if (id === "epsilon" && next() < EPSILON) return { arm: randomArm(), why: "Exploring · 10% random branch" };
        const scores = wins.map((n, i) => n / counts[i] + (id === "ucb" ? Math.sqrt(2 * Math.log(total) / counts[i]) : 0));
        return { arm: highest(scores, next), why: id === "ucb" ? "Highest rate plus uncertainty bonus" : "Best observed purchase rate" };
      },
      update(arm, x, reward) {
        counts[arm]++;
        wins[arm] += reward;
        total++;
        if (id !== "context") return;
        // Sherman-Morrison update for (I + sum(x xᵀ))⁻¹.
        const matrix = inverse[arm], v = mv(matrix, x), denom = 1 + dot(x, v);
        for (let i = 0; i < D; i++) {
          b[arm][i] += reward * x[i];
          for (let j = 0; j < D; j++) matrix[i][j] -= v[i] * v[j] / denom;
        }
      },
    };
  }

  function makeRun(seed, ids = POLICIES.map(p => p.id)) {
    // Spreading turns sparse holes into undefined so map() cannot skip validating them.
    ids = [...ids];
    if (new Set(ids).size !== ids.length) throw new RangeError("Policy IDs must be unique");
    const nextCustomer = makeEnvironment(seed);
    const entries = Object.fromEntries(ids.map(id => [id, {
      policy: makePolicy(id, rng(seed ^ Math.imul(POLICIES.findIndex(p => p.id === id) + 1, 0x9E3779B9))),
      purchases: 0, regret: 0, last: null,
    }]));
    return {
      entries, round: 0, shopper: null,
      step() {
        const customer = nextCustomer();
        const best = Math.max(...customer.probabilities);
        this.round++;
        this.shopper = customer.shopper;
        for (const entry of Object.values(entries)) {
          const decision = entry.policy.choose(customer.x);
          const reward = customer.outcomes[decision.arm];
          entry.policy.update(decision.arm, customer.x, reward);
          entry.purchases += reward;
          entry.regret += best - customer.probabilities[decision.arm];
          entry.last = { ...decision, reward, round: this.round };
        }
      },
    };
  }

  const api = { OFFERS, POLICIES, EPSILON, ALPHA, rng, beta, makeEnvironment, makePolicy, makeRun };
  if (typeof module !== "undefined") module.exports = api;
  else root.OfferShop = api;
})(globalThis);
