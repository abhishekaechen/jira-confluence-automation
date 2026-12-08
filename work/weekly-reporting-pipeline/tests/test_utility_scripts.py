import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from pptx import Presentation


REPOSITORY_ROOT = Path(__file__).resolve().parents[3]
TOOLS_DIRECTORY = REPOSITORY_ROOT / "tools"
PIPELINE_ROOT = REPOSITORY_ROOT / "work" / "weekly-reporting-pipeline"
FIXTURE_DIRECTORY = PIPELINE_ROOT / "fixtures" / "pptx" / "positive"
MANIFEST_PATH = PIPELINE_ROOT / "fixtures" / "manifests" / "weekly-2026-11-27-2026-12-03.json"
PREVIOUS_SNAPSHOT_PATH = PIPELINE_ROOT / "fixtures" / "snapshots" / "previous-2026-12-03.json"
sys.path.insert(0, str(TOOLS_DIRECTORY))

from extract_deck_data import extract_deck_data
from reconcile_snapshots import reconcile_snapshot_files
from validate_workstreams import validate_directory, validate_manifest_data, validate_manifest_file


class DeckExtractionUtilityTests(unittest.TestCase):
    def test_extracts_all_fields_with_one_based_slide_citations(self):
        result = extract_deck_data(FIXTURE_DIRECTORY / "workstream-a.pptx")

        self.assertEqual(result["status"], "pass")
        self.assertEqual(result["missing_fields"], [])
        self.assertEqual(result["workstream_candidates"], ["Workstream A"])
        self.assertEqual(set(result["fields"]), {
            "Status", "Achievements", "Milestones", "Risks", "Plans", "Owner"
        })
        for claims in result["fields"].values():
            self.assertEqual(claims[0]["slide_position"], 1)
            self.assertTrue(claims[0]["value"])

    def test_reports_missing_fields_without_inventing_values(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "incomplete.pptx"
            presentation = Presentation()
            slide = presentation.slides.add_slide(presentation.slide_layouts[6])
            textbox = slide.shapes.add_textbox(0, 0, 3000000, 500000)
            textbox.text = "Workstream A\nStatus: On track"
            presentation.save(str(path))

            result = extract_deck_data(path)

        self.assertEqual(result["status"], "fail")
        self.assertEqual(result["fields"]["Status"][0]["value"], "On track")
        self.assertEqual(result["fields"]["Status"][0]["slide_position"], 1)
        self.assertEqual(len(result["missing_fields"]), 5)

    def test_extracts_values_in_text_shapes_separate_from_field_labels(self):
        with tempfile.TemporaryDirectory() as temporary:
            path = Path(temporary) / "separate-shapes.pptx"
            presentation = Presentation()
            slide = presentation.slides.add_slide(presentation.slide_layouts[6])
            title = slide.shapes.add_textbox(0, 0, 3000000, 300000)
            title.text = "Workstream A"
            for index, field in enumerate(
                ("Status", "Achievements", "Milestones", "Risks", "Plans", "Owner"),
                start=1,
            ):
                label = slide.shapes.add_textbox(0, index * 500000, 3000000, 200000)
                label.text = field
                value = slide.shapes.add_textbox(3000000, index * 500000, 3000000, 200000)
                value.text = f"Value for {field}"
            presentation.save(str(path))

            result = extract_deck_data(path)

        self.assertEqual(result["status"], "pass")
        for field in result["fields"]:
            self.assertEqual(result["fields"][field][0]["value"], f"Value for {field}")
            self.assertEqual(result["fields"][field][0]["slide_position"], 1)


class WorkstreamValidationUtilityTests(unittest.TestCase):
    def test_accepts_fixture_manifest_with_four_distinct_workstreams(self):
        expected = ["Workstream A", "Workstream B", "Workstream C", "Workstream D"]
        result = validate_manifest_file(MANIFEST_PATH, expected)

        self.assertEqual(result["status"], "pass")
        self.assertEqual(len(result["selected_decks"]), 4)
        self.assertIn("object_version", result["selected_decks"][0])
        self.assertIn("content_hash", result["selected_decks"][0])

    def test_manifest_reports_missing_duplicate_and_extra_workstreams(self):
        expected = ["Workstream A", "Workstream B", "Workstream C", "Workstream D"]
        base = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))

        missing = json.loads(json.dumps(base))
        missing["selected_decks"].pop()
        missing_result = validate_manifest_data(missing, expected)
        self.assertEqual(missing_result["status"], "fail")
        self.assertTrue(any(issue["type"] == "missing" for issue in missing_result["issues"]))

        duplicate = json.loads(json.dumps(base))
        duplicate["selected_decks"][3]["workstream"] = "Workstream C"
        duplicate_result = validate_manifest_data(duplicate, expected)
        self.assertEqual(duplicate_result["status"], "ambiguous")
        self.assertTrue(any(issue["type"] == "duplicate" for issue in duplicate_result["issues"]))

        extra = json.loads(json.dumps(base))
        extra["selected_decks"].append({
            "workstream": "Workstream E",
            "filename": "workstream-e.pptx",
            "object_id": "fixture://workstream-e.pptx",
        })
        extra_result = validate_manifest_data(extra, expected)
        self.assertEqual(extra_result["status"], "ambiguous")
        self.assertTrue(any(issue["type"] == "extra" for issue in extra_result["issues"]))

    def test_directory_requires_four_unique_workstream_decks(self):
        expected = ["Workstream A", "Workstream B", "Workstream C", "Workstream D"]
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            for source in sorted(FIXTURE_DIRECTORY.glob("*.pptx")):
                shutil.copyfile(source, directory / source.name)
            valid = validate_directory(directory, expected)
            self.assertEqual(valid["status"], "pass")
            self.assertEqual(len(valid["selected_decks"]), 4)

            shutil.copyfile(
                directory / "workstream-a.pptx",
                directory / "duplicate-workstream-a.pptx",
            )
            duplicate = validate_directory(directory, expected)
            self.assertEqual(duplicate["status"], "ambiguous")
            self.assertTrue(any(issue["type"] in {"duplicate", "extra"} for issue in duplicate["issues"]))

    def test_directory_rejects_a_deck_with_ambiguous_workstream_labels(self):
        expected = ["Workstream A", "Workstream B", "Workstream C", "Workstream D"]
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            for source in sorted(FIXTURE_DIRECTORY.glob("*.pptx")):
                shutil.copyfile(source, directory / source.name)
            path = directory / "workstream-a.pptx"
            presentation = Presentation(str(path))
            textbox = presentation.slides[0].shapes.add_textbox(0, 0, 3000000, 300000)
            textbox.text = "Workstream B"
            presentation.save(str(path))

            result = validate_directory(directory, expected)

        self.assertEqual(result["status"], "ambiguous")
        self.assertTrue(any(
            issue["type"] == "ambiguous"
            and issue.get("filename") == "workstream-a.pptx"
            for issue in result["issues"]
        ))


