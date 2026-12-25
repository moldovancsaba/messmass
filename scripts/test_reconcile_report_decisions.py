"""Structural fixtures only. No project data or customer records."""
import csv
import tempfile
import unittest
from pathlib import Path

from reconcile_report_decisions import FIELDS, compare


class Checks(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.a, self.b = (Path(temp.name) / x for x in ("a.csv", "b.csv"))
        self.rows = [["test", s, s, s, label, "2000-01-01T00:00:00Z", "2000-01-02T00:00:00Z"]
                     for s, label in (("x", "approved"), ("y", "refused"))]
        self.write(self.a, self.rows)

    def write(self, file, rows):
        with file.open("w", newline="") as stream:
            csv.writer(stream).writerows([FIELDS, *rows])

    def test_order_and_equivalent_timezone(self):
        self.rows[0][5] = "2000-01-01T01:00:00+01:00"
        self.write(self.b, reversed(self.rows))
        compare(self.a, self.b, "test", 1, 1)

    def test_invalid_inputs(self):
        for i, bad in enumerate(["other", "y", "y", "y", "unknown",
                                 "2000-01-03T00:00:00Z", "2000-01-03T00:00:00Z"]):
            with self.subTest(field=FIELDS[i]):
                changed = self.rows[0].copy()
                changed[i] = bad
                for file in (self.a, self.b):
                    self.write(file, [changed, self.rows[1]])
                with self.assertRaises(ValueError):
                    compare(self.a, self.b, "test", 1, 1)

    def test_swapped_decisions_same_totals(self):
        self.rows[0][4], self.rows[1][4] = self.rows[1][4], self.rows[0][4]
        self.write(self.b, self.rows)
        with self.assertRaises(ValueError):
            compare(self.a, self.b, "test", 1, 1)

    def test_incomplete_or_same_file(self):
        self.write(self.b, self.rows[:1])
        for file in (self.a, self.b):
            with self.assertRaises(ValueError):
                compare(self.a, file, "test", 1, 1)

    def test_valid_zero_refused(self):
        for file in (self.a, self.b):
            self.write(file, self.rows[:1])
        compare(self.a, self.b, "test", 1, 0)


if __name__ == "__main__":
    unittest.main()
