"""Read two private final-decision exports locally. Never log rows or write report data."""
import argparse
import csv
import re
from collections import Counter
from datetime import datetime
from pathlib import Path

FIELDS = "event_id submission_id upload_entry_id decision_id decision decided_at cutoff".split()


def require(condition):
    if not condition:
        raise ValueError("Check scope, decisions, timestamps and IDs")


def timestamp(value):
    require(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:[0-5]\d)", value))
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    require(parsed.utcoffset() is not None)
    return parsed


def records(path, event, approved, refused):
    require(approved >= 0 and refused >= 0 and approved + refused > 0)
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream, strict=True)
        require(reader.fieldnames == FIELDS)
        rows = list(reader)
    require(len(rows) == approved + refused)
    result = {}
    for row in rows:
        require(set(row) == set(FIELDS) and row["event_id"] == event)
        for key in FIELDS[:4]:
            require(re.fullmatch(r"[a-zA-Z0-9._:-]{1,160}", row[key] or ""))
        decided, cutoff = timestamp(row["decided_at"]), timestamp(row["cutoff"])
        require(decided <= cutoff)
        result[row["submission_id"]] = (row["upload_entry_id"], row["decision_id"],
                                        row["decision"], decided, cutoff)
    # Equal counts alone miss duplicates, swapped decisions and different populations.
    for key in FIELDS[1:4]:
        require(len({row[key] for row in rows}) == len(rows))
    require(len({entry[-1] for entry in result.values()}) == 1)
    expected = {"approved": approved, "refused": refused}
    require(Counter(row["decision"] for row in rows) == {k: v for k, v in expected.items() if v})
    return result


def compare(first, second, event, approved, refused):
    require(not first.samefile(second))
    require(records(first, event, approved, refused) == records(second, event, approved, refused))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("first", type=Path)
    parser.add_argument("second", type=Path)
    parser.add_argument("--event", required=True)
    parser.add_argument("--approved", required=True, type=int)
    parser.add_argument("--refused", required=True, type=int)
    args = parser.parse_args()
    try:
        compare(**vars(args))
    except (OSError, ValueError, TypeError, csv.Error):
        parser.exit(2, "HOLD. Invalid inputs or different final decisions. Review privately.\n")
    print("Final rows agree. HOLD for independent source and completeness review.")
