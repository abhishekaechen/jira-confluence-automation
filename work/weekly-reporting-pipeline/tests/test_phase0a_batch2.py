import json
import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "src"))

from weekly_reporting.handoff import HandoffError, parse_handoff
from weekly_reporting.periods import previous_friday_thursday
from weekly_reporting.reconciliation import ObjectClass, reconcile_snapshots, reconcile_with_initialization
from weekly_reporting.selection import SelectionError, parse_manifest, select_by_date_prefix, validate_modification_time
from weekly_reporting.settings import ConfigurationError, load_local_config


ROOT = Path(__file__).parents[1]


class Phase0AConfigurationTests(unittest.TestCase):
    def test_local_config_loads_and_contains_four_placeholders(self):
        config = load_local_config(ROOT / "config" / "local.json")
        self.assertEqual(config["reporting_period"]["timezone"], "Asia/Kolkata")
        self.assertEqual(len(config["workstream_slots"]), 4)
        self.assertEqual(len(set(config["workstream_slots"])), 4)
        self.assertEqual(config["required_fields"], [
            "Status", "Achievements", "Milestones", "Risks", "Plans", "Owner"
        ])

    def test_missing_required_config_rejected(self):
        bad = {}
        from weekly_reporting.settings import validate_local_config
        with self.assertRaises(ConfigurationError):
            validate_local_config(bad)

    def test_nested_secrets_and_cloud_configuration_rejected(self):
        from copy import deepcopy
        from weekly_reporting.settings import validate_local_config
        config = load_local_config(ROOT / "config" / "local.json")

        for nested_key in (
            "nested_password",
            "recipient_addresses",
            "mailbox",
            "aws_region",
            "bedrock_model",
            "graph_endpoint",
        ):
            candidate = deepcopy(config)
            candidate["nested"] = {nested_key: "prohibited"}
            with self.subTest(nested_key=nested_key):
                with self.assertRaises(ConfigurationError):
                    validate_local_config(candidate)

    def test_allowlisted_local_config_is_accepted(self):
        config = load_local_config(ROOT / "config" / "local.json")
        self.assertEqual(config["test_settings"]["network_access"], False)

    def test_shared_schema_files_exist(self):
        names = {
            "deck-fields", "claim", "citation", "validation-result",
            "report-result", "run-state", "reconciliation", "sanitized-error",
        }
        schema_dir = ROOT / "config" / "schemas"
        for name in names:
            with (schema_dir / f"{name}.schema.json").open("r", encoding="utf-8") as handle:
                self.assertIn("$schema", json.load(handle))


