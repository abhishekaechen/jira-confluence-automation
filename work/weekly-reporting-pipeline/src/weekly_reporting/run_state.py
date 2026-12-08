import hashlib
import json


class RunStateError(ValueError):
    pass


def canonical_idempotency_key(reporting_period, sources):
    if not isinstance(reporting_period, dict):
        raise RunStateError("reporting_period must be a JSON object")
    start = reporting_period.get("start")
    end = reporting_period.get("end")
    if not start or not end:
        raise RunStateError("reporting_period start and end are required")
    if not isinstance(sources, list):
        raise RunStateError("sources must be a list")

    records = []
    for source in sources:
        if not isinstance(source, dict):
            raise RunStateError("source metadata must be a JSON object")
        key = source.get("key")
        version = source.get("object_version")
        content_hash = source.get("content_hash")
        if not key or not version or not content_hash:
            raise RunStateError("source key, version and content hash are required")
        records.append({
            "key": key,
            "object_version": version,
            "content_hash": content_hash,
        })

    records.sort(key=lambda item: (item["key"], item["object_version"], item["content_hash"]))
    payload = json.dumps(
        {"reporting_period": {"start": start, "end": end}, "sources": records},
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=True,
    )
    return "run-" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


class LocalRunStateAdapter:
    def __init__(self):
        self._state = {}

    def create_or_get(self, reporting_period, sources):
        key = canonical_idempotency_key(reporting_period, sources)
        return key, self._state.setdefault(key, {
            "status": "created",
            "outcome": None,
            "reporting_period_start": reporting_period["start"],
            "reporting_period_end": reporting_period["end"],
        })

    def record_outcome(self, reporting_period, sources, outcome):
        key = canonical_idempotency_key(reporting_period, sources)
        if key not in self._state:
            raise RunStateError("run state does not exist")
        if not isinstance(outcome, dict):
            raise RunStateError("outcome must be a JSON object")
        forbidden = ("report_content", "prompt", "deck_text", "attachment_content", "credential", "secret")
        if any(key_name in json.dumps(outcome).lower() for key_name in forbidden):
            raise RunStateError("run outcome contains prohibited content")
        self._state[key]["outcome"] = outcome
        self._state[key]["status"] = "recorded"
        return key

    def find_by_period(self, reporting_period):
        matches = []
        start = reporting_period.get("start")
        end = reporting_period.get("end")
        for key, state in self._state.items():
            if state.get("reporting_period_start") == start and state.get("reporting_period_end") == end:
                matches.append((key, state))
        return matches
