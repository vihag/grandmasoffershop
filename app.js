(() => {
  "use strict";
  const { OFFERS, POLICIES, makeRun } = globalThis.OfferShop;
  const $ = id => document.getElementById(id);
  const number = new Intl.NumberFormat("en-US");
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const format = n => number.format(n);
  const icon = id => `<svg class="icon" aria-hidden="true"><use href="#${id}"/></svg>`;
  const dash = "–";
  let seed = 42;
  let selected = "epsilon";
  let run = makeRun(seed);
  let timer = null;

  $("strategies").innerHTML = POLICIES.map(p =>
    `<div><input class="sr-only" type="radio" name="strategy" id="mode-${p.id}" value="${p.id}"${p.id === selected ? " checked" : ""}>
    <label for="mode-${p.id}"><span class="strategy-check" aria-hidden="true">✓</span>${p.label}</label></div>`).join("");

  $("offers").innerHTML = OFFERS.map(offer => `<article class="offer-row" id="offer-${offer.id}">
    <span class="offer-icon ${offer.id}">${icon(offer.id)}</span>
    <div><p class="offer-name">${offer.name}</p><p class="offer-pitch">${offer.pitch}</p></div>
    <div><span class="offer-counts"></span><span class="bar" aria-hidden="true"><span></span></span></div>
  </article>`).join("");

  $("comparison-rows").innerHTML = POLICIES.map(p => `
    <tr data-id="${p.id}">
      <th scope="row">${p.label}</th>
      <td><div class="rate-cell"><b></b><span class="bar" aria-hidden="true"><span></span></span></div></td>
      <td class="delta"></td><td class="regret"></td>
    </tr>`).join("");

  const shelves = OFFERS.map(o => {
    const row = $(`offer-${o.id}`);
    return [row, row.querySelector(".offer-counts"), row.querySelector(".bar > span")];
  });
  const results = POLICIES.map(p => {
    const row = document.querySelector(`tr[data-id="${p.id}"]`);
    return [row, row.querySelector("b"), row.querySelector(".bar > span"), row.querySelector(".delta"), row.querySelector(".regret")];
  });
  function signed(n) {
    const abs = Math.abs(n).toFixed(1);
    return abs === "0.0" ? abs : `${n > 0 ? "+" : "−"}${abs}`;
  }

  function renderWeights() {
    if (!$("live-model").open) return;
    const { policy } = run.entries.context;
    $("model-rows").innerHTML = policy.coefficients().map((weights, i) =>
      `<tr><th scope="row">${OFFERS[i].name}</th><td>${format(policy.counts[i])}</td>` +
      weights.map(w => `<td>${w.toFixed(3)}</td>`).join("") + "</tr>").join("");
  }

  function render(animate = false) {
    const { round, shopper, entries } = run;
    const mode = POLICIES.find(p => p.id === selected);
    const entry = entries[selected];
    const { last } = entry;
    $("counter").textContent = `${format(round)} ${round === 1 ? "shopper" : "shoppers"} served`;
    $("shopper").innerHTML = `<div${animate ? ' class="arrive"' : ""}>
      <p class="shopper-id">${shopper ? `Shopper #${format(round)} · Simulated visit` : "No shopper yet. Start with the next shopper."}</p>
      <dl class="rfm">
        <div><dt>Recency</dt><dd>${shopper?.days ?? dash}${shopper ? " <small>days</small>" : ""}</dd></div>
        <div><dt>Frequency</dt><dd>${shopper?.visits ?? dash}${shopper ? " <small>visits</small>" : ""}</dd></div>
        <div><dt>Monetary</dt><dd>${shopper ? dollars.format(shopper.spend) : dash}</dd></div>
      </dl></div>`;
    $("decision").innerHTML = `<div${animate ? ' class="arrive"' : ""}>
      <div class="decision-line"><strong>${last ? OFFERS[last.arm].name : mode.title}</strong>
        ${last ? `<span class="result-badge${last.reward ? "" : " no"}">${last.reward ? "Purchased" : "No purchase"}</span>` : ""}</div>
      ${last ? `<p class="why">${last.why}</p>` : ""}
      <p class="mode-copy">${mode.description}</p></div>`;
    $("shelf-tag").textContent = mode.label;
    shelves.forEach(([row, counts, bar], i) => {
      const sent = entry.policy.counts[i], bought = entry.policy.wins[i];
      row.classList.toggle("selected", last?.arm === i);
      counts.textContent = `${format(sent)} sent / ${format(bought)} bought`;
      bar.style.width = `${round ? (100 * sent / round) : 0}%`;
    });
    results.forEach(([row, value, bar, delta, regret], i) => {
      const id = POLICIES[i].id;
      const rate = round ? 100 * entries[id].purchases / round : 0;
      const change = round ? 100 * (entries[id].purchases - entries.random.purchases) / round : 0;
      row.classList.toggle("active", id === selected);
      value.textContent = round ? rate.toFixed(1) : dash;
      bar.style.width = `${rate}%`;
      delta.textContent = round ? id === "random" ? "Baseline" : signed(change) : dash;
      delta.className = `delta${round && signed(change) !== "0.0" ? change > 0 ? " delta-good" : " delta-bad" : ""}`;
      regret.textContent = round ? entries[id].regret.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : dash;
    });
    renderWeights();
  }

  function advance(count, animate, announce) {
    for (let i = 0; i < count; i++) run.step();
    render(animate);
    if (announce) {
      const { arm, reward } = run.entries[selected].last;
      $("announcement").textContent = `Shopper ${format(run.round)}: ${OFFERS[arm].name}, ${reward ? "purchased" : "no purchase"}.`;
    }
  }

  function setPlaying(playing) {
    if (timer !== null) clearInterval(timer);
    timer = playing ? setInterval(() => advance(1, true, false), 560) : null;
    $("play-button").innerHTML = `${icon(playing ? "pause" : "play")} <span>${playing ? "Pause" : "Play"}</span>`;
  }

  function reset(message) {
    setPlaying(false);
    run = makeRun(seed);
    $("seed").value = seed;
    render();
    $("announcement").textContent = message;
  }

  $("strategies").addEventListener("change", event => {
    selected = event.target.value;
    render();
  });
  $("step").addEventListener("click", () => {
    setPlaying(false);
    advance(1, true, true);
  });
  $("play-button").addEventListener("click", () => {
    if (timer === null) {
      advance(1, true, false);
      setPlaying(true);
    } else {
      setPlaying(false);
      $("announcement").textContent = `Paused at ${format(run.round)} shoppers.`;
    }
  });
  for (const n of [100, 1000]) {
    $(`plus${n}`).addEventListener("click", () => {
      setPlaying(false);
      advance(n, false, true);
    });
  }
  $("reset-button").addEventListener("click", () => reset(`Shop reset to seed ${seed}.`));
  $("seed-form").addEventListener("submit", event => {
    event.preventDefault();
    seed = $("seed").valueAsNumber || seed;
    reset(`Seed ${seed} applied. Shop reset.`);
  });
  $("live-model").addEventListener("toggle", renderWeights);
  render();
})();
