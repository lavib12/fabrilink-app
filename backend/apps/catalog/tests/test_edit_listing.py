from decimal import Decimal

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import FabricCategory, FabricRoll, FabricRollImage, FabricType
from apps.companies.models import Company, CompanyTypeChoices, VerificationStatusChoices
from apps.users.models import RoleChoices, User


def _client(user):
    c = APIClient()
    c.force_authenticate(user=user)
    return c


def _company_user(email, phone, role, ctype):
    user = User.objects.create_user(email=email, phone=phone, role=role)
    company = Company.objects.create(
        user=user, name=email, company_type=ctype, verification_status=VerificationStatusChoices.APPROVED
    )
    return user, company


@pytest.fixture
def world(db):
    mill_user, mill = _company_user("m@e.com", "+8801740000001", RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    other_user, _ = _company_user("o@e.com", "+8801740000002", RoleChoices.FACTORY, CompanyTypeChoices.FACTORY)
    buyer_user, _ = _company_user("b@e.com", "+8801740000003", RoleChoices.BUYER, CompanyTypeChoices.BUYER)
    admin = User.objects.create_superuser(email="a@e.com", phone="+8801740000004", role=RoleChoices.ADMIN)
    cat = FabricCategory.objects.create(name="Knit", slug="knit-e")
    ftype = FabricType.objects.create(category=cat, name="Rib", slug="rib-e")
    roll = FabricRoll.objects.create(
        factory=mill, fabric_type=ftype, roll_code="ROL-E-1", title="Seller", composition="Cotton",
        gsm=220, width_inches=Decimal("60"), color_name="Grey", total_yards=Decimal("100"),
        available_yards=Decimal("100"), min_cut_length_yards=Decimal("10"), price_per_yard=Decimal("15"),
    )
    return {
        "mill": _client(mill_user), "other": _client(other_user), "buyer": _client(buyer_user),
        "admin": _client(admin), "anon": APIClient(), "roll": roll,
    }


def _url(roll):
    return f"/api/v1/catalog/rolls/{roll.id}/"


def test_mill_edits_its_listing_and_photos(world):
    roll = world["roll"]
    res = world["mill"].patch(
        _url(roll),
        {"title": "Grey rib knit", "price_per_yard": "320", "image_urls": ["https://example.com/a.jpg"]},
        format="json",
    )
    assert res.status_code == 200, res.data
    roll.refresh_from_db()
    assert roll.title == "Grey rib knit" and roll.price_per_yard == Decimal("320")
    assert list(FabricRollImage.objects.filter(fabric_roll=roll).values_list("image_url", "is_primary")) == [
        ("https://example.com/a.jpg", True)
    ]
    # Yardage can't be edited by hand.
    world["mill"].patch(_url(roll), {"available_yards": "5"}, format="json")
    roll.refresh_from_db()
    assert roll.available_yards == Decimal("100")


def test_only_owner_or_admin_can_edit(world):
    roll = world["roll"]
    for who in ("other", "buyer", "anon"):
        assert world[who].patch(_url(roll), {"title": "Hacked"}, format="json").status_code in (401, 403)
    assert world["admin"].patch(_url(roll), {"title": "Fixed by admin"}, format="json").status_code == 200


def test_remove_hides_listing_and_put_back_restores_it(world):
    roll = world["roll"]
    assert world["admin"].patch(_url(roll), {"status": "ARCHIVED"}, format="json").status_code == 200
    ids = [r["id"] for r in world["anon"].get("/api/v1/catalog/rolls/").data["data"]]
    assert str(roll.id) not in ids
    assert world["anon"].get(_url(roll)).status_code == 404

    assert world["mill"].patch(_url(roll), {"status": "ACTIVE"}, format="json").status_code == 200
    ids = [r["id"] for r in world["anon"].get("/api/v1/catalog/rolls/").data["data"]]
    assert str(roll.id) in ids


def test_bad_edits_are_rejected(world):
    roll = world["roll"]
    mill = world["mill"]
    assert mill.patch(_url(roll), {"title": "x"}, format="json").status_code == 400
    assert mill.patch(_url(roll), {"price_per_yard": "0"}, format="json").status_code == 400
    assert mill.patch(_url(roll), {"min_cut_length_yards": "500"}, format="json").status_code == 400
    assert mill.patch(_url(roll), {"status": "SOLD_OUT"}, format="json").status_code == 400
