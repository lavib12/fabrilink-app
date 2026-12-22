from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import FabricCategory, FabricRoll, FabricType
from apps.companies.models import Company, CompanyTypeChoices, VerificationStatusChoices
from apps.companies.services import verify_company
from apps.notifications import services
from apps.notifications.models import PushDevice
from apps.orders.models import OrderStatusChoices
from apps.orders.services import add_item_to_cart, checkout_cart, transition_order_status
from apps.payments.models import PaymentSubmission
from apps.payments.services import review_payment
from apps.users.models import RoleChoices, User, UserProfile

URL = "/api/v1/notifications/devices/"


def token(n):
    return f"ExponentPushToken[device-token-{n:04d}]"


@pytest.fixture
def sent(monkeypatch):
    """Capture what would go to Expo instead of calling the network."""
    outbox = []
    monkeypatch.setattr(services, "RUN_IN_BACKGROUND", False)

    def fake_post(chunk):
        outbox.extend(chunk)
        return {"data": [{"status": "ok"} for _ in chunk]}

    monkeypatch.setattr(services, "_post", fake_post)
    return outbox


def _company(email, phone, role, ctype, status=VerificationStatusChoices.APPROVED):
    user = User.objects.create_user(email=email, phone=phone, role=role)
    company = Company.objects.create(user=user, name=email.split("@")[0], company_type=ctype, verification_status=status)
    return user, company


