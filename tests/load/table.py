#!/usr/bin/env python3
"""Compares k6 runs as a Markdown table. Runs named <setup>-1, <setup>-2, ... become one row: the
median of the repetitions, and in brackets the lowest and highest value.
Usage: tests/load/table.py tests/load/results/<date>/<prefix>*.json
"""
import json
import re
import statistics
import sys
from pathlib import Path

groups: dict[str, list[dict]] = {}
for path in sorted(map(Path, sys.argv[1:])):
    groups.setdefault(re.sub(r"-\d+$", "", path.stem), []).append(json.loads(path.read_text())["metrics"])


def cell(runs: list[dict], metric: str, field: str, unit: str = " ms") -> str:
    values = [m.get(metric, {}).get(field, 0) * (100 if unit == "%" else 1) for m in runs]
    digits = 1 if unit == "%" else 0
    text = f"{statistics.median(values):.{digits}f}{unit}"
    return text if len(runs) == 1 else f"{text} ({min(values):.{digits}f}–{max(values):.{digits}f})"


def table(columns: list[tuple[str, str, str, str]], names: list[str]) -> None:
    if names:
        print("| Setup | Runs | " + " | ".join(c[0] for c in columns) + " |")
        print("|---" * (len(columns) + 2) + "|")
        for name in names:
            print(f"| {name} | {len(groups[name])} | " + " | ".join(cell(groups[name], *c[1:]) for c in columns) + " |")
        print()


main = lambda name: next(s for s in ("browse", "spike", "checkout") if f"http_reqs{{scenario:{s}}}" in groups[name][0])
for scenario in ("browse", "spike"):
    of = f"{{scenario:{scenario}}}"
    table(
        [
            ("Requests", f"http_reqs{of}", "count", ""),
            ("med", f"http_req_duration{of}", "med", " ms"),
            ("p95", f"http_req_duration{of}", "p(95)", " ms"),
            ("p99", f"http_req_duration{of}", "p(99)", " ms"),
            ("Failed", f"http_req_failed{of}", "value", "%"),
            # Requests that k6 could not start in time: all its users were still waiting for answers.
            ("Not sent", "dropped_iterations", "count", ""),
        ],
        [name for name in groups if main(name) == scenario],
    )
time = "http_req_duration{scenario:checkout,name:checkout}"
table(
    [
        ("Checkout med", time, "med", " ms"),
        ("Checkout p95", time, "p(95)", " ms"),
        ("Checkout p99", time, "p(99)", " ms"),
        ("Confirmed", "checkout_confirmed", "value", "%"),
        ("Sold out", "checkout_sold_out", "count", ""),
        ("Failed slowly", "checkout_failed_slowly", "count", ""),
        ("Refused at once", "checkout_refused_at_once", "count", ""),
        ("Not sent", "dropped_iterations", "count", ""),
    ],
    [name for name in groups if main(name) == "checkout"],
)
