"""Monthly coding passes with separately published token prices."""

import html
import re

from providers import Tables, basic_offer, dollars, key

NEXUS = "https://docs.fireworks.ai/nexus/plans"
MODELS = "https://docs.fireworks.ai/nexus/open-models"
FIREWORKS = "https://fireworks.ai/pricing"
ROUTER = "https://routerplus.com/deepseek-pass/"


def nexus(fetch, today):
    plans = fetch(NEXUS + ".md").replace("\\$", "$")
    if "5-hour session limit" not in plans or "Included open model usage" not in plans:
        raise ValueError("Unknown Nexus usage policy")
    fees, caps = {}, {}
    for title, fee, cap in re.findall(
            r"^\| (Pro|Max|Ultra|Team) \| (\$[\d,.]+)(?: per seat)? per month \| "
            r"(\$[\d,.]+)(?: per seat)? per month \|", plans, re.M):
        plan = "n" + title.lower()
        fees[plan], caps[plan] = dollars(fee), dollars(cap)
    # Use only the main Standard table. Separate tables cover Flex, Spot
    # and other modes that cannot be assumed for a pinned Nexus model.
    standard = next(t for t in Tables(fetch(FIREWORKS)).tables if t and
                    t[0] == ["Model", "Tier", "Input", "Cached input", "Output"])
    rates = {key(name): dict(input=dollars(i), cache=dollars(c), output=dollars(o))
             for name, tier, i, c, o in standard[1:] if tier == "Standard"}
    models = fetch(MODELS + ".md").split("### Current models", 1)[1].split("\n###", 1)[0]
    offers = [basic_offer(plan, mid, name, rates[key(name)], cap)
              for name, mid in re.findall(r"^\| ([^|]+) \| \x60([^\x60]+)\x60 \|", models, re.M)
              if key(name) in rates for plan, cap in caps.items()]
    return dict(fees=fees, offers=offers, sources=[NEXUS, MODELS, FIREWORKS])


def routerplus(fetch, today):
    body = re.sub(r"<(script|style)\b.*?</\1>", "", fetch(ROUTER), flags=re.S | re.I)
    text = " ".join(html.unescape(re.sub("<[^>]+>", " ", body)).split())
    mid = "deepseek/deepseek-v4.1-flash-1214"
    if not all(s in text for s in (mid, "No 5-hour or weekly limit",
                                   "peak list price at every hour", "DeepSeek V4.1 Flash 1214")):
        raise ValueError("Unknown RouterPlus pass policy")
    name = "DeepSeek V4.1 Flash 1214"
    amount = r"(\$[\d,.]+)"
    prices = re.search(f"Input {amount} per 1M .*?Cached input {amount} per 1M .*?Output {amount} per 1M", text)
    extra = re.search(f"prepaid credit, at {amount} input, {amount} cached input and {amount} output per 1M", text)
    if not prices or not extra:
        raise ValueError("Missing RouterPlus rates")

    def rates(match):
        return dict(input=dollars(match[1]), cache=dollars(match[2]), output=dollars(match[3]))

    offers = [basic_offer("rp", mid, name, rates(extra))]
    fees = {}
    for suffix, fee, cap in re.findall(
            f"RouterPlus Pass( Plus| Max|) {amount} a month Usage a month {amount} of DeepSeek usage at its peak price", text):
        plan = {"": "rpass", " Plus": "rplus", " Max": "rmax"}[suffix]
        fees[plan] = dollars(fee)
        offers.append(basic_offer(plan, mid, name, rates(prices), dollars(cap)))
    return dict(fees=fees, offers=offers, sources=[ROUTER], windows=[None, None],
                paused="passes are paused" in text or "Join the waitlist" in text)
