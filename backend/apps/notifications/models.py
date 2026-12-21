from django.conf import settings
from django.db import models

from common.models import TimeStampedModel, UUIDModel


class PushDevice(UUIDModel, TimeStampedModel):
    """A phone that receives push notifications for one signed-in user (Expo push token)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="push_devices"
    )
    token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=20, blank=True)

    class Meta:
        db_table = "notifications_push_device"

    def __str__(self):
        return f"{self.user_id} · {self.platform or 'device'}"
