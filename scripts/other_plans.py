"""Per-model limits from additional subscription providers."""

import json
import re

from providers import (CC_LIMITS, CC_PRICES, Tables, basic_offer, command_peak, dollars,
                       key, model_payload, number)

PRO = "https://commandcode.ai/docs/plans/pro"
MAX = "https://commandcode.ai/docs/plans/max"
MOAT = "https://commandcode.ai/docs/moat"
KODO = "https://openkodo.ai/api/public/plans"
KODO_DOC = "https://openkodo.ai/docs/billing"
CC_PLANS = {"pro":"Pro", "max10":"Max 10×", "max20":"Max 20×", "team":"Team Pro"}
MIMO = "https://mimo.mi.com/docs/en-US/price/token-plan"
MIMO_PLANS = {"mlite":"Lite", "mstandard":"Standard", "mpro":"Pro", "mmax":"Max"}
VERCEL = "https://vercel.com/docs/ai-gateway/token-pass"


def vercel(fetch, today):
    """Pass-specific USD rates, not the variable Gateway fallback catalog."""
    doc = fetch(VERCEL + ".md")
    if not all(s in doc for s in ("flat off-peak list price, 24/7, with no surge pricing",
                                  "Fixed 5-hour window capped at 20% of your monthly allowance",
                                  "starting on first request", "No 5-hour windows",
                                  "Restrict to Token Pass only")):
        raise ValueError("Unrecognized Token Pass policies")

    def table(header):
        rows = []
        for line in doc.splitlines():
            if not line.startswith("|"):
                if rows:
                    break
                continue
            cells = [s.strip() for s in line.strip().strip("|").split("|")]
            if not rows and not (len(cells) == len(header) and
                                 all(cell.startswith(prefix) for cell, prefix in zip(cells, header))):
                continue
            if not cells[0].startswith("-"):
                rows.append(cells)
        if len(rows) < 2 or len({r[0] for r in rows}) != len(rows):
            raise ValueError("Missing or duplicate Token Pass rows")
        return rows

    plans = ("vpass", "vplus")
    header, *limits = table(["Model", "Token Pass (", "Token Pass Plus ("])
    fees = {}
    for plan, title, cell in zip(plans, ("Token Pass", "Token Pass Plus"), header[1:], strict=True):
        if not cell.startswith(title + " (") or not cell.endswith(")"):
            raise ValueError("Unexpected Token Pass tier")
        fees[plan] = dollars(cell[len(title)+2:-1])
    caps = {}
    for group, base, plus in limits:
        names = group.split(" / ")
        if group == "DeepSeek V4.1 Flash (including 1017 / 1214)":
            names = ["DeepSeek V4.1 Flash" + suffix for suffix in ("", " 1017", " 1214")]
        for name in names:
            caps[name] = [dollars(s.split(" off-peak (")[0]) for s in (base, plus)]
    ids = {name: code.strip("`") for name, code in table(["Model", "Model ID"])[1:]}
    rates = {name: dict(input=dollars(i), cache=dollars(c), output=dollars(o))
             for name, i, c, o in table(["Model", "Input", "Cached input", "Output"])[1:]}
    if ids.keys() != rates.keys() or ids.keys() != caps.keys():
        raise ValueError("Incomplete Token Pass rates or allowances")
    offers = [basic_offer(plan, code, name.removeprefix("Amazon "), rates[name], cap)
              for name, code in ids.items() for plan, cap in zip(plans, caps[name], strict=True)]
    return dict(sources=[VERCEL], fees=fees, offers=offers,
                planWindows={"vpass": [.2, None], "vplus": [None, None]})


