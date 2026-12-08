from datetime import date
from io import BytesIO
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).parents[1] / "src"))

from weekly_reporting.handoff import HandoffError, parse_handoff
from weekly_reporting.periods import previous_friday_thursday
from weekly_reporting.selection import SelectionError, load_manifest, parse_manifest


class ReportingPeriodTests(unittest.TestCase):
    def test_friday_uses_previous_completed_week(self):
        self.assertEqual(
            previous_friday_thursday(date(2026, 12, 4)),
            (date(2026, 11, 27), date(2026, 12, 3)),
        )

    def test_sunday_uses_friday_through_thursday_period(self):
        self.assertEqual(
            previous_friday_thursday(date(2026, 12, 6)),
            (date(2026, 11, 27), date(2026, 12, 3)),
        )


class HandoffTests(unittest.TestCase):
    def test_accepts_exactly_four_referenced_pptx_decks(self):
        handoff = {
            "status": "PASS",
            "reporting_period": {"start": "2026-11-27", "end": "2026-12-03"},
            "selected_decks": [
                {"filename": f"deck-{index}.pptx", "object_id": f"object-{index}", "version": f"v{index}"}
                for index in range(4)
            ],
        }
        self.assertEqual(len(parse_handoff(handoff).decks), 4)

    def test_rejects_partial_handoff(self):
        with self.assertRaises(HandoffError):
            parse_handoff({"status": "PASS", "selected_decks": []})

    def test_rejects_wrong_period_boundary(self):
        handoff = {
            "status": "PASS",
            "reporting_period": {"start": "2026-11-26", "end": "2026-12-02"},
            "selected_decks": [
                {"filename": f"deck-{index}.pptx", "object_id": f"object-{index}", "version": f"v{index}"}
                for index in range(4)
            ],
        }
        with self.assertRaises(HandoffError):
            parse_handoff(handoff)

    def test_manifest_must_match_requested_period(self):
        manifest = {
            "reporting_period": {"start": "2026-11-20", "end": "2026-11-26"},
            "selected_decks": [
                {"filename": f"deck-{index}.pptx", "object_id": f"object-{index}", "version": f"v{index}"}
                for index in range(4)
            ],
        }
        with self.assertRaises(SelectionError):
            parse_manifest(manifest, date(2026, 11, 27), date(2026, 12, 3))

    def test_manifest_key_must_stay_under_configured_prefix(self):
        class FakeS3:
            def get_object(self, **kwargs):
                raise AssertionError("S3 must not be queried for an out-of-prefix manifest")

        with self.assertRaises(SelectionError):
            load_manifest(
                FakeS3(),
                "configured-bucket",
                "weekly-updates/",
                "other/{start}-{end}.json",
                date(2026, 11, 27),
                date(2026, 12, 3),
                {},
            )


if __name__ == "__main__":
    unittest.main()
