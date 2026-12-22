"""Convert public provider catalogs to the minimal, comparable text rates we use."""

import json
import math
import re
from html.parser import HTMLParser

GO = "https://opencode.ai/inference/go/v1/models"
OC_API = "https://opencode.ai/inference/v1/models"
GO_DOC = "https://opencode.ai/docs/console/go/"
GOAT = "https://commandcode.ai/docs/plans/goat"
CC_PRICES = "https://commandcode.ai/docs/resources/pricing-limits"
CC_LIMITS = "https://commandcode.ai/docs/resources/usage-limits"


def number(value, *, positive=False):
    if type(value) not in (int, float) or not math.isfinite(value) or value < 0:
        raise ValueError("Missing or invalid nonnegative number")
    if positive and value == 0:
        raise ValueError("Expected a positive number")
    return value


def label(value):
    if not isinstance(value, str) or not 0 < len(value.strip()) <= 150:
        raise ValueError("Invalid model identifier")
    return value.strip()


def key(name):
    """Treat spacing and punctuation as cosmetic. Preserve versions, dates and variants."""
    raw = re.sub(r" \(latest\)$", "", label(name), flags=re.I).lower()
    # Only use verified equivalences. Never guess a dated snapshot from a family.
    raw = {
        "nemotron 3.5 super vl": "nemotron-super-vl-3.5",
        "amazon ergo 1.0": "ergo-1.0",
        "tencent hy4": "hy4",
        "tencent hy4 flash": "hy4 flash",
        "tencent hy4 preview": "hy4 preview",
        "hunyuan 4": "hy4",
        "hunyuan 4 flash": "hy4 flash",
    }.get(raw, raw)
    return "-".join(re.findall(r"[a-z]+|[0-9]+", raw.replace("+", " plus ")))


class Tables(HTMLParser):
    """Collect visible table cells only. Some documentation pages have several tables."""

    def __init__(self, source):
        super().__init__()
        self.tables = []
        self.in_table = self.cell = False
        self.feed(source)
        self.close()

    def handle_starttag(self, tag, attrs):
        if tag == "table":
            self.in_table = True
            self.tables.append([])
        elif self.in_table and tag == "tr":
            self.tables[-1].append([])
        elif self.in_table and tag in ("td", "th"):
            self.cell = True
            self.tables[-1][-1].append("")

    def handle_data(self, text):
        if self.cell:
            self.tables[-1][-1][-1] += text

    def handle_endtag(self, tag):
        if tag in ("td", "th"):
            self.cell = False
        if tag == "table":
            self.in_table = self.cell = False

    def rows(self, *columns):
        for table in self.tables:
            if not table:
                continue
            header = [x.strip().lower() for x in table[0]]
            if all(c in header for c in columns):
                for cells in table[1:]:
                    if len(header) == len(cells):
                        yield {h: v.strip() for h, v in zip(header, cells)}


def dollars(s):
    match = re.fullmatch(r"(?:Up to )?\$([\d,]+(?:\.\d+)?)(?:/month| of usage)?", s)
    if not match:
        raise ValueError("Unexpected USD amount in pricing table")
    return number(float(match[1].replace(",", "")), positive=True)


def basic_offer(plan, model_id, name, rates, allowance=None, **info):
    name = label(name).removesuffix(" (latest)")
    model_key = key(name)
    if name == "Muse Wonder" and model_id.endswith(("muse-wonder-1.0", "muse-wonder-1-0")):
        model_key = key("Muse Wonder 1.0")
    if not model_key:
        raise ValueError("Empty normalized model key")
    row = dict(plan=plan, id=label(model_id), name=name, key=model_key,
               input=number(rates["input"]), output=number(rates["output"]))
    for field in ("cache", "write"):
        value = rates.get(field)
        if value is not None:
            if isinstance(value, dict):
                value = {label(k): number(v) for k, v in value.items()}
            row[field] = value if isinstance(value, dict) else number(value)
    if allowance is not None:
        row["allowance"] = number(allowance, positive=True)
    if row["input"] == row["output"] == 0:
        row["free"] = True
    row.update({k: v for k, v in info.items() if v})
    return row


# OpenCode uses UTC comparisons and Command Code names the same windows in its
# calculator. Verify the actual predicates rather than assuming all variable prices
# are DeepSeek prices or assuming all multipliers are always active.
WEEKDAYS = ["mon", "tue", "wed", "thu", "fri"]
WINDOWS = [("01:00", "04:00"), ("06:00", "10:00")]


def open_schedule(cost, today):
    base = peak = 1
    for rule in cost.get("multipliers", []):
        when = rule["when"]
        if "batch" in when or "service_tier" in when:
            continue  # standard interactive service
        factor = number(rule["factor"], positive=True)
        if set(when) == {"date"}:
            bounds = when["date"]
            if not set(bounds) <= {"gte", "lt"}:
                raise ValueError("Unknown price date predicate")
            if bounds.get("gte", "0001-01-01") <= today < bounds.get("lt", "9999-12-31"):
                base *= factor
        elif when == {
            "utc_days": {"in": WEEKDAYS},
            "any": [{"all": [{"utc_hours": {"gte": a}}, {"utc_hours": {"lt": b}}]}
                    for a, b in WINDOWS],
        }:
            peak *= factor
        else:
            raise ValueError("Unknown OpenCode rate rule")
    return base, peak


def scale(rate, factor):
    if rate is None:
        return None
    if isinstance(rate, dict):
        return {k: scale(v, factor) for k, v in rate.items()}
    return number(rate) * factor


