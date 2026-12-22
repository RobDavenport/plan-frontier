"""First-party, per-million USD prices. Never infer these from a third-party route."""
import re
from dataclasses import dataclass

from providers import Tables, key, label, number

USD = r"\$([0-9]+(?:\.[0-9]+)?)"


def dollars(value):
    """Only accept a single published USD amount, including fractional cents."""
    if value is None or value.strip() in ("-", "—", "N/A"):
        return None
    cell = re.sub(r"<sup>.*?</sup>", "", value.strip()).replace("\\$", "$")
    found = re.fullmatch(USD + r"(?: / MTok)?", cell)
    if not found:
        raise ValueError("Ambiguous USD rate")
    return number(float(found[1]))


def price(model, tier, prompt, output, cache=None, *, writes=None, note="", **time):
    rates = dict(tier=label(tier), input=dollars(prompt), output=dollars(output), cache=dollars(cache), **time)
    for field in ("input", "output"):
        number(rates[field], positive=True)
    if writes:
        amounts = {label(k): dollars(v) for k, v in writes.items() if dollars(v) is not None}
        if amounts:
            rates["write"] = amounts
    if note:
        rates["note"] = note
    return label(model), rates


def markdown(doc):
    """Yield header and row pairs. A new header is required after every break."""
    header = None
    for line in doc.splitlines():
        if not line.strip().startswith("|"):
            header = None
            continue
        cells = [s.strip().replace("**", "").replace("\\$", "$") for s in line.strip().strip("|").split("|")]
        if header is None:
            header = cells
        elif len(cells) == len(header) and not re.fullmatch(r"[:-]+", cells[0]):
            yield header, cells


def openai(doc):
    if "272,000 input tokens" not in doc:
        raise ValueError("Check OpenAI's context boundary")
    for mode in ("Standard", "Fast", "Ultrafast"):
        if f"### {mode} pricing data" not in doc:
            continue
        section = doc.split(f"### {mode} pricing data", 1)[1].split("\n### ", 1)[0]
        for header, row in markdown(section):
            if not re.match(r"^gpt-[56]", row[0]):
                continue
            model = row[0].split(" (")[0]
            if header == ["Model", "Input", "Output", "Cached input"]:
                yield price(model, mode, *row[1:])
            elif (len(header) == 11 and header[1:] == [
                f"{size} context {name}" for size in ("Short", "Long")
                for name in ("input", "output", "cached input", "30m write", "12h write")
            ]):
                for start, limit in ((1, "≤272K"), (6, ">272K")):
                    if row[start] == "-":
                        continue
                    note = ""
                    if mode == "Ultrafast" and model in ("gpt-6.2-astra", "gpt-6.2-sol") and "February 28, 2027" in section:
                        note = "Promotional Ultrafast pricing through 28 Feb 2027 Pacific time."
                    yield price(model, mode+" · "+limit, *row[start:start+3],
                                writes={"30m":row[start+3], "12h":row[start+4]}, note=note)
    for header, cells in markdown(doc):
        if cells[0] == "Codex" and len(header) == 7 and header[2:5] == ["Input","Output","Cached input"]:
            yield price(cells[1], "Standard", *cells[2:5], writes={"30m":cells[5], "12h":cells[6]})


def amazon(doc):
    if "on-demand prices per 1 million tokens" not in doc or "amazon.ergo-1.0" not in doc:
        raise ValueError("Check Bedrock model and pricing unit")
    rows = Tables(doc).rows("inference option", "input", "output", "cache read", "cache write (ttl 30 mins)")
    options = {r["inference option"]:r for r in rows}
    for scope in ("Global", "US"):
        row = options[scope+" CRIS (Standard tier)"]
        yield price("Amazon Ergo 1.0", scope+" · Standard", row["input"], row["output"],
                    row["cache read"], writes={"30m":row["cache write (ttl 30 mins)"]})


