/* Paste in DevTools on a fresh shop page, or pass to agent-browser eval --stdin. */
(async () => {
  const $ = s => document.querySelector(s);
  const click = s => $(s).click();
  const text = s => $(s).textContent.trim();
  const counter = () => text("#counter");
  const assert = (v, message) => { if (!v) throw Error(message); };
  const checks = [];
  const check = (v, message) => { assert(v, message); checks.push(message); };
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  const offerCounts = () => [...document.querySelectorAll(".offer-counts")].map(n => n.textContent).join("|");
  const select = id => click(`label[for="mode-${id}"]`);
  check(counter() === "0 shoppers served" && text("#comparison-rows b") === "–", "No fake rate at zero shoppers");
  click("#step");
  const firstShopper = text("#shopper");
  check(counter() === "1 shopper served" && firstShopper.includes("Shopper #1"), "Single round shows the new shopper and RFM");
  check(!!$(".offer-row.selected") && ["Purchased", "No purchase"].includes(text(".result-badge")), "Round highlights the selected offer and observed binary outcome");
  const firstShelf = offerCounts();
  for (const [id, label, content] of [
    ["ucb", "UCB1", "uncertainty"], ["thompson", "Thompson", "Beta(1,1)"],
    ["context", "Contextual", "RFM"], ["random", "Random", "baseline"], ["epsilon", "ε-Greedy", "90%"],
  ]) {
    select(id);
    check(counter() === "1 shopper served" && text("#shopper") === firstShopper && text("#shelf-tag") === label &&
      ($(".mode-copy").textContent.includes(content) || id === "context" && text(".mode-copy").includes("recency")) &&
      $(`tr[data-id="${id}"]`).classList.contains("active"), `${label} switches the inspection without advancing`);
  }
  check(offerCounts() === firstShelf, "Switching back restores the same offer history");
  click("#play-button");
  check(text("#play-button") === "Pause", "Play changes the control to Pause");
  await pause(1150);
  click("#play-button");
  const frozen = counter();
  check(Number(frozen.split(" ")[0]) > 2 && text("#play-button") === "Play", "Play advances multiple rounds and Pause changes the control back");
  await pause(700);
  check(counter() === frozen, "Paused run does not advance");
  click("#play-button");
  click("#reset-button");
  await pause(650);
  check(counter() === "0 shoppers served" && text("#play-button") === "Play", "Reset during play clears results and stops the timer");
  click("#step");
  check(text("#shopper") === firstShopper && offerCounts() === firstShelf, "Reset replays seed 42 exactly");
  $("#seed").value = 43;
  click("#seed-form button");
  click("#step");
  check(text("#shopper") !== firstShopper, "Applying another seed starts a different stream");
  $("#seed").value = -1;
  click("#seed-form button");
  check(!$("#seed").validity.valid && counter() === "1 shopper served", "Out-of-range seed cannot reset the run");
  $("#seed").value = 42;
  click("#seed-form button");
  click("#plus100");
  check(counter() === "100 shoppers served", "+100 feeds 100 rounds to every policy");
  click("#reset-button");
  click("#plus1000");
  click("#plus1000");
  select("context");
  const actual = ["epsilon", "ucb", "thompson", "context", "random"].map(id => text(`tr[data-id="${id}"] b`));
  check(counter() === "2,000 shoppers served" && actual.join(",") === "29.1,29.7,29.4,40.9,28.2",
    "+1,000 and final scoreboard reproduce seed-42 offline results");
  check(text('tr[data-id="context"] .regret') === "44.6" && text('tr[data-id="random"] .regret') === "280.8",
    "Expected regret is separate and matches offline results");
  click("#live-model summary");
  await pause(80);
  check($("#live-model").open && $("#model-rows").rows.length === 4 &&
    [...$("#model-rows").rows].some(row => Number(row.cells[2].textContent) !== 0) &&
    [...$("#model-rows").rows].reduce((n, row) => n + Number(row.cells[1].textContent.replaceAll(",", "")), 0) === 2000,
    "Under the hood shows four live fitted coefficient rows and 2,000 chosen-action trials");
  const source = await fetch($("#live-model a").href).then(response => response.text());
  check(source.includes("Sherman-Morrison") && source.includes("function makePolicy"), "Source link serves the actual policy and training implementation");
  click("#live-model summary");
  for (const width of [1280, 360]) {
    const frame = document.createElement("iframe");
    frame.style.cssText = `position:fixed;top:0;left:0;width:${width}px;height:640px;opacity:0;pointer-events:none;border:0`;
    frame.src = "./";
    const loaded = new Promise(resolve => { frame.onload = resolve; });
    document.body.append(frame);
    try {
      await loaded;
      const doc = frame.contentDocument;
      doc.querySelector("#plus1000").click();
      check(doc.defaultView.innerWidth === width && doc.documentElement.scrollWidth <= width &&
        doc.querySelector("#counter").textContent.includes("1,000"), `${width}px viewport renders and handles fast-forward without horizontal overflow`);
      check(doc.defaultView.getComputedStyle(doc.querySelector(".workbench")).gridTemplateColumns.split(" ").length === (width === 360 ? 1 : 2),
        `Workbench has the expected columns at ${width}px`);
    } finally { frame.remove(); }
  }
  return { passed: checks.length, checks, actual };
})()
