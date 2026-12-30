"""Offline fixtures for the fields that change a subscription comparison."""
import json
import sys
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import benchmarks as bench
import indices as ix
import other_plans as more
import providers as p
import refresh
import passes

T = "2026-12-22"
MODEL = {"name": "Tester 2.1", "id": "t/tester-2.1", "type": "chat",
         "go": {"monthly_usage": {"go": 100, "go-plus": 200}},
         "cost": {"text": {"input": {"price": .3, "cache": {"read": .03}},
                           "output": {"price": 2}}}}
DOC = """<table><tr><th>Plan</th><th>Price</th></tr>
<tr><td><b>Go</b></td><td>$10/month</td></tr>
<tr><td>Go Plus</td><td>$40/month</td></tr></table>
The 5-hour limit is 20% of the month. The weekly limit is 50% of the month."""
LIMITS = """<table><tr><th>Plan</th><th>Your cost</th><th>Monthly credits</th>
<th>5-hour cap</th><th>Weekly cap</th></tr>
<tr><td>GOAT</td><td>$10</td><td>Up to $100 of usage</td>
<td>Up to $20</td><td>Up to $50</td></tr></table>"""


def next_page(**payload):
    inner = json.dumps(payload, separators=(",", ":"))
    mid = len(inner) // 2
    return "".join("<script>self.__next_f.push(" + json.dumps([1, piece], separators=(",", ":")) +
                   ")</script>" for piece in [inner[:mid], inner[mid:]])


