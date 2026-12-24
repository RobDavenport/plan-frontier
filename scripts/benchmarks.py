"""Load a consistent LiveBench release, with no cross-version score filling."""

import csv
import io
import json
import re
import statistics
from datetime import datetime
from urllib.error import HTTPError

from providers import key, label, number

LIVEBENCH = "https://livebench.ai/"


def release_ids(fetch, today):
    # The leaderboard embeds the ordered release manifest in its public bundle.
    # Treat the file as text only. Keep each request on the pinned data origin.
    homepage = fetch(LIVEBENCH)
    asset = re.search(r'src="(?:\./|/)?(static/js/main\.[\w.-]+\.js)"', homepage)
    if not asset:
        raise ValueError("LiveBench bundle path changed")
    bundle = fetch(LIVEBENCH + asset[1])
    groups = re.findall(r'\["20\d{6}"(?:,\s*"20\d{6}")+\]', bundle)
    if not groups:
        raise ValueError("LiveBench release manifest missing")
    # LiveBench 2.0 started on this date. Keep discovering new releases if
    # older ones are eventually removed from the site navigation.
    manifests = [[s for s in json.loads(group) if s >= "20261014"] for group in groups]
    entries = max(manifests, key=lambda dates: ("20261014" in dates, len(dates)))
    return sorted({s for s in entries if datetime.strptime(s, "%Y%m%d").date().isoformat() <= today})


def numeric(row, field):
    value = row.get(field)
    if value is None or value.lower().strip() in ("", "n/a", "na", "-"):
        return None
    return number(float(value))


def score(row, field):
    value = numeric(row, field)
    if value is not None and value > 100:
        raise ValueError("Score outside 0–100")
    return value


def weighted_score(row, categories):
    weight_sum = points = 0
    for suite, metrics in categories.items():
        if suite.startswith("_"):
            continue
        values = [v for key in metrics if (v := score(row, key)) is not None]
        if values:
            weight = number(categories.get("_overall_weights", {}).get(suite, 1), positive=True)
            weight_sum += weight
            points += weight * statistics.mean(values)
    return round(points / weight_sum, 1) if weight_sum else None


def read_sheet(source):
    rows = {}
    for row in csv.DictReader(io.StringIO(source.lstrip("\ufeff"))):
        model = label(row["model"])
        if model in rows:
            raise ValueError("Duplicate benchmark result")
        rows[model] = row
    return rows


def parse_release(release, table, categories, costs, times):
    if categories.get("Coding") != ["coding"]:
        raise ValueError("Unexpected coding suite layout")
    results = {}
    for model, row in table.items():
        slug = key(model)
        if slug in results:
            raise ValueError("Ambiguous benchmark name")
        cost, elapsed = costs.get(model, {}), times.get(model, {})
        n, total = numeric(cost, "nq_coding"), numeric(cost, "coding")
        timed = numeric(elapsed, "n_coding")
        # Both sheets report means for time/output, totals for USD. Never
        # substitute avg_input_tokens: that column spans multiple suites.
        expected = numeric(elapsed, "nq_coding")
        seconds = numeric(elapsed, "coding") if n and timed == n and expected in (None, n) else None
        if n and not n.is_integer():
            raise ValueError("Invalid attempt count")
        values = dict(model=model, coding=score(row, "coding"), overall=weighted_score(row, categories),
                      input=numeric(cost, "input_price_per_million"),
                      output=numeric(cost, "output_price_per_million"),
                      tasks=n, task=total / n if total and n else None,
                      seconds=seconds, tokens=numeric(cost, "out_coding"))
        results[slug] = {k: v for k, v in values.items() if v is not None}
    if len({r["tasks"] for r in results.values() if r.get("tasks")}) > 1:
        raise ValueError("Incompatible coding task counts")
    return {"release": release, "scores": results, "source": f"{LIVEBENCH}data/{release}/"}


def load_release(fetch, release):
    base = f"{LIVEBENCH}data/{release}/"
    table = read_sheet(fetch(base + "table.csv"))
    categories = json.loads(fetch(base + "categories.json"))
    costs = read_sheet(fetch(base + "cost.csv"))
    try:
        times = read_sheet(fetch(base + "llm_time.csv"))
    except HTTPError as exc:
        if exc.code != 404:
            raise
        # Earlier releases, and potentially a new release, have no timing sheet.
        times = {}
    return parse_release(release, table, categories, costs, times)