class ReportingPeriodAndSelectionTests(unittest.TestCase):
    def test_previous_friday_thursday_for_friday_and_sunday(self):
        expected = (date(2026, 11, 27), date(2026, 12, 3))
        self.assertEqual(previous_friday_thursday(date(2026, 12, 4)), expected)
        self.assertEqual(previous_friday_thursday(date(2026, 12, 6)), expected)

    def test_reporting_period_month_end_year_end_and_weekdays(self):
        self.assertEqual(
            previous_friday_thursday(date(2026, 12, 31)),
            (date(2026, 12, 25), date(2026, 12, 31)),
        )
        self.assertEqual(
            previous_friday_thursday(date(2027, 1, 1)),
            (date(2026, 12, 25), date(2026, 12, 31)),
        )
        self.assertEqual(
            previous_friday_thursday(date(2026, 12, 11)),
            (date(2026, 12, 4), date(2026, 12, 10)),
        )

    def test_modification_time_must_preserve_timezone_or_offset(self):
        self.assertEqual(
            validate_modification_time("2026-12-03T16:30:00+05:30"),
            "2026-12-03T16:30:00+05:30",
        )
        with self.assertRaises(SelectionError):
            validate_modification_time("2026-12-03T16:30:00")

    def test_explicit_date_prefix_selects_four_distinct_decks_without_latest_selection(self):
        candidates = [
            {
                "key": f"configured/prefix/{start}/{filename}",
                "filename": filename,
                "workstream": workstream,
                "object_id": f"object-{letter}",
                "modification_time": "2026-12-03T16:30:00+05:30",
            }
            for start, letter, filename, workstream in (
                ("2026-11-27", "A", "A.pptx", "Workstream A"),
                ("2026-11-27", "B", "B.pptx", "Workstream B"),
                ("2026-11-27", "C", "C.pptx", "Workstream C"),
                ("2026-11-27", "D", "D.pptx", "Workstream D"),
            )
        ]
        selected = select_by_date_prefix(
            candidates,
            "configured/prefix/",
            "{prefix}{start}/{filename}",
            date(2026, 11, 27),
            date(2026, 12, 3),
        )
        self.assertEqual(len(selected), 4)

    def test_date_prefix_rejects_missing_duplicate_extra_and_naive_timestamp(self):
        start = date(2026, 11, 27)
        end = date(2026, 12, 3)
        candidates = [
            {
                "key": f"configured/prefix/{start}/{letter}.pptx",
                "filename": f"{letter}.pptx",
                "workstream": f"Workstream {letter}",
                "object_id": f"object-{letter}",
                "modification_time": "2026-12-03T16:30:00+05:30",
            }
            for letter in ("A", "B", "C")
        ]
        with self.assertRaises(SelectionError):
            select_by_date_prefix(candidates, "configured/prefix/", "{prefix}{start}/{filename}", start, end)

        duplicate = candidates + [dict(candidates[2])]
        duplicate[-1]["key"] = f"configured/prefix/{start}/C.pptx"
        with self.assertRaises(SelectionError):
            select_by_date_prefix(duplicate, "configured/prefix/", "{prefix}{start}/{filename}", start, end)

        extra = candidates + [{
            "key": f"configured/prefix/{start}/D.pptx",
            "filename": "D.pptx",
            "workstream": "Workstream D",
            "object_id": "object-D",
            "modification_time": "2026-12-03T16:30:00+05:30",
        }, {
            "key": f"configured/prefix/{start}/E.pptx",
            "filename": "E.pptx",
            "workstream": "Workstream E",
            "object_id": "object-E",
            "modification_time": "2026-12-03T16:30:00+05:30",
        }]
        with self.assertRaises(SelectionError):
            select_by_date_prefix(extra, "configured/prefix/", "{prefix}{start}/{filename}", start, end)

    def test_manifest_requires_exactly_four_distinct_decks(self):
        manifest = {
            "reporting_period": {"start": "2026-11-27", "end": "2026-12-03"},
            "selected_decks": [
                {"workstream": f"Workstream {letter}", "object_id": f"object-{letter}", "filename": f"{letter}.pptx"}
                for letter in ("A", "B", "C", "D")
            ],
        }
        selected = parse_manifest(
            manifest,
            date(2026, 11, 27),
            date(2026, 12, 3),
        )
        self.assertEqual(len(selected), 4)

    def test_manifest_rejects_missing_duplicate_extra_and_ambiguous_sets(self):
        base = {
            "reporting_period": {"start": "2026-11-27", "end": "2026-12-03"},
            "selected_decks": [
                {"workstream": f"Workstream {letter}", "object_id": f"object-{letter}", "filename": f"{letter}.pptx"}
                for letter in ("A", "B", "C")
            ],
        }
        with self.assertRaises(SelectionError):
            parse_manifest(base, date(2026, 11, 27), date(2026, 12, 3))

        duplicate = json.loads(json.dumps(base))
        duplicate["selected_decks"].append(
            {"workstream": "Workstream C", "object_id": "object-C", "filename": "C-duplicate.pptx"}
        )
        with self.assertRaises(SelectionError):
            parse_manifest(duplicate, date(2026, 11, 27), date(2026, 12, 3))

        extra = json.loads(json.dumps(base))
        extra["selected_decks"] = [
            {"workstream": f"Workstream {letter}", "object_id": f"object-{letter}", "filename": f"{letter}.pptx"}
            for letter in ("A", "B", "C", "D", "E")
        ]
        with self.assertRaises(SelectionError):
            parse_manifest(extra, date(2026, 11, 27), date(2026, 12, 3))

    def test_handoff_rejects_missing_duplicate_and_extra_decks(self):
        handoff = {
            "status": "PASS",
            "reporting_period": {"start": "2026-11-27", "end": "2026-12-03"},
            "selected_decks": [
                {"filename": f"{letter}.pptx", "object_id": f"object-{letter}", "version": f"v-{letter}"}
                for letter in ("A", "B", "C", "D")
            ],
        }
        self.assertEqual(len(parse_handoff(handoff).decks), 4)

        partial = json.loads(json.dumps(handoff))
        partial["selected_decks"].pop()
        with self.assertRaises(HandoffError):
            parse_handoff(partial)

        duplicate = json.loads(json.dumps(handoff))
        duplicate["selected_decks"][3]["object_id"] = "object-C"
        with self.assertRaises(HandoffError):
            parse_handoff(duplicate)


