# Plan Frontier

[Open Plan Frontier](https://robdavenport.github.io/plan-frontier/) · [Try Text Arena](https://robdavenport.github.io/plan-frontier/#metric=text) · [Download the latest snapshot](https://robdavenport.github.io/plan-frontier/data.json) · [Check refresh runs](https://github.com/RobDavenport/plan-frontier/actions/workflows/pages.yml)

Which model buys the most capability on **OpenCode Go**, **OpenCode Go Plus**, **Command Code GOAT** or **pay as you go**? Plan Frontier compares the price you can achieve with a subscription against metered prices for the same models. The page runs locally in the browser. No sign-in, keys, analytics or live requests to inference providers.

## Choose a model

1. Leave all plans selected to compare subscriptions. Pick one to see the best choices on an existing plan. Select more plans to compare a subset.
2. Start with **LiveBench · Coding**, or open the benchmark picker for six different views of quality. Every view uses one score scale.
3. Open **Pricing** to set your input and cache mix. Select **My usage** for a monthly bill at a fixed volume, especially if you only use a fraction of your plan.
4. Read the **Frontier** from left to right on the cost chart. Select a dot or row to compare every route to the same model, the underlying rates, limits, break-even volume and available benchmarks. Search **All prices** for models awaiting a score.
5. Try **+ Nearby** for grey alternatives, **All** for every comparable choice or **3D** to rotate the three metrics. Each locked view recomputes the frontier. Share a link to your settings with **Share view**.

Use the mouse wheel, pinch or + and − to zoom. Drag to pan a zoomed chart or rotate 3D. Shift-drag pans in 3D. The arrow keys move the chart, 0 resets it, Enter opens a focused point and / focuses search.

## How prices work

Let **F** be the monthly fee, **A** the model-specific monthly usage allowance in dollars and **R** the provider's metered rate for one unit of work on the plan.

| Quantity | Calculation |
| --- | --- |
| Allowance multiplier | A ÷ F |
| Included units per month | A ÷ R |
| Effective unit price at full usage | R × F ÷ A |
| Bill for N units | F + max(0, N − A ÷ R) × same-provider PAYG rate |
| PAYG comparison | Lowest matching API rate among the two providers × N |

**Worked example** using published rates on 22 December 2026. For GLM-5.3 on OpenCode Go, a $10 plan buys a $200 allowance, or 20×. With 750,000 uncached input and 250,000 output tokens, the metered price is 0.75 × $1.40 + 0.25 × $4.40 = $2.15. Using all the credits brings that to **$0.1075 per million tokens**. The corresponding OpenCode API rate is $0.86, so the effective saving against PAYG is 87.5%. Below about 11.6 million tokens a month the API costs less than the $10 fee. Compare the [plan rates](https://opencode.ai/inference/go/v1/models) and [metered API](https://opencode.ai/inference/v1/models) for current prices.

- The default workload is an editable example of 75% input and 25% output with no cache hits. Cached input is a fraction of input. The mix prices uncached input, cache reads and output separately. You can also compare a single token type.
- Each full-usage estimate assumes **one model consumes the shared pool**. Using 60% of one model's allowance leaves 40% for the rest. Five-hour and weekly caps apply. Monthly estimates assume usage spread across the month and top-ups enabled. Missing overage data excludes an over-limit estimate.
- Prices are standard interactive text rates in USD before taxes or processing fees. Account eligibility, regional availability, cache writes, long contexts, tools, promotions and routing can change the bill. Model details flag known conditions. Peak/off-peak applies the chosen window to the whole workload. Current rates use the visitor's UTC clock.
- **Coding task** starts with LiveBench's aggregate coding cost divided by attempted tasks. Reprice by the mean of provider-to-benchmark input and output rate ratios when they agree within 0.5%, then apply the plan multiplier. If they disagree, token-level information is insufficient for the estimate.
- **Speed** estimates average coding output tokens divided by average inference seconds on matching task counts from the selected LiveBench release. It is a benchmark proxy shared across routes for that model. Provider-specific production throughput can differ.

## Benchmark sources

| Choice | Measure | Data |
| --- | --- | --- |
| LiveBench · Coding | Fixes to real code graded by hidden tests | [LiveBench 2.0](https://livebench.ai/) |
| Agent Arena · Code | Coding sessions in the agent capability index | [Agent Arena](https://arena.ai/leaderboard/agent/code) |
| WebDev Arena | Human preferences for generated websites | [Code Arena](https://arena.ai/leaderboard/code) |
| LiveBench · Overall | Weighted mean over available suites | [LiveBench 2.0](https://livebench.ai/) |
| Epoch AI · ECI | General capability across benchmarks | [Epoch Capabilities Index](https://epoch.ai/eci) |
| Text Arena | Style-controlled preferences for text responses | [Text Arena](https://arena.ai/leaderboard/text) |

We match normalized model names and a small set of explicit aliases. Dates, versions, fast variants and specialized harnesses remain distinct. Where Arena publishes multiple reasoning settings, the highest named effort wins in the order Max, xHigh, High, Thinking, Medium, Low, then unspecified. Ambiguous results at that setting are omitted. Model details show tested names and available uncertainty intervals. Small differences can be within uncertainty. Scores from different sources or LiveBench releases are never averaged or backfilled.

A point is on the Pareto frontier when no other eligible choice matches or beats every visible metric and improves at least one. Lower cost, higher score and higher speed are preferable. Identical coordinates share a marker. The representative prioritizes lower cost, then lower monthly commitment, then larger allowance. Coloured lines connect available choices. **Nearby** checks whether the least expensive route for another model could reach the frontier under a hypothetical 20% cost cut, 15% speed increase and a gain of 2 LiveBench or ECI points or 20 Arena points, applied together to the visible axes. Actual coordinates stay unchanged.

## Updates and provenance

[The Pages workflow](.github/workflows/pages.yml) checks public data on pushes to main, manual runs and at **02:23, 08:23, 14:23 and 20:23 UTC**. Data collection needs no paid API. New priced models can appear in All prices on the next successful check. Benchmark coverage depends on when each publisher tests a model. GitHub may delay scheduled runs or [pause them after 60 days of inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

- [OpenCode's plan feed](https://opencode.ai/inference/go/v1/models) and [API feed](https://opencode.ai/inference/v1/models) provide separate rates. Monthly fees and shorter windows come from [Go documentation](https://opencode.ai/docs/console/go/).
- [Command Code GOAT](https://commandcode.ai/docs/plans/goat) provides plan membership. The [pricing calculator](https://commandcode.ai/docs/resources/pricing-limits) provides model allowances and rates. [Usage limits](https://commandcode.ai/docs/resources/usage-limits) provide fees and window caps. Model-specific allowances already reflect the provider's credit deals.
- Results are adapted from [LiveBench](https://livebench.ai/) ([reuse terms](https://github.com/LiveBench/LiveBench#license)), [Arena's Leaderboard Dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) and [Epoch AI, Epoch Capabilities Index](https://epoch.ai/eci), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We select and match models, round results and calculate prices, throughput and frontiers. The [Geist typeface](web/geist-LICENSE.txt) is bundled under the SIL Open Font License. Independent project with no provider affiliation.

Each source is validated independently. Failed checks keep that source's last verified values and timestamp, flag the page and report the failure in Actions. A snapshot older than 24 hours also shows a warning. The build embeds the snapshot in `site/index.html`, publishes `site/data.json` and commits a fallback snapshot only when the data changes. Pull requests run offline data tests without deployment or write permissions.

## Run locally

Use Node.js 24, Python 3.13 or newer and Chrome for the browser tests. The committed catalog supports an offline build after installing dependencies.

```sh
npm ci --ignore-scripts
npm test
npm run build
npm run test:browser
npm start
```

Open [the local site](http://127.0.0.1:46127/) or open `site/index.html` directly. The HTML file is self-contained.

Only a live refresh needs the Python dependency. In a virtual environment run the following commands.

```sh
python -m pip install --only-binary=:all: -r requirements.txt
npm run refresh -- --strict
npm test
npm run build
npm run test:browser
```

Strict mode stops if any source needs fallback data. To deploy a fork, set the repository's Pages source to GitHub Actions, adjust the project links and run the workflow on main.
