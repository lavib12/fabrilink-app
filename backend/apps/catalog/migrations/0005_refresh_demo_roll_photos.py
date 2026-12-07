"""Swap the demo rolls' stock photos for ones that match each fabric's type and colour.

Only photos that still point at Unsplash are changed, so pictures a seller uploaded
from the app are never touched.
"""

from django.db import migrations

U = "https://images.unsplash.com/photo-{}?auto=format&fit=crop&w=1000&q=80"

PHOTOS = {
    "ROL-2026-GIZA01": ["1706192048400-884d17841d62", "1601370690183-1c7796ecec61"],
    "ROL-2026-SLVDG02": ["1770795263937-cf927f63c001", "1645859610425-f0f4177df5f0"],
    "ROL-2026-SILK03": ["1518893063132-36e46dbe2428", "1614061650474-e3e715e45001"],
    "ROL-2026-JACQ04": ["1771074153149-6b32d0b420bc", "1707569590646-2a51751bb9ef"],
    "ROL-2026-LINN05": ["1764437835706-ba9d63250bd2", "1686806374120-e7ae3f19801d"],
    "ROL-2026-BAMB06": ["1672330205176-e3a5967fde09", "1705493254146-710211d851fa"],
    "ROL-2026-MRIB07": ["1631089814771-9e366f933e29", "1650831341501-d7af25466ca9"],
    "ROL-2026-CHMB08": ["1613132962851-d054d7248a35", "1542178623-549d77f5262e"],
    "ROL-2026-WAFL09": ["1762343264418-1467f9394f49", "1636716018862-6f00a2ab375b"],
    "ROL-2026-SATN10": ["1730642819223-f0dc54c9635b", "1527167598984-8802d8028eea"],
    # Navy stretch denim listed from the app with a stock photo.
    "ROL-2026-DVULR": ["1631112230741-446762ee05ac", "1770795945736-b7b0c2c0b872"],
}


def refresh(apps, schema_editor):
    FabricRoll = apps.get_model("catalog", "FabricRoll")
    for code, ids in PHOTOS.items():
        roll = FabricRoll.objects.filter(roll_code=code).first()
        if roll is None:
            continue
        stock = [
            img
            for img in roll.images.order_by("sort_order", "created_at")
            if "images.unsplash.com" in (img.image_url or "")
        ]
        for img, photo_id in zip(stock, ids):
            img.image_url = U.format(photo_id)
            img.save(update_fields=["image_url"])


class Migration(migrations.Migration):
    dependencies = [("catalog", "0004_uploadedimage_is_private")]

    operations = [migrations.RunPython(refresh, migrations.RunPython.noop)]