def mimo(fetch, today):
    """Individual monthly plans. Credits are not USD. Keep the original units."""
    doc = fetch(MIMO)
    visible = " ".join(re.sub(r"<[^>]*>", " ", doc).split())
    if not all(part in visible for part in (
            "All plans support", "mimo-v2.6-pro and mimo-v2.6-flash",
            "Pro and Max also support mimo-v2.6-pro-ultraspeed", "UTC 16:00–24:00",
            "the consumption coefficient is 0.8x", "system will suspend the service")):
        raise ValueError("Check MiMo eligibility, credit schedule and quota policy")
    tables = Tables(doc)
    monthly, = [t for t in tables.tables if len(t)==3 and
                [h.strip() for h in t[0]] == ["", *MIMO_PLANS.values()] and
                t[1][0]=="Pricing" and t[2][0]=="Monthly Quota"]
    fees, limits, offers = {}, {}, []
    for i, plan in enumerate(MIMO_PLANS, 1):
        fees[plan] = dollars(monthly[1][i].split(",",1)[0])
        raw = re.fullmatch(r"([\d.]+) billion Credits",monthly[2][i])
        limits[plan] = number(float(raw[1])*1000, positive=True)  # millions of credits
    fields = ["input (cache miss) token", "input (cache hit) token", "output token"]
    for row in tables.rows("model", *fields):
        name = row["model"]
        if name not in {"mimo-v2.6-pro", "mimo-v2.6-flash", "mimo-v2.6-pro-ultraspeed"}:
            raise ValueError("Check eligibility for a new MiMo model")
        costs = {k: number(float(re.fullmatch(r"([\d.]+) Credits",row[field])[1]), positive=True)
                 for k,field in zip(("input", "cache", "output"),fields)}
        for plan in MIMO_PLANS:
            if name.endswith("-ultraspeed") and plan not in {"mpro","mmax"}:
                continue
            display = "MiMo "+name[5:].title().replace("-", " ").replace("Ultraspeed","UltraSpeed")
            offers.append(dict(plan=plan, id=name, key=key(name), name=display,
                               credits=limits[plan], creditRates=costs))
    return dict(fees=fees, offers=offers, offPeakFactor=.8, sources=[MIMO])


def command_plans(fetch, today):
    pro = model_payload(fetch(PRO), "minPlanName")
    if pro["planScope"]["label"].lower() != "pro plan":
        raise ValueError("Expected Pro plan membership")
    scope = set(pro["planScope"]["modelIds"])
    maxes = {r["model"]: r for r in Tables(fetch(MAX)).rows(
        "model", "max 10× credits", "max 20× credits")}
    pricing = fetch(CC_PRICES)
    prices = {item["name"]: item for item in model_payload(pricing, "planAllowanceUsd")["models"]}
    limits = {r["plan"]: r for r in Tables(fetch(CC_LIMITS)).rows(
        "plan", "your cost", "monthly credits", "5-hour cap", "weekly cap")}
    fees, windows, max_caps, offers = {}, {}, {}, []
    for plan, title in CC_PLANS.items():
        row = limits[title]
        fees[plan] = dollars(row["your cost"])
        if plan in ("max10","max20"):
            max_caps[plan] = [dollars(row[k]) for k in ("5-hour cap","weekly cap")]
        windows[plan] = [dollars(row[k]) / dollars(row["monthly credits"]) for k in ("5-hour cap", "weekly cap")]

    moat_page = fetch(MOAT)
    # The cross-plan comparison quotes month-to-month pricing. The dedicated
    # membership page advertises a separate annual commitment.
    fees["moat"] = next(dollars(r["price/mo"]) for r in Tables(pricing).rows("plan", "price/mo")
                        if r["plan"] == "MOAT")
    yearly = re.search(r"MOAT costs (\$[\d.]+)/month, paid yearly", re.sub(r"<[^>]*>", "", moat_page))
    member = model_payload(moat_page, "minPlanName")
    for model in pro["models"]:
        if model.get("decision") or not model.get("caps", {}).get("text"):
            continue
        name, mid = model["name"], model["id"]
        item = prices.get(name)
        billing = item or model
        if (billing["inputCost"], billing["outputCost"]) != (model["inputCost"], model["outputCost"]):
            raise ValueError("Command Code rate mismatch for " + name)
        rates = command_rates(billing)
        flags = {"tiered":len(model.get("tiers", [])) > 1, "peak":command_peak(item) if item else None}
        if mid in scope:
            allowance = item.get("planAllowanceUsd", {}).get("pro") if item else None
            offers.append(basic_offer("pro", mid, name, rates, allowance, **flags))
        if name in maxes:
            for plan in ("max10", "max20"):
                amount = maxes[name][CC_PLANS[plan].lower()+" credits"]
                cap = None if amount == "Free" else dollars(amount)
                offers.append(basic_offer(plan, mid, name, rates, cap, **flags))
            # Team Pro is a standard-price, per-seat credit pool for the full catalog.
            team = dollars(limits["Team Pro"]["monthly credits"]) if rates["input"] or rates["output"] else None
            offers.append(basic_offer("team", mid, name, rates, team, **flags))
    for model in member["models"]:
        if model.get("decision") or not model.get("caps", {}).get("text"):
            continue
        peak = command_peak(model) if isinstance(model.get("timeOfDay"), dict) else None
        offers.append(basic_offer("moat", model["id"], model["name"], command_rates(model),
                                  membership=True, peak=peak, tiered=len(model.get("tiers", []))>1))
    return dict(fees=fees, windows=windows["pro"], planWindows=windows, maxCaps=max_caps, offers=offers,
                annualMoat=dollars(yearly[1]) if yearly else None,
                sources=[PRO, MAX, MOAT, CC_PRICES, CC_LIMITS])


