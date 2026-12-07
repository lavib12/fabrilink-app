"""
"Forgot password" with a one-time 6-digit code.

The code is emailed when the server has email set up (BREVO_API_KEY, or EMAIL_HOST with
a password). Either way an admin
can see open codes in the app and read one out over the phone to the account's own
number, so resetting works before any email service is configured.
"""

import json
import logging
import secrets
import urllib.request
from datetime import timedelta
from email.utils import parseaddr

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.db import transaction
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from common.exceptions import ValidationError

from .models import PasswordResetCode, User

logger = logging.getLogger(__name__)

CODE_LIFETIME = timedelta(minutes=30)
MAX_REQUESTS_PER_HOUR = 3
MAX_FAILED_ATTEMPTS = 5
BAD_CODE = "That code is wrong or has expired. Ask for a new one."
BREVO_SEND_URL = "https://api.brevo.com/v3/smtp/email"


def email_is_configured() -> bool:
    return bool(getattr(settings, "EMAIL_ENABLED", False))


def request_reset(email: str) -> None:
    """Make a code for this email's account. Says nothing about whether the account exists."""
    user = User.objects.filter(email__iexact=email.strip(), is_active=True).first()
    if user is None:
        return
    recent = PasswordResetCode.objects.filter(
        user=user, created_at__gte=timezone.now() - timedelta(hours=1)
    ).count()
    if recent >= MAX_REQUESTS_PER_HOUR:
        return

    # A new code replaces any older one still open.
    PasswordResetCode.objects.filter(user=user, used_at__isnull=True).update(used_at=timezone.now())
    code = f"{secrets.randbelow(1_000_000):06d}"
    PasswordResetCode.objects.create(user=user, code=code, expires_at=timezone.now() + CODE_LIFETIME)

    if email_is_configured():
        try:
            _send_email(
                to=user.email,
                subject="Your FabriLink password reset code",
                text=(
                    f"Your FabriLink code is {code}. It works for 30 minutes.\n\n"
                    "If you didn't ask to reset your password, ignore this email."
                ),
            )
        except Exception:  # noqa: BLE001 - the admin can still pass the code on by phone
            logger.exception("Could not email a password reset code")


def _send_email(to: str, subject: str, text: str) -> None:
    """Send through Brevo's HTTPS API when BREVO_API_KEY is set, otherwise through SMTP.

    Render's free plan blocks outgoing SMTP ports, so the HTTPS API is what works there.
    """
    api_key = getattr(settings, "BREVO_API_KEY", "")
    webhook = getattr(settings, "MAIL_WEBHOOK_URL", "")
    if not api_key and webhook:
        _send_via_webhook(webhook, to, subject, text)
        return
    if not api_key:
        send_mail(subject=subject, message=text, from_email=settings.DEFAULT_FROM_EMAIL, recipient_list=[to])
        return

    name, address = parseaddr(settings.DEFAULT_FROM_EMAIL)
    body = json.dumps(
        {
            "sender": {"name": name or "FabriLink", "email": address},
            "to": [{"email": to}],
            "subject": subject,
            "textContent": text,
        }
    ).encode()
    request = urllib.request.Request(
        BREVO_SEND_URL,
        data=body,
        method="POST",
        headers={"api-key": api_key, "Content-Type": "application/json", "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310 - fixed https URL
        if response.status >= 300:
            raise RuntimeError(f"Brevo answered {response.status}")


def _send_via_webhook(url: str, to: str, subject: str, text: str) -> None:
    """Send through a Google Apps Script web app that mails from the owner's Gmail.

    The script refuses any request without the shared secret (MAIL_WEBHOOK_SECRET).
    """
    if not url.startswith("https://script.google.com/"):
        raise RuntimeError("MAIL_WEBHOOK_URL must be a Google Apps Script web app URL")
    body = json.dumps(
        {"secret": settings.MAIL_WEBHOOK_SECRET, "to": to, "subject": subject, "text": text}
    ).encode()
    request = urllib.request.Request(url, data=body, method="POST", headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=15) as response:  # noqa: S310 - checked https URL
        answer = json.loads(response.read() or b"{}")
    if not answer.get("ok"):
        raise RuntimeError(f"Mail script refused: {answer.get('error', 'no answer')}")


def confirm_reset(email: str, code: str, new_password: str) -> None:
    user = User.objects.filter(email__iexact=email.strip(), is_active=True).first()
    if user is None:
        raise ValidationError(BAD_CODE, code="invalid_reset_code")

    with transaction.atomic():
        reset = (
            PasswordResetCode.objects.select_for_update()
            .filter(user=user, used_at__isnull=True)
            .order_by("-created_at")
            .first()
        )
        usable = reset is not None and reset.is_usable
        matches = usable and secrets.compare_digest(reset.code, (code or "").strip())
        if usable and not matches:
            # Counted outside the error below so the miss is saved.
            reset.failed_attempts += 1
            reset.save(update_fields=["failed_attempts", "updated_at"])
    if not matches:
        raise ValidationError(BAD_CODE, code="invalid_reset_code")

    try:
        validate_password(new_password, user=user)
    except DjangoValidationError as exc:
        raise ValidationError(" ".join(exc.messages), code="weak_password") from None

    with transaction.atomic():
        reset = PasswordResetCode.objects.select_for_update().get(id=reset.id)
        if reset.used_at is not None:
            raise ValidationError(BAD_CODE, code="invalid_reset_code")
        user.set_password(new_password)
        user.save(update_fields=["password"])
        reset.used_at = timezone.now()
        reset.save(update_fields=["used_at", "updated_at"])

        # Sign the account out everywhere: whoever had the old password loses access.
        for token in OutstandingToken.objects.filter(user=user):
            BlacklistedToken.objects.get_or_create(token=token)


def open_codes():
    """Codes still usable, newest first, for the admin screen."""
    return (
        PasswordResetCode.objects.select_related("user", "user__profile")
        .filter(used_at__isnull=True, expires_at__gt=timezone.now(), failed_attempts__lt=MAX_FAILED_ATTEMPTS)
        .order_by("-created_at")
    )
