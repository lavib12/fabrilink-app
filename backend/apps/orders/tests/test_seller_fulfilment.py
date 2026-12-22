"""The seller cuts and packs; the seller or FabriLink's vehicle delivers. There is no hub."""

from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import FabricCategory, FabricRoll, FabricType
from apps.companies.models import Company, CompanyTypeChoices, VerificationStatusChoices
from apps.orders.models import Order
from apps.orders.services import add_item_to_cart, checkout_cart
from apps.users.models import RoleChoices, User


def _client(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def _company(n, role, ctype):
    user = User.objects.create_user(email=f"u{n}@f.com", phone=f"+880174000000{n}", role=role)
    company = Company.objects.create(
        user=user, name=f"Company {n}", company_type=ctype,
        verification_status=VerificationStatusChoices.APPROVED, contact_phone=f"0174000000{n}",
    )
    return user, company


@pytest.fixture
def w(db):
    buyer_user, buyer = _company(1, RoleChoices.BUYER, CompanyTypeChoices.BUYER)
    seller_user, seller = _company(2, RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    other_user, other = _company(3, RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    admin = User.objects.create_user(email="a@f.com", phone="+8801740000009", role=RoleChoices.ADMIN)
    cat = FabricCategory.objects.create(name="Woven", slug="woven-f")
    ftype = FabricType.objects.create(category=cat, name="Poplin", slug="poplin-f")

    def roll(factory, code):
        return FabricRoll.objects.create(
            factory=factory, fabric_type=ftype, roll_code=code, title=code,
            composition="100% Cotton", gsm=120, width_inches=Decimal("58"), color_name="White",
            total_yards=Decimal("100"), available_yards=Decimal("100"),
            min_cut_length_yards=Decimal("5"), price_per_yard=Decimal("300"),
        )

    rolls = [roll(seller, "ROL-F-1"), roll(other, "ROL-F-2")]

    def buy(*which, method="BKASH", paid=True):
        for r in which:
            add_item_to_cart(buyer=buyer, roll_id=str(r.id), requested_yards=Decimal("10"))
        order = checkout_cart(buyer=buyer, payment_method=method, delivery_notes="Road 11, Banani")
        if paid:
            Order.objects.filter(id=order.id).update(status="PAID_CREDIT_APPROVED")
        return f"/api/v1/orders/{order.id}/"

    return {"buyer": _client(buyer_user), "seller": _client(seller_user), "other": _client(other_user),
            "admin": _client(admin), "rolls": rolls, "buy": buy}


def _move(client, url, status, **extra):
    return client.patch(f"{url}status/", {"status": status, **extra}, format="json")


def test_seller_cuts_packs_and_delivers(w):
    url = w["buy"](w["rolls"][0])
    seller = w["seller"]
    first = seller.get(url).data["data"]
    assert first["seller_next_status"] == "CUTTING"
    assert first["can_seller_deliver"] is True
    assert "buyer_phone" not in first

    assert _move(seller, url, "PACKED").status_code == 400  # must cut first
    assert _move(seller, url, "CUTTING").data["data"]["seller_next_status"] == "PACKED"
    packed = _move(seller, url, "PACKED", delivery_by="SELLER").data["data"]
    assert packed["status"] == "PACKED"
    assert packed["buyer_phone"] == "01740000001"
    assert packed["delivery_notes"] == "Road 11, Banani"
    assert _move(seller, url, "OUT_FOR_DELIVERY").status_code == 200
    done = _move(seller, url, "DELIVERED").data["data"]
    assert done["status"] == "DELIVERED"
    assert done["seller_next_status"] is None
    # Closing the order, which leads to the payout, stays with FabriLink.
    assert _move(seller, url, "COMPLETED").status_code == 400
    assert _move(w["admin"], url, "COMPLETED").status_code == 200


def test_fabrilink_vehicle_delivers(w):
    url = w["buy"](w["rolls"][0])
    _move(w["seller"], url, "CUTTING")
    packed = _move(w["seller"], url, "PACKED", delivery_by="FABRILINK").data["data"]
    assert packed["seller_next_status"] is None
    assert "buyer_phone" not in packed
    assert _move(w["seller"], url, "OUT_FOR_DELIVERY").status_code == 400

    item = w["admin"].get(url).data["data"]["items"][0]
    assert (item["seller_name"], item["seller_phone"]) == ("Company 2", "01740000002")
    assert _move(w["admin"], url, "OUT_FOR_DELIVERY").status_code == 200
    assert _move(w["admin"], url, "DELIVERED").status_code == 200


def test_order_from_two_sellers_is_packed_when_both_are(w):
    url = w["buy"](*w["rolls"])
    seller, other = w["seller"], w["other"]
    assert _move(seller, url, "CUTTING").status_code == 200
    # One seller's step doesn't mark the other's fabric as cut.
    assert other.get(url).data["data"]["seller_next_status"] == "CUTTING"
    assert _move(seller, url, "PACKED", delivery_by="SELLER").status_code == 400
    mine = _move(seller, url, "PACKED").data["data"]
    assert (mine["status"], mine["seller_next_status"]) == ("CUTTING", None)
    assert _move(other, url, "CUTTING").status_code == 200
    last = _move(other, url, "PACKED").data["data"]
    assert (last["status"], last["delivery_by"]) == ("PACKED", "FABRILINK")


def test_cash_on_delivery_goes_with_fabrilink(w):
    url = w["buy"](w["rolls"][0], method="COD")
    assert w["seller"].get(url).data["data"]["can_seller_deliver"] is False
    _move(w["seller"], url, "CUTTING")
    assert _move(w["seller"], url, "PACKED", delivery_by="SELLER").status_code == 400
    assert _move(w["seller"], url, "PACKED").status_code == 200


def test_seller_cannot_touch_unpaid_or_other_sellers_orders(w):
    unpaid = w["buy"](w["rolls"][0], paid=False)
    assert _move(w["seller"], unpaid, "CUTTING").status_code == 404
    theirs = w["buy"](w["rolls"][1])
    assert _move(w["seller"], theirs, "CUTTING").status_code == 404
    mine = w["buy"](w["rolls"][0])
    assert _move(w["seller"], mine, "CANCELLED").status_code == 400


def test_buyer_never_learns_who_the_seller_is(w):
    url = w["buy"](w["rolls"][0])
    _move(w["seller"], url, "CUTTING", notes="Call me on 01740000002", location="Mill road")
    body = str(w["buyer"].get(url).json())
    for secret in ("Company 2", "01740000002", "Mill road", "seller_next_status"):
        assert secret not in body


def test_order_left_at_the_old_hub_can_still_finish(w):
    url = w["buy"](w["rolls"][0])
    Order.objects.filter(id=url.split("/")[-2]).update(status="AT_HUB")
    assert w["seller"].get(url).data["data"]["seller_next_status"] is None
    assert _move(w["admin"], url, "CUTTING").status_code == 200
    assert _move(w["admin"], url, "PACKED").data["data"]["delivery_by"] == "FABRILINK"


def test_old_hub_accounts_see_no_orders(w):
    w["buy"](w["rolls"][0])
    hub = User.objects.create_user(email="h@f.com", phone="+8801740000008", role=RoleChoices.HUB_STAFF)
    assert _client(hub).get("/api/v1/orders/").data["data"] == []
