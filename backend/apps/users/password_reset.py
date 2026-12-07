"""
"Forgot password" with a one-time 6-digit code.

The code is emailed when the server has email set up (EMAIL_HOST). Either way an admin
can see open codes in the app and read one out over the phone to the account's own
number, so resetting works before any email service is configured.
"""

import logging
import secrets
from datetime import timedelta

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
            send_mail(
                subject="Your FabriLink password reset code",
                message=(
                    f"Your FabriLink code is {code}. It works for 30 minutes.\n\n"
                    "If you didn't ask to reset your password, ignore this email."
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
            )
        except Exception:  # noqa: BLE001 - the admin can still pass the code on by phone
            logger.exception("Could not email a password reset code")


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
