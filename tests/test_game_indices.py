"""Small offline examples that exercise score scales, versions and missing runs."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import game_indices as g
import indices


class GameData(unittest.TestCase):
    def test_devbench_retains_effort_harness_and_symmetric_error(self):
        csv = """rank,model,harness,pass_at_1_percent,ci_95_percent,new
1,example-1 (high),A,80,4,true
2,example-1 (xhigh),B,72.1,5.2,true
3,example-2 [high],C,55.2,6,false
4,other-1,Agent,5.5,0.2,false
5,other-1,Second,6.5,0.3,false
"""
        rows=g.gamedev(csv)["scores"]
        self.assertEqual(set(rows),{"example-1","example-2"})
        self.assertEqual(rows["example-1"],dict(model="example-1 (xhigh)",harness="B",
                                               score=72.1,low=66.9,high=77.3))

    def test_2d_scores_do_not_take_tokens_or_ignore_model_version(self):
        fixture="""| Harness | Model | Model Type | Date | Overall | Mechanics | Depth | Visuals | Art |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Demo | Opus-5.0 high | Vision | 2026-10-01 | **47** | 30 | 50 | 60 | 12 |
| Test | Model-V3-1230 | Text | 2026-10-02 | 35 | 80 | 40 | 70 | 10 |

| Model | Tasks | Input tokens total |
| --- | --- | --- |
| Model | 140 | 1.63B |"""
        data=g.gamecraft(fixture,"2026-12-01")["scores"]
        self.assertEqual(data["claude-opus-5-0"]["score"],47)
        self.assertEqual(data["model-v-3-1230"]["parts"]["visuals"],70)
        self.assertNotIn("model-v-3",data)
        with self.assertRaises(ValueError):
            g.gamecraft(fixture,"2026-10-01")

    def test_frontier3d_uses_published_rounding_and_checks_weighting(self):
        doc="""<table><tr><th>Model</th><th>Effort</th><th>L1 65</th><th>L2 65</th>
<th>L3 15</th><th>Total ↑</th><th>Harness</th></tr>
<tr><td>New Model</td><td>max</td><td>80</td><td>60</td><td>50</td>
<td>62.01</td><td>Test CLI</td></tr></table>"""
        row=g.frontier(doc)["scores"]["new-model"]
        self.assertEqual(row["score"],62.01)
        self.assertEqual(row["parts"],{"objects":80,"scenes":60,"worlds":50})
        with self.assertRaisesRegex(ValueError,"weighting"):
            g.frontier(doc.replace("62.01","68.0"))

    def test_studio_run_checks_date_and_converts_fraction_and_interval_together(self):
        calls=[]
        def read(url):
            calls.append(url)
            if url==g.RUNS:
                return json.dumps([dict(path="runs/"+s,type="directory") for s in
                                   ("2026-10","2026-11","2026-13","2027-03","2026-11/other")])
            return """Blender, 1 models × 30 tasks × 2 rollouts. Interval by resampling tasks.
| Model | Mean reward [95% CI] | Other |
|---|---|---|
| Kimi K3.1 Pro | 0.924 [0.90, 0.94] | 100% |"""
        data=g.studio(read,"2026-12-01")
        self.assertTrue(calls[-1].endswith("/runs/2026-11/README.md"))
        row=data["scores"]["kimi-k-3-1-pro"]
        self.assertEqual((row["score"],row["low"],row["high"]),(92.4,90,94))
        with self.assertRaisesRegex(ValueError,"backwards"):
            indices.validate(data,set(),{"run":"2026-12"},"studio3d")

    def test_graphics_separates_the_published_domains_and_rejects_partial_samples(self):
        doc="""<table><tr><th>Model</th><th>Graphics &amp; Phys (9)</th><th>WebGL2 (5)</th>
<th>Blender Scene (8)</th></tr>
<tr><td>MiniMax M4*</td><td>0.384</td><td>0.600</td><td>0.659* (4/8)</td></tr>
<tr><td>Gemini 4 Neon†</td><td>0.568</td><td>0.583</td><td>0.594</td></tr></table>"""
        rows=g.graphics(doc)["scores"]
        self.assertEqual(rows["minimax-m-4"]["score"],38.4)
        self.assertEqual(rows["minimax-m-4"]["parts"],{"webgl":60})
        self.assertEqual(rows["gemini-4-neon"]["score"],56.8)
        with self.assertRaises(ValueError):
            g.graphics(doc.replace("0.600","0.600* (2/5)"))

    def test_same_report_is_fetched_once_including_on_failure(self):
        from refresh import shared_reads
        calls=[]
        def read(url):
            calls.append(url)
            if url=="missing":
                raise ValueError("no data")
            return "one"
        fetch=shared_reads(read)
        for _ in range(2):
            self.assertEqual(fetch("study"),"one")
            with self.assertRaisesRegex(ValueError,"no data"):
                fetch("missing")
        self.assertEqual(calls,["study","missing"])

    def test_grail_never_substitutes_single_unreal_games_for_threejs_mean(self):
        doc="""DeepSeek 1214 refers to DeepSeek V4.1 Flash 1214
<table><tr><th>Model</th><th>Three.js Mean (12)</th><th>UE5 3D Platformer</th>
<th>UE5 Soulslike ARPG</th></tr>
<tr><td>DeepSeek 1214</td><td>71.31</td><td>72</td><td>54*</td></tr>
<tr><td>Gemini 4 (Carbon/Neon)</td><td>68.83 (Carbon)</td><td>—</td><td>63</td></tr>
<tr><td>Another model</td><td>—</td><td>77</td><td>75</td></tr></table>"""
        rows=g.grail(doc)["scores"]
        self.assertEqual(set(rows),{"deepseek-v-4-1-flash-1214","gemini-4-carbon"})
        self.assertEqual(rows["gemini-4-carbon"]["score"],68.83)
        for bad in ["-1","120","nan","inf","N/A"]:
            with self.assertRaises(ValueError):
                g.grail(doc.replace("71.31",bad))