@pytest.fixture
def world(db):
    buyer_user, buyer = _company("b@p.com", "+8801730000001", RoleChoices.BUYER, CompanyTypeChoices.BUYER)
    mill_user, mill = _company("m@p.com", "+8801730000002", RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    admin = User.objects.create_user(email="a@p.com", phone="+8801730000003", role=RoleChoices.ADMIN, is_staff=True)
    hub = User.objects.create_user(email="h@p.com", phone="+8801730000004", role=RoleChoices.HUB_STAFF)
    UserProfile.objects.update_or_create(user=buyer_user, defaults={"preferred_language": "en"})
    for n, u in enumerate((buyer_user, mill_user, admin, hub), start=1):
        PushDevice.objects.create(user=u, token=token(n), platform="android")
    cat = FabricCategory.objects.create(name="Woven", slug="woven-p")
    ftype = FabricType.objects.create(category=cat, name="Poplin", slug="poplin-p")
    roll = FabricRoll.objects.create(
        factory=mill, fabric_type=ftype, roll_code="ROL-P-1", title="Poplin white",
        composition="100% Cotton", gsm=120, width_inches=Decimal("58"), color_name="White",
        total_yards=Decimal("100"), available_yards=Decimal("100"),
        min_cut_length_yards=Decimal("5"), price_per_yard=Decimal("300"),
    )
    return {"buyer_user": buyer_user, "buyer": buyer, "mill_user": mill_user, "mill": mill,
            "admin": admin, "hub": hub, "roll": roll}


def _client(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def _buy(world, method="BKASH"):
    add_item_to_cart(buyer=world["buyer"], roll_id=str(world["roll"].id), requested_yards=Decimal("10"))
    o = checkout_cart(buyer=world["buyer"], payment_method=method, actor=world["buyer_user"])
    return {"id": str(o.id), "order_number": o.order_number, "total_amount": str(o.total_amount), "status": o.status}


def _to(outbox):
    return {m["to"] for m in outbox}


def test_register_moves_token_and_rejects_junk(world):
    other = User.objects.create_user(email="o@p.com", phone="+8801730000009", role=RoleChoices.BUYER)
    r = _client(other).post(URL, {"token": token(1), "platform": "android"}, format="json")
    assert r.status_code == 201
    assert PushDevice.objects.get(token=token(1)).user == other

    assert _client(other).post(URL, {"token": "not-a-token"}, format="json").status_code == 400
    assert APIClient().post(URL, {"token": token(7)}, format="json").status_code == 401

    r = _client(other).delete(URL, {"token": token(1)}, format="json")
    assert r.status_code == 200
    assert not PushDevice.objects.filter(token=token(1)).exists()


def test_paid_order_reaches_buyer_and_mill(world, sent, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        order = _buy(world)
    assert sent == []  # the buyer placed it themselves

    with django_capture_on_commit_callbacks(execute=True):
        _client(world["buyer_user"]).post(
            f"/api/v1/payments/orders/{order['id']}/",
            {"amount": order["total_amount"], "sender_account": "01811111111", "transaction_id": "PUSH12345"},
            format="json",
        )
    assert _to(sent) == {token(3)}  # only the admin: a payment to check
    assert sent[0]["data"]["url"] == "/admin/payments"

    sent.clear()
    submission = PaymentSubmission.objects.get(order_id=order["id"])
    with django_capture_on_commit_callbacks(execute=True):
        review_payment(submission=submission, action="VERIFY", actor=world["admin"])
    assert _to(sent) == {token(1), token(2)}
    buyer_msg = next(m for m in sent if m["to"] == token(1))
    assert buyer_msg["title"] == f"Order {order['order_number']}"
    assert buyer_msg["body"].startswith("Payment confirmed")
    assert buyer_msg["data"]["url"] == f"/order/{order['id']}"
    mill_msg = next(m for m in sent if m["to"] == token(2))
    assert "অর্ডার" in mill_msg["title"]  # the mill's language is Bangla by default


def test_steps_reach_buyer_and_packed_reaches_admin_and_dead_tokens_are_dropped(world, sent, monkeypatch, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        order = _buy(world, method="COD")
    # Paid on delivery: the mill and the admin hear at once.
    assert _to(sent) == {token(2), token(3)}
    admin_msg = next(m for m in sent if m["to"] == token(3))
    assert admin_msg["title"] == "নতুন ক্যাশ অন ডেলিভারি অর্ডার"
    assert order["order_number"] in admin_msg["body"] and "3,120" in admin_msg["body"]
    assert admin_msg["data"]["url"] == f"/order/{order['id']}"

    sent.clear()
    with django_capture_on_commit_callbacks(execute=True):
        transition_order_status(order_id=order["id"], new_status=OrderStatusChoices.PACKED, actor=world["mill_user"])
    assert _to(sent) == {token(1), token(3)}  # the buyer, and the admin who sends the vehicle

    def gone(chunk):
        return {"data": [{"status": "error", "details": {"error": "DeviceNotRegistered"}} for _ in chunk]}

    monkeypatch.setattr(services, "_post", gone)
    with django_capture_on_commit_callbacks(execute=True):
        transition_order_status(order_id=order["id"], new_status=OrderStatusChoices.OUT_FOR_DELIVERY, actor=world["admin"])
    assert not PushDevice.objects.filter(token=token(1)).exists()


def test_sample_and_kyc_pushes(world, sent, django_capture_on_commit_callbacks):
    with django_capture_on_commit_callbacks(execute=True):
        r = _client(world["buyer_user"]).post(
            "/api/v1/samples/requests/", {"fabric_roll": str(world["roll"].id)}, format="json"
        )
    assert r.status_code == 201
    assert _to(sent) == {token(3)}  # FabriLink sends samples, not the mill

    sent.clear()
    sample_id = r.json()["data"]["id"]
    with django_capture_on_commit_callbacks(execute=True):
        _client(world["admin"]).post(
            f"/api/v1/samples/requests/{sample_id}/status/", {"status": "ACCEPTED"}, format="json"
        )
    assert _to(sent) == {token(1)}

    sent.clear()
    pending_user, pending = _company("k@p.com", "+8801730000010", RoleChoices.FACTORY, CompanyTypeChoices.FACTORY,
                                     status=VerificationStatusChoices.PENDING)
    PushDevice.objects.create(user=pending_user, token=token(10))
    with django_capture_on_commit_callbacks(execute=True):
        verify_company(company_id=pending.id, action="APPROVE")
    assert _to(sent) == {token(10)}


def test_network_failure_never_breaks_the_request(world, monkeypatch, django_capture_on_commit_callbacks):
    monkeypatch.setattr(services, "RUN_IN_BACKGROUND", False)

    def boom(chunk):
        raise ConnectionError("expo down")

    monkeypatch.setattr(services, "_post", boom)
    with django_capture_on_commit_callbacks(execute=True):
        order = _buy(world, method="COD")
    assert order["status"] == OrderStatusChoices.PAID_CREDIT_APPROVED
