from dataclasses import dataclass, asdict


class LocalGraphError(ValueError):
    pass


@dataclass(frozen=True)
class DraftRequest:
    recipients: tuple
    subject: str
    cover_note: str
    attachment_name: str


@dataclass(frozen=True)
class AlertRequest:
    recipient: str
    category: str
    safe_message: str


class LocalGraphAdapter:
    send_attempt_count = 0

    def __init__(self):
        self.drafts = []
        self.alerts = []

    def create_draft(self, request):
        if not isinstance(request, dict):
            raise LocalGraphError("draft request must be a JSON object")
        recipients = request.get("recipients")
        if not isinstance(recipients, list) or not recipients:
            raise LocalGraphError("draft recipients are required")
        if any(not str(item).lower().endswith("@example.invalid") for item in recipients):
            raise LocalGraphError("only synthetic recipients are allowed")
        for required in ("subject", "cover_note", "attachment_name"):
            if not isinstance(request.get(required), str) or not request[required]:
                raise LocalGraphError(f"{required} is required")

        draft = DraftRequest(
            tuple(recipients),
            request["subject"],
            request["cover_note"],
            request["attachment_name"],
        )
        self.drafts.append(draft)
        return {
            "status": "draft_recorded",
            "draft": asdict(draft),
            "send_attempt_count": 0,
        }

    def create_alert(self, request):
        if not isinstance(request, dict):
            raise LocalGraphError("alert request must be a JSON object")
        recipient = request.get("recipient")
        if not isinstance(recipient, str) or not recipient.lower().endswith("@example.invalid"):
            raise LocalGraphError("only synthetic alert recipients are allowed")
        for required in ("category", "safe_message"):
            if not isinstance(request.get(required), str) or not request[required]:
                raise LocalGraphError(f"{required} is required")

        alert = AlertRequest(recipient, request["category"], request["safe_message"])
        self.alerts.append(alert)
        return {
            "status": "alert_recorded",
            "alert": asdict(alert),
            "send_attempt_count": 0,
        }
