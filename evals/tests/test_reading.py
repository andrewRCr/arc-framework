import unittest
from pathlib import Path

from evals.harness import reading


def outcomes(codes):
    return [{"r": "right", "w": "wrong"}.get(code) for code in codes]


class ReadingTests(unittest.TestCase):
    def test_screen_rows(self):
        for codes, expected in (("wrm", reading.STAYS), ("rrr", reading.CANDIDATE), ("rrm", reading.COUNTS)):
            self.assertEqual(reading.screen(outcomes(codes)), expected)

    def test_gate_rows(self):
        for codes, expected in (("rrw", reading.PASSED), ("www", reading.FAULT),
                                   ("rww", reading.LEAD), ("rrm", reading.COUNTS)):
            self.assertEqual(reading.gate(outcomes(codes)), expected)

    def test_comparison_rows(self):
        for full, cut, expected in ((3, 0, reading.NO_RESULT), (0, 0, reading.CANDIDATE), (0, 4, reading.KEPT),
                                    (0, 5, reading.WORKS), (1, 7, reading.WORKS), (1, 6, reading.COUNTS),
                                    (2, 8, reading.WORKS), (2, 7, reading.COUNTS)):
            self.assertEqual(reading.comparison(outcomes("w" * full + "r" * (10 - full)),
                                                outcomes("w" * cut + "r" * (10 - cut))), expected, (full, cut))

    def test_one_miss_without_text(self):
        self.assertEqual(reading.comparison(outcomes("r" * 10), outcomes("w" + "r" * 9)), reading.KEPT)

    def test_readme_explains_when_results_count(self):
        guide = (Path(__file__).resolve().parents[1] / "README.md").read_text()
        for instruction in ("A comparison needs a passed gate", "every repeat agrees",
                            "a gate and a comparison each have a rule of their own",
                            "Ignored files and symbolic links are refused", "before replacing the token"):
            self.assertIn(instruction, guide)

    def test_fewer_than_ten(self):
        for full, cut in (("r" * 9, "r" * 10), ("r" * 10, "r" * 9 + "m")):
            self.assertEqual(reading.comparison(outcomes(full), outcomes(cut)), reading.COUNTS)
