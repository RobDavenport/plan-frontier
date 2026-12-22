"""Game and 3D evaluations. Each series stays on its own scale and harness."""

import csv
import io
import json
import re
from datetime import date

from providers import Tables, key, label, number
from direct import markdown

GAMEDEV = "https://raw.githubusercontent.com/waynchi/gamedevbench/main/results/leaderboard.csv"
GAMECRAFT = "https://raw.githubusercontent.com/FreedomIntelligence/gamecraft-bench/main/README.md"
FRONTIER = "https://lab.einsia.ai/frontier3dbench/"
STUDIO = "https://huggingface.co/datasets/rubenrekhi/studio3d-bench"
RUNS = "https://huggingface.co/api/datasets/rubenrekhi/studio3d-bench/tree/main/runs"
GRAIL = "https://www.copulalab.com/blog/gpt-6-3-astra-on-grail-small-bench"
EFFORT = ["low", "medium", "thinking", "high", "xhigh", "max"]


def percent(raw):
    score = number(float(raw))
    if score > 100:
        raise ValueError("Unexpected score outside 0–100")
    return round(score, 2)


def ranked(rows):
    """Use the strongest *setting* published for each version, never the best result."""
    groups = {}
    for slug, effort, row in rows:
        if not slug:
            raise ValueError("Missing benchmark model")
        level = EFFORT.index(effort.lower()) + 1 if effort else 0
        options = groups.setdefault(slug, {})
        options[level] = row if level not in options else None
    return {k: levels[max(levels)] for k, levels in groups.items() if levels[max(levels)]}


def named(raw):
    name = label(raw)
    setting = re.search(r" [(\[]?("+"|".join(EFFORT)+r")[)\]]?$", name, re.I)
    stem = name[:setting.start()] if setting else name
    if re.match(r"^(Opus|Sonnet|Fable|Haiku)[ -]", stem):
        stem = "Claude "+stem
    return key(stem), setting[1] if setting else ""


def gamedev(text):
    """GameDevBench's official CSV uses ± percentage points for its 95% CI."""
    ratings = []
    for r in csv.DictReader(io.StringIO(text.lstrip("\ufeff"))):
        name = label(r["model"])
        value, radius = percent(r["pass_at_1_percent"]), percent(r["ci_95_percent"])
        ratings.append((*named(name), dict(model=name, harness=label(r["harness"]), score=value,
            low=round(max(0, value-radius),2), high=round(min(100,value+radius),2))))
    return dict(scores=ranked(ratings), source=GAMEDEV, credit="Wayne Chi et al., GameDevBench results (Apache-2.0)")


def gamecraft(text, today):
    ratings = []
    for header, row in markdown(text):
        if header != ["Harness","Model","Model Type","Date","Overall","Mechanics","Depth","Visuals","Art"]:
            continue
        harness, name, modality, tested, total, *parts = row
        if date.fromisoformat(tested).isoformat() > today:
            raise ValueError("Future GameCraft result")
        ratings.append((*named(name), dict(model=label(name), harness=label(harness), modality=label(modality),
            tested=tested, score=percent(total),
            parts={k:percent(v) for k,v in zip(("mechanics","depth","visuals","art"),parts)})))
    return dict(scores=ranked(ratings), source=GAMECRAFT, credit="FreedomIntelligence, GameCraft-Bench results (Apache-2.0)")


def frontier(text):
    ratings = []
    for r in Tables(text).rows("model","effort","l1 65","l2 65","l3 15","total ↑","harness"):
        name, effort = label(r["model"]), label(r["effort"])
        obj, scene, world, total = (percent(r[k]) for k in ("l1 65","l2 65","l3 15","total ↑"))
        # The official totals are computed before component rounding.
        if abs(total-(.3*obj+.3*scene+.4*world)) > .011:
            raise ValueError("Check Frontier3DBench weighting")
        ratings.append((key(name),effort, dict(model=label(f"{name} ({effort})"), harness=label(r["harness"]),
            score=total, parts=dict(objects=obj, scenes=scene, worlds=world))))
    return dict(scores=ranked(ratings), source=FRONTIER, credit="Lin et al., Frontier3DBench, 145-task leaderboard")


