from enum import Enum


class ObjectClass(Enum):
    ADDED = "added"
    DELETED = "deleted"
    REPLACED = "replaced"
    CHANGED = "changed"
    UNCHANGED = "unchanged"
    AMBIGUOUS = "ambiguous"


def reconcile_snapshots(previous, current):
    previous = previous or {}
    current = current or {}

    if not isinstance(previous, dict) or not isinstance(current, dict):
        return ObjectClass.AMBIGUOUS

    previous_keys = set(previous)
    current_keys = set(current)
    classifications = {}

    for key in sorted(current_keys - previous_keys):
        classifications[key] = ObjectClass.ADDED

    for key in sorted(previous_keys - current_keys):
        classifications[key] = ObjectClass.DELETED

    for key in sorted(previous_keys & current_keys):
        old = previous[key]
        new = current[key]
        if not isinstance(old, dict) or not isinstance(new, dict):
            classifications[key] = ObjectClass.AMBIGUOUS
            continue

        old_version = old.get("object_version")
        new_version = new.get("object_version")
        old_hash = old.get("content_hash")
        new_hash = new.get("content_hash")

        if not old_version or not new_version or not old_hash or not new_hash:
            classifications[key] = ObjectClass.AMBIGUOUS
        elif old_version != new_version:
            classifications[key] = ObjectClass.REPLACED
        elif old_hash != new_hash:
            classifications[key] = ObjectClass.CHANGED
        else:
            classifications[key] = ObjectClass.UNCHANGED

    return classifications


def reconcile_with_initialization(previous, current):
    if previous is None:
        return {"state": "initialization", "objects": {key: ObjectClass.ADDED for key in (current or {})}}
    result = reconcile_snapshots(previous, current)
    if result == ObjectClass.AMBIGUOUS:
        return {"state": "ambiguous", "objects": {}}
    return {"state": "current", "objects": result}
