from django.urls import path

from .views import PushDeviceView

app_name = "notifications"

urlpatterns = [
    path("devices/", PushDeviceView.as_view(), name="push_devices"),
]
