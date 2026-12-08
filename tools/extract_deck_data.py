import argparse
import json
import re
import sys
import zipfile
from pathlib import Path

from lxml.etree import XMLSyntaxError
from pptx import Presentation
from pptx.exc import PackageNotFoundError


REQUIRED_FIELDS = (
    "Status",
    "Achievements",
    "Milestones",
    "Risks",
    "Plans",
    "Owner",
)
FIELD_BY_CASEFOLD = {field.casefold(): field for field in REQUIRED_FIELDS}
FIELD_LABEL_RE = re.compile(
    r"^\s*(Status|Achievements|Milestones|Risks|Plans|Owner)(?:\s*:\s*(.*))?\s*$",
    re.IGNORECASE,
)
WORKSTREAM_RE = re.compile(r"\bWorkstream\s+[A-Za-z0-9][A-Za-z0-9_-]*\b", re.IGNORECASE)


class DeckExtractionError(ValueError):
    pass


def _save_active_field(state, slide_position, fields):
    field = state["field"]
    if field is None:
        return
    value = "\n".join(line.strip() for line in state["lines"] if line.strip()).strip()
    if value:
        fields[field].append({
            "value": value,
            "slide_position": slide_position,
        })
    state["field"] = None
    state["lines"] = []


def _append_field_block(block, slide_position, fields, state, flush=True):
    for line in block.splitlines():
        match = FIELD_LABEL_RE.match(line)
        if match:
            _save_active_field(state, slide_position, fields)
            state["field"] = FIELD_BY_CASEFOLD[match.group(1).casefold()]
            state["lines"] = [match.group(2) or ""]
        elif state["field"] is not None:
            state["lines"].append(line)
    if flush:
        _save_active_field(state, slide_position, fields)


def _extract_table_row(row, slide_position, fields):
    cells = [cell.text.strip() for cell in row.cells]
    if not cells:
        return

    label = cells[0].rstrip(":").strip().casefold()
    field = FIELD_BY_CASEFOLD.get(label)
    if field is not None:
        value = "\n".join(value for value in cells[1:] if value).strip()
        if value:
            fields[field].append({
                "value": value,
                "slide_position": slide_position,
            })
        return

    for cell in cells:
        _append_field_block(cell, slide_position, fields)


def extract_deck_data(file_path):
    path = Path(file_path)
    if path.suffix.casefold() != ".pptx":
        raise DeckExtractionError(f"Unsupported deck format '{path.suffix or '(none)'}'; expected .pptx")
    if not path.is_file():
        raise DeckExtractionError(f"Input deck does not exist or is not a file: {path}")

    try:
        presentation = Presentation(str(path))
    except (
        OSError,
        ValueError,
        KeyError,
        zipfile.BadZipFile,
        PackageNotFoundError,
        XMLSyntaxError,
    ) as error:
        raise DeckExtractionError(f"Unable to read .pptx deck '{path}': {error}") from error

    fields = {field: [] for field in REQUIRED_FIELDS}
    workstream_candidates = set()

    for slide_position, slide in enumerate(presentation.slides, start=1):
        state = {"field": None, "lines": []}
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False):
                text = shape.text
                workstream_candidates.update(WORKSTREAM_RE.findall(text))
                _append_field_block(text, slide_position, fields, state, flush=False)
            if getattr(shape, "has_table", False):
                _save_active_field(state, slide_position, fields)
                for row in shape.table.rows:
                    workstream_candidates.update(
                        match
                        for cell in row.cells
                        for match in WORKSTREAM_RE.findall(cell.text)
                    )
                    _extract_table_row(row, slide_position, fields)
        _save_active_field(state, slide_position, fields)

    missing_fields = [field for field in REQUIRED_FIELDS if not fields[field]]
    validation_errors = []
    if missing_fields:
        validation_errors.append(
            "Missing required template fields: " + ", ".join(missing_fields)
        )

    return {
        "status": "fail" if missing_fields else "pass",
        "deck_name": path.name,
        "slide_count": len(presentation.slides),
        "workstream_candidates": sorted(workstream_candidates, key=str.casefold),
        "fields": fields,
        "missing_fields": missing_fields,
        "validation_errors": validation_errors,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="Extract required status fields and slide citations from a .pptx deck."
    )
    parser.add_argument("input_file", help="path to the .pptx deck")
    args = parser.parse_args(argv)

    try:
        result = extract_deck_data(args.input_file)
    except DeckExtractionError as error:
        print(json.dumps({"status": "fail", "error": str(error)}, ensure_ascii=False))
        return 1

    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0 if result["status"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
