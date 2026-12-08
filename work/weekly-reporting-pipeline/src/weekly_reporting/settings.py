import json
from pathlib import Path


REQUIRED_TEMPLATE_FIELDS = (
    "Status",
    "Achievements",
    "Milestones",
    "Risks",
    "Plans",
    "Owner",
)


class ConfigurationError(ValueError):
    pass


def load_local_config(path):
    config_path = Path(path)
    try:
        with config_path.open("r", encoding="utf-8") as handle:
            config = json.load(handle)
    except (OSError, json.JSONDecodeError) as error:
        raise ConfigurationError(f"Unable to load local configuration: {error}") from error

    return validate_local_config(config)


def validate_local_config(config):
    if not isinstance(config, dict):
        raise ConfigurationError("Local configuration must be a JSON object")

    allowed = {
        "reporting_period",
        "deck_format",
        "required_fields",
        "workstream_slots",
        "project_name",
        "team_name",
        "pdf_branding",
        "fixture_directories",
        "test_settings",
    }
    unknown = sorted(set(config) - allowed)
    if unknown:
        raise ConfigurationError("Unknown or cloud-specific local configuration fields: " + ", ".join(unknown))

    required = ("reporting_period", "deck_format", "required_fields", "workstream_slots", "fixture_directories", "test_settings")
    missing = [name for name in required if name not in config]
    if missing:
        raise ConfigurationError("Missing required configuration fields: " + ", ".join(missing))

    reporting = config["reporting_period"]
    if not isinstance(reporting, dict):
        raise ConfigurationError("reporting_period must be a JSON object")
    unknown_reporting = sorted(set(reporting) - {"mode", "timezone"})
    if unknown_reporting:
        raise ConfigurationError("Unknown reporting_period fields: " + ", ".join(unknown_reporting))
    if reporting.get("timezone") != "Asia/Kolkata":
        raise ConfigurationError("reporting_period.timezone must be Asia/Kolkata")
    if reporting.get("mode") != "previous_friday_thursday":
        raise ConfigurationError("reporting_period.mode must be previous_friday_thursday")

    if config["deck_format"] != ".pptx":
        raise ConfigurationError("Only .pptx is supported in local Phase 0A configuration")

    if tuple(config["required_fields"]) != REQUIRED_TEMPLATE_FIELDS:
        raise ConfigurationError("required_fields must contain the six approved template fields")

    slots = config["workstream_slots"]
    if not isinstance(slots, list) or len(slots) != 4:
        raise ConfigurationError("exactly four workstream slots are required")
    if len(set(slots)) != 4:
        raise ConfigurationError("workstream slots must be distinct")

    allowed_directories = {
        "positive",
        "negative",
        "manifests",
        "snapshots",
    }
    directories = config["fixture_directories"]
    if not isinstance(directories, dict):
        raise ConfigurationError("fixture_directories must be a JSON object")
    unknown_directories = sorted(set(directories) - allowed_directories)
    if unknown_directories:
        raise ConfigurationError("Unknown fixture_directories fields: " + ", ".join(unknown_directories))

    allowed_test_settings = {
        "network_access",
        "cloud_sdk_access",
        "synthetic_data_only",
    }
    test_settings = config["test_settings"]
    if not isinstance(test_settings, dict):
        raise ConfigurationError("test_settings must be a JSON object")
    unknown_test_settings = sorted(set(test_settings) - allowed_test_settings)
    if unknown_test_settings:
        raise ConfigurationError("Unknown test_settings fields: " + ", ".join(unknown_test_settings))

    forbidden_name_parts = (
        "credential",
        "token",
        "password",
        "secret",
        "mailbox",
        "recipient",
        "aws",
        "bedrock",
        "graph",
        "microsoft",
        "entra",
        "s3",
        "cloud",
        "endpoint",
    )

    def reject_sensitive_keys(value, path="local_config"):
        if isinstance(value, dict):
            for key, child in value.items():
                normalized = str(key).lower().replace("-", "_")
                if any(part in normalized for part in forbidden_name_parts):
                    if normalized not in {"cloud_sdk_access", "network_access"}:
                        raise ConfigurationError(f"Sensitive or cloud-specific key is not allowed: {path}.{key}")
                reject_sensitive_keys(child, f"{path}.{key}")
        elif isinstance(value, list):
            for index, child in enumerate(value):
                reject_sensitive_keys(child, f"{path}[{index}]")

    reject_sensitive_keys(config)

    return config