class Providers(unittest.TestCase):
    def test_token_pass_uses_flat_allowance_and_separate_snapshots(self):
        doc = """Fixed 5-hour window capped at 20% of your monthly allowance starting on first request
No 5-hour windows. Restrict to Token Pass only. flat off-peak list price, 24/7, with no surge pricing

| Model | Token Pass ($5/month) | Token Pass Plus ($20/month) |
| --- | --- | --- |
| DeepSeek V4.1 Flash (including 1017 / 1214) | $50 off-peak ($100 at on-peak rates) | $100 off-peak ($200 at on-peak rates) |
| Kimi K3 / Kimi K3.1 Pro | $25 | $50 |
"""
        models = ["DeepSeek V4.1 Flash"+s for s in ("", " 1017", " 1214")] + ["Kimi K3", "Kimi K3.1 Pro"]
        doc += "\n| Model | Model ID |\n" + "".join(f"| {name} | `test/model-{i}` |\n" for i,name in enumerate(models))
        doc += "\n| Model | Input | Cached input | Output |\n" + "".join(
            f"| {name} | $0.15 | $0.003 | $0.60 |\n" for name in models)
        result = more.vercel(lambda _:doc,T)
        self.assertEqual(result["fees"], {"vpass":5, "vplus":20})
        self.assertEqual(len(result["offers"]), 10)
        rows = [r for r in result["offers"] if r["key"] == "deepseek-v-4-1-flash-1214"]
        self.assertEqual([(r["allowance"],r["cache"]) for r in rows], [(50,.003),(100,.003)])
        for invalid in (doc.replace("20%", "10%"), doc.replace("no surge pricing","surge pricing"),
                        doc.replace("Kimi K3 / ", ""), doc.replace("$0.003","unknown")):
            with self.assertRaises(ValueError):
                more.vercel(lambda _:invalid,T)

    def test_mimo_monthly_dollars_credit_quota_and_high_speed_access(self):
        doc = """All plans support mimo-v2.6-pro and mimo-v2.6-flash.
Pro and Max also support mimo-v2.6-pro-ultraspeed. The system will suspend the service.
UTC 16:00–24:00, the consumption coefficient is 0.8x.
<table><tr><th></th><th>Lite</th><th>Standard</th><th>Pro</th><th>Max</th></tr>
<tr><td>Pricing</td><td>$6/month, ¥39/month</td><td>$16/month</td><td>$50/month</td><td>$100/month</td></tr>
<tr><td>Monthly Quota</td><td>4.1 billion Credits</td><td>11 billion Credits</td>
<td>38 billion Credits</td><td>82 billion Credits</td></tr></table>
<table><tr><th>model</th><th>Input (cache hit) Token</th><th>Input (cache miss) Token</th><th>Output Token</th></tr>"""
        for variant in ("flash","pro","pro-ultraspeed"):
            doc += f"<tr><td>mimo-v2.6-{variant}</td><td>2.5 Credits</td><td>300 Credits</td><td>600 Credits</td></tr>"
        doc += "</table>"
        snapshot = more.mimo(lambda _:doc,T)
        refresh.check_catalog("mimo",snapshot)
        self.assertEqual(snapshot["fees"]["mlite"],6)
        self.assertEqual(len(snapshot["offers"]),10)
        self.assertEqual(snapshot["offers"][0]["credits"],4100)
        self.assertEqual(snapshot["offers"][0]["creditRates"]["cache"],2.5)
        self.assertEqual({r["plan"] for r in snapshot["offers"] if r["id"].endswith("ultraspeed")},{"mpro","mmax"})
        with self.assertRaises(ValueError):
            more.mimo(lambda _:doc.replace("16:00","17:00"),T)

    def test_nexus_matches_only_eligible_standard_rates(self):
        docs = {
            passes.NEXUS+".md": "Included open model usage, 5-hour session limit\n"
                "| Team | $10 per seat per month | $50 per seat per month |",
            passes.MODELS+".md": "### Current models\n| GLM-5.3 | `glm-5p3` | alias |",
            passes.FIREWORKS: "<table><tr><th>Model</th><th>Tier</th><th>Input</th>"
                "<th>Cached input</th><th>Output</th></tr>" +
                "".join(f"<tr><td>{name}</td><td>{tier}</td><td>$1</td><td>$0.1</td><td>$3</td></tr>"
                        for name,tier in [("GLM 5.3","Standard"),("Other","Standard"),("GLM 5.3","Flex")])
                + "</table>"
        }
        catalog=passes.nexus(docs.__getitem__,T)
        row,=catalog["offers"]
        self.assertEqual(catalog["fees"],{"nteam":10})
        self.assertEqual((row["id"],row["allowance"],row["cache"]),("glm-5p3",50,.1))

    def test_routerplus_pass_separates_prepaid_and_ignores_comparison_prices(self):
        doc="""DeepSeek V4.1 Flash 1214 deepseek/deepseek-v4.1-flash-1214
        No 5-hour or weekly limit. Usage at peak list price at every hour. Join the waitlist
        Vercel Token Pass $100 RouterPlus Pass Max <b>$50</b> a month Usage a month
        $1,500 of DeepSeek usage at its peak price
        Input $0.30 per 1M 130M Cached input $0.006 per 1M 100M Output $1.20 per 1M
        prepaid credit, at $0.04 input, $0.0008 cached input and $0.16 output per 1M"""
        catalog=passes.routerplus(lambda _:doc,T)
        api,plan=catalog["offers"]
        self.assertTrue(catalog["paused"])
        self.assertEqual(catalog["fees"],{"rmax":50})
        self.assertEqual((plan["allowance"],plan["output"],api["output"]),(1500,1.2,.16))
        with self.assertRaises(ValueError):
            passes.routerplus(lambda _:doc.replace("peak list","off-peak"),T)

    def test_openkodo_uses_micros_specific_eligibility_and_distinct_peak_prices(self):
        plans=[dict(code=code,currency="USD",price_cents=fee,included_credits_micros=100_000_000,
                    credits_per_5h_micros=15_000_000,credits_per_week_micros=30_000_000,
                    is_active=True,coming_soon=False) for code,fee in [("lite",490),("pro",1990)]]
        model=dict(code="m",name="M",kind="chat",is_active=True,coming_soon=False,
                   wallet_only=False,high_rate_threshold_tokens=0,input_price_micros_per_mtok=300000,
                   output_price_micros_per_mtok=1200000,cached_input_price_micros_per_mtok=6000,
                   offpeak_input_price_micros_per_mtok=150000,offpeak_output_price_micros_per_mtok=600000,
                   offpeak_cached_input_price_micros_per_mtok=3000)
        source=dict(allowances_enforced=True,plans=plans,model_allowances={
            "lite":{},"pro":{"m":80_000_000,"restricted":10_000_000}},
            models=[model,{**model,"code":"restricted","wallet_only":True},
                    {**model,"code":"promo","free_until":"2027-02-01T00:00:00Z"}])
        catalog=more.parse_kodo(source,T,[])
        offers={(r["plan"],r["id"]):r for r in catalog["offers"]}
        self.assertEqual(catalog["fees"],{"klite":4.9,"kpro":19.9})
        self.assertEqual(offers["kpro","m"]["allowance"],80)
        self.assertEqual(offers["ok","m"]["input"],.15)
        self.assertEqual(offers["ok","m"]["peakRates"]["input"],.3)
        self.assertNotIn(("klite","m"),offers)
        self.assertNotIn(("kpro","restricted"),offers)
        self.assertTrue(offers["klite","promo"]["free"])
        self.assertEqual(catalog["planWindows"]["kpro"],[.15,.30])
        off,peak=more.kodo_rates({**model,"offpeak_cached_input_price_micros_per_mtok":2000})
        self.assertEqual((off["cache"],peak["cache"]),(.002,.006))

    def test_max_premium_limits_and_pro_membership_come_from_model_tables(self):
        def model(name):
            return dict(id=name,name=name,caps={"text":True},minPlanName="Max",inputCost=1,outputCost=5,
                        planAllowanceUsd={"pro":70})
        models=[model("Standard"),model("Premium")]
        maxes='<table><tr><th>Model</th><th>Max 10× credits</th><th>Max 20× credits</th></tr>'+\
            '<tr><td>Standard</td><td>$150</td><td>$300</td></tr><tr><td>Premium</td><td>$100</td><td>$200</td></tr></table>'
        limits=LIMITS.split('<tr><td>GOAT')[0]+''.join(
            f'<tr><td>{plan}</td><td>${fee}</td><td>${cap}</td><td>$10</td><td>$20</td></tr>' for plan,fee,cap in
            [('Pro',20,110),('Max 10×',100,150),('Max 20×',200,300),('Team Pro',40,40)])+'</table>'
        pages={more.PRO:next_page(models=models,planScope={"label":"Pro plan","modelIds":["Standard"]}),
               more.MAX:maxes, more.CC_LIMITS:limits,more.MOAT:next_page(models=models),
               more.CC_PRICES:next_page(models=models)+'<table><tr><th>Plan</th><th>Price/mo</th></tr>'+
               '<tr><td>MOAT</td><td>$10</td></tr></table>'}
        data=more.command_plans(pages.__getitem__,T)
        offers={(r["plan"],r["id"]):r for r in data["offers"]}
        self.assertNotIn(("pro","Premium"),offers)
        self.assertEqual(offers["pro","Standard"]["allowance"],70)
        self.assertEqual(offers["max10","Standard"]["allowance"],150)
        self.assertEqual(offers["max20","Premium"]["allowance"],200)
        self.assertTrue(offers["moat","Premium"]["membership"])
        self.assertNotIn("allowance", offers["moat","Premium"])

    def test_provider_prices_and_windows(self):
        tables = {p.GO_DOC: DOC, p.GO: json.dumps({"data": [MODEL, {"type": "embedding"}]}),
                  p.OC_API: json.dumps({"data": [{**MODEL, "cost": {"text": {
                      "input": {"price": .11}, "output": {"price": .6}}}}]})}
        result = p.opencode(tables.__getitem__, T)
        self.assertEqual(result["fees"], {"go": 10, "plus": 40})
        self.assertEqual(result["windows"], [.2, .5])
        go, plus, api = result["offers"]
        self.assertEqual(go["allowance"], 100)
        self.assertEqual(plus["allowance"], 200)
        self.assertEqual(go["cache"], .03)
        self.assertEqual(api["input"], .11)
        self.assertNotIn("allowance", api)

    def test_goat_membership_is_independent_of_calculator_values(self):
        def model(name):
            return dict(name=name, id=name, inputCost=1, outputCost=2, caps={"text": True},
                        minPlanName="Go", planAllowanceUsd={"goat": 100})
        a, b, c = model("Eligible"), model("Excluded"), model("New")
        pages = {
            p.GOAT: next_page(models=[a,b,c], planScope={"label":"GOAT plan","modelIds":["Eligible","New"]}),
            p.CC_PRICES: next_page(models=[a,b]), p.CC_LIMITS: LIMITS,
        }
        result = p.command_code(pages.__getitem__, T)
        self.assertEqual(result["fees"]["goat"], 10)
        self.assertEqual(result["windows"], [.2,.5])
        offers = {(r["plan"],r["id"]):r for r in result["offers"]}
        self.assertNotIn(("goat","Excluded"), offers)
        self.assertEqual(offers["goat","Eligible"]["allowance"], 100)
        self.assertNotIn("allowance", offers["goat","New"])
        self.assertIn(("cc","Excluded"), offers)
        pages[p.CC_PRICES] = next_page(models=[{**a,"inputCost":10}, b])
        with self.assertRaisesRegex(ValueError, "disagree"):
            p.command_code(pages.__getitem__, T)

    def test_rules_are_applied_only_to_standard_text_service(self):
        rule = {"when":{"utc_days":{"in":p.WEEKDAYS},"any":[
            {"all":[{"utc_hours":{"gte":a}},{"utc_hours":{"lt":b}}]} for a,b in p.WINDOWS
        ]},"factor":2}
        rates = {"multipliers":[rule,{"when":{"date":{"gte":"2027-01-01"}},"factor":1.5},
                                {"when":{"service_tier":{"equals":"priority"}},"factor":2},
                                {"when":{"batch":{"equals":True}},"factor":.5}]}
        self.assertEqual(p.open_schedule(rates, T), (1,2))
        self.assertEqual(p.open_schedule(rates, "2027-01-01"), (1.5,2))
        with self.assertRaises(ValueError):
            p.open_schedule({"multipliers":[{"when":{"unknown":True},"factor":55}]}, T)

    def test_auxiliary_rates_and_safety(self):
        self.assertEqual(p.command_peak({"timeOfDay":{
            "windows":"01–04 & 06–10 UTC, Mon–Fri", "offPeak":{"input":.1,"output":.3},
            "peak":{"input":.2,"output":.6}}}), 2)
        for value in (False, None, -1, "12", float("nan"), float("inf")):
            with self.assertRaises(ValueError):
                p.number(value)
        with self.assertRaises(ValueError):
            p.dollars("$10–$40/month")
        with self.assertRaisesRegex(ValueError, "incomplete"):
            list(p.open_offers({"data":[{"id":"x"}]}, {"go":"go"}, T))
        with self.assertRaisesRegex(ValueError, "Missing Command"):
            p.model_payload("<script>throw new Error()</script>", "models")

    def test_names_preserve_dates_and_variants(self):
        self.assertEqual(p.key("DeepSeek V4.1 Flash 1214 (latest)"),p.key("deepseek-v4.1-flash-1214"))
        self.assertEqual(p.key("GLM-5.3 Flash"),p.key("glm-5.3-flash"))
        for a,b in [("model v3","model v3 fast"),("DeepSeek V4.1 Flash","DeepSeek V4.1 Flash 1214"),
                    ("gpt-5.6","gpt-56"),("Mistral Large 4","Mistral Large 4.0")]:
            self.assertNotEqual(p.key(a),p.key(b))