def open_offers(catalog, plans, today):
    for model in catalog["data"]:
        if "type" not in model:
            raise ValueError("OpenCode returned an incomplete catalog without types")
        if model["type"] != "chat":
            continue
        cost = model["cost"]
        base, peak = open_schedule(cost, today)
        text = cost["text"]
        cache = text["input"].get("cache", {})
        rates = dict(input=scale(text["input"]["price"], base),
                     output=scale(text["output"]["price"], base),
                     cache=scale(cache.get("read"), base), write=scale(cache.get("write"), base))
        info = model.get("go", {})
        limits = info.get("monthly_usage") or {}
        for plan, field in plans.items():
            allowance = limits.get(field) if field else None
            if field and not allowance and (rates["input"] or rates["output"]):
                # New rows may precede the cap announcement. Do not invent a cap.
                if limits and field not in limits:
                    continue
            yield basic_offer(plan, model["id"], model["name"], rates, allowance,
                              peak=peak if peak != 1 else None,
                              training=info.get("training"), restricted=info.get("limited_regions"),
                              tiered=any("overrides" in text[side] for side in ("input", "output")))


def opencode(fetch, today):
    doc = fetch(GO_DOC)
    prices = {r["plan"]: dollars(r["price"]) for r in Tables(doc).rows("plan", "price")
              if r["plan"] in {"Go", "Go Plus"}}
    # The provider currently quotes these two windows as a percentage of the month.
    text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", doc))
    caps = []
    for period in ("5-hour", "weekly"):
        match = re.search(rf"{period} limit is (\d+(?:\.\d+)?)%", text, re.I)
        if not match:
            raise ValueError("OpenCode window percentages missing")
        caps.append(float(match[1]) / 100)
    offers = list(open_offers(json.loads(fetch(GO)), {"go": "go", "plus": "go-plus"}, today))
    offers.extend(open_offers(json.loads(fetch(OC_API)), {"oc": None}, today))
    return dict(fees={"go": prices["Go"], "plus": prices["Go Plus"]}, windows=caps,
                offers=offers, sources=[GO, OC_API, GO_DOC])


def model_payload(source, required):
    """Extract JSON from the provider's server-rendered calculator, never execute scripts."""
    parts = re.findall(r"self\.__next_f\.push\((\[1,.*?\])\)</script>", source, re.S)
    stream = "".join(json.loads(part)[1] for part in parts)
    decoder = json.JSONDecoder()
    for start in re.finditer(r'\{"models":\[', stream):
        candidate = decoder.raw_decode(stream[start.start():])[0]
        if any(required in model for model in candidate["models"]):
            return candidate
    raise ValueError("Missing Command Code pricing or eligibility data")


def command_peak(item):
    rule = item.get("timeOfDay")
    if not rule:
        return None
    if rule["windows"].replace("–", "-") != "01-04 & 06-10 UTC, Mon-Fri":
        raise ValueError("Unknown Command Code peak windows")
    ratios = {round(number(rule["peak"][k]) / number(x, positive=True), 8)
              for k, x in rule["offPeak"].items() if x}
    if len(ratios) != 1:
        raise ValueError("Inconsistent peak rates")
    return ratios.pop()


def command_code(fetch, today):
    goat_page = fetch(GOAT)
    catalog = model_payload(goat_page, "minPlanName")
    scope = set(catalog["planScope"]["modelIds"])
    pricing = model_payload(fetch(CC_PRICES), "planAllowanceUsd")["models"]
    prices = {m["name"]: m for m in pricing}
    if len(prices) != len(pricing) or catalog["planScope"]["label"].lower() != "goat plan":
        raise ValueError("Ambiguous plan or model in Command Code pricing")
    caps = next(r for r in Tables(fetch(CC_LIMITS)).rows(
        "plan", "your cost", "monthly credits", "5-hour cap", "weekly cap") if r["plan"] == "GOAT")
    fee = dollars(caps["your cost"])
    windows = [dollars(caps[k]) / dollars(caps["monthly credits"]) for k in ("5-hour cap", "weekly cap")]
    # Calculator budgets can exist for EXCLUDED models. The provider's separate
    # planScope is authoritative for membership. Never infer eligibility from a price.
    offers = []
    for model in catalog["models"]:
        if model.get("decision") or not model.get("caps", {}).get("text"):
            continue
        name, model_id = model["name"], model["id"]
        item = prices.get(name)
        if item and (item["inputCost"], item["outputCost"]) != (model["inputCost"], model["outputCost"]):
            raise ValueError("Command Code pages disagree on rates for " + name)
        billing = item or model
        rates = {"input": billing["inputCost"], "output": billing["outputCost"],
                 "cache": billing.get("cacheReadCost"), "write": billing.get("cacheWriteCost")}
        if rates["write"] == "$undefined":
            rates["write"] = None
        if rates["cache"] == "$undefined":
            rates["cache"] = None
        peak = command_peak(item) if item else None
        flags = {"tiered": len(model.get("tiers", [])) > 1, "peak": peak}
        offers.append(basic_offer("cc", model_id, name, rates, **flags))
        if model_id in scope:
            allowance = item.get("planAllowanceUsd", {}).get("goat") if item else None
            offers.append(basic_offer("goat", model_id, name, rates, allowance, **flags))
    return dict(fees={"goat": fee}, windows=windows, offers=offers,
                sources=[GOAT, CC_PRICES, CC_LIMITS])
