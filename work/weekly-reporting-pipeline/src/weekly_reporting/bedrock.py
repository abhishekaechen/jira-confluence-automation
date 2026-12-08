import json
from pathlib import Path


class LocalBedrockError(ValueError):
    pass


RESPONSE_NAMES = (
    "valid",
    "malformed",
    "incomplete",
    "unsupported",
    "contradictory",
    "oversized",
)


class LocalBedrockAdapter:
    def __init__(self, fixtures_root):
        self.fixtures_root = Path(fixtures_root)

    def load_response(self, name):
        if name not in RESPONSE_NAMES:
            raise LocalBedrockError("unknown deterministic Bedrock fixture")
        path = self.fixtures_root / f"{name}.json"
        if not path.is_file():
            raise LocalBedrockError("Bedrock fixture is missing")
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise LocalBedrockError("Bedrock fixture is malformed JSON") from error

    def validate_response(self, response):
        if not isinstance(response, dict):
            raise LocalBedrockError("Bedrock response must be a JSON object")

        if response.get("unsupported") is True:
            raise LocalBedrockError("unsupported Bedrock claims")
        if response.get("contradictory") is True:
            raise LocalBedrockError("contradictory Bedrock response")
        if response.get("oversized") is True:
            raise LocalBedrockError("Bedrock response is oversized")

        rag_status = response.get("rag_status")
        if rag_status != "suggested":
            raise LocalBedrockError("RAG status must be suggested and never approved")

        required = ("executive_summary", "milestones", "completed", "planned", "risks")
        missing = [field for field in required if field not in response]
        if missing:
            raise LocalBedrockError("incomplete Bedrock response")

        claims = response.get("claims")
        if not isinstance(claims, list):
            raise LocalBedrockError("claims must be a list")
        if len(json.dumps(response, separators=(",", ":"))) > 100_000:
            raise LocalBedrockError("Bedrock response is oversized")
        return response

    def normalize_response(self, response):
        validated = self.validate_response(response)
        return {
            "status": "ready",
            "rag_status": "suggested",
            "executive_summary": validated["executive_summary"],
            "milestones": validated["milestones"],
            "completed": validated["completed"],
            "planned": validated["planned"],
            "risks": validated["risks"],
            "claims": validated["claims"],
        }
