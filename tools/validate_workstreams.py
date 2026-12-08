import argparse
import hashlib
import json
import sys
from datetime import date
from pathlib import Path

from extract_deck_data import DeckExtractionError, extract_deck_data


REPOSITORY_ROOT = Path(__file__).resolve().parents[1]
PIPELINE_SOURCE = REPOSITORY_ROOT / "work" / "weekly-reporting-pipeline" / "src"
if str(PIPELINE_SOURCE) not in sys.path:
    sys.path.insert(0, str(PIPELINE_SOURCE))

from weekly_reporting.selection import SelectionError, parse_manifest
from weekly_reporting.settings import ConfigurationError, load_local_config


AMBIGUOUS_ISSUES = {"ambiguous", "duplicate", "extra", "unsupported_format"}


def _issue(category, message, **details):
    return {"type": category, "message": message, **details}


def _result(expected_workstreams, selected_decks, issues):
    if not issues:
        status = "pass"
    elif any(issue["type"] in AMBIGUOUS_ISSUES for issue in issues):
        status = "ambiguous"
    else:
        status = "fail"
    return {
        "status": status,
        "expected_workstreams": expected_workstreams,
        "selected_decks": selected_decks,
        "issues": issues,
    }


def validate_manifest_data(manifest, expected_workstreams):
    issues = []
    selected = []
    if not isinstance(manifest, dict):
        return _result(expected_workstreams, selected, [
            _issue("ambiguous", "Manifest must be a JSON object")
        ])

    period = manifest.get("reporting_period")
    start = end = None
    if not isinstance(period, dict):
        issues.append(_issue("ambiguous", "Manifest reporting_period is required"))
    else:
        try:
            start_text = period["start"]
            end_text = period["end"]
            if not isinstance(start_text, str) or not isinstance(end_text, str):
                raise ValueError("period boundaries must be ISO date strings")
            start = date.fromisoformat(start_text)
            end = date.fromisoformat(end_text)
            if start.isoformat() != start_text or end.isoformat() != end_text:
                raise ValueError("period boundaries must use YYYY-MM-DD format")
            if (end - start).days != 6 or start.weekday() != 4 or end.weekday() != 3:
                issues.append(_issue(
                    "ambiguous",
                    "Manifest reporting_period must cover Friday through Thursday",
                ))
        except (KeyError, TypeError, ValueError) as error:
            issues.append(_issue("ambiguous", f"Manifest reporting_period is invalid: {error}"))

    entries = manifest.get("selected_decks")
    if not isinstance(entries, list):
        issues.append(_issue("ambiguous", "Manifest selected_decks must be a list"))
        entries = []
    elif len(entries) < 4:
        issues.append(_issue(
            "missing",
            f"Manifest has {len(entries)} selected deck(s); exactly four are required",
        ))
    elif len(entries) > 4:
        issues.append(_issue(
            "extra",
            f"Manifest has {len(entries)} selected decks; exactly four are allowed",
        ))

    workstreams = []
    object_ids = []
    filenames = []
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            issues.append(_issue(
                "ambiguous",
                f"Manifest selected_decks entry {index + 1} must be an object",
            ))
            continue
        workstream = entry.get("workstream")
        object_id = entry.get("object_id")
        filename = entry.get("filename")
        if not isinstance(workstream, str) or not workstream.strip():
            issues.append(_issue(
                "ambiguous",
                f"Manifest selected_decks entry {index + 1} has no valid workstream",
            ))
        else:
            workstreams.append(workstream)
        if not isinstance(object_id, str) or not object_id.strip():
            issues.append(_issue(
                "ambiguous",
                f"Manifest selected_decks entry {index + 1} has no valid object_id",
            ))
        else:
            object_ids.append(object_id)
        if not isinstance(filename, str) or not filename.strip():
            issues.append(_issue(
                "ambiguous",
                f"Manifest selected_decks entry {index + 1} has no valid filename",
            ))
        elif Path(filename).suffix.casefold() != ".pptx":
            issues.append(_issue(
                "unsupported_format",
                f"Manifest deck '{filename}' is not a supported .pptx file",
                filename=filename,
            ))
        else:
            filenames.append(filename)
            selected.append(dict(entry))

    for values, label in (
        (workstreams, "workstream"),
        (object_ids, "object_id"),
        (filenames, "filename"),
    ):
        duplicates = sorted({value for value in values if values.count(value) > 1})
        if duplicates:
            issues.append(_issue(
                "duplicate",
                f"Manifest contains duplicate {label} value(s): " + ", ".join(duplicates),
            ))

    actual_workstreams = set(workstreams)
    expected_set = set(expected_workstreams)
    missing = sorted(expected_set - actual_workstreams)
    extra = sorted(actual_workstreams - expected_set)
    if missing:
        issues.append(_issue(
            "missing",
            "Manifest is missing workstream(s): " + ", ".join(missing),
        ))
    if extra:
        issues.append(_issue(
            "extra",
            "Manifest contains unconfigured workstream(s): " + ", ".join(extra),
        ))

    if start is not None and end is not None and len(entries) == 4:
        try:
            parse_manifest(manifest, start, end)
        except (SelectionError, TypeError) as error:
            if not any(issue["message"] == str(error) for issue in issues):
                issues.append(_issue("ambiguous", str(error)))

    return _result(expected_workstreams, selected, issues)


