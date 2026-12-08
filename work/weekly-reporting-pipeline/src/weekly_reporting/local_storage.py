import json
from hashlib import sha256
from pathlib import Path

from .reconciliation import reconcile_snapshots
from .selection import SelectionError, parse_manifest


class LocalObjectStoreError(ValueError):
    pass


class LocalFilesystemObjectStore:
    def __init__(self, root):
        self.root = Path(root).resolve()
        self.fixtures_root = self.root / "fixtures"
        self._objects = {}

    def index_positive_pptx_files(self):
        positive = self.fixtures_root / "pptx" / "positive"
        if not positive.is_dir():
            raise LocalObjectStoreError("positive fixture directory is missing")

        objects = {}
        for index, path in enumerate(sorted(positive.glob("*.pptx")), start=1):
            content = path.read_bytes()
            key = f"fixture://{path.name}"
            objects[key] = {
                "key": key,
                "object_version": f"v{index}",
                "etag": f"synthetic-etag-{index}",
                "modification_time": "2026-12-03T16:{0:02d}:00+05:30".format(30 + index),
                "content_hash": sha256(content).hexdigest(),
                "_content_path": str(path),
            }
        self._objects = objects
        return list(objects)

    def list_objects(self, prefix=""):
        if not isinstance(prefix, str):
            raise LocalObjectStoreError("prefix must be a string")
        if not prefix:
            return sorted(self._objects)
        return sorted(key for key in self._objects if key.startswith(prefix))

    def get_object_metadata(self, key):
        if key not in self._objects:
            raise LocalObjectStoreError("unknown local object")
        record = self._objects[key]
        return {
            "key": record["key"],
            "object_version": record["object_version"],
            "etag": record["etag"],
            "modification_time": record["modification_time"],
            "content_hash": record["content_hash"],
        }

    def get_object(self, key):
        if key not in self._objects:
            raise LocalObjectStoreError("unknown local object")
        path = Path(self._objects[key]["_content_path"])
        return path.read_bytes()

    def resolve_manifest(self, manifest_key, start, end):
        manifest_path = self.root / "fixtures" / "manifests" / manifest_key
        if not manifest_path.is_file():
            raise SelectionError("manifest fixture is missing")
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise SelectionError("manifest fixture is malformed") from error
        parse_manifest(manifest, start, end)
        return manifest

    def select_by_date_prefix(self, prefix, pattern, start, end):
        if not prefix:
            raise SelectionError("configured prefix is required")
        if not pattern:
            raise SelectionError("configured date-prefix pattern is required")

        selected = []
        for object_key in sorted(self._objects):
            filename = object_key.removeprefix("fixture://")
            rendered = pattern.format(
                prefix=prefix,
                start=start.isoformat(),
                end=end.isoformat(),
                filename=filename,
            )
            if object_key.startswith(prefix) and (
                rendered == object_key
                or rendered == f"{prefix}{filename}"
            ):
                letter = filename.removeprefix("workstream-").removesuffix(".pptx").upper()
                if letter not in ("A", "B", "C", "D"):
                    continue
                selected.append({
                    "key": object_key,
                    "workstream": f"Workstream {letter}",
                    "filename": filename,
                    "object_id": object_key,
                })
        if len(selected) != 4:
            raise SelectionError("date-prefix selection must select exactly four decks")
        return selected

    def reconcile(self, previous_snapshot, current_snapshot):
        previous = previous_snapshot or {}
        current = current_snapshot or {}
        if not isinstance(previous, dict) or not isinstance(current, dict):
            raise LocalObjectStoreError("snapshots must be JSON objects")
        return reconcile_snapshots(previous, current)