def xiaomi(doc):
    visible = " ".join(re.sub(r"<[^>]*>", " ", doc).split())
    if "Overseas: dollar / M tokens" not in visible:
        raise ValueError("Check MiMo USD units")
    note = "Cache writes are temporarily free." if "Cache Write: Limited-time Free" in visible else ""
    for table in Tables(doc).tables:
        if not table or [v.strip().lower() for v in table[0]] != [
                "inference type", "model name", "input (cache hit)", "input (cache miss)", "output"]:
            continue
        mode = None
        for row in table[1:]:
            if len(row)==5:
                mode = row[0]
            if mode != "Real-time API" or len(row) not in (4,5):
                continue
            name, hit, miss, output = row[-4:]
            if name.startswith("mimo-") and miss.startswith("$"):
                yield price(name, "Overseas · Real-time", miss, output, hit, note=note)


def anthropic(doc):
    for header, row in markdown(doc):
        if header != ["Model","Base input tokens","5m cache writes","1h cache writes",
                      "Cache hits and refreshes","Output tokens"]:
            continue
        model, inp, short, long, cache, out = row
        if not model.startswith("Claude ") or "retired" in model:
            continue
        name, _, condition = model.partition(" (")
        tier = "Standard"
        if condition:
            if condition.startswith("for prompts up to 100,000 tokens"):
                tier = "≤100K input"
            elif condition.startswith("for prompts over 100,000 tokens"):
                tier = ">100K input"
            else:
                continue
        note = ""
        if "1.1x" in doc and not name.endswith(" 4.5"):
            note = "Global rate. US-only inference adds 10% where available."
        yield price(name, tier, inp, out, cache, writes={"5m":short, "1h":long}, note=note)


def minimax(doc):
    official = doc.split("### Official Models", 1)[1].split("\n### ", 1)[0]
    for header, row in markdown(official):
        if len(header)!=4 or not header[1].startswith("Input $ / M") or not header[2].startswith("Output") or "Read" not in header[3]:
            continue
        name, _, us = row[0].partition(" US Hosting")
        if name.startswith("MiniMax-"):
            yield price(name, "US via partners" if us else "Standard", *row[1:])


def zai(doc):
    for header, row in markdown(doc):
        if header == ["Model","Input","Cached Input","Cached Input Storage","Output"] and re.match(r"GLM-[5-9]", row[0]):
            if row[1].startswith("$") and row[4].startswith("$"):
                note = "Cache storage is temporarily free." if "Limited-time Free" in row[3] else ""
                yield price(row[0], "Standard", row[1], row[4], row[2], note=note)


def grok(doc):
    for header, row in markdown(doc):
        if header != ["Model","Context","Input / 1M tokens","Cached input / 1M tokens","Output / 1M tokens"]:
            continue
        parsed = re.fullmatch(r"(grok-[\d.]+) \(([<≥]) (\d+)k prompt tokens\)", row[0])
        if parsed:
            yield price(parsed[1], f"{parsed[2]}{parsed[3]}K input", row[2], row[4], row[3])


def mistral(doc):
    def usd(cell):
        return cell.partition(" (")[0]
    for header, row in markdown(doc):
        if header != ["Model","Input","Cached input","Output"]:
            continue
        model = re.match(r"\[(Mistral (?:\d+ (?:Flash|Nano)|Large \d+))\]", row[0])
        if model and "/M Tokens" in row[1] and "/M Tokens" in row[3]:
            yield price(model[1], "Standard", usd(row[1]), usd(row[3]), usd(row[2]))


