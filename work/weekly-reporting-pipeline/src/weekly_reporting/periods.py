from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


try:
    ASIA_KOLKATA = ZoneInfo("Asia/Kolkata")
except ZoneInfoNotFoundError:
    ASIA_KOLKATA = timezone(timedelta(hours=5, minutes=30), name="Asia/Kolkata")


def previous_friday_thursday(reference):
    if isinstance(reference, datetime):
        if reference.tzinfo is not None:
            reference = reference.astimezone(ASIA_KOLKATA)
        reference = reference.date()

    if not isinstance(reference, date):
        raise TypeError("reference must be a date or datetime")

    days_since_thursday = (reference.weekday() - 3) % 7

    thursday = reference - timedelta(days=days_since_thursday)
    friday = thursday - timedelta(days=6)
    return friday, thursday
