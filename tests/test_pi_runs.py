import json
import unittest

from scripts.pi_runs import attempt


class PiRuns(unittest.TestCase):
    def test_session_counts_reconcile_including_failed_builds(self):
        row = dict(run="build-kimi-k3", model="moonshotai/Kimi-K3", hf_provider="deepinfra",
                   pi="1.4.0", thinking="high", iteration="angular-1", tests_passed=False,
                   session_file="data/build-kimi-k3/angular-1/session.jsonl",
                   metrics=json.dumps(dict(inputTokens=20, outputTokens=10, wallMin=2, passed=False)))
        usage = dict(input=4, cacheRead=16, cacheWrite=0, output=10, reasoning=8)

        def session(path):
            self.assertEqual(path, row["session_file"])
            return [{"message": {"role": "assistant", "usage": usage}}]

        self.assertEqual(attempt(row, session), dict(id="angular-1", passed=False, seconds=120,
                                                      input=4, cache=16, output=2, reasoning=8))
        usage["cacheRead"] = 15
        with self.assertRaises(ValueError):
            attempt(row, session)
        del usage["cacheRead"]
        with self.assertRaises(KeyError):
            attempt(row, session)