def kimi(doc):
    # These are the data rows of the visible pricing tables. Their Markdown
    # counterpart is empty. Read literal strings without executing page code.
    for table in doc.split("DocTable,{")[1:]:
        header, sep, rows = table.partition("rows:[[")
        if not sep or not all(word in header for word in ("Base tokens", "Input", "Output", "Cached Input")):
            continue
        writes = "5m writes" in header and "1h writes" in header
        for row in rows.split("]]", 1)[0].split("],["):
            ids = re.findall(r"`(kimi-k[\w.-]+)`", row)
            rates = re.findall(r"`(\$[\d.]+ / MTok)`", row)
            if not ids or len(rates) != (5 if writes else 3):
                raise ValueError("Unexpected Moonshot price row")
            # The K2 range is restricted to older accounts, and K3.2 Flash is
            # explicitly excluded from self-service accounts on the price page.
            if ids[0].startswith("kimi-k2") or (ids[0]=="kimi-k3.2-flash" and "contact sales" in doc.lower()):
                continue
            yield price(ids[0], "Standard", *rates[:3], writes={"5m":rates[3], "1h":rates[4]} if writes else None,
                        note="Availability depends on account tier.")


def deepseek(doc):
    table = next(t for t in Tables(doc).tables if t and t[0][0]=="MODEL")
    models = next(r[1:] for r in table if r[0]=="MODEL VERSION")
    if "01:00 - 04:00" not in doc or "06:00 - 10:00" not in doc or "Chinese public holidays" not in doc:
        raise ValueError("DeepSeek changed its peak schedule")
    prices = {}
    for i,row in enumerate(table):
        if "OFF-PEAK" not in row:
            continue
        field = row[row.index("OFF-PEAK")-1].replace(" ", "")
        if table[i+1][0] != "PEAK":
            raise ValueError("Missing DeepSeek peak tier")
        prices[field] = (row[-len(models):],table[i+1][1:])
    for idx, model in enumerate(models):
        for j, window in enumerate(("Off-peak", "Peak")):
            inp, out, cache = [prices[f][j][idx] for f in ("1MINPUTTOKENS(CACHEMISS)","1MOUTPUTTOKENS","1MINPUTTOKENS(CACHEHIT)")]
            yield price(model, window, inp, out, cache, peakOnly=bool(j),
                        note="Peak hours use UTC weekdays, excluding Chinese public holidays.")


def subq(doc):
    promo = "50% off until December 27, 11:59 PM PST" in " ".join(doc.split())
    if not promo and re.search(r"% off|until December|discount", doc, re.I):
        raise ValueError("Check SubQ offer dates")
    for section in re.split(r"(?m)^## ", doc):
        if not section.startswith("SubQ Savant "):
            continue
        model = re.search(r"Model ID: `(subq-savant-[\d.]+)`", section)[1]
        raw = re.search(r"(?m)^- Pricing: (.+)",section)[1]
        fields = re.findall(r"(Text input|Cached input|Output) \((\$[\d.]+) / 1M tokens\)",raw)
        rates = [dict(fields)[k] for k in ("Text input","Output","Cached input")]
        if promo:
            yield price(model, "50% promotion", *rates, until="2026-12-28T08:00:00Z",
                        note="Until 27 Dec 2026, 11:59 pm PST. Availability depends on your account.")
            rates = ["$"+format(dollars(v)*2, ".9g") for v in rates]
        yield price(model, "Standard", *rates,
                    note="List rates before the published 50% discount." if promo else "Preview access varies by account.")


