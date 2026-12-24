"""Rebuild the small public Pi workload from an immutable Apache-2.0 release."""
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

REPO = "https://huggingface.co/datasets/pngwn/agent-framework-benchmark-pi-traces"
REVISION = "57fd04b7f0a2ac84b304c3020118773c7852938d"
MODELS = {
    "build-kimi-k3": ("moonshotai/Kimi-K3", "kimi-k-3", "deepinfra"),
    "build-deepseek-v4.1-flash": ("deepseek-ai/DeepSeek-V4.1-Flash-1017", "deepseek-v-4-1-flash-1017", "together"),
}
FILE = Path(__file__).resolve().parents[1] / "data" / "pi.json"


def records(path):
    for retry in range(4):
        try:
            with urlopen(f"{REPO}/resolve/{REVISION}/{path}", timeout=60) as response:
                return [json.loads(line) for line in response if line.strip()]
        except URLError:
            if retry == 3:
                raise
            time.sleep(2 ** retry)


def attempt(row, read=records):
    model, _, provider = MODELS[row["run"]]
    if (row["model"], row["hf_provider"], row["pi"], row["thinking"]) != (model, provider, "1.4.0", "high"):
        raise ValueError("Unexpected Pi configuration")
    task = row["iteration"]
    path = f"data/{row['run']}/{task}/session.jsonl"
    if path != row["session_file"] or "/" in task or ".." in task:
        raise ValueError("Unexpected session path")
    metrics = json.loads(row["metrics"])
    counts = dict(input=0, cacheRead=0, cacheWrite=0, output=0, reasoning=0)
    for entry in read(path):
        message = entry.get("message", {})
        if message.get("role") != "assistant":
            continue
        usage = message["usage"]
        for key in counts:
            if type(usage[key]) is not int or usage[key] < 0:
                raise ValueError(f"{path}: invalid {key}")
            counts[key] += usage[key]
    if (counts["input"] + counts["cacheRead"] != metrics["inputTokens"]
            or counts["cacheWrite"] or counts["output"] != metrics["outputTokens"]
            or counts["reasoning"] > counts["output"] or not counts["output"]
            or type(row["tests_passed"]) is not bool or metrics["passed"] != row["tests_passed"]):
        raise ValueError(f"{path}: inconsistent metrics {counts} vs {metrics['inputTokens']}, {metrics['outputTokens']}")
    # Pi's output includes reported reasoning. Store disjoint billing buckets.
    return dict(id=task, passed=row["tests_passed"], seconds=round(metrics["wallMin"] * 60, 4),
                input=counts["input"], cache=counts["cacheRead"], reasoning=counts["reasoning"],
                output=counts["output"] - counts["reasoning"])


def main():
    rows = records("iterations.jsonl")
    runs, prompts = [], None
    with ThreadPoolExecutor(max_workers=4) as pool:
        for run, (_, model, _) in MODELS.items():
            batch = sorted((r for r in rows if r["run"] == run), key=lambda r: r["iteration"])
            tasks = {r["iteration"]: r["prompt"] for r in batch}
            if len(batch) != 60 or len(tasks) != 60 or (prompts and tasks != prompts):
                raise ValueError("Incompatible build tasks")
            prompts = tasks
            runs.append(dict(model=model, effort="high", attempts=list(pool.map(attempt, batch))))
    data = dict(benchmark="Pi app builds", release=REVISION, harness="Pi 1.4.0", runs=runs)
    FILE.write_text(json.dumps(data, indent=2) + "\n", encoding="utf8", newline="\n")


if __name__ == "__main__":
    main()
