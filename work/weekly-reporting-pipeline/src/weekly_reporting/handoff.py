from dataclasses import dataclass
from datetime import date


class HandoffError(ValueError):
    pass


@dataclass(frozen=True)
class SelectedDeck:
    filename: str
    object_id: str
    version: str


@dataclass(frozen=True)
class Handoff:
    reporting_start: date
    reporting_end: date
    decks: tuple


def parse_handoff(handoff):
    if not isinstance(handoff, dict):
        raise HandoffError("handoff must be a JSON object")

    if handoff.get("status") != "PASS":
        raise HandoffError("handoff status must be PASS")

    period = handoff.get("reporting_period")
    if not isinstance(period, dict):
        raise HandoffError("reporting_period is required")
    try:
        start = date.fromisoformat(period["start"])
        end = date.fromisoformat(period["end"])
    except (KeyError, TypeError, ValueError) as error:
        raise HandoffError("reporting_period has invalid ISO dates") from error
    if (end - start).days != 6:
        raise HandoffError("reporting_period must cover exactly seven days")
    if start.weekday() != 4 or end.weekday() != 3:
        raise HandoffError("reporting_period must run Friday through Thursday")

    selected = handoff.get("selected_decks")
    if not isinstance(selected, list) or len(selected) != 4:
        raise HandoffError("exactly four selected_decks are required")

    decks = []
    workstreams = set()
    for item in selected:
        if not isinstance(item, dict):
            raise HandoffError("selected_deck must be a JSON object")
        try:
            filename = item["filename"]
            object_id = item["object_id"]
            version = item["version"]
        except KeyError as error:
            raise HandoffError("selected_deck is missing required metadata") from error
        workstream = item.get("workstream")
        if workstream is not None:
            if workstream in workstreams:
                raise HandoffError("duplicate workstream selection")
            workstreams.add(workstream)
        decks.append(SelectedDeck(filename, object_id, version))

    if len({deck.object_id for deck in decks}) != 4:
        raise HandoffError("selected_decks must use distinct object IDs")

    return Handoff(start, end, tuple(decks))