def studio(read, today):
    """The author publishes each Blender run in a separate month directory."""
    runs = [r["path"] for r in json.loads(read(RUNS)) if r["type"]=="directory" and
            re.fullmatch(r"runs/20\d\d-(?:0[1-9]|1[0-2])",r["path"]) and r["path"][5:] <= today[:7]]
    run = max(runs)
    path = run+"/README.md"
    doc = read(f"{STUDIO}/raw/main/{path}")
    cases = re.search(r"(\d+) models × (\d+) tasks × (\d+) rollouts", doc)
    if not cases or "Blender" not in doc or "resampling tasks" not in doc:
        raise ValueError("Check studio3d scoring protocol")
    ratings = []
    for header,row in markdown(doc):
        if header[:2]!=["Model","Mean reward [95% CI]"]:
            continue
        name = label(row[0])
        match = re.fullmatch(r"([\d.]+) \[([\d.]+), ([\d.]+)\]",row[1])
        value, lo, hi = (percent(100*float(n)) for n in match.groups())
        if not lo <= value <= hi:
            raise ValueError("Invalid studio3d interval")
        ratings.append((*named(name), dict(model=name, score=value, low=lo, high=hi)))
    if len(ratings)!=int(cases[1]):
        raise ValueError("Incorrect studio3d model count")
    return dict(scores=ranked(ratings), run=run[5:], tasks=int(cases[2]), repeats=int(cases[3]),
                source=f"{STUDIO}/blob/main/{path}", credit="Ruben Rekhi, studio3d (CC BY 4.0), reward × 100")


def grail_model(name, text):
    # Footnotes in Table 2B concern other domains and additional trials.
    name = name.rstrip("*†").strip()
    if name == "DeepSeek 1214" and "DeepSeek 1214 refers to DeepSeek V4.1 Flash 1214" in text:
        return "DeepSeek V4.1 Flash 1214"
    return label(name)


def graphics(text):
    """Table 2B. Only domains with full task coverage, scored over completed trials."""
    ratings = []
    for row in Tables(text).rows("model", "graphics & phys (9)", "webgl2 (5)"):
        name = grail_model(row["model"], text)
        # Refuse footnoted partial results rather than discarding their caveats.
        physics, webgl = (percent(float(row[k])*100) for k in ("graphics & phys (9)", "webgl2 (5)"))
        ratings.append((key(name), "", dict(model=name, score=physics, parts={"webgl": webgl})))
    return dict(scores=ranked(ratings), source=GRAIL, published="2026-12-19",
                credit="Copula Lab, GRAIL-small Table 2B, completed-run means × 100")


def grail(text):
    """Table 6A, only the 12 game mean. Its two UE5 case studies use other models."""
    ratings = []
    for row in Tables(text).rows("model","three.js mean (12)","ue5 3d platformer","ue5 soulslike arpg"):
        name, value = row["model"], row["three.js mean (12)"]
        if value in ("—", "-", ""):
            continue
        if name=="Gemini 4 (Carbon/Neon)" and value.endswith(" (Carbon)"):
            name, value = "Gemini 4 Carbon", value.removesuffix(" (Carbon)")
        name = grail_model(name, text)
        ratings.append((key(name),"",dict(model=label(name),score=percent(value))))
    return dict(scores=ranked(ratings), source=GRAIL, published="2026-12-19",
                credit="Copula Lab, GRAIL-small, Three.js mean from Table 6A")


LOADERS = {
    "gamedev":lambda read,today: gamedev(read(GAMEDEV)),
    "gamecraft":lambda read,today: gamecraft(read(GAMECRAFT),today),
    "frontier3d":lambda read,today: frontier(read(FRONTIER)),
    "studio3d":studio,
    "grail": lambda read, today: grail(read(GRAIL)),
    "graphics": lambda read, today: graphics(read(GRAIL)),
}
