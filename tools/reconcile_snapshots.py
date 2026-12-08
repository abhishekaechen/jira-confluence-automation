import argparse
import json
import sys
from datetime import date
from pathlib import Path


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
PIPELINE_SOURCE = REPOSITORY_ROOT / "work" / "weekly-reporting-pipeline" / "src"
if str(PIPELINE_SOURCE) not in sys.path:
    sys.path.insert(0, str(PIPELINE_SOURCE))

from weekly_reporting.reconciliation import ObjectClass, reconcile_snapshots


CLASSIFICATIONS = tuple(item.value for item in ObjectClass)


class SnapshotInputError(ValueError):
    pass


def load_snapshot(snapshot_path):
    path = Path(snapshot_path)
    try:
        snapshot = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        raise SnapshotInputError(f"Unable to read snapshot '{path}': {error}") from error
    except json.JSONDecodeError as error:
        raise SnapshotInputError(f"Snapshot '{path}' is not valid JSON: {error}") from error

    if not isinstance(snapshot, dict):
        raise SnapshotInputError(f"Snapshot '{path}' must contain a JSON object")
    period = snapshot.get("reporting_period")
    if not isinstance(period, dict):
        raise SnapshotInputError(f"Snapshot '{path}' must include reporting_period")
    try:
        start = period["start"]
        end = period["end"]
        if not isinstance(start, str) or not isinstance(end, str):
            raise ValueError("period boundaries must be ISO date strings")
        if date.fromisoformat(start).isoformat() != start or date.fromisoformat(end).isoformat() != end:
            raise ValueError("period boundaries must use YYYY-MM-DD format")
    except (KeyError, TypeError, ValueError) as error:
        raise SnapshotInputError(
            f"Snapshot '{path}' has an invalid reporting_period: {error}"
        ) from error

    objects = snapshot.get("objects")
    if not isinstance(objects, dict):
        raise SnapshotInputError(f"Snapshot '{path}' must include an objects JSON object")
    if any(not isinstance(key, str) for key in objects):
        raise SnapshotInputError(f"Snapshot '{path}' object identifiers must be strings")
    return snapshot


def reconcile_snapshot_files(previous_path, current_path):
    previous = load_snapshot(previous_path)
    current = load_snapshot(current_path)
    classifications = reconcile_snapshots(previous["objects"], current["objects"])
    if classifications == ObjectClass.AMBIGUOUS:
        raise SnapshotInputError("Snapshot object collections are ambiguous")

    records = [
        {"object_id": object_id, "classification": classification.value}
        for object_id, classification in sorted(classifications.items())
    ]
    summary = {classification: 0 for classification in CLASSIFICATIONS}
    for record in records:
        summary[record["classification"]] += 1

    status = "ambiguous" if summary[ObjectClass.AMBIGUOUS.value] else "pass"
    return {
        "status": status,
        "previous_reporting_period": previous["reporting_period"],
        "current_reporting_period": current["reporting_period"],
        "summary": summary,
        "records": records,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Compare two JSON snapshots and classify their object records."
    )
    parser.add_argument("previous_snapshot", help="path to the previous JSON snapshot")
    parser.add_argument("current_snapshot", help="path to the current JSON snapshot")
    args = parser.parse_args(argv)

    try:
        result = reconcile_snapshot_files(args.previous_snapshot, args.current_snapshot)
    except SnapshotInputError as error:
        print(json.dumps({"status": "fail", "error": str(error)}, ensure_ascii=False))
        return 1

    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