def validate_manifest_file(manifest_path, expected_workstreams):
    path = Path(manifest_path)
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except OSError as error:
        return _result(expected_workstreams, [], [
            _issue("missing", f"Unable to read manifest '{path}': {error}")
        ])
    except json.JSONDecodeError as error:
        return _result(expected_workstreams, [], [
            _issue("ambiguous", f"Manifest '{path}' is not valid JSON: {error}")
        ])
    return validate_manifest_data(manifest, expected_workstreams)


def validate_directory(directory_path, expected_workstreams):
    directory = Path(directory_path)
    if not directory.is_dir():
        return _result(expected_workstreams, [], [
            _issue("missing", f"Candidate directory does not exist: {directory}")
        ])

    candidates = sorted(
        (
            path for path in directory.iterdir()
            if path.is_file() and path.suffix.casefold() in {".pptx", ".ppt"}
        ),
        key=lambda path: path.name.casefold(),
    )
    issues = []
    if len(candidates) < 4:
        issues.append(_issue(
            "missing",
            f"Found {len(candidates)} PowerPoint candidate(s); exactly four are required",
        ))
    elif len(candidates) > 4:
        issues.append(_issue(
            "extra",
            f"Found {len(candidates)} PowerPoint candidates; exactly four are allowed",
        ))

    expected_by_casefold = {name.casefold(): name for name in expected_workstreams}
    found = {}
    hashes = {}

    for path in candidates:
        if path.suffix.casefold() != ".pptx":
            issues.append(_issue(
                "unsupported_format",
                f"Candidate '{path.name}' uses unsupported format '{path.suffix}'; expected .pptx",
                filename=path.name,
            ))
            continue

        try:
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
        except OSError as error:
            issues.append(_issue(
                "ambiguous",
                f"Unable to read candidate '{path.name}': {error}",
                filename=path.name,
            ))
            continue
        hashes.setdefault(digest, []).append(path.name)

        try:
            extracted = extract_deck_data(path)
        except DeckExtractionError as error:
            issues.append(_issue(
                "ambiguous",
                str(error),
                filename=path.name,
            ))
            continue
        if extracted["missing_fields"]:
            issues.append(_issue(
                "missing",
                f"Candidate '{path.name}' is missing required field(s): "
                + ", ".join(extracted["missing_fields"]),
                filename=path.name,
            ))
            continue

        labels = extracted["workstream_candidates"]
        normalized = {label.casefold() for label in labels}
        configured_labels = normalized & set(expected_by_casefold)
        unknown_labels = sorted(
            label for label in labels if label.casefold() not in expected_by_casefold
        )
        if unknown_labels:
            issues.append(_issue(
                "extra",
                f"Candidate '{path.name}' contains unconfigured workstream label(s): "
                + ", ".join(unknown_labels),
                filename=path.name,
            ))
        if len(configured_labels) != 1 or unknown_labels:
            issues.append(_issue(
                "ambiguous",
                f"Candidate '{path.name}' must identify exactly one configured workstream "
                f"({', '.join(expected_workstreams)}); found {', '.join(labels) or 'none'}",
                filename=path.name,
            ))
            continue

        label_key = next(iter(configured_labels))
        workstream = expected_by_casefold[label_key]
        found.setdefault(label_key, []).append({
            "filename": path.name,
            "workstream": workstream,
            "object_id": str(path.resolve()),
            "content_hash": digest,
        })

    for digest, filenames in sorted(hashes.items()):
        if len(filenames) > 1:
            issues.append(_issue(
                "duplicate",
                "Candidate files have identical content: " + ", ".join(filenames),
                filenames=filenames,
            ))

    selected = []
    for workstream in expected_workstreams:
        matches = found.get(workstream.casefold(), [])
        if not matches:
            issues.append(_issue(
                "missing",
                f"No unambiguous candidate was found for {workstream}",
                workstream=workstream,
            ))
        elif len(matches) > 1:
            issues.append(_issue(
                "duplicate",
                f"Multiple candidates identify {workstream}: "
                + ", ".join(item["filename"] for item in matches),
                workstream=workstream,
            ))
        else:
            selected.append(matches[0])

    return _result(expected_workstreams, selected, issues)


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Validate a manifest or directory containing four workstream decks."
    )
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--manifest", help="path to a JSON deck manifest")
    source.add_argument("--directory", help="directory containing candidate decks")
    parser.add_argument(
        "--config",
        default=str(REPOSITORY_ROOT / "work" / "weekly-reporting-pipeline" / "config" / "local.json"),
        help="path to local project configuration (default: pipeline config/local.json)",
    )
    args = parser.parse_args(argv)

    try:
        config = load_local_config(args.config)
        expected_workstreams = config["workstream_slots"]
    except (ConfigurationError, OSError, json.JSONDecodeError) as error:
        print(json.dumps({
            "status": "fail",
            "expected_workstreams": [],
            "selected_decks": [],
            "issues": [_issue("configuration", f"Unable to load local configuration: {error}")],
        }, ensure_ascii=False, indent=2))
        return 1

    if args.manifest:
        result = validate_manifest_file(args.manifest, expected_workstreams)
    else:
        result = validate_directory(args.directory, expected_workstreams)
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
