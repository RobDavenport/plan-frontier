"""Load independent public benchmark series. Preserve native scales and tested names."""

import csv
import io
import math
import re
from datetime import date

from providers import key, label, number
from game_indices import EFFORT, LOADERS

EPOCH = "https://epoch.ai/data/eci_scores.csv"
ARENA = "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset"
# The different splits deliberately stay separate. Their ratings are not interchangeable.
BOARDS = {
    "arenaTasks": ("agent", "overall", "score"),
    "agent": ("agent_capability", "code", "index_score"),
    "webdev": ("webdev", "overall", "rating"),
    "screenshot": ("webdev", "image_to_webdev", "rating"),
    "text": ("text_style_control", "overall", "rating"),
}
SERIES = (*BOARDS, "epoch", *LOADERS)
# Small published experiments have fewer participating models than the general boards.
MIN_MODELS = {"studio3d": 4, "grail": 5, "graphics": 5, "frontier3d": 7}


def identity(name):
    """Prefer the highest named effort, never the highest achieved score."""
    effort = 0
    match = re.search(r" \((\w+)\)$", name)
    if match and match[1].lower() in EFFORT:
        effort = EFFORT.index(match[1].lower()) + 1
        name = name[:match.start()]
    # The provider's shorter version label and Arena's full snapshot date.
    name = re.sub(r"^DeepSeek-V4\.1-Flash-2026(1214|1017)$", r"DeepSeek V4.1 Flash \1", name)
    return key(name), effort


def result(model, value, low, high):
    score = number(float(value), positive=True)
    if score > 10000:
        raise ValueError("Unexpected benchmark scale")
    item = {"model": label(model), "score": round(score, 2)}
    if low is not None and low != "" and high is not None and high != "":
        lo, hi = number(float(low)), number(float(high))
        if not lo <= score <= hi:
            raise ValueError("Invalid score interval")
        item.update(low=round(lo, 2), high=round(hi, 2))
    return item


def arena_tasks(rows, today):
    """Overall Agent Arena publishes signed scores and two separate medians.

    Retain the entire board, including new models without any plan listing.
    """
    scores, dates = {}, set()
    for row in rows:
        if row["category"] != "overall":
            continue
        dates.add(date.fromisoformat(str(row["leaderboard_publish_date"])).isoformat())
        model = label(row["model_name"])
        slug = "arena-" + key(model)
        if slug in scores:
            raise ValueError("Duplicate Arena model setting")
        score, low, high = (float(row[k]) for k in ("score", "score_ci_lower", "score_ci_upper"))
        if not all(map(math.isfinite, (score, low, high))) or not low <= score <= high:
            raise ValueError("Invalid Arena score or interval")
        # Strip only known effort suffixes for the rate lookup. Keep the full
        # setting as the observation ID so a rate match never merges results.
        item = dict(model=model, modelKey=identity(model)[0], score=score, low=low, high=high)
        for field, target in (("cost_per_task_p50", "task"), ("output_tokens_per_task_p50", "tokens")):
            if row[field] is not None:
                item[target] = number(row[field])
        scores[slug] = item
    if len(dates) != 1 or max(dates) > today:
        raise ValueError("Invalid Arena task snapshot date")
    return dict(scores=scores, published=dates.pop(), source=ARENA + "/tree/main/agent",
                category="overall", credit="Arena, Leaderboard Dataset (CC BY 4.0)")


def parse_arena(rows, name, today):
    if name == "arenaTasks":
        return arena_tasks(rows, today)
    split, category, field = BOARDS[name]
    bound = field + ("_ci" if field == "index_score" else "")
    dates, groups = set(), {}
    for row in rows:
        if row["category"] != category:
            continue
        dates.add(date.fromisoformat(str(row["leaderboard_publish_date"])).isoformat())
        model = label(row["model_name"])
        slug, effort = identity(model)
        candidates = groups.setdefault(slug, {})
        # A leaderboard can publish different scores under identical labels.
        # Omit an ambiguous result instead of choosing one by rank or row order.
        candidates[effort] = None if effort in candidates else result(
            model, row[field], row[bound+"_lower"], row[bound+"_upper"])
    if len(dates) != 1 or max(dates) > today:
        raise ValueError("Arena publication date is missing, mixed or in the future")
    scores = {slug: best for slug, choices in groups.items() if (best := choices[max(choices)])}
    return dict(scores=scores, published=dates.pop(), source=ARENA + "/tree/main/" + split,
                category=category, credit="Arena, Leaderboard Dataset (CC BY 4.0)")


def parse_epoch(text):
    scores = {}
    for row in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        name = label(row["Model"])
        slug = key(name)
        if slug in scores:
            raise ValueError("Ambiguous Epoch AI model " + slug)
        scores[slug] = result(name, row["eci"], row["eci_ci_low"], row["eci_ci_high"])
    # Epoch's date column is each model's release date, not the score update time.
    return dict(scores=scores, source=EPOCH, credit="Epoch AI, Epoch Capabilities Index (CC BY)")


def load_index(name, read, today):
    if name in LOADERS:
        return LOADERS[name](read, today)
    if name == "epoch":
        return parse_epoch(read(EPOCH))
    import polars as pl  # Only required when refreshing the Parquet datasets.
    url = f"{ARENA}/resolve/main/{BOARDS[name][0]}/latest-00000-of-00001.parquet"
    table = pl.read_parquet(io.BytesIO(read(url, binary=True)))
    return parse_arena(table.iter_rows(named=True), name, today)


def validate(part, keys, prior, name=None):
    if part.get("published", "") < (prior or {}).get("published", ""):
        raise ValueError("Benchmark date went backwards")
    if name == "arenaTasks":
        for field in ("task", "tokens"):
            count = sum(field in v for v in part["scores"].values())
            previous = sum(field in v for v in (prior or {}).get("scores", {}).values())
            if count < max(8, previous * .65):
                raise ValueError("Insufficient Arena task telemetry")
        return
    matched = sorted(keys.intersection(part["scores"]))
    previous = keys.intersection((prior or {}).get("scores", {}))
    if name=="studio3d" and part["run"] < (prior or {}).get("run", ""):
        raise ValueError("studio3d release went backwards")
    if len(matched) < max(MIN_MODELS.get(name,8), len(previous) * .65):
        raise ValueError("Insufficient benchmark coverage")
    # Publish only the models with a corresponding provider listing.
    part["scores"] = {k: part["scores"][k] for k in matched}
