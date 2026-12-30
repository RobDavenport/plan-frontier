# Plan Frontier

[Open Plan Frontier](https://robdavenport.github.io/plan-frontier/) · [Direct API list prices](https://robdavenport.github.io/plan-frontier/#table=direct) · [Try Text Arena](https://robdavenport.github.io/plan-frontier/#metric=text) · [Download the latest snapshot](https://robdavenport.github.io/plan-frontier/data.json) · [Check refresh runs](https://github.com/RobDavenport/plan-frontier/actions/workflows/pages.yml)

Which model buys the most capability on **Command Code**, **Fireworks Nexus**, **OpenCode**, **OpenKodo**, **RouterPlus**, **Vercel Token Pass**, **Xiaomi MiMo** or **pay as you go**? Plan Frontier compares the price you can achieve with a subscription against metered prices for the same models. The page runs locally in the browser. No sign-in, keys, analytics or live requests to inference providers.

[Compare MiniMax M4, SubQ Savant 1.5 and Kimi K3.1 Pro](https://robdavenport.github.io/plan-frontier/#pins=minimax-m-4,subq-savant-1-5,kimi-k-3-1-pro) · [Show the frontier alone](https://robdavenport.github.io/plan-frontier/#filter=front)

## Choose a model

1. Leave **All plans** selected or choose one or more providers. Open **Choose plans** (**Plans** on a phone) to compare individual tiers. Subscription providers appear alphabetically. Only the metrics on the chart determine the frontier.
2. Start with **LiveBench · Coding** for estimated cost per attempt vs. coding score. Choose [Agent Arena · Plans](https://robdavenport.github.io/plan-frontier/#metric=arenaPlans) to estimate subscription costs from observed output, [Agent Arena · Tasks](https://robdavenport.github.io/plan-frontier/#metric=arenaTasks) for reported medians, or [Pi · App builds](https://robdavenport.github.io/plan-frontier/#metric=runs&filter=all) for measured token counts, wall time and cost per passing build. Use **All** to see dominated models too.
3. Open **Pricing**. Choose **Full allowance** for the price at full use, **My usage** for a monthly bill at a fixed volume or **Heavy usage** to see how your work schedule affects limits and top-ups. Token units restore the editable mix or single-token rates and throughput.
4. Read the **Frontier** from left to right on the cost chart. Select a dot or row to compare every route to the same model, the underlying rates, limits, break-even volume and available benchmarks. Search **All prices** for models awaiting a score.
5. Choose **Compare models** or + next to a model in the price table. Pinned rows show the least expensive priced route under your filters. Rings mark the selected models on the chart. **Only selected** recalculates the frontier within your list. A model without the required scores can still be compared on price.
6. The default **+ Nearby** shows close offers in grey. **Frontier** shows the exact frontier and pins. **All** adds every comparable offer. **Share view** copies a link to your selection and settings.
7. In [3D](https://robdavenport.github.io/plan-frontier/#view=space), the arrows point toward lower cost, higher score and shorter time (higher throughput in token views). Choose a highlight at the top to trace a model to all three axes. Hover, focus or tap a dot for its values. Each locked view recalculates the frontier for its two metrics.

Use the mouse wheel, pinch or + and − to zoom. Drag to pan a zoomed chart or rotate 3D. Shift-drag pans in 3D. The arrow keys move the chart, 0 resets it, Enter opens a focused point and / opens model search.

Choose **Pricing → Time-based prices → [Fixed rates only](https://robdavenport.github.io/plan-frontier/#metric=arenaPlans&period=fixed)** to exclude peak pricing, night discounts and active temporary direct prices from the frontier, API references and overage calculations. Allowance windows still apply.

## Heavy usage

Open **Pricing** → [Heavy usage](https://robdavenport.github.io/plan-frontier/#usage=heavy) to try $20 of API usage every three working hours, or [try $1,000 per active day](https://robdavenport.github.io/plan-frontier/#usage=heavy&spend=1000&every=0). These amounts estimate usage before discounts. They do not cap your bill.

1. Choose **Benchmark tasks** for equal attempts across models. The other options compare equal millions of tokens, equal API spend per model, or tokens bought with a reference API budget. Dollar budgets use the standard direct rate or the lowest complete reseller quote.
2. Set an interval of 1 to 24 working hours or choose per active day. Usage spreads evenly across working hours. The default is eight hours a day from 09:00 UTC, Monday to Friday. The workweek starts on Monday and runs for the number of days you choose.
3. Pick a billing start date. The work start hour also sets the billing start in UTC. The month ends at the same hour on the corresponding date next month, or its last day if shorter. The **Scheduled rates** setting applies peak and off-peak rates hour by hour. Choose a fixed period to apply its rates throughout.

The monthly bill includes the plan fee and same-provider top-ups beyond the five-hour, weekly or monthly limits. Paid fallback is assumed to be enabled and funded. Metered routes charge for all usage plus any membership fee. Divide by attempted tasks (or millions of tokens) for the effective price. Coverage is the share of usage paid for by the plan. Savings compare the bill with the cheapest metered API route for the same workload.

**Tasks/mo** under Full allowance is the monthly budget divided by the attempt price, an upper bound. Under [scheduled usage](https://robdavenport.github.io/plan-frontier/#usage=heavy&basis=tasks), each reset window limits the uniform hourly pace to its allowance divided by the sum of active hourly task prices in that window. Multiply the tightest pace by active hours to get capacity without overage. These are fractional budget equivalents. Bursts, task variability, concurrent execution limits and cache misses can change actual capacity.

- [Command Code](https://commandcode.ai/docs/resources/usage-limits) starts five-hour and seven-day windows at first use. [Max](https://commandcode.ai/docs/plans/max) has absolute dollar caps within these windows. See the [pricing calculator](https://commandcode.ai/docs/resources/pricing-limits) for model allowances and rates.
- [OpenCode](https://opencode.ai/docs/console/go/) starts the five-hour window at first use and resets the week on Monday at 00:00 UTC.
- [OpenKodo](https://openkodo.ai/docs/billing) anchors both windows to the billing start.
- [Vercel Token Pass](https://vercel.com/docs/ai-gateway/token-pass) uses a team-wide monthly pool. The $5 pass caps each five-hour window at 20% starting at first use. The $20 Plus pass has only a monthly cap. Both use flat DeepSeek off-peak rates around the clock. The calculator assumes **Restrict to Token Pass only**. Standard credentials can fall back to paid AI Gateway credits at the serving provider’s rates. Pass prices and allowances refresh from the [official tables](https://vercel.com/docs/ai-gateway/token-pass.md).
- [Xiaomi MiMo](https://mimo.mi.com/docs/en-US/price/token-plan) stops at the monthly credit limit. A route has no price estimate if it cannot cover the workload or a required rate is unknown.

## How prices work

Let **F** be the monthly fee, **A** the model-specific monthly usage allowance in dollars and **R** the provider's metered rate for one unit of work on the plan.

| Quantity | Calculation |
| --- | --- |
| Allowance multiplier | A ÷ F |
| Included units per month | A ÷ R |
| Effective unit price at full usage | R × F ÷ A |
| Bill for N units | F + max(0, N − A ÷ R) × same-provider PAYG rate |
| MOAT membership | Membership fee + N × member rate |
| PAYG comparison | Lowest matching direct, reseller or wallet rate × N |

**Worked example** using published rates on 22 December 2026. For GLM-5.3 on OpenCode Go, a $10 plan buys a $200 allowance, or 20×. With 750,000 uncached input and 250,000 output tokens, the metered price is 0.75 × $1.40 + 0.25 × $4.40 = $2.15. Using all the credits brings that to **$0.1075 per million tokens**. The corresponding OpenCode API rate is $0.86, so the effective saving against PAYG is 87.5%. Below about 11.6 million tokens a month the API costs less than the $10 fee. Compare the [plan rates](https://opencode.ai/inference/go/v1/models) and [metered API](https://opencode.ai/inference/v1/models) for current prices.

- The optional token mix starts at 75% input and 25% output with no cache hits. Cached input is a fraction of input. The mix prices uncached input, cache reads and output separately. You can also compare a single token type.
- Each full-usage estimate assumes **one model consumes the allowance**. In a shared pool, using 60% of one model's allowance leaves 40% for the rest. Command Code Max quotes different limits for standard and premium models. Five-hour and weekly caps apply. Monthly estimates assume usage spread across the month and top-ups enabled where supported. Missing overage data excludes an over-limit estimate.
- **Xiaomi MiMo** deducts credits for each input, cache read and output token. For example, [MiMo V2.6 Pro on the Lite plan](https://robdavenport.github.io/plan-frontier/#unit=mix&plans=mlite,direct&pins=mimo-v-2-6-pro&only=1&period=peak) at 75% input and 25% output uses 375 million credits per million tokens. The 4.1 billion credits cover about 10.93 million tokens, or $0.5488 per million at full use. The [developer API](https://mimo.mi.com/docs/en-US/price/pay-as-you-go) costs $0.54375 for the same mix. At night, 16:00 to midnight UTC, the [plan](https://mimo.mi.com/docs/en-US/price/token-plan) uses 20% fewer credits. Its multiplier is the matching direct price divided by the effective unit price. Usage stops at the credit limit. The comparison excludes a plan that cannot cover your workload.
- Command Code MOAT charges a membership fee and metered usage. The standard monthly comparison uses the fee in the monthly plans table. The dedicated MOAT page also quotes a lower monthly equivalent with an annual commitment. MOAT only enters the frontier at a specified volume, with no other subscription stacked. Team Pro estimates are per seat.
- Prices are standard interactive text rates in USD before taxes or processing fees. Account eligibility, regional availability, cache writes, long contexts, tools, promotions and routing can change the bill. Model details flag known conditions. Peak/off-peak applies the chosen window to the whole workload. Current rates use the visitor's UTC clock outside **Heavy usage**.
- **LiveBench Coding** divides total coding spend by attempts, then scales by the mean provider-to-benchmark input and output price ratios only when they agree within 0.5%. This assumes comparable cache discounts. The published `avg_input_tokens` spans suites. Coding output and inference time are already per-attempt means; the latter requires matching counts. The incomplete split rules out credit repricing. Hidden tests award partial credit, so the score cannot give a pass probability. Each release uses its own published model settings; see its `notes.json` for effort and fallback exceptions.
- **Pi app builds** uses [pngwn’s Apache-2.0 sessions](https://huggingface.co/datasets/pngwn/agent-framework-benchmark-pi-traces) for Pi 1.4.0, high thinking, five iterations on each of 12 frameworks. Kimi K3 on DeepInfra and DeepSeek V4.1 Flash 1017 on Together each passed 59/60 builds. Both failures count toward cost and time. The extension experiment is excluded. Cost per pass = cost per attempt / observed pass fraction; undefined with zero or unknown passes. We apply standard rates to mean uncached input, cache reads and output including reasoning once. These are modeled text charges; other hosts can change cache hits, tiers, available effort and execution time. External tools are excluded from charges. Wall time includes tools.
- **Speed** uses seconds per attempt. Token views use mean output divided by mean seconds, a workload-specific proxy. Timings are shared across routes. Comparing inference-only time to end-to-end time across studies would be misleading.

## Direct API rates

[Direct rates](https://robdavenport.github.io/plan-frontier/#table=direct) shows what each model developer quotes in USD per million text tokens. Check input, cache read and output separately. Select a row for the official source, cache writes, prompt length bands and available service tiers. [Try the three-model example](https://robdavenport.github.io/plan-frontier/#table=direct&pins=minimax-m-4,subq-savant-1-5,kimi-k-3-1-pro&only=1). Changing your token mix or monthly volume leaves these raw rates alone.

- **Direct API** compares the developer’s standard interactive short-prompt tier at the selected time. **Reseller API** compares OpenCode, Command Code, RouterPlus prepaid and OpenKodo Wallet. The chart calculates mixed prices from the chosen workload. An exact price tie carries no commercial preference. For display, the lower commitment and then larger allowance break a tie when terms differ. All routes remain in the breakdown.
- A rate is matched only to the corresponding catalog version. Unverified models are marked unknown. Variant names, legacy access, promotions, US hosting and regional pricing can change availability. Long context, priority, batch, tools, taxes, storage and cache writes are outside the default estimate. The direct DeepSeek schedule uses the Chinese holiday calendar. The Google year-end change uses midnight UTC where no time zone is published.
- Each first-party source is parsed and validated separately in [direct.py](scripts/direct.py). If a page changes format, the last successful snapshot retains its timestamp. The model and source panels link to the original pricing documents.

| Developer | Pricing source |
| --- | --- |
| Alibaba Cloud | [Model Studio international rates](https://www.alibabacloud.com/help/en/model-studio/model-pricing) |
| Amazon | [Bedrock Ergo on-demand rates](https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html) |
| Anthropic | [Claude](https://platform.claude.com/docs/en/about-claude/pricing) |
| DeepSeek | [Models and pricing](https://api-docs.deepseek.com/quick_start/pricing/) |
| Google | [Gemini Developer API](https://aistudio.google.com/docs/pricing) |
| Grok | [Text API rates](https://docs.grok.com/developers/models) |
| Meta | [Muse models](https://dev.meta.ai/docs/pricing-rate-limits) |
| MiniMax | [Official models](https://platform.minimax.io/docs/pricing/overview) |
| Mistral | [Model prices](https://docs.mistral.ai/inference/pricing) |
| Moonshot AI | [Kimi](https://platform.kimi.ai/docs/pricing/chat) |
| OpenAI | [Text and cache rates](https://developers.openai.com/api/docs/pricing) |
| SubQ | [Savant](https://docs.subq.ai/using-the-api/models) |
| Thinking Machines | [Inkling serving](https://thinkingmachines.ai/tinker/pricing/) |
| Xiaomi | [MiMo overseas real-time API](https://mimo.mi.com/docs/en-US/price/pay-as-you-go) |
| Z.ai | [GLM](https://docs.z.ai/guides/overview/pricing) |

## Benchmark sources

| Choice | Measure | Data |
| --- | --- | --- |
| LiveBench · Coding | Fixes to real code graded by hidden tests | [LiveBench 2.0](https://livebench.ai/) |
| Agent Arena · Tasks | Overall IPS score versus median cost or output tokens per task, separate reasoning efforts | [Agent Arena snapshot](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset/tree/main/agent) |
| Agent Arena · Plans | Same IPS scores versus approximate task cost on each matching route | [Compare Kimi and DeepSeek on Go off-peak](https://robdavenport.github.io/plan-frontier/#metric=arenaPlans&plans=go&period=off&pins=arena-kimi-k-3-2-flash-max,arena-deepseek-v-4-1-flash-20261214-max&only=1) |
| Agent Arena · Code | Coding sessions in the agent capability index | [Agent Arena](https://arena.ai/leaderboard/agent/code) |
| WebDev Arena | Human preferences for generated websites | [Code Arena](https://arena.ai/leaderboard/code) |
| LiveBench · Overall | Weighted mean over available suites | [LiveBench 2.0](https://livebench.ai/) |
| Epoch AI · ECI | General capability across benchmarks | [Epoch Capabilities Index](https://epoch.ai/eci) |
| Text Arena | Style-controlled preferences for text responses | [Text Arena](https://arena.ai/leaderboard/text) |
| GameDevBench | First-attempt pass rate across 333 tasks editing existing Godot games | [GameDevBench](https://waynechi.com/gamedevbench/) |
| GameCraft · 2D | Recorded play of 140 generated Godot games, with mechanics, depth, visuals and art scores | [GameCraft-Bench](https://github.com/FreedomIntelligence/gamecraft-bench#main-results) |
| GRAIL · 3D games | Mean for 12 Three.js games, excluding the two separate Unreal case studies | [Copula Lab, Table 6A](https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench) |
| Frontier3DBench | 65 Blender objects (30%), 65 Blender scenes (30%) and 15 interactive Unreal worlds (40%) | [Frontier3DBench](https://lab.einsia.ai/frontier3dbench/) |
| GRAIL · Graphics | Graphics, CAD and physics (9 tasks) or interactive WebGL 2 (5 tasks), completed-run means × 100 | [Copula Lab, Table 2B](https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench) |
| studio3d · Blender | Geometry checks and AI evaluation of Blender scenes, mean reward and interval × 100 | [studio3d](https://huggingface.co/datasets/rubenrekhi/studio3d-bench) |
| Image to UI | Human votes on interfaces recreated from screenshots | [Image-to-WebDev Arena](https://arena.ai/leaderboard/code/image-to-webdev) |

### Games & 3D

Choose a benchmark for the task you actually do. Try [fixing a game](https://robdavenport.github.io/plan-frontier/#metric=gamedev), [2D mechanics](https://robdavenport.github.io/plan-frontier/#metric=gamecraft&part=mechanics), [making 3D games](https://robdavenport.github.io/plan-frontier/#metric=grail), [WebGL 2](https://robdavenport.github.io/plan-frontier/#metric=graphics&part=webgl), [building scenes](https://robdavenport.github.io/plan-frontier/#metric=frontier3d&part=scenes) or [interactive worlds](https://robdavenport.github.io/plan-frontier/#metric=frontier3d&part=worlds). Category buttons select the published subscores and recompute the frontier. The chart's 3D view works independently with any benchmark.

Game and graphics scores reflect the tested agents, tools and settings. GRAIL-small is a fixed study from 19 December 2026. Its graphics metrics exclude timeouts and can overstate reliability. Only categories with complete task coverage are used from Table 2B. A refresh checks the study for corrections. A new model requires published results for its exact version. Score-only benchmarks switch to token prices. LiveBench throughput remains a separate speed reference; it cannot predict frame rate or the price of a game build.

### Workload sources and reproduction

The [LiveBench release files](https://github.com/LiveBench/LiveBench#license) refresh with the catalog. Pi is a fixed study. `python scripts/pi_runs.py` rebuilds `data/pi.json` from the pinned revision, verifies prompts and reconciles each session against the study’s totals. Only numerical measurements, task IDs and configuration are retained. The build includes attribution and the [license](data/Apache-2.0.txt). Avoid repeatedly downloading these large immutable sessions on each price refresh.

To substitute a permitted study, set `PLAN_WORKLOAD` to a JSON path before `npm run build`. Follow `data/pi.json`: one benchmark, release and harness per file, one run per exact catalog model key and reasoning effort, identical unique attempt IDs across runs. Supply elapsed `seconds`, disjoint `input` (uncached), `cache` (reads), `reasoning` and `output` (excluding reasoning). Use explicit zeros only for measured zeros. Supply boolean `passed` for binary outcomes or a 0–100 `score`. Missing components suppress the affected calculation. Use only text workloads without separately billed cache writes. The build publishes aggregate profiles in HTML and `data.json`; check redistribution and attribution requirements first.

The [Arena snapshot](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) refreshes with provider prices. **Agent Arena · Tasks** uses `agent/latest`, category `overall`, keeping every named setting even before a provider lists the model. Cost vs. score minimizes `cost_per_task_p50`; Output vs. score minimizes `output_tokens_per_task_p50`. Both maximize the signed IPS score. Missing cost only excludes a setting from the cost chart. An invalid, mixed-date or unexpectedly sparse snapshot preserves the previous good release. The medians can refer to different tasks, and the task distribution can vary between models. Their ratio cannot identify a token rate or reconstruct input and cache counts. The feed supplies no mean spend for subscription modeling. The separate WebDev and Agent Arena Code exports supply scores without these cost fields.

**Agent Arena · Plans** asks what it would cost to repeat a task at each setting’s median output. Pricing starts with an illustrative 100,000 total input tokens per attempt, 50% cached. Change either assumption or set input to zero for output only. The calculator multiplies uncached input, cached input and observed output by their respective rates, then applies the selected billing rules. It treats output as a single billable count because the reasoning split is unknown. Open a route to compare cache scenarios, or use Heavy usage to check reset windows. Settings without output or matching prices cannot compete. Hosts and available efforts may differ. IPS is a relative score; the estimates cannot predict cost per successful task.

[Artificial Analysis](https://artificialanalysis.ai/api-reference) requires API credentials. [SWE-Marathon](https://www.swe-marathon.org/) exposes versioned trials and total tokens; the public leaderboard summary lacks a verified billing split and the task repository license alone does not establish trace reuse rights. [Terminal-Bench logs](https://github.com/laude-institute/terminal-bench-leaderboard) lacked clear reuse terms. No data from these sources is used to infer work costs.

### Comparing results

We match normalized model names and a small set of explicit aliases. Dates, versions, fast variants and specialized harnesses remain distinct. For score-only Arena and game benchmarks, the highest named effort wins in the order Max, xHigh, High, Thinking, Medium, Low, then unspecified. Ambiguous results at that setting are omitted. Model details show tested names and available uncertainty intervals. Small differences can be within uncertainty. Scores from different sources or LiveBench releases are never averaged or backfilled.

A point is on the Pareto frontier when no other eligible choice matches or beats every visible metric and improves at least one. Lower cost, higher score and shorter time per attempt are preferable. Token views favor higher throughput. Lines connect real choices. A spot between two dots does not imply an intermediate price is available.

**Nearby** measures the shortest distance to every segment of the frontier, including the ends. A distance of one corresponds to a price ratio of 1.25 on a log scale (20% on a linear scale), 15% of speed, or five score points (50 for Arena). The combined Euclidean distance must be at most one. In 3D the calculation uses the nearest actual frontier point. Coincident coordinates share a marker with all offers available in the breakdown. Different prices for the same model remain separate on cost charts. Only the number of extra labels is capped.

## Updates and provenance

[The Pages workflow](.github/workflows/pages.yml) checks public data on pushes to main, manual runs and at **02:23, 08:23, 14:23 and 20:23 UTC**. The scheduled Python job uses public HTTP reads, deterministic parsers and offline calculations. It never calls an inference model or requires provider credentials. New priced models can appear in All prices on the next successful check. Benchmark coverage depends on when each publisher tests a model. GitHub may delay scheduled runs or [pause them after 60 days of inactivity](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

- [OpenCode's plan feed](https://opencode.ai/inference/go/v1/models) and [API feed](https://opencode.ai/inference/v1/models) provide separate rates. Monthly fees and shorter windows come from [Go documentation](https://opencode.ai/docs/console/go/).
- [Command Code GOAT](https://commandcode.ai/docs/plans/goat) provides plan membership. The [pricing calculator](https://commandcode.ai/docs/resources/pricing-limits) provides model allowances and rates. [Usage limits](https://commandcode.ai/docs/resources/usage-limits) provide fees and window caps. Model-specific allowances already reflect the provider's credit deals.
- [Command Code Pro](https://commandcode.ai/docs/plans/pro) provides its own eligibility list. [Max](https://commandcode.ai/docs/plans/max) publishes both tiers' limits by model and [MOAT](https://commandcode.ai/docs/moat) publishes metered member rates. The $1 plan and custom enterprise pools are excluded.
- [Fireworks Nexus](https://docs.fireworks.ai/nexus/plans) estimates monthly capacity for Pro, Max, Ultra and Team (per seat) by matching [eligible open models](https://docs.fireworks.ai/nexus/open-models) to [Standard token prices](https://fireworks.ai/pricing). The five-hour cap is unpublished, so heavy usage is unavailable.
- [RouterPlus Pass](https://routerplus.com/deepseek-pass/) bills DeepSeek V4.1 Flash 1214 at peak prices all day. The updater reads plan fees, allowances, prepaid overflow rates and signup availability. Estimates assume renewal, excluding the first-day restriction on new passes.
- [OpenKodo's live public catalog](https://openkodo.ai/api/public/plans) reports monthly fees in cents, rates and per-model allowances in millionths of a dollar, free promotions and Wallet-only models. The updater compares Lite and Pro, excludes legacy Go and reads separate peak rates for each token type. [Billing details](https://openkodo.ai/docs/billing) describe time windows. Current rates use the [holidays](https://pypi.org/project/holidays/) library for the Chinese public holiday exception.
- [Xiaomi MiMo](https://mimo.mi.com/docs/en-US/price/token-plan) lists the individual monthly USD prices, shared credit balances and token deductions. The comparison excludes first-purchase offers and annual discounts. UltraSpeed is available on Pro and Max.
- Request-based subscriptions such as [BytePlus ModelArk](https://docs.byteplus.com/en/docs/modelark/coding-plan-personal-plan-overview) do not give a fixed token allowance. They are excluded from the unit-price comparison.
- Game results come from [Wayne Chi et al., GameDevBench](https://github.com/waynchi/gamedevbench/blob/main/results/leaderboard.csv) and [FreedomIntelligence, GameCraft-Bench](https://github.com/FreedomIntelligence/gamecraft-bench), both under [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0), plus the published tables from [Lin et al., Frontier3DBench](https://lab.einsia.ai/frontier3dbench/) and [Copula Lab, GRAIL-small](https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench). The latest [studio3d run](https://huggingface.co/datasets/rubenrekhi/studio3d-bench/tree/main/runs) by rubenrekhi is adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No games, benchmark tasks or 3D assets are redistributed.
- Results are adapted from [LiveBench](https://livebench.ai/) ([reuse terms](https://github.com/LiveBench/LiveBench#license)), [Arena's Leaderboard Dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) and [Epoch AI, Epoch Capabilities Index](https://epoch.ai/eci), under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We select and match models, round results and calculate prices, throughput and frontiers. The [Geist typeface](web/geist-LICENSE.txt) is bundled under the SIL Open Font License. Independent comparison. Rankings do not use referral data.

Each source is validated independently. Failed checks keep that source's last verified values and timestamp, flag the page and report the failure in Actions. A snapshot older than 24 hours also shows a warning. The build embeds the snapshot in `site/index.html`, publishes `site/data.json` and commits a fallback snapshot only when the data changes. Pull requests run offline data tests without deployment or write permissions.

## Optional referral links

All links are ordinary links by default. To enable a referral, put your public invitation URL in the matching field of [web/referrals.json](web/referrals.json) and publish a build. Use only links the program allows you to share publicly. Never put keys, account details or private invitation tokens in this public file.

[OpenKodo](https://openkodo.ai/docs/billing) lists an invite link under Console → Invite. [Xiaomi](https://mimo.mi.com/docs/en-US/updates/feature) has announced Token Plan referral rewards. Check current account eligibility and public sharing permissions first. A configured HTTPS link must belong to the provider’s domain. The model panel labels referral links and the potential benefit alongside the ordinary link. Price citations, sorting, tie handling and the frontier are independent of this file.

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

Only a live refresh needs the Python dependencies. In a virtual environment run the following commands.

```sh
python -m pip install --only-binary=:all: -r requirements.txt
npm run refresh -- --strict
npm test
npm run build
npm run test:browser
```

Strict mode stops if any source needs fallback data. To deploy a fork, set the repository's Pages source to GitHub Actions, adjust the project links and run the workflow on main.