class SnapshotReconciliationUtilityTests(unittest.TestCase):
    def test_classifies_all_snapshot_changes(self):
        period = {"start": "2026-11-27", "end": "2026-12-03"}
        previous = {
            "reporting_period": period,
            "objects": {
                "unchanged.pptx": {"object_version": "v1", "content_hash": "same"},
                "replaced.pptx": {"object_version": "v1", "content_hash": "same"},
                "changed.pptx": {"object_version": "v1", "content_hash": "old"},
                "deleted.pptx": {"object_version": "v1", "content_hash": "gone"},
                "ambiguous.pptx": {"object_version": "v1", "content_hash": "old"},
            },
        }
        current = {
            "reporting_period": period,
            "objects": {
                "unchanged.pptx": {"object_version": "v1", "content_hash": "same"},
                "replaced.pptx": {"object_version": "v2", "content_hash": "same"},
                "changed.pptx": {"object_version": "v1", "content_hash": "new"},
                "added.pptx": {"object_version": "v1", "content_hash": "new"},
                "ambiguous.pptx": {"object_version": "v1"},
            },
        }
        with tempfile.TemporaryDirectory() as temporary:
            previous_path = Path(temporary) / "previous.json"
            current_path = Path(temporary) / "current.json"
            previous_path.write_text(json.dumps(previous), encoding="utf-8")
            current_path.write_text(json.dumps(current), encoding="utf-8")

            result = reconcile_snapshot_files(previous_path, current_path)

        actual = {item["object_id"]: item["classification"] for item in result["records"]}
        self.assertEqual(result["status"], "ambiguous")
        self.assertEqual(actual, {
            "added.pptx": "added",
            "ambiguous.pptx": "ambiguous",
            "changed.pptx": "changed",
            "deleted.pptx": "deleted",
            "replaced.pptx": "replaced",
            "unchanged.pptx": "unchanged",
        })


class UtilityCommandLineTests(unittest.TestCase):
    def test_all_utilities_emit_machine_readable_json(self):
        extraction = subprocess.run(
            [
                sys.executable,
                str(TOOLS_DIRECTORY / "extract_deck_data.py"),
                str(FIXTURE_DIRECTORY / "workstream-a.pptx"),
            ],
            cwd=REPOSITORY_ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(extraction.returncode, 0, extraction.stderr)
        self.assertEqual(json.loads(extraction.stdout)["status"], "pass")

        validation = subprocess.run(
            [
                sys.executable,
                str(TOOLS_DIRECTORY / "validate_workstreams.py"),
                "--manifest",
                str(MANIFEST_PATH),
            ],
            cwd=REPOSITORY_ROOT,
            capture_output=True,
            text=True,
            check=False,
        )
        self.assertEqual(validation.returncode, 0, validation.stderr)
        self.assertEqual(json.loads(validation.stdout)["status"], "pass")

        with tempfile.TemporaryDirectory() as temporary:
            current_path = Path(temporary) / "current.json"
            shutil.copyfile(PREVIOUS_SNAPSHOT_PATH, current_path)
            reconciliation = subprocess.run(
                [
                    sys.executable,
                    str(TOOLS_DIRECTORY / "reconcile_snapshots.py"),
                    str(PREVIOUS_SNAPSHOT_PATH),
                    str(current_path),
                ],
                cwd=REPOSITORY_ROOT,
                capture_output=True,
                text=True,
                check=False,
            )
        self.assertEqual(reconciliation.returncode, 0, reconciliation.stderr)
        self.assertEqual(json.loads(reconciliation.stdout)["status"], "pass")


if __name__ == "__main__":
    unittest.main()