def google(doc):
    for section in re.split(r"(?m)^## ",doc):
        match = re.match(r"Gemini [^{\n]+\{#(gemini-[a-z0-9.-]+)\}",section)
        if not match or not re.fullmatch(r"gemini-(?:\d+(?:\.\d+)?-)?(?:flash(?:-lite)?|carbon|neon|hydrogen|helium|argon)",match[1]):
            continue
        if "Standard" not in section:
            continue
        table = Tables(section.split("Standard",1)[1]).tables[0]
        if "per 1M tokens in USD" not in table[0][-1]:
            raise ValueError("Unknown Gemini unit")
        rates = [" ".join(next(row[-1] for row in table if row[0].strip().startswith(field)).split())
                 for field in ("Input price","Output price","Context caching price")]
        cache = rates[2]
        rates[2] = cache.split("/ 1,000,000")[0] if "storage price" in cache.lower() else cache
        if "storage price" in cache.lower():
            rates[2] = re.sub(r"\s+\$[\d.]+\s*$","",rates[2])
        note = "Implicit cache only." if "Implicit caching only" in cache else ""
        storage = re.findall(r"(\$[\d.]+) / 1,000,000 tokens per hour",cache)
        notes = ["Storage "+value+" per million cached tokens per hour." for value in storage] or [note]
        # Entries can quote an additional, higher audio price. Only use the
        # explicitly identified text portion, never the storage or audio price.
        rates = [s.split("(text /")[0] for s in rates]
        amounts = [re.findall(r"\$[\d.]+",r) for r in rates]
        if all("through December 31, 2026" in s and "starting January 1, 2027" in s for s in rates):
            if not all(len(a)==2 for a in amounts):
                raise ValueError("Ambiguous Gemini date tier")
            yield price(match[1], "Through Dec 2026", *(a[0] for a in amounts), until="2027-01-01T00:00:00Z",note=notes[0])
            yield price(match[1], "From Jan 2027", *(a[1] for a in amounts),note=notes[-1])
        elif all(len(a)==1 for a in amounts):
            yield price(match[1], "Standard", *(a[0] for a in amounts), note=notes[0])
        else:
            raise ValueError("Check Gemini tiers")


def meta(doc):
    # Match the preceding model names, never the ordinal position of a table.
    chunks = doc.split("<table")
    for before, after in zip(chunks,chunks[1:]):
        context = " ".join(re.sub("<[^>]*>"," ",before.rsplit("</table>",1)[-1]).split())[-900:]
        context = re.split(r"\bModels?: ",context)[-1]
        rows = Tables("<table"+after.split("</table>")[0]+"</table>").tables[0]
        models = list(dict.fromkeys(re.findall(r"muse-(?:spark|wonder|ember)-\d+\.\d+", context)))
        if not rows or rows[0][0]!="Usage" or "per 1M tokens" not in rows[0][1]:
            continue
        if "muse-ember-1.1" in context:
            models = ["muse-ember-1.1"]
        if "200K" in rows[0][1] and "Ember 1.0" in context:
            models = ["muse-ember-1.0"]
        values = {r[0]:r[1:] for r in rows[1:]}
        for model in models:
            for i, tier in enumerate(rows[0][1:]):
                title = tier.split(" (")[0].replace("Up to ","≤").replace("Over ",">").replace(" tokens","")
                yield price(model, title,
                            values["Input"][i],values["Output"][i],values["Cached input"][i])


def tinker(doc):
    for row in Tables(doc).rows("model","context","input","cached input","output"):
        name = row["model"].split("thinkingmachines/",1)[0]
        if name.startswith("Inkling") and ":serving" in row["model"]:
            yield price(name, row["context"]+" serving", row["input"],row["output"],row["cached input"])


def qwen(doc):
    # Use Alibaba's International deployment for the chart. Never mix a token
    # band with a cheaper regional rate or infer the price of a cache hit.
    for table in Tables(doc).tables:
        if not table or table[0][:2] != ["Model ID", "Service Deployment Scope"]:
            continue
        header = table[0]
        if not any("Input unit price (per million tokens)" in h for h in header):
            continue
        name, offset, split = None, 0, False
        for row in table[1:]:
            if not row:
                continue
            if row[0].startswith("qwen"):
                name = None
                model = row[0].splitlines()[0].strip()
                if not re.fullmatch(r"qwen[34](?:\.\d+)?-(?:max(?:-\d{4})?|plus|flash|omni-flash)",model):
                    continue
                if row[1] != "International":
                    continue
                if "Cache hit input" in header[3] and "Output unit" in header[4]:
                    yield price(model, "International",row[2],row[4],row[3])
                    continue
                name, offset = model, 3 if header[2]=="Mode" else 2
                split = len(table)>1 and table[1][0]=="Non-thinking mode"
                entry = row[offset:]
            elif name and re.fullmatch(r"\d+[KM]<Token≤\d+[KM]",row[0]):
                entry = row
            else:
                name = None
                continue
            if len(entry)<3 or not re.fullmatch(r"(0|\d+[KM])<Token≤\d+[KM]",entry[0]):
                name = None
                continue
            if not all(re.fullmatch(USD,v) for v in entry[1:3]) or (split and entry[2]!=entry[3]):
                name = None
                continue
            size = entry[0].replace("0<Token","").replace("<Token≤","–")
            yield price(name,"International · "+size,entry[1],entry[2],
                        note="Cache discounts vary by cache type. No exact rate verified.")


