from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.notifications"
    verbose_name = "Notifications & Alerts"

    def ready(self):
        from . import events  # noqa: F401 - connects the push signal handlers
