# Grandma’s Offer Shop

An interactive browser demo of learning which offer to send. **Question:** On this synthetic shop’s data, which online strategy generates more purchases than choosing an offer uniformly at random? **Primary metric:** observed purchases per 100 shoppers. **Secondary metric:** cumulative expected regret, computed from the simulator’s hidden probabilities.

## Run it

Extract the source ZIP and open `index.html` in a modern browser, or serve its directory locally with Python 3:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Open [http://127.0.0.1:8765/](http://127.0.0.1:8765/). The app needs no build, package installation, service, or external network request.

1. Choose a strategy to inspect. All five policies still run on every shopper, so switching the view preserves the run.
2. Select **Next shopper** to see one visit, the shopper’s recency, frequency and monetary value (RFM), the offer picked and its binary outcome. **Play** and **Pause** animate the rounds. **+100** and **+1,000** stop playback and advance in batches.
3. In **What’s on offer?**, look at how often the selected strategy sent each offer and how many of those sends led to purchases. The highlighted offer is the latest one chosen.
4. In the scoreboard, compare the current run’s observed results. Near zero shoppers, rates jump around; that is not evidence of an advantage. **Reset** replays the current seed. **Apply** switches to a new seed and resets all policies.
5. Open **Under the hood → Inspect live weights and training source**. The table shows four independently fitted sets of coefficients and their trial counts. They start at zero and update as the shop runs. The source link opens `bandit.js`, the same JavaScript the app runs.

## The actual policies and training code

`bandit.js` defines the synthetic environment (`makeEnvironment`, lines 37–52), the four learning strategies and random baseline (`makePolicy`, lines 79–121), and the experiment loop (`makeRun`, lines 123–146). `app.js` renders their current state. `experiments.js` uses the same simulation engine as the browser.

| Policy | Action rule and update |
| --- | --- |
| Random baseline | Select each of the four offers with probability ¼. Count results for display, but do not use them to choose. |
| ε-Greedy | Try each offer once, then choose uniformly with probability 0.10, otherwise choose the highest observed purchase rate. Update only the selected offer’s purchase and trial counts. |
| UCB1 | Try each offer once, then maximize mean reward plus $\sqrt{2\ln(t)/n_a}$, with $t$ prior rounds and $n_a$ trials for offer $a$. Update only the selected offer’s counts. |
| Beta-Bernoulli Thompson sampling | Start arm $a$ with $\operatorname{Beta}(1,1)$. Draw from $\operatorname{Beta}(1+s_a,1+n_a-s_a)$ per arm, where $s_a$ is observed purchases. Choose the largest draw and update only its counts. `beta` (line 68) forms a genuine Beta draw from two Gamma draws using the Marsaglia–Tsang sampler. |
| Disjoint LinUCB | Fit one ridge regression per offer, estimate reward for the current shopper, and add a feature-specific uncertainty bonus. Update only the selected offer’s regression. |

The LinUCB feature vector is $x=[1,\ 1-2(\mathrm{days}-1)/89,\ 2(\mathrm{visits}-1)/11-1,\ 2(\mathrm{spend}-10)/190-1]^\top$. The last three features are in $[-1,1]$. The first feature is the intercept. Higher normalized recency means fewer days since the last purchase.

Each arm starts with $A_a=I_4$ and $b_a=0$. Its fitted coefficients are $\theta_a=A_a^{-1}b_a$. `choose` (lines 89–106) maximizes $x^\top\theta_a + 0.35\sqrt{x^\top A_a^{-1}x}$. For chosen arm $a$ and binary outcome $y$, the model updates $A_a\leftarrow A_a+xx^\top$ and $b_a\leftarrow b_a+yx$. `update` (lines 108–120) keeps the inverse directly via Sherman–Morrison. This is selection and online fitting from scratch, not offline or neural training. From `bandit.js`:

```js
const matrix = inverse[arm], v = mv(matrix, x), denom = 1 + dot(x, v);
for (let i = 0; i < D; i++) {
  b[arm][i] += reward * x[i];
  for (let j = 0; j < D; j++) matrix[i][j] -= v[i] * v[j] / denom;
}
```

### Data and feedback boundary

Each synthetic shopper gets independent draws for days since last purchase (1–90), past visits (1–12), and past spend ($10–$200). Four fixed linear functions of normalized RFM set distinct offer probabilities. All four offers can be the best offer for some shoppers. Potential outcomes are independent Bernoulli draws conditional on that shopper, one per offer. Policies share both the shopper stream and the offer outcomes: when two policies pick the same offer in a round, they get the same result. Policy randomness uses separate seeded streams.

`makeRun` calls the policy before looking up the result for its chosen arm. An update receives the chosen arm, current features and only that arm’s binary reward. The non-contextual policies ignore features. No policy sees alternative outcomes or the true probabilities. The runner uses those probabilities only to sample outcomes and to compute cumulative expected regret: $\sum_t [\max_a p_t(a)-p_t(a_t)]$. It measures a shortfall in **expected** purchases against an ideal policy that knows the data generator, not observed missed sales.

## Experiment log

Baseline was run and recorded before the model comparison. Twelve preset seeds (`7, 13, 21, 34, 42, 55, 89, 144, 233, 377, 610, 987`) produced 2,000 shoppers per seed. Every policy saw the same 2,000 shoppers as the baseline within each seed. That’s 24,000 simulated shopper visits per policy, not 120,000 distinct shoppers. No hyperparameter sweep or model selection was done.

| Experiment | Actual setup | Mean purchases / 100 | Seed range | Mean paired gain vs. Random / 100 | Mean total expected regret |
| --- | --- | ---: | ---: | ---: | ---: |
| Baseline | Uniform random; no learning | 28.43 | 26.90–30.35 | 0.00 | 286.46 |
| ε-Greedy | Fixed ε = 0.10 | 29.02 | 26.40–31.15 | +0.59 | 276.62 |
| UCB1 | Standard exploration bonus | 28.69 | 27.35–30.50 | +0.26 | 284.24 |
| Thompson | Independent Beta(1,1) priors | 28.82 | 26.95–30.30 | +0.39 | 286.12 |
| Contextual | Disjoint LinUCB; α = 0.35; ridge λ = 1 | 40.07 | 36.70–42.05 | +11.64 | 62.95 |

LinUCB did better than random in 12 of 12 paired runs, with gains ranging from +7.95 to +14.05 purchases per 100. This is a descriptive synthetic result, not a statistical significance claim or a guarantee. The simulator gives LinUCB a good fit by making the effects linear and stable. The non-contextual policies only learn four nearly equal marginal averages and show similar rates in this sample. Real shops may have nonlinear preferences, costs, time-dependent demand, delayed rewards and no known ideal offer. LinUCB’s raw scores are not calibrated probabilities and can fall outside 0–1. This demo measures purchasing, not revenue or margin.

To reproduce the raw and aggregate CSVs with Node.js 18+:

```sh
node tests.js
node experiments.js --baseline > baseline.csv
node experiments.js --baseline --summary > baseline-summary.csv
node experiments.js > experiments.csv
node experiments.js --summary > experiments-summary.csv
```

The supplied CSVs use one schema each. On macOS, the system JavaScriptCore shell can also run these scripts:

```sh
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/A/Helpers/jsc
"$JSC" bandit.js tests.js
"$JSC" bandit.js experiments.js -- --baseline
"$JSC" bandit.js experiments.js -- --summary
```

## Droid hooks

`.factory/hooks.json` registers project hooks that Factory Droid runs automatically. The scripts live in `.factory/hooks/` (Python 3, no network) and each appends one line to `.factory/hooks/hook-log.txt` (gitignored).

| Event | Trigger | What it does |
| --- | --- | --- |
| `SessionStart` | Session starts, resumes, clears or compacts | Adds a project note for Droid: what the repo is, how to run the tests, and that the CSVs are generated. |
| `PreToolUse` | `Execute`, `Create`, `Edit`, `ApplyPatch` | Blocks `rm -rf` and hand edits to `experiments*.csv` / `baseline*.csv` (exit 2 with a reason Droid sees). |
| `PostToolUse` | `Create`, `Edit`, `ApplyPatch` on `bandit.js` | Runs `node tests.js` (or the JavaScriptCore fallback) and reports PASS to Droid, or blocks with the failing output. |
| `Stop` | Droid finishes a turn | Logs the tool-call count and duration. Never blocks. |

To turn them off locally, set `"hooksDisabled": true` under `hooks` in `.factory/settings.local.json`.

## Validation

- **8 numerical checks passed:** synthetic bounds and preference differences, seed replay, both ε-Greedy branches, UCB1 exploration, analytical Beta moments, LinUCB coefficients and context-sensitive learning, uniform random, and paired chosen-action feedback and regret accounting.
- Independent audit found no leakage or scripted decisions. An independent matrix solver matched **20,000 LinUCB decisions**.
- **25 Chromium DOM checks passed** with no uncaught errors. The checks covered rounds, playback, fast-forward, reset and seed changes, mode switching, the scoreboard and separate regret, live weights, the actual source link, and no horizontal overflow at 1,280 and 360 px. `browser-check.js` can be run in DevTools on a fresh locally served app.
- Browser automation executed DOM events in the Factory Chromium pane. The pane was hidden, so it rejected both simulated physical mouse input and screenshot capture. The DOM checks do not cover pointer hit testing or a complete assistive-technology audit.
