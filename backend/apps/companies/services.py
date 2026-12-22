from decimal import Decimal
from typing import Any

from django.db import transaction

from common.exceptions import DomainException, NotFoundError

from .models import Company, CompanyAddress, CreditStatusChoices, VerificationStatusChoices


@transaction.atomic
def update_company_kyc(*, company: Company, data: dict[str, Any]) -> Company:
    """Updates company trade details and marks status back to PENDING for re-verification if rejected."""
    for key, value in data.items():
        if value is not None and hasattr(company, key):
            setattr(company, key, value)

    if company.verification_status == VerificationStatusChoices.REJECTED:
        company.verification_status = VerificationStatusChoices.PENDING
        company.rejection_reason = ""

    company.save()
    return company


@transaction.atomic
def verify_company(
    *,
    company_id: str,
    action: str,
    rejection_reason: str = "",
    credit_limit: Decimal | None = None,
    credit_terms_days: int | None = None,
) -> Company:
    """Admin action to approve, reject or suspend a company."""
    company = Company.objects.select_for_update().filter(id=company_id).first()
    if not company:
        raise NotFoundError("Company not found.")

    if action == "APPROVE":
        company.verification_status = VerificationStatusChoices.APPROVED
        company.rejection_reason = ""
        company.user.is_verified = True
        company.user.save(update_fields=["is_verified"])
        if credit_limit is not None:
            company.credit_limit = credit_limit
        if credit_terms_days is not None:
            company.credit_terms_days = credit_terms_days
        # A credit limit is only usable once the credit line is active.
        if company.credit_status != CreditStatusChoices.BLOCKED:
            company.credit_status = (
                CreditStatusChoices.ACTIVE
                if company.credit_limit and company.credit_limit > 0
                else CreditStatusChoices.INELIGIBLE
            )
    elif action == "REJECT":
        company.verification_status = VerificationStatusChoices.REJECTED
        company.rejection_reason = rejection_reason or "Document verification failed."
    elif action == "SUSPEND":
        company.verification_status = VerificationStatusChoices.SUSPENDED
        company.rejection_reason = rejection_reason or "Account suspended by administrator."
    else:
        raise DomainException(f"Unsupported verification action: {action}")

    if action in ("REJECT", "SUSPEND") and company.user.is_verified:
        company.user.is_verified = False
        company.user.save(update_fields=["is_verified"])

    company.save()

    from apps.notifications.events import company_reviewed

    company_reviewed(company, action)
    return company


def _make_default(address: CompanyAddress) -> None:
    others = CompanyAddress.objects.filter(company_id=address.company_id).exclude(id=address.id)
    others.filter(is_default=True).update(is_default=False)
    if not address.is_default:
        address.is_default = True
        address.save(update_fields=["is_default", "updated_at"])


@transaction.atomic
def create_company_address(*, company: Company, data: dict[str, Any]) -> CompanyAddress:
    """Creates a new company premises or delivery address. The first one is the default."""
    first = not CompanyAddress.objects.filter(company=company).exists()
    address = CompanyAddress.objects.create(company=company, **data)
    if first or address.is_default:
        _make_default(address)
    return address


@transaction.atomic
def update_company_address(*, address: CompanyAddress, data: dict[str, Any]) -> CompanyAddress:
    """Orders keep their own copy of the address, so past orders don't change."""
    make_default = data.pop("is_default", False)
    for key, value in data.items():
        setattr(address, key, value)
    address.save()
    if make_default:
        _make_default(address)
    return address


@transaction.atomic
def delete_company_address(*, address: CompanyAddress) -> None:
    company_id, was_default = address.company_id, address.is_default
    address.delete()
    if was_default:
        newest = (
            CompanyAddress.objects.filter(company_id=company_id).order_by("-created_at").first()
        )
        if newest:
            _make_default(newest)
