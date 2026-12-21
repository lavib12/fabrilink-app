from drf_spectacular.utils import extend_schema
from rest_framework import permissions, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .services import register_device, unregister_device


class PushDeviceSerializer(serializers.Serializer):
    token = serializers.RegexField(
        r"^(ExponentPushToken|ExpoPushToken)\[[^\]]{10,200}\]$",
        max_length=255,
        error_messages={"invalid": "Not an Expo push token."},
    )
    platform = serializers.CharField(max_length=20, required=False, allow_blank=True)


class PushDeviceView(APIView):
    """The app saves this phone's push token after sign-in and removes it on sign-out."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=PushDeviceSerializer, responses={201: None})
    def post(self, request):
        serializer = PushDeviceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        register_device(
            user=request.user,
            token=serializer.validated_data["token"],
            platform=serializer.validated_data.get("platform", ""),
        )
        return Response({"success": True, "message": "Notifications on."}, status=status.HTTP_201_CREATED)

    @extend_schema(request=PushDeviceSerializer, responses={200: None})
    def delete(self, request):
        serializer = PushDeviceSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        unregister_device(user=request.user, token=serializer.validated_data["token"])
        return Response({"success": True, "message": "Notifications off."})