def command_rates(model):
    def optional(k):
        value = model.get(k)
        return None if value == "$undefined" else value
    return {"input":model["inputCost"], "output":model["outputCost"],
            "cache":optional("cacheReadCost"), "write":optional("cacheWriteCost")}


def kodo_rates(model):
    fields = {"input":"input", "output":"output", "cache":"cached_input", "write":"cache_write"}
    base, factors = {}, set()
    for k, name in fields.items():
        field = name+"_price_micros_per_mtok"
        if k in ("cache", "write") and model.get(field) is None:
            continue
        standard = number(model[field])
        off = number(model.get("offpeak_"+field, 0))
        if off:
            factors.add(round(standard / off, 8))
        if k in ("input", "output") or standard or off:
            base[k] = (off or standard) / 1_000_000
    if factors and (factors != {2} or any(
            not model.get("offpeak_"+fields[k]+"_price_micros_per_mtok") for k in base)):
        raise ValueError("Inconsistent OpenKodo peak prices")
    return base, 2 if factors else None


def parse_kodo(payload, today, holidays):
    if not payload["allowances_enforced"]:
        raise ValueError("OpenKodo allowance rules changed")
    plans = {"lite":"klite", "go":"kgo", "pro":"kpro"}
    fees, windows, offers = {}, {}, []
    for plan in payload["plans"]:
        if plan["code"] not in plans:
            continue
        if plan["currency"] != "USD" or not plan["is_active"] or plan["coming_soon"]:
            raise ValueError("Unavailable OpenKodo monthly plan")
        key = plans[plan["code"]]
        fees[key] = number(plan["price_cents"], positive=True) / 100
        total = number(plan["included_credits_micros"], positive=True)
        windows[key] = [number(plan[f], positive=True) / total for f in
                        ("credits_per_5h_micros","credits_per_week_micros")]
    allowances = payload["model_allowances"]
    for m in payload["models"]:
        if m["kind"] != "chat" or not m["is_active"] or m["coming_soon"]:
            continue
        mid = m["code"]
        rates, peak = kodo_rates(m)
        # An active promotion has no stable per-token price. Keep its published
        # list rates and expiry accessible, separately from the paid frontier.
        promo = (m.get("free_until") or "")[:10]
        flags = dict(peak=peak, tiered=bool(m["high_rate_threshold_tokens"]))
        if promo and today < promo:
            flags.update(free=True, freeUntil=promo)
        offers.append(basic_offer("ok", mid, m["name"], rates, **flags))
        if m["wallet_only"]:
            continue
        for code, plan in plans.items():
            amount = allowances[code].get(mid)
            if amount:
                cap = number(amount, positive=True) / 1_000_000
                offers.append(basic_offer(plan, mid, m["name"], rates, cap, **flags))
            elif flags.get("free"):
                offers.append(basic_offer(plan, mid, m["name"], rates, **flags))
    return dict(fees=fees, windows=windows["klite"], planWindows=windows, offers=offers,
                holidays=holidays, sources=[KODO, KODO_DOC, "https://openkodo.ai/pricing"])


def openkodo(fetch, today):
    import holidays
    # Both weekday peak windows fall on the same civil date in Beijing and UTC.
    year = int(today[:4])
    dates = holidays.country_holidays("CN", years=[year, year+1])
    return parse_kodo(json.loads(fetch(KODO)), today, sorted(day.isoformat() for day in dates))
