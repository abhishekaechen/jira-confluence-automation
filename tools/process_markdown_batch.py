from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
INSTRUCTION_FILE = ROOT / "instructions" / "validate-markdown.agent.md"
OUTPUT_DIR = ROOT / "work" / "markdown-validation-results"

# Four representative files. The already-tested reports/template.md is excluded.
TARGET_FILES = [
    ROOT / "reports" / "example.md",
    ROOT / "reports" / "instructions.md",
    ROOT / "work" / "weekly-status-report.md",
    ROOT / "work" / "module-14-report.md",
]


def main():
    if not INSTRUCTION_FILE.is_file():
        print(f"Instruction file not found: {INSTRUCTION_FILE}")
        sys.exit(1)

    missing_files = [path for path in TARGET_FILES if not path.is_file()]
    if missing_files:
        for path in missing_files:
            print(f"Target file not found: {path}")
        print("Stopping before making any Copilot requests.")
        sys.exit(1)

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    for file_path in TARGET_FILES:
        print(f"Validating: {file_path.relative_to(ROOT)}")

        instruction_ref = INSTRUCTION_FILE.relative_to(ROOT).as_posix()
        file_ref = file_path.relative_to(ROOT).as_posix()

        prompt = (
            f"@{instruction_ref} "
            f"Validate this file: @{file_ref}"
        )

        try:
            result = subprocess.run(
                ["copilot", "-p", prompt, "-s"],
                cwd=ROOT,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=180,
                check=False,
            )
        except subprocess.TimeoutExpired:
            print(f"FAILED: Copilot timed out while validating {file_path.name}")
            sys.exit(1)
        except FileNotFoundError:
            print("FAILED: 'copilot' command was not found.")
            print("Confirm that GitHub Copilot CLI is installed and on PATH.")
            sys.exit(1)

        if result.returncode != 0:
            print(f"FAILED: {file_path.name}")
            print(result.stderr.strip() or result.stdout.strip())
            sys.exit(result.returncode or 1)

        output_file = OUTPUT_DIR / f"{file_path.stem}-validation.md"
        output_file.write_text(result.stdout, encoding="utf-8")
        print(f"Saved: {output_file.relative_to(ROOT)}")

    print("\nBatch processing completed successfully.")
    print(f"Results folder: {OUTPUT_DIR.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