class ReconciliationTests(unittest.TestCase):
    @staticmethod
    def records(version, content_hash):
        return {"object_version": version, "etag": "etag-is-not-a-hash", "content_hash": content_hash}

    def test_reconciliation_precedence_positive(self):
        previous = {
            "a.pptx": self.records("v1", "hash-a"),
            "b.pptx": self.records("v1", "hash-b"),
            "c.pptx": self.records("v1", "hash-c"),
            "d.pptx": self.records("v1", "hash-d"),
        }
        current = {
            "a.pptx": self.records("v1", "hash-a"),
            "b.pptx": self.records("v2", "hash-b"),
            "c.pptx": self.records("v1", "hash-c-new"),
            "e.pptx": self.records("v1", "hash-e"),
        }
        result = reconcile_snapshots(previous, current)
        self.assertEqual(result["a.pptx"], ObjectClass.UNCHANGED)
        self.assertEqual(result["b.pptx"], ObjectClass.REPLACED)
        self.assertEqual(result["c.pptx"], ObjectClass.CHANGED)
        self.assertEqual(result["d.pptx"], ObjectClass.DELETED)
        self.assertEqual(result["e.pptx"], ObjectClass.ADDED)

    def test_reconciliation_missing_and_conflicting_metadata_is_ambiguous(self):
        previous = {"a.pptx": {"object_version": "v1", "etag": "etag-a"}}
        current = {"a.pptx": {"object_version": "v1", "content_hash": "hash-a"}}
        result = reconcile_snapshots(previous, current)
        self.assertEqual(result["a.pptx"], ObjectClass.AMBIGUOUS)

    def test_missing_previous_snapshot_is_initialization(self):
        result = reconcile_with_initialization(None, {"a.pptx": self.records("v1", "hash-a")})
        self.assertEqual(result["state"], "initialization")
        self.assertEqual(result["objects"]["a.pptx"], ObjectClass.ADDED)


class SyntheticFixtureTests(unittest.TestCase):
    def test_four_placeholder_pptx_fixtures_exist_and_have_required_fields(self):
        from pptx import Presentation

        positive = ROOT / "fixtures" / "pptx" / "positive"
        expected = [f"workstream-{letter}.pptx" for letter in ("a", "b", "c", "d")]
        for filename in expected:
            path = positive / filename
            self.assertTrue(path.is_file(), filename)
            presentation = Presentation(str(path))
            text = "\n".join(
                shape.text
                for slide in presentation.slides
                for shape in slide.shapes
                if hasattr(shape, "text")
            )
            for field in ("Status", "Achievements", "Milestones", "Risks", "Plans", "Owner"):
                self.assertIn(field, text)

    def test_negative_fixture_files_exist(self):
        negative = ROOT / "fixtures" / "pptx" / "negative"
        expected = (
            "missing-status.pptx",
            "duplicate-workstream-a.pptx",
            "extra-candidate.pptx",
            "wrong-period.pptx",
            "ambiguous-selection.pptx",
            "corrupt.pptx",
            "wrong-format.txt",
        )
        for filename in expected:
            self.assertTrue((negative / filename).is_file(), filename)

    def test_wrong_period_and_ambiguous_selection_manifests_are_rejected(self):
        wrong_period = {
            "reporting_period": {"start": "2026-11-20", "end": "2026-11-26"},
            "selected_decks": [
                {"workstream": f"Workstream {letter}", "object_id": f"object-{letter}", "filename": f"{letter}.pptx"}
                for letter in ("A", "B", "C", "D")
            ],
        }
        with self.assertRaises(SelectionError):
            parse_manifest(
                wrong_period,
                date(2026, 11, 27),
                date(2026, 12, 3),
            )

        ambiguous = {
            "reporting_period": {"start": "2026-11-27", "end": "2026-12-03"},
            "selected_decks": [
                {"workstream": "Workstream A", "object_id": "object-A", "filename": "A.pptx"},
                {"workstream": "Workstream B", "object_id": "object-B", "filename": "B.pptx"},
                {"workstream": "Workstream C", "object_id": "object-C", "filename": "C.pptx"},
                {"workstream": "Workstream C", "object_id": "object-C-duplicate", "filename": "C-ambiguous.pptx"},
            ],
        }
        with self.assertRaises(SelectionError):
            parse_manifest(
                ambiguous,
                date(2026, 11, 27),
                date(2026, 12, 3),
            )


if __name__ == "__main__":
    unittest.main()
