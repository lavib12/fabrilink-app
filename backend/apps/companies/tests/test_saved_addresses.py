from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import FabricCategory, FabricRoll, FabricType
from apps.companies.models import Company, CompanyTypeChoices, VerificationStatusChoices
from apps.orders.services import add_item_to_cart
from apps.users.models import RoleChoices, User

URL = "/api/v1/companies/addresses/"
HOME = {
    "address_type": "DELIVERY", "contact_name": "Rahim", "contact_phone": "01712345678",
    "division": "Dhaka", "district": "Dhaka", "upazila_thana": "Dhanmondi",
    "street_address": "House 12, Road 5",
}


def _user(n, role=RoleChoices.BUYER, ctype=CompanyTypeChoices.BUYER):
    user = User.objects.create_user(email=f"a{n}@a.com", phone=f"+880175000000{n}", role=role)
    company = Company.objects.create(
        user=user, name=f"Co {n}", company_type=ctype, contact_phone=f"0175000000{n}",
        verification_status=VerificationStatusChoices.APPROVED,
    )
    client = APIClient()
    client.force_authenticate(user=user)
    return client, company


@pytest.fixture
def buyer(db):
    return _user(1)


def _add(client, **extra):
    res = client.post(URL, {**HOME, **extra}, format="json")
    assert res.status_code == 201, res.data
    return res.data["data"]


def _defaults(client):
    return [a["id"] for a in client.get(URL).data["data"] if a["is_default"]]


def test_there_is_always_exactly_one_default(buyer):
    client, _ = buyer
    first = _add(client)
    assert first["is_default"] is True
    second = _add(client, street_address="Shop 4")
    assert second["is_default"] is False
    client.patch(f"{URL}{second['id']}/", {"is_default": True}, format="json")
    assert _defaults(client) == [second["id"]]
    assert client.delete(f"{URL}{second['id']}/").status_code == 200
    assert _defaults(client) == [first["id"]]


def test_phone_is_checked(buyer):
    client, _ = buyer
    assert client.post(URL, {**HOME, "contact_phone": "12345"}, format="json").status_code == 400
    assert _add(client, contact_phone="+880 1712-345678")["contact_phone"] == "01712345678"


def test_nobody_else_can_use_or_change_my_address(buyer):
    mine = _add(buyer[0])
    other, _ = _user(2)
    assert other.get(URL).data["data"] == []
    assert other.patch(f"{URL}{mine['id']}/", {"district": "X"}, format="json").status_code == 404
    assert other.delete(f"{URL}{mine['id']}/").status_code == 404


def test_order_keeps_its_own_copy_of_the_address(buyer):
    client, company = buyer
    seller, mill = _user(3, RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    admin_user = User.objects.create_user(email="ad@a.com", phone="+8801750000009", role=RoleChoices.ADMIN)
    admin = APIClient()
    admin.force_authenticate(user=admin_user)
    ftype = FabricType.objects.create(
        category=FabricCategory.objects.create(name="W", slug="w-a"), name="P", slug="p-a"
    )
    roll = FabricRoll.objects.create(
        factory=mill, fabric_type=ftype, roll_code="ROL-A", title="Poplin", composition="Cotton",
        gsm=120, width_inches=Decimal("58"), color_name="White", total_yards=Decimal("100"),
        available_yards=Decimal("100"), min_cut_length_yards=Decimal("5"), price_per_yard=Decimal("100"),
    )
    address = _add(client)

    def checkout(address_id):
        add_item_to_cart(buyer=company, roll_id=str(roll.id), requested_yards=Decimal("6"))
        return client.post(
            "/api/v1/orders/checkout/", {"payment_method": "COD", "address_id": address_id}, format="json"
        )

    res = checkout(address["id"])
    assert res.status_code == 201
    url = f"/api/v1/orders/{res.data['data']['id']}/"
    client.patch(f"{URL}{address['id']}/", {"street_address": "Moved"}, format="json")
    client.delete(f"{URL}{address['id']}/")

    seen = admin.get(url).data["data"]
    assert seen["delivery_notes"] == "House 12, Road 5, Dhanmondi, Dhaka"
    assert (seen["recipient_name"], seen["buyer_phone"]) == ("Rahim", "01712345678")
    # The seller sees where it goes, but no phone number unless they deliver it.
    assert "01712345678" not in str(seller.get(url).json())

    theirs = _add(_user(4)[0])
    assert checkout(theirs["id"]).status_code == 404