@dataclass(frozen=True)
class Feed:
    vendor: str
    page: str
    parser: object
    minimum: int
    raw: str = ""


FEEDS = {
    "directAlibaba": Feed("Alibaba Cloud","https://www.alibabacloud.com/help/en/model-studio/model-pricing",qwen,4),
    "directAmazon": Feed("Amazon","https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-amazon-ergo-1-0.html",amazon,1),
    "directAnthropic": Feed("Anthropic","https://platform.claude.com/docs/en/about-claude/pricing",anthropic,10,
                            "https://platform.claude.com/docs/en/about-claude/pricing.md"),
    "directDeepSeek": Feed("DeepSeek","https://api-docs.deepseek.com/quick_start/pricing/",deepseek,1),
    "directGoogle": Feed("Google","https://aistudio.google.com/docs/pricing",google,4,
                         "https://aistudio.google.com/docs/pricing.md"),
    "directMeta": Feed("Meta","https://dev.meta.ai/docs/pricing-rate-limits",meta,4),
    "directMiniMax": Feed("MiniMax","https://platform.minimax.io/docs/pricing/overview",minimax,2,
                          "https://platform.minimax.io/docs/pricing/overview.md"),
    "directMistral": Feed("Mistral","https://docs.mistral.ai/inference/pricing",mistral,2,
                          "https://docs.mistral.ai/llms/inference/pricing/llms.txt"),
    "directMoonshot": Feed("Moonshot AI","https://platform.kimi.ai/docs/pricing/chat",kimi,2),
    "directOpenAI": Feed("OpenAI","https://developers.openai.com/api/docs/pricing",openai,10,
                         "https://developers.openai.com/api/docs/pricing.md"),
    "directSubQ": Feed("SubQ","https://docs.subq.ai/using-the-api/models",subq,1,
                       "https://docs.subq.ai/markdown/using-the-api/models.md"),
    "directTinker": Feed("Thinking Machines","https://thinkingmachines.ai/tinker/pricing/",tinker,2),
    "directGrok": Feed("Grok","https://docs.grok.com/developers/models",grok,2,
                       "https://docs.x.ai/developers/models.md"),
    "directXiaomi": Feed("Xiaomi","https://mimo.mi.com/docs/en-US/price/pay-as-you-go",xiaomi,2),
    "directZai": Feed("Z.ai","https://docs.z.ai/guides/overview/pricing",zai,5,
                      "https://docs.z.ai/guides/overview/pricing.md"),
}


def load_direct(name, read, previous=None):
    feed = FEEDS[name]
    items = {}
    for model, rate in feed.parser(read(feed.raw or feed.page)):
        model_key = key(model)
        item = items.setdefault(model_key, dict(model=model, tiers=[]))
        if item["model"] != model or any(t["tier"]==rate["tier"] for t in item["tiers"]):
            raise ValueError(f"Conflicting {feed.vendor} price for {model}")
        item["tiers"].append(rate)
    if len(items) < max(feed.minimum, len((previous or {}).get("rates",{}))*.65):
        raise ValueError(f"Too few {feed.vendor} rate rows")
    for item in items.values():
        if any(item["tiers"][0]["tier"].startswith(p) for p in ("Fast", "Ultrafast", ">", "≥", "US via")):
            raise ValueError("Nonstandard service tier without base rate")
    return {"vendor":feed.vendor,"page":feed.page,"rates":dict(sorted(items.items()))}
