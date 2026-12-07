import json

import pytest
from django.core import mail
from django.test import override_settings
from rest_framework.test import APIClient

from apps.users.models import PasswordResetCode, RoleChoices, User

REQUEST = "/api/v1/auth/password-reset/"
CONFIRM = "/api/v1/auth/password-reset/confirm/"
ADMIN_LIST = "/api/v1/auth/admin/password-resets/"
NEW = "Fresh-Fabric-2026"


@pytest.fixture
def user(db):
    return User.objects.create_user(
        email="forgot@me.com", phone="+8801760000001", role=RoleChoices.BUYER, password="Old-Pass-123"
    )


def _code(user):
    return PasswordResetCode.objects.filter(user=user).latest("created_at").code


def test_reset_with_code_changes_password(user):
    c = APIClient()
    res = c.post(REQUEST, {"email": "Forgot@Me.com"}, format="json")
    assert res.status_code == 200
    res = c.post(CONFIRM, {"email": user.email, "code": _code(user), "new_password": NEW}, format="json")
    assert res.status_code == 200, res.data
    user.refresh_from_db()
    assert user.check_password(NEW)
    # Codes are single use.
    res = c.post(CONFIRM, {"email": user.email, "code": _code(user), "new_password": "Another-Pass-99"}, format="json")
    assert res.status_code == 400


def test_unknown_email_gets_same_answer_and_no_code(db):
    res = APIClient().post(REQUEST, {"email": "nobody@x.com"}, format="json")
    assert res.status_code == 200
    assert PasswordResetCode.objects.count() == 0


def test_wrong_code_is_limited(user):
    c = APIClient()
    c.post(REQUEST, {"email": user.email}, format="json")
    real = _code(user)
    wrong = "000000" if real != "000000" else "111111"
    for _ in range(5):
        assert c.post(CONFIRM, {"email": user.email, "code": wrong, "new_password": NEW}, format="json").status_code == 400
    # Locked after 5 misses, even with the right code.
    assert c.post(CONFIRM, {"email": user.email, "code": real, "new_password": NEW}, format="json").status_code == 400


def test_weak_password_rejected(user):
    c = APIClient()
    c.post(REQUEST, {"email": user.email}, format="json")
    res = c.post(CONFIRM, {"email": user.email, "code": _code(user), "new_password": "12345678"}, format="json")
    assert res.status_code == 400


def test_only_admin_sees_open_codes(user):
    APIClient().post(REQUEST, {"email": user.email}, format="json")
    buyer = APIClient()
    buyer.force_authenticate(user=user)
    assert buyer.get(ADMIN_LIST).status_code == 403
    admin = User.objects.create_superuser(email="a@x.com", phone="+8801760000009", role=RoleChoices.ADMIN)
    c = APIClient()
    c.force_authenticate(user=admin)
    rows = c.get(ADMIN_LIST).data["data"]
    assert rows[0]["email"] == user.email and rows[0]["phone"] == user.phone and len(rows[0]["code"]) == 6


@override_settings(EMAIL_ENABLED=True)
def test_code_is_emailed_when_email_is_set_up(user):
    APIClient().post(REQUEST, {"email": user.email}, format="json")
    assert len(mail.outbox) == 1 and _code(user) in mail.outbox[0].body


class _FakeResponse:
    status = 201

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


@override_settings(EMAIL_ENABLED=True, BREVO_API_KEY="test-key", DEFAULT_FROM_EMAIL="FabriLink <shop@gmail.com>")
def test_code_goes_through_brevo_when_its_key_is_set(user, monkeypatch):
    sent = []

    def fake_urlopen(request, timeout):
        sent.append((request, timeout))
        return _FakeResponse()

    monkeypatch.setattr("apps.users.password_reset.urllib.request.urlopen", fake_urlopen)
    APIClient().post(REQUEST, {"email": user.email}, format="json")

    (request, timeout), = sent
    body = json.loads(request.data)
    assert request.full_url == "https://api.brevo.com/v3/smtp/email"
    assert request.get_header("Api-key") == "test-key" and timeout <= 10
    assert body["sender"] == {"name": "FabriLink", "email": "shop@gmail.com"}
    assert body["to"] == [{"email": user.email}] and _code(user) in body["textContent"]
    assert len(mail.outbox) == 0


class _ScriptResponse(_FakeResponse):
    status = 200

    def __init__(self, payload):
        self.payload = payload

    def read(self):
        return json.dumps(self.payload).encode()


SCRIPT_URL = "https://script.google.com/macros/s/abc/exec"


@override_settings(EMAIL_ENABLED=True, MAIL_WEBHOOK_URL=SCRIPT_URL, MAIL_WEBHOOK_SECRET="s3cret")
def test_code_goes_through_the_gmail_script_when_set(user, monkeypatch):
    sent = []

    def fake_urlopen(request, timeout):
        sent.append(json.loads(request.data))
        return _ScriptResponse({"ok": True})

    monkeypatch.setattr("apps.users.password_reset.urllib.request.urlopen", fake_urlopen)
    APIClient().post(REQUEST, {"email": user.email}, format="json")
    (body,) = sent
    assert body["secret"] == "s3cret" and body["to"] == user.email and _code(user) in body["text"]


@override_settings(EMAIL_ENABLED=True, MAIL_WEBHOOK_URL=SCRIPT_URL, MAIL_WEBHOOK_SECRET="wrong")
def test_script_refusal_is_logged_not_shown(user, monkeypatch, caplog):
    monkeypatch.setattr(
        "apps.users.password_reset.urllib.request.urlopen",
        lambda request, timeout: _ScriptResponse({"ok": False, "error": "forbidden"}),
    )
    res = APIClient().post(REQUEST, {"email": user.email}, format="json")
    assert res.status_code == 200
    assert "Could not email" in caplog.text


@override_settings(EMAIL_ENABLED=True, MAIL_WEBHOOK_URL="https://evil.example.com/x", MAIL_WEBHOOK_SECRET="s")
def test_script_url_must_be_google(user, monkeypatch):
    called = []
    monkeypatch.setattr("apps.users.password_reset.urllib.request.urlopen", lambda *a, **k: called.append(1))
    assert APIClient().post(REQUEST, {"email": user.email}, format="json").status_code == 200
    assert called == []


@override_settings(EMAIL_ENABLED=True, BREVO_API_KEY="test-key")
def test_failed_email_still_answers_and_keeps_the_code(user, monkeypatch):
    def broken(*args, **kwargs):
        raise TimeoutError("mail server unreachable")

    monkeypatch.setattr("apps.users.password_reset.urllib.request.urlopen", broken)
    res = APIClient().post(REQUEST, {"email": user.email}, format="json")
    assert res.status_code == 200
    # The admin can still read the code out by phone.
    assert len(_code(user)) == 6
