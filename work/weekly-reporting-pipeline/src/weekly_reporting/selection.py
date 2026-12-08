import json
from datetime import date, datetime


class SelectionError(ValueError):
    pass


def parse_manifest(manifest, start, end):
    if not isinstance(manifest, dict):
        raise SelectionError("manifest must be a JSON object")
    period = manifest.get("reporting_period")
    if not isinstance(period, dict):
        raise SelectionError("manifest reporting_period is required")
    try:
        manifest_start = date.fromisoformat(period["start"])
        manifest_end = date.fromisoformat(period["end"])
    except (KeyError, TypeError, ValueError) as error:
        raise SelectionError("manifest reporting_period is invalid") from error
    if manifest_start != start or manifest_end != end:
        raise SelectionError("manifest reporting_period does not match the requested period")

    selected = manifest.get("selected_decks")
    if not isinstance(selected, list) or len(selected) != 4:
        raise SelectionError("manifest must select exactly four decks")

    workstreams = [item.get("workstream") for item in selected if isinstance(item, dict)]
    if len(workstreams) != 4 or len(set(workstreams)) != 4 or any(name is None for name in workstreams):
        raise SelectionError("manifest must select four distinct workstreams")

    object_ids = [item.get("object_id") for item in selected if isinstance(item, dict)]
    if len(object_ids) != 4 or len(set(object_ids)) != 4 or any(name is None for name in object_ids):
        raise SelectionError("manifest must use four distinct object IDs")

    return selected


def validate_modification_time(value):
    if not isinstance(value, str):
        raise SelectionError("modification_time must preserve an ISO timestamp")
    try:
        parsed = datetime.fromisoformat(value)
    except ValueError as error:
        raise SelectionError("modification_time must be a valid ISO timestamp") from error
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise SelectionError("modification_time must include an original timezone or UTC offset")
    return value


def select_by_date_prefix(candidates, prefix, pattern, start, end):
    if not isinstance(prefix, str) or not prefix:
        raise SelectionError("a configured date-prefix is required")
    if not isinstance(pattern, str) or not pattern:
        raise SelectionError("an explicit date-prefix pattern is required")
    if not isinstance(candidates, list):
        raise SelectionError("date-prefix candidates must be a list")

    selected = []
    workstreams = set()
    object_ids = set()
    for candidate in candidates:
        if not isinstance(candidate, dict):
            raise SelectionError("date-prefix candidate must be a JSON object")

        key = candidate.get("key") or candidate.get("object_id")
        workstream = candidate.get("workstream")
        filename = candidate.get("filename")
        if not key or not workstream or not filename:
            raise SelectionError("date-prefix candidate metadata is incomplete")
        if not key.startswith(prefix):
            continue

        try:
            rendered = pattern.format(
                prefix=prefix,
                start=start.isoformat(),
                end=end.isoformat(),
                filename=filename,
            )
        except (KeyError, ValueError) as error:
            raise SelectionError("date-prefix pattern is invalid") from error
        if key != rendered:
            continue

        validate_modification_time(candidate.get("modification_time"))
        if workstream in workstreams:
            raise SelectionError("duplicate workstream candidate")
        if key in object_ids:
            raise SelectionError("duplicate object candidate")
        workstreams.add(workstream)
        object_ids.add(key)
        selected.append(candidate)

    if len(selected) != 4:
        raise SelectionError("date-prefix selection must select exactly four decks")
    return selected


def load_manifest(s3, bucket, prefix, key_template, start, end, path_context):
    if not isinstance(prefix, str) or not prefix.endswith("/"):
        raise SelectionError("configured prefix must end with /")

    key = key_template.format(start=start.isoformat(), end=end.isoformat())
    if not key.startswith(prefix):
        raise SelectionError("manifest key is outside the configured prefix")

    try:
        response = s3.get_object(Bucket=bucket, Key=key)
        body = response["Body"].read()
        manifest = json.loads(body)
    except (OSError, KeyError, TypeError, json.JSONDecodeError) as error:
        raise SelectionError("unable to load or parse manifest") from error

    parse_manifest(manifest, start, end)
    return manifest
