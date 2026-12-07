"""Remove the stock pictures that were added to listings saved without a photo.

They were one picture per category (one showed a living room), so a listing often
showed a different fabric or colour. Listings without photos now show their own
colour in the app. Also gives the dark emerald satin a dark green photo.
"""

from django.db import migrations

OLD_FALLBACKS = [
    "photo-1582533561751-ef6f6ab93a2e",
    "photo-1618221195710-dd6b41faaea6",
    "photo-1579546929518-9e396f3cc809",
    "photo-1594938298603-c8148c4dae35",
    "photo-1598300042247-d088f8ab3a91",
]

U = "https://images.unsplash.com/photo-{}?auto=format&fit=crop&w=1000&q=80"
PHOTOS = {
    "ROL-2026-GIZA01": ["1601370690183-1c7796ecec61", "1551968688-36310764a194"],
    "ROL-2026-SATN10": ["1706192048400-884d17841d62", "1527167598984-8802d8028eea"],
}


def forwards(apps, schema_editor):
    FabricRollImage = apps.get_model("catalog", "FabricRollImage")
    FabricRoll = apps.get_model("catalog", "FabricRoll")

    for marker in OLD_FALLBACKS:
        FabricRollImage.objects.filter(image_url__contains=marker).delete()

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

    # Keep exactly one primary photo on every roll that still has photos.
    for roll in FabricRoll.objects.filter(images__isnull=False).distinct():
        images = list(roll.images.order_by("sort_order", "created_at"))
        for i, img in enumerate(images):
            if img.is_primary != (i == 0):
                img.is_primary = i == 0
                img.save(update_fields=["is_primary"])


class Migration(migrations.Migration):
    dependencies = [("catalog", "0005_refresh_demo_roll_photos")]

    operations = [migrations.RunPython(forwards, migrations.RunPython.noop)]
