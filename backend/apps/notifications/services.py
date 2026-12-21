"""
Push notifications through Expo's push service (it forwards to Firebase for Android).

Sending never blocks or breaks a request: messages go out after the database commit,
on a background thread, and any network error is only logged.
"""

import logging
import threading

import requests
from django.conf import settings
from django.db import transaction
from django.db.models import Q

from .models import PushDevice

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"
BATCH = 100  # Expo accepts at most 100 messages per request

# Tests switch this off so pushes are delivered inline (and to a fake sender).
RUN_IN_BACKGROUND = True


def register_device(*, user, token: str, platform: str = "") -> PushDevice:
    """Save this phone's token for the user. A token moves to whoever signed in last on that phone."""
    device, _ = PushDevice.objects.update_or_create(
        token=token, defaults={"user": user, "platform": (platform or "")[:20]}
    )
    return device


def unregister_device(*, user, token: str) -> None:
    PushDevice.objects.filter(user=user, token=token).delete()


def _language(user) -> str:
    profile = getattr(user, "profile", None)
    try:
        return (profile.preferred_language if profile else "bn") or "bn"
    except Exception:  # noqa: BLE001 - a missing profile row must not stop a push
        return "bn"


def notify(users, *, title: dict | str, body: dict | str, url: str = "") -> None:
    """
    Queue one push for each user. `title`/`body` are either plain text or
    {"en": ..., "bn": ...}; each user gets their own app language.
    Sent after the current transaction commits, so a rolled-back change sends nothing.
    """
    if not getattr(settings, "PUSH_NOTIFICATIONS_ENABLED", True):
        return
    user_list = [u for u in users if u is not None]
    if not user_list:
        return
    tokens_by_user: dict = {}
    for device in PushDevice.objects.filter(user__in=user_list).only("token", "user_id"):
        tokens_by_user.setdefault(device.user_id, []).append(device.token)
    if not tokens_by_user:
        return

    messages = []
    for user in user_list:
        tokens = tokens_by_user.get(user.id)
        if not tokens:
            continue
        lang = _language(user)
        t = (title.get(lang) or title.get("en")) if isinstance(title, dict) else title
        b = (body.get(lang) or body.get("en")) if isinstance(body, dict) else body
        for token in tokens:
            message = {"to": token, "title": t, "body": b, "sound": "default", "channelId": "default"}
            if url:
                message["data"] = {"url": url}
            messages.append(message)
    if messages:
        transaction.on_commit(lambda: _dispatch(messages))


def _dispatch(messages: list[dict]) -> None:
    if RUN_IN_BACKGROUND:
        threading.Thread(target=deliver, args=(messages,), daemon=True).start()
    else:
        deliver(messages)


def _post(chunk: list[dict]) -> dict:
    response = requests.post(
        EXPO_PUSH_URL,
        json=chunk,
        headers={"Accept": "application/json", "Content-Type": "application/json"},
        timeout=10,
    )
    return response.json()


def deliver(messages: list[dict]) -> None:
    """Send to Expo and forget phones that have uninstalled the app or logged out."""
    for start in range(0, len(messages), BATCH):
        chunk = messages[start : start + BATCH]
        try:
            result = _post(chunk)
        except Exception as exc:  # noqa: BLE001 - never let a push failure surface
            logger.warning("Push send failed: %s", exc)
            continue
        dead = [
            chunk[i]["to"]
            for i, ticket in enumerate(result.get("data") or [])
            if isinstance(ticket, dict)
            and ticket.get("status") == "error"
            and (ticket.get("details") or {}).get("error") == "DeviceNotRegistered"
        ]
        if dead:
            PushDevice.objects.filter(token__in=dead).delete()


def staff_users(*roles: str):
    from apps.users.models import User

    query = Q(role__in=roles)
    if "ADMIN" in roles:
        query |= Q(is_staff=True)
    return list(User.objects.filter(query, is_active=True).select_related("profile"))
