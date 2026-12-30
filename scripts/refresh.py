"""Refresh one validated static snapshot. No API keys, browser or paid inference."""

import argparse
import concurrent.futures
import json
import os
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from benchmarks import load_release, release_ids
from direct import FEEDS, load_direct
from indices import SERIES, load_index, validate
from other_plans import command_plans, mimo, openkodo, vercel
from passes import nexus, routerplus
from providers import command_code, number, opencode

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / "data" / "catalog.json"
SCHEMA = 1
LIMIT = 8 * 1024 * 1024
MIN_OFFERS = {"opencode": {"go": 10, "plus": 10, "oc": 25},
              "command": {"goat": 25, "cc": 30},
              "commandPlans": {"pro":40, "max10":50, "max20":50, "moat":50, "team":50},
              "openkodo": {"klite":4, "kpro":8, "ok":10},
              "nexus": {"npro":5, "nmax":5, "nultra":5, "nteam":5},
              "routerplus": {"rpass":1, "rplus":1, "rmax":1, "rp":1},
              "mimo": {"mlite":2, "mstandard":2, "mpro":3, "mmax":3},
              "vercel": {"vpass":6, "vplus":6}}


def fetch(url, *, binary=False):
    request = Request(url, headers={"User-Agent": "PlanFrontier/1.0 (+https://github.com/RobDavenport/plan-frontier)"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=30) as page:
                data = page.read(LIMIT + 1)
                if not data or len(data) > LIMIT:
                    raise ValueError("Unexpected response size")
                return data if binary else data.decode("utf-8-sig")
        except (URLError, TimeoutError, ConnectionError) as error:
            if isinstance(error, HTTPError) and error.code < 500:
                raise
            if attempt == 2:
                raise
            time.sleep(2 ** attempt)


def check_catalog(name, catalog, prior=None):
    fees, offers = catalog["fees"], catalog["offers"]
    windows = catalog.get("windows")
    if name not in ("mimo", "vercel", "nexus", "routerplus") and not (windows and 0 < windows[0] <= windows[1] <= 1):
        raise ValueError("Invalid five-hour or weekly limit")
    counts = Counter(o["plan"] for o in offers)
    old = Counter(o["plan"] for o in (prior or {}).get("offers", []))
    for plan, minimum in MIN_OFFERS[name].items():
        if counts[plan] < max(minimum, old[plan] * .65):
            raise ValueError(f"{plan} catalog unexpectedly small")
        if plan in ("oc", "cc", "ok", "rp"):
            continue
        number(fees[plan], positive=True)
        if name == "mimo":
            for offer in (o for o in offers if o["plan"] == plan):
                number(offer["credits"], positive=True)
                for field in ("input", "output", "cache"):
                    number(offer["creditRates"][field], positive=True)
            continue
        if name == "vercel":
            if catalog["planWindows"][plan] != ([.2, None] if plan == "vpass" else [None, None]):
                raise ValueError("Invalid Token Pass limits")
        elif plan in catalog.get("planWindows", {}):
            five, week = catalog["planWindows"][plan]
            if not 0 < five <= week <= 1:
                raise ValueError("Invalid plan window")
        priced = sum(1 for o in offers if o["plan"] == plan and (
            o.get("allowance") or o.get("free") or (plan=="moat" and o.get("membership"))))
        if priced < counts[plan] * .9:
            raise ValueError(f"{plan} lost allowance data")
    ids = [(o["plan"], o["id"]) for o in offers]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate offer")
    catalog["offers"].sort(key=lambda x: (x["key"], x["plan"], x["id"]))


def check_release(data):
    scores = data["scores"]
    if len(scores) < 8 or sum("coding" in r and "task" in r for r in scores.values()) < 8:
        raise ValueError("Too few benchmark results")
    if not all("overall" in row for row in scores.values()):
        raise ValueError("Invalid overall benchmark results")


def benchmarks(fetch, today, prior):
    ids = release_ids(fetch, today)
    if prior and ids[-1] < prior["releases"][0]["release"]:
        raise ValueError("Benchmark release went backwards")
    # Keep several independent releases, including the original GLM-5.3 results.
    wanted = sorted(set(ids[-4:] + ids[:1]), reverse=True)
    saved = {entry["release"]: entry for entry in (prior or {}).get("releases", [])}
    releases = []
    for index, release in enumerate(wanted):
        if index and release in saved:
            data = saved[release]
        else:
            data = load_release(fetch, release)
        check_release(data)
        releases.append(data)
    return {"releases": releases, "credit": "LiveBench, LiveBench 2.0 (CC BY 4.0)"}


def subscription_matches(snapshot):
    current = snapshot["bench"]["releases"][0]["scores"]
    return {o["key"] for k in MIN_OFFERS for o in snapshot[k]["offers"]
            if o["key"] in current and (o.get("allowance") or o.get("credits"))}


def shared_reads(read):
    """Use one copy per URL when two benchmarks share a report or dataset."""
    requests = {}
    guard = Lock()

    def get(url, **kwargs):
        pending = concurrent.futures.Future()
        with guard:
            result = requests.setdefault((url, kwargs.get("binary", False)), pending)
        if result is pending:
            try:
                pending.set_result(read(url, **kwargs))
            except Exception as exc:
                pending.set_exception(exc)
        return result.result()

    return get


def assemble(prior, timestamp, read=fetch):
    read_index = shared_reads(read)
    today = timestamp[:10]
    output = {"schema": SCHEMA, "checked": timestamp, "stale": []}

    def source(name):
        previous = prior.get(name)
        if name == "bench":
            part = benchmarks(read, today, previous)
        elif name in FEEDS:
            part = load_direct(name, read, previous)
        elif name in SERIES:
            part = load_index(name, read_index, today)
        else:
            loaders = {"opencode":opencode, "command":command_code, "commandPlans":command_plans,
                       "nexus":nexus, "routerplus":routerplus,
                       "openkodo":openkodo, "mimo":mimo, "vercel":vercel}
            part = loaders[name](read, today)
            check_catalog(name, part, previous)
        return {**part, "checked": timestamp}

    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        futures = {name: pool.submit(source, name) for name in (*MIN_OFFERS, "bench", *SERIES, *FEEDS)}
        for name, future in futures.items():
            try:
                output[name] = future.result()
                if name == "bench" and len(subscription_matches(output)) < 4:
                    raise ValueError("Insufficient subscription / LiveBench matches")
                if name in SERIES:
                    keys = {r["key"] for k in MIN_OFFERS for r in output[k]["offers"]}
                    validate(output[name], keys, prior.get(name), name)
            except Exception as exc:
                # If only one upstream source fails, keep its last verified values
                # and original timestamp. Other sources can still add new models.
                if name not in prior:
                    raise
                print(f"WARNING {name} kept previous data ({type(exc).__name__}: {exc})", file=sys.stderr)
                output[name] = prior[name]
                output["stale"].append(name)
    rows = [r for k in MIN_OFFERS for r in output[k]["offers"]]
    matched = subscription_matches(output)
    direct = set().union(*(output[n]["rates"] for n in FEEDS))
    print(f"{len(direct.intersection(r['key'] for r in rows))} models matched to direct API prices")
    print(f"{len(rows)} offers, {len(matched)} subscription models on the latest benchmark")
    for name in SERIES:
        print(f"{name}: {len(output[name]['scores'])} models matched")
    return output


def comparable(snapshot):
    # The Pages artifact also includes runs rebuilt from the pinned workload.
    # Neither that generated field nor verification times are feed changes.
    return {k: {a: b for a, b in v.items() if a != "checked"} if isinstance(v, dict) else v
            for k, v in snapshot.items() if k not in {"checked", "stale", "runs"}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--strict", action="store_true", help="Abort if any source requires a fallback")
    args = parser.parse_args()
    now = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    prior = json.loads(FILE.read_text("utf-8")) if FILE.exists() else {}
    if prior.get("schema") != SCHEMA:
        prior = {}
    data = assemble(prior, now)
    if data["stale"] and args.strict:
        raise SystemExit("Strict refresh needs all sources")
    changed = comparable(data) != comparable(prior)
    FILE.parent.mkdir(exist_ok=True)
    tmp = FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8", newline="\n")
    tmp.replace(FILE)
    if path := os.environ.get("GITHUB_OUTPUT"):
        with open(path, "a", encoding="utf-8") as result:
            print(f"changed={str(changed).lower()}", file=result)
            print(f"stale={','.join(data['stale'])}", file=result)
    print("Snapshot updated" if changed else "No price, catalog or score changes")


if __name__ == "__main__":
    main()
