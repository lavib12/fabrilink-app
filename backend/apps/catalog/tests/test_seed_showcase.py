from collections import Counter

import pytest
from django.core.management import call_command
from rest_framework.test import APIClient

from apps.catalog.management.commands.seed_showcase import SELLERS, SHOWCASE_EMAILS
from apps.catalog.models import FabricRoll
from apps.users.models import User

ROLLS = "/api/v1/catalog/rolls/"


def _login(email, password):
    return APIClient().post(
        "/api/v1/auth/login/", {"email": email, "password": password}, format="json"
    )


@pytest.mark.django_db
def test_every_seller_lists_in_every_category_on_top_of_the_demo_data():
    call_command("seed_demo")
    call_command("seed_showcase")
    rolls = FabricRoll.objects.filter(roll_code__startswith="ROL-SHOW-")
    per = Counter((r.factory.user.email, r.fabric_type.category.slug) for r in rolls)
    assert len(per) == len(SELLERS) * 5 and set(per.values()) == {1}
    covers = [r.images.get().image_url for r in rolls]
    assert len(set(covers)) == len(covers) == 15


@pytest.mark.django_db
def test_running_again_keeps_edits_and_removed_listings():
    call_command("seed_showcase")
    first, second = FabricRoll.objects.order_by("roll_code")[:2]
    FabricRoll.objects.filter(id=first.id).update(price_per_yard=77)
    second.delete()
    call_command("seed_showcase")
    first.refresh_from_db()
    assert first.price_per_yard == 77
    assert FabricRoll.objects.filter(roll_code__startswith="ROL-SHOW-").count() == 14


@pytest.mark.django_db
def test_accounts_open_only_with_the_password_from_the_environment(monkeypatch):
    call_command("seed_showcase")
    assert not any(u.has_usable_password() for u in User.objects.filter(email__in=SHOWCASE_EMAILS))
    monkeypatch.setenv("DEMO_USER_PASSWORD", "from-the-environment")
    call_command("set_demo_passwords")
    for email in SHOWCASE_EMAILS:
        assert _login(email, "from-the-environment").status_code == 200
