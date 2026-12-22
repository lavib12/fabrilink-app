from django.db import migrations


def archive(apps, schema_editor):
    """
    Take the "Nike Jersey" test listing out of the catalog: it uses another company's
    brand. It is archived, not deleted, so its orders stay and an admin can rename it
    and put it back.
    """
    FabricRoll = apps.get_model("catalog", "FabricRoll")
    FabricRoll.objects.filter(title__iexact="Nike Jersey").update(status="ARCHIVED")


class Migration(migrations.Migration):
    dependencies = [("catalog", "0006_drop_stock_fallback_photos")]

    operations = [migrations.RunPython(archive, migrations.RunPython.noop)]