class Scores(unittest.TestCase):
    def test_build_profiles_do_not_trigger_feed_updates(self):
        feed = {"arenaTasks": {"scores": {"a": {"tokens": 10}}}}
        published = {**feed, "runs": {"scores": {"b": {"score": 90}}}}
        self.assertEqual(refresh.comparable(feed), refresh.comparable(published))
        self.assertNotEqual(refresh.comparable(published), refresh.comparable({"arenaTasks": {}}))

    def test_arena_keeps_tested_setting_and_discards_ambiguous_scores(self):
        def candidate(model, score=1300, cat="overall"):
            return dict(model_name=model, rating=score, rating_lower=score-10, rating_upper=score+20,
                        category=cat,leaderboard_publish_date=T)
        rows=[candidate("M (High)",1500),candidate("M (Max)",1400),candidate("M (Codex Harness)",1600),
              candidate("M (Max)",1000,"math"),candidate("Ambiguous"),candidate("Ambiguous",1400)]
        for candidates in (rows,reversed(rows)):
            scores=ix.parse_arena(candidates,"text",T)["scores"]
            self.assertEqual(scores["m"],{"model":"M (Max)","score":1400,"low":1390,"high":1420})
            self.assertNotIn("ambiguous",scores)
        self.assertEqual(ix.identity("DeepSeek-V4.1-Flash-20261214 (Max)")[0],p.key("DeepSeek V4.1 Flash 1214"))
        self.assertNotEqual(ix.identity("M (High, 20260813)")[0], "m")
        self.assertNotEqual(p.key("Command R+"),p.key("Command R"))
        self.assertEqual(p.key("Tencent Hy4 Flash"),p.key("Hy4 flash"))
        with self.assertRaisesRegex(ValueError, "date"):
            ix.parse_arena([candidate("M")],"text","2025-12-25")

    def test_epoch_has_independent_scale_and_optional_intervals(self):
        header="Model,eci,eci_ci_low,eci_ci_high\n"
        rows=ix.parse_epoch(header+"Model 3,152.56,150,156\nModel 3 Fast,151.4,,\n")
        self.assertEqual(rows["scores"]["model-3"]["score"],152.56)
        self.assertNotIn("high",rows["scores"]["model-3-fast"])
        with self.assertRaisesRegex(ValueError,"Ambiguous"):
            ix.parse_epoch(header+"Model 3,152.56,150,156\nModel-3,151.4,,\n")
        with self.assertRaisesRegex(ValueError,"interval"):
            ix.parse_epoch(header+"M,162,100,120\n")

    def test_every_new_source_has_plausible_matched_data(self):
        data=json.loads(refresh.FILE.read_text(encoding="utf8"))
        keys={r["key"] for k in refresh.MIN_OFFERS for r in data[k]["offers"]}
        for k in ix.SERIES:
            ix.validate(data[k], keys, data[k], k)
            if k not in ix.LOADERS:
                self.assertIn("CC BY",data[k]["credit"])
            self.assertTrue(data[k]["credit"] and data[k]["source"].startswith("https://"))
            for row in data[k]["scores"].values():
                if k == "arenaTasks":
                    self.assertLessEqual(row["low"], row["score"])
                    self.assertLessEqual(row["score"], row["high"])
                else:
                    self.assertGreaterEqual(row["score"],0)
                if k in ix.LOADERS:
                    self.assertLessEqual(row["score"],100)
            with self.assertRaisesRegex(ValueError,"Insufficient"):
                ix.validate({**data[k],"scores":{}}, keys, data[k], k)

    def test_agent_task_medians_keep_new_models_and_settings_separate(self):
        row = dict(category="overall", leaderboard_publish_date="2026-12-23", score=-.1,
                   score_ci_lower=-.15, score_ci_upper=-.05, cost_per_task_p50=None,
                   output_tokens_per_task_p50=35000.5, model_name="New model (Max)")
        other = dict(row, model_name="New model (Medium)", cost_per_task_p50=.25)
        scores = ix.parse_arena([row, other], "arenaTasks", "2026-12-24")["scores"]
        self.assertEqual(len(scores), 2)
        self.assertNotIn("task", scores["arena-new-model-max"])
        self.assertEqual({s["modelKey"] for s in scores.values()}, {"new-model"})
        self.assertEqual(scores["arena-new-model-medium"]["task"], .25)
        self.assertEqual(scores["arena-new-model-medium"]["tokens"], 35000.5)
        for invalid in [row, dict(other, leaderboard_publish_date="2026-12-22"),
                        dict(other, output_tokens_per_task_p50=-1)]:
            with self.assertRaises(ValueError):
                ix.parse_arena([row, invalid], "arenaTasks", "2026-12-24")

    def test_release_discovery_ignores_future_dates(self):
        text = {bench.LIVEBENCH:'<script src="./static/js/main.abc.js"></script>',
                bench.LIVEBENCH+'static/js/main.abc.js':'a=["20261014","20261216","20300110"]'}
        self.assertEqual(bench.release_ids(text.__getitem__, T),["20261014","20261216"])
        text[bench.LIVEBENCH+'static/js/main.abc.js']='a=["20261106","20261216"]'
        self.assertEqual(bench.release_ids(text.__getitem__, T),["20261106","20261216"])

    def test_weights_blanks_and_incomplete_timing(self):
        categories = {"Coding":["coding"],"Browser":["browser"],"Math":["math"],
                      "_overall_weights":{"Coding":1.5}}
        row = {"coding":"80","browser":"0","math":"n/a"}
        self.assertEqual(bench.weighted_score(row,categories),48)
        cost = {"coding":"4.5","nq_coding":"3","out_coding":"30000"}
        timing = {"n_coding":"2","coding":"100"}
        a = bench.parse_release("20261216", {"m":row},categories,{"m":cost},{"m":timing})["scores"]["m"]
        self.assertEqual(a["task"], 1.5)
        self.assertNotIn("seconds",a)
        timing.update(n_coding="3", nq_coding="4")
        parsed = bench.parse_release("20261216", {"m":row},categories,{"m":cost},{"m":timing})
        self.assertNotIn("seconds", parsed["scores"]["m"])
        with self.assertRaisesRegex(ValueError, "Incompatible"):
            bench.parse_release("20261216", {"m":row, "n":row}, categories,
                                {"m":cost, "n":dict(cost, nq_coding="4")}, {})
        with self.assertRaises(ValueError):
            bench.score({"coding":"103"},"coding")
        with self.assertRaises(ValueError):
            bench.read_sheet("model,coding\nm,72\nm,75\n")

    def test_archived_releases_do_not_leak_scores(self):
        data=json.loads(refresh.FILE.read_text(encoding="utf8"))
        ids=[r["release"] for r in data["bench"]["releases"]]
        self.assertEqual(ids,sorted(set(ids),reverse=True))
        for r in data["bench"]["releases"]:
            refresh.check_release(r)
            datetime.strptime(r["release"],"%Y%m%d")
            for v in r["scores"].values():
                self.assertTrue(0<=v["overall"]<=100)
                self.assertGreater(v.get("task",1),0)

    def test_bad_source_preserves_its_own_freshness_only(self):
        prior=json.loads(refresh.FILE.read_text(encoding="utf8"))
        for source in refresh.MIN_OFFERS:
            refresh.check_catalog(source,prior[source])
        with patch("refresh.opencode",side_effect=ValueError("intentional test error")), \
                patch("refresh.command_plans",return_value=prior["commandPlans"]), \
                patch("refresh.openkodo",return_value=prior["openkodo"]), \
                patch("refresh.command_code",return_value=prior["command"]), \
                patch("refresh.mimo",return_value=prior["mimo"]), \
                patch("refresh.routerplus",return_value=prior["routerplus"]), \
                patch("refresh.nexus",return_value=prior["nexus"]), \
                patch("refresh.vercel",return_value=prior["vercel"]), \
                patch("refresh.benchmarks",return_value=prior["bench"]), \
                patch("refresh.load_direct",side_effect=lambda name, *_: prior[name]), \
                patch("refresh.load_index",side_effect=lambda name, *_: prior[name]):
            with patch("sys.stderr"):
                data=refresh.assemble(prior, "2030-01-07T11:10:05Z", read=lambda url: None)
        self.assertEqual(data["stale"],["opencode"])
        self.assertEqual(data["opencode"]["checked"],prior["opencode"]["checked"])
        self.assertNotEqual(data["command"]["checked"],prior["command"]["checked"])
        self.assertEqual(refresh.comparable(data),refresh.comparable(prior))
        with self.assertRaises(ValueError):
            refresh.check_catalog("command", {**prior["command"],"offers":[]},prior["command"])

    def test_unmatched_new_release_does_not_block_price_or_other_index_updates(self):
        prior=json.loads(refresh.FILE.read_text(encoding="utf8"))
        changed={**prior["opencode"],"fees":{"go":12,"plus":40}}
        timestamp="2030-01-07T11:10:05Z"
        with patch("refresh.opencode",return_value=changed), \
                patch("refresh.command_plans",return_value=prior["commandPlans"]), \
                patch("refresh.openkodo",return_value=prior["openkodo"]), \
                patch("refresh.command_code",return_value=prior["command"]), \
                patch("refresh.mimo",return_value=prior["mimo"]), \
                patch("refresh.routerplus",return_value=prior["routerplus"]), \
                patch("refresh.nexus",return_value=prior["nexus"]), \
                patch("refresh.vercel",return_value=prior["vercel"]), \
                patch("refresh.benchmarks",return_value={"releases":[{"scores":{}}]}), \
                patch("refresh.load_direct",side_effect=lambda name, *_: prior[name]), \
                patch("refresh.load_index",side_effect=lambda name, *_: prior[name]), patch("sys.stderr"):
            data=refresh.assemble(prior,timestamp)
        self.assertEqual(data["stale"],["bench"])
        self.assertEqual(data["bench"],prior["bench"])
        self.assertEqual(data["epoch"]["checked"],timestamp)
        self.assertEqual(data["opencode"]["fees"]["go"],12)


if __name__ == "__main__":
    unittest.main()
