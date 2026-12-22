"""The fixtures exercise published units and ambiguity, independent of live prices."""
import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import direct
import refresh


class DirectRates(unittest.TestCase):
    def test_rate_parser_preserves_precision_and_never_guesses_a_range(self):
        self.assertEqual(direct.dollars(r"\$0.000075"), .000075)
        self.assertIsNone(direct.dollars("-"))
        for text in ("$2–4", "€2", "free", "$0.02 per hour", "$1 | $2", "$-1"):
            with self.assertRaises(ValueError):
                direct.dollars(text)

    def test_mimo_uses_overseas_interactive_usd_and_correct_cache_column(self):
        doc = """Overseas: dollar / M tokens
<table><tr><th>Inference Type</th><th>Model Name</th><th>Input (Cache Hit)</th>
<th>Input (Cache Miss)</th><th>Output</th></tr>
<tr><td>Real-time API</td><td>mimo-a</td><td>¥1</td><td>¥4</td><td>¥8</td></tr>
<tr><td>Real-time API</td><td>mimo-a</td><td>$0.02</td><td>$1</td><td>$2</td></tr>
<tr><td>mimo-b</td><td>$0.04</td><td>$2</td><td>$4</td></tr>
<tr><td>Batch API</td><td>mimo-a</td><td>$0.01</td><td>$0.5</td><td>$1</td></tr>
<tr><td>mimo-b</td><td>$0.02</td><td>$1</td><td>$2</td></tr></table>"""
        (a, first), (b, second) = direct.xiaomi(doc)
        self.assertEqual((a,b),("mimo-a","mimo-b"))
        self.assertEqual((first["input"],first["cache"],second["output"]),(1,.02,4))
        with self.assertRaises(ValueError):
            list(direct.xiaomi(doc.replace("M tokens","K tokens")))

    def test_bedrock_global_standard_first_with_separate_us_cache_writes(self):
        doc = """amazon.ergo-1.0 on-demand prices per 1 million tokens
<table><tr><th>Inference option</th><th>Input</th><th>Output</th><th>Cache read</th>
<th>Cache write (TTL 30 mins)</th></tr>
<tr><td>US CRIS (Standard tier)</td><td>$1.1</td><td>$3.3</td><td>$0.033</td><td>$1.375</td></tr>
<tr><td>Global CRIS (Standard tier)</td><td>$1</td><td>$3</td><td>$0.03</td><td>$1.25</td></tr></table>"""
        (_, base), (_, us) = direct.amazon(doc)
        self.assertEqual(base["input"],1)
        self.assertEqual(base["cache"],.03)
        self.assertEqual(us["write"],{"30m":1.375})

    def test_cache_writes_and_context_bands(self):
        doc = """| Model | Base input tokens | 5m cache writes | 1h cache writes | Cache hits and refreshes | Output tokens |
| --- | --- | --- | --- | --- | --- |
| Claude Demo (for prompts up to 100,000 tokens) | $1 | $1.25 | $2 | $0.05 | $4 |
| Claude Demo (for prompts over 100,000 tokens) | $5 | $6.25 | $10 | $0.25 | $20 |"""
        (model, low), (_, high) = direct.anthropic(doc)
        self.assertEqual(model, "Claude Demo")
        self.assertEqual(low["write"], {"5m":1.25,"1h":2})
        self.assertEqual((low["input"],low["cache"],low["output"]),(1,.05,4))
        self.assertEqual((high["tier"],high["output"]),(">100K input",20))

    def test_google_text_audio_and_storage_remain_separate(self):
        doc = """## Gemini 3.1 Flash Lite {#gemini-3.1-flash-lite}
Standard
<table><tr><th>Feature</th><th>Paid Tier, per 1M tokens in USD</th></tr>
<tr><td>Input price</td><td>$0.1 (text / image) $9.99 (audio)</td></tr>
<tr><td>Output price</td><td>$0.4</td></tr>
<tr><td>Context caching price</td><td>$0.01 (text / image) $0.99 (audio)
$1.00 / 1,000,000 tokens per hour (storage price)</td></tr></table>"""
        (_, rates), = direct.google(doc)
        self.assertEqual((rates["input"],rates["cache"],rates["output"]),(.1,.01,.4))
        self.assertIn("$1.00",rates["note"])
        with self.assertRaises(ValueError):
            list(direct.google(doc.replace("(text / image)", "(other)")))

    def test_meta_matches_local_table_caption(self):
        row = """<table><tr><th>Usage</th><th>Standard mode (per 1M tokens)</th></tr>
<tr><td>Input</td><td>$4.00</td></tr><tr><td>Output</td><td>$20.00</td></tr>
<tr><td>Cached input</td><td>$0.2</td></tr></table>"""
        many = 'Muse Ember 1.1 (muse-ember-1.1) also available. Model: muse-wonder-1.0.'+row
        many += 'Muse Ember 1.1 (muse-ember-1.1) rates:'+row.replace("$4.00","$0.07")
        found = dict(direct.meta(many))
        self.assertEqual(found["muse-wonder-1.0"]["input"],4)
        self.assertEqual(found["muse-ember-1.1"]["input"],.07)

    def test_only_official_minimax_rows_and_known_units(self):
        doc = r"""### Official Models
| Model | Input \$ / M tokens | Output \$ / M tokens | Prompt caching Read \$ / M tokens |
| :- | :-: | :-: | :-: |
| MiniMax-M4 | $1 | $5 | $0.012 |
| MiniMax-M4 US Hosting (by partners) | $2 | $10 | $0.024 |
### Third-Party Models
| Model | Input $ / M tokens | Output $ / M tokens | Read |
| :- | :- | :- | :- |
| MiniMax-unknown | $1 | $2 | $3 |
"""
        levels = list(direct.minimax(doc))
        self.assertEqual(len(levels),2)
        self.assertEqual(levels[0][1]["output"],5)
        self.assertEqual(levels[1][1]["tier"],"US via partners")
        self.assertFalse(list(direct.minimax(doc.replace("Input \\$ / M","Input \\$ / K"))))

    def test_feed_guards_detect_empty_or_conflicting_pages(self):
        with self.assertRaises(ValueError):
            direct.load_direct("directZai",lambda _: "")
        doc = """| Model | Input | Cached Input | Cached Input Storage | Output |
| --- | --- | --- | --- | --- |
| GLM-5.1 | $1 | $0.12 | - | $5 |
| GLM-5.1 | $2 | $0.24 | - | $10 |"""
        with self.assertRaisesRegex(ValueError,"Conflicting"):
            direct.load_direct("directZai",lambda _:doc)

    def test_published_rates_are_backed_by_their_own_source(self):
        snapshot=json.loads(refresh.FILE.read_text("utf-8"))
        models=set()
        for name,feed in direct.FEEDS.items():
            source=snapshot[name]
            self.assertEqual(source["page"],feed.page)
            self.assertTrue(source["page"].startswith("https://"))
            self.assertGreaterEqual(len(source["rates"]),feed.minimum)
            for key, item in source["rates"].items():
                self.assertNotIn(key,models)
                models.add(key)
                self.assertEqual(key,direct.key(item["model"]))
                for tier in item["tiers"]:
                    self.assertGreater(tier["input"],0)
                    self.assertGreater(tier["output"],0)
                    self.assertTrue(tier["cache"] is None or tier["cache"]>=0)
