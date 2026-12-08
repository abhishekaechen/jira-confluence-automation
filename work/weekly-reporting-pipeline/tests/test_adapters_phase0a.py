import sys
import unittest
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1] / "src"))

from weekly_reporting.bedrock import LocalBedrockAdapter, LocalBedrockError
from weekly_reporting.graph import LocalGraphAdapter, LocalGraphError
from weekly_reporting.local_storage import LocalFilesystemObjectStore, LocalObjectStoreError
from weekly_reporting.run_state import LocalRunStateAdapter, RunStateError, canonical_idempotency_key


ROOT = Path(__file__).parents[1]


class LocalFilesystemObjectStoreTests(unittest.TestCase):
    def setUp(self):
        self.store = LocalFilesystemObjectStore(ROOT)
        self.store.index_positive_pptx_files()

    def test_metadata_and_content_are_separated(self):
        key = "fixture://workstream-a.pptx"
        metadata = self.store.get_object_metadata(key)
        self.assertEqual(metadata["key"], key)
        self.assertIn("object_version", metadata)
        self.assertIn("etag", metadata)
        self.assertIn("modification_time", metadata)
        self.assertIn("content_hash", metadata)
        self.assertNotIn("fixture_content", metadata)
        content = self.store.get_object(key)
        self.assertIsInstance(content, bytes)
        self.assertTrue(content.startswith(b"PK"))

    def test_manifest_selection_and_date_prefix_selection(self):
        manifest = self.store.resolve_manifest(
            "weekly-2026-11-27-2026-12-03.json",
            date(2026, 11, 27),
            date(2026, 12, 3),
        )
        self.assertEqual(len(manifest["selected_decks"]), 4)

        selected = self.store.select_by_date_prefix(
            "fixture://",
            "{prefix}{filename}",
            date(2026, 11, 27),
            date(2026, 12, 3),
        )
        self.assertEqual(len(selected), 4)

    def test_missing_object_and_missing_prefix_fail_safe(self):
        with self.assertRaises(LocalObjectStoreError):
            self.store.get_object("fixture://missing.pptx")
        with self.assertRaises(ValueError):
            self.store.select_by_date_prefix("", "{prefix}{filename}", date(2026, 11, 27), date(2026, 12, 3))

    def test_no_network_or_credentials_interface(self):
        forbidden = ("boto3", "botocore", "requests", "http", "socket", "credential")
        source = (ROOT / "src" / "weekly_reporting" / "local_storage.py").read_text(encoding="utf-8").lower()
        for term in forbidden:
            self.assertNotIn(term, source)


class LocalBedrockAdapterTests(unittest.TestCase):
    def setUp(self):
        self.adapter = LocalBedrockAdapter(ROOT / "fixtures" / "bedrock")

    def test_valid_response_is_suggestion_only(self):
        response = self.adapter.load_response("valid")
        normalized = self.adapter.normalize_response(response)
        self.assertEqual(normalized["rag_status"], "suggested")
        self.assertIn("claims", normalized)

    def test_negative_response_fixtures_fail_safe(self):
        for name in ("malformed", "incomplete", "unsupported", "contradictory", "oversized"):
            with self.subTest(name=name):
                response = self.adapter.load_response(name)
                with self.assertRaises(LocalBedrockError):
                    self.adapter.validate_response(response)

    def test_approved_rag_status_is_rejected(self):
        response = self.adapter.load_response("valid")
        response["rag_status"] = "approved"
        with self.assertRaises(LocalBedrockError):
            self.adapter.validate_response(response)

    def test_adapter_source_has_no_external_model_calls(self):
        source = (ROOT / "src" / "weekly_reporting" / "bedrock.py").read_text(encoding="utf-8").lower()
        for term in ("boto3", "botocore", "requests", "http", "socket", "openai"):
            self.assertNotIn(term, source)


class LocalGraphAdapterTests(unittest.TestCase):
    def setUp(self):
        self.adapter = LocalGraphAdapter()

    def test_draft_and_alert_are_recorded_locally(self):
        draft = self.adapter.create_draft({
            "recipients": ["sponsor@example.invalid", "client@example.invalid"],
            "subject": "Synthetic status",
            "cover_note": "Synthetic cover note",
            "attachment_name": "synthetic-report.pdf",
        })
        alert = self.adapter.create_alert({
            "recipient": "pm@example.invalid",
            "category": "missing_input",
            "safe_message": "Synthetic missing deck alert",
        })
        self.assertEqual(draft["send_attempt_count"], 0)
        self.assertEqual(alert["send_attempt_count"], 0)
        self.assertEqual(self.adapter.send_attempt_count, 0)

    def test_real_recipient_is_rejected(self):
        with self.assertRaises(LocalGraphError):
            self.adapter.create_draft({
                "recipients": ["real@example.com"],
                "subject": "Test",
                "cover_note": "Test",
                "attachment_name": "report.pdf",
            })

    def test_no_send_method_http_or_authentication(self):
        self.assertFalse(hasattr(self.adapter, "send"))
        self.assertFalse(hasattr(self.adapter, "send_mail"))
        source = (ROOT / "src" / "weekly_reporting" / "graph.py").read_text(encoding="utf-8").lower()
        for term in ("http", "socket", "requests", "authentication", "graph_sdk", "credential", "token"):
            self.assertNotIn(term, source)


class LocalRunStateAdapterTests(unittest.TestCase):
    def test_unchanged_inputs_produce_same_key(self):
        period = {"start": "2026-11-27", "end": "2026-12-03"}
        sources = [
            {"key": "b.pptx", "object_version": "v1", "content_hash": "h-b"},
            {"key": "a.pptx", "object_version": "v1", "content_hash": "h-a"},
        ]
        reordered = list(reversed(sources))
        key_one = canonical_idempotency_key(period, sources)
        key_two = canonical_idempotency_key(period, reordered)
        self.assertEqual(key_one, key_two)

    def test_changed_version_or_hash_produces_different_key(self):
        period = {"start": "2026-11-27", "end": "2026-12-03"}
        original = [{"key": "a.pptx", "object_version": "v1", "content_hash": "h1"}]
        changed_version = [{"key": "a.pptx", "object_version": "v2", "content_hash": "h1"}]
        changed_hash = [{"key": "a.pptx", "object_version": "v1", "content_hash": "h2"}]
        key = canonical_idempotency_key(period, original)
        self.assertNotEqual(key, canonical_idempotency_key(period, changed_version))
        self.assertNotEqual(key, canonical_idempotency_key(period, changed_hash))

    def test_run_state_excludes_report_content_and_secrets(self):
        adapter = LocalRunStateAdapter()
        period = {"start": "2026-11-27", "end": "2026-12-03"}
        sources = [{"key": "a.pptx", "object_version": "v1", "content_hash": "h1"}]
        key, state = adapter.create_or_get(period, sources)
        with self.assertRaises(RunStateError):
            adapter.record_outcome(period, sources, {"report_content": "not allowed"})
        with self.assertRaises(RunStateError):
            adapter.record_outcome(period, sources, {"secret": "not allowed"})
        self.assertIn("outcome", state)
        self.assertNotIn("report_content", state)


if __name__ == "__main__":
    unittest.main()
