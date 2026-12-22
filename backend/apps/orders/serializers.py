from decimal import Decimal

from rest_framework import serializers

from apps.companies.models import CompanyTypeChoices
from apps.companies.selectors import get_user_primary_company

from .models import (
    CartItem,
    DeliveryByChoices,
    Order,
    OrderItem,
    OrderStatusChoices,
    OrderTrackingEvent,
)
from .services import can_seller_deliver, seller_next_status


class CartItemSerializer(serializers.ModelSerializer):
    roll_code = serializers.CharField(source="fabric_roll.roll_code", read_only=True)
    roll_title = serializers.CharField(source="fabric_roll.title", read_only=True)
    roll_color_name = serializers.CharField(source="fabric_roll.color_name", read_only=True)
    roll_color_hex = serializers.CharField(source="fabric_roll.color_hex", read_only=True)
    roll_gsm = serializers.IntegerField(source="fabric_roll.gsm", read_only=True)
    roll_width = serializers.DecimalField(
        source="fabric_roll.width_inches", max_digits=5, decimal_places=2, read_only=True
    )
    roll_available_yards = serializers.DecimalField(
        source="fabric_roll.available_yards", max_digits=10, decimal_places=2, read_only=True
    )
    roll_min_cut = serializers.DecimalField(
        source="fabric_roll.min_cut_length_yards", max_digits=8, decimal_places=2, read_only=True
    )
    item_subtotal = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)

    class Meta:
        model = CartItem
        fields = [
            "id",
            "fabric_roll",
            "roll_code",
            "roll_title",
            "roll_color_name",
            "roll_color_hex",
            "roll_gsm",
            "roll_width",
            "roll_available_yards",
            "roll_min_cut",
            "requested_yards",
            "unit_price",
            "item_subtotal",
            "created_at",
        ]
        read_only_fields = ["id", "unit_price", "created_at"]


class AddToCartSerializer(serializers.Serializer):
    fabric_roll_id = serializers.UUIDField()
    requested_yards = serializers.DecimalField(
        max_digits=8, decimal_places=2, min_value=Decimal("0.01")
    )


class CheckoutRequestSerializer(serializers.Serializer):
    payment_method = serializers.ChoiceField(
        choices=["BKASH", "NAGAD", "BANK_TRANSFER", "SSLCOMMERZ", "B2B_CREDIT", "COD"],
        default="BKASH",
    )
    delivery_notes = serializers.CharField(required=False, allow_blank=True)
    address_id = serializers.UUIDField(
        required=False, help_text="One of the buyer's saved addresses; replaces delivery_notes."
    )
    item_ids = serializers.ListField(
        child=serializers.UUIDField(),
        required=False,
        allow_empty=False,
        help_text="Optional subset of cart item IDs to check out. Defaults to the whole cart.",
    )


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=OrderStatusChoices.choices)
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    location = serializers.CharField(required=False, allow_blank=True, default="")
    delivery_by = serializers.ChoiceField(
        choices=DeliveryByChoices.choices, required=False, allow_blank=True, default=""
    )


class OrderItemSerializer(serializers.ModelSerializer):
    roll_code = serializers.CharField(source="fabric_roll.roll_code", read_only=True)
    roll_title = serializers.CharField(source="fabric_roll.title", read_only=True)
    color_name = serializers.CharField(source="fabric_roll.color_name", read_only=True)

    class Meta:
        model = OrderItem
        fields = [
            "id",
            "fabric_roll",
            "roll_code",
            "roll_title",
            "color_name",
            "requested_yards",
            "unit_price",
            "subtotal",
            "factory_payout_amount",
            "status",
        ]

    def to_representation(self, instance):
        # What the seller receives after FabriLink's charges is between FabriLink and
        # the seller, so buyers don't see it.
        data = super().to_representation(instance)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if getattr(user, "role", None) not in ("FACTORY", "ADMIN") and not getattr(user, "is_staff", False):
            data.pop("factory_payout_amount", None)
        # Admins need to know where FabriLink's vehicle collects each line.
        if getattr(user, "role", None) == "ADMIN" or getattr(user, "is_staff", False):
            mill = instance.fabric_roll.factory
            address = instance.fabric_roll.location_address or mill.addresses.first()
            data["seller_name"] = mill.name
            data["seller_phone"] = mill.contact_phone
            data["seller_address"] = f"{address.street_address}, {address.district}" if address else ""
        return data


class OrderTrackingEventSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderTrackingEvent
        fields = [
            "id",
            "from_status",
            "to_status",
            "title",
            "description",
            "location",
            "created_at",
        ]


MANUAL_PAYMENT_METHODS = {"BKASH", "NAGAD", "BANK_TRANSFER", "SSLCOMMERZ"}


class OrderDetailSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    tracking_events = OrderTrackingEventSerializer(many=True, read_only=True)
    buyer_name = serializers.CharField(source="buyer.name", read_only=True)
    payment_status = serializers.SerializerMethodField()

    def get_payment_status(self, obj) -> str:
        """
        NOT_REQUIRED: COD / credit / card. AWAITING: buyer still has to send proof.
        SUBMITTED / VERIFIED / REJECTED: state of the latest proof.
        """
        if obj.payment_method not in MANUAL_PAYMENT_METHODS:
            return "NOT_REQUIRED"
        latest = max(obj.payment_submissions.all(), key=lambda s: s.created_at, default=None)
        if latest is not None:
            return latest.status
        if obj.status == OrderStatusChoices.REQUESTED:
            return "AWAITING"
        # Orders placed before manual payments existed were treated as paid.
        return "NOT_REQUIRED"

    class Meta:
        model = Order
        fields = [
            "id",
            "order_number",
            "buyer_name",
            "status",
            "items_subtotal",
            "platform_commission_fee",
            "cutting_fee",
            "delivery_fee",
            "vat_tax_amount",
            "total_amount",
            "currency",
            "payment_method",
            "payment_status",
            "delivery_notes",
            "delivery_by",
            "recipient_name",
            "cancellation_reason",
            "items",
            "tracking_events",
            "created_at",
            "updated_at",
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        user = getattr(self.context.get("request"), "user", None)
        if user is None or not user.is_authenticated:
            return data
        if user.is_staff or user.role == "ADMIN":
            data["buyer_phone"] = instance.recipient_phone or instance.buyer.contact_phone
        elif user.role == "FACTORY":
            company = get_user_primary_company(user.id)
            if company and company.company_type == CompanyTypeChoices.FACTORY:
                # `items` on this queryset holds only the seller's own lines; the rules
                # need the whole order.
                whole = Order.objects.get(id=instance.id)
                data["seller_next_status"] = seller_next_status(whole, company)
                data["can_seller_deliver"] = can_seller_deliver(whole)
                # The seller calls the buyer only when they bring the fabric themselves.
                if instance.delivery_by == DeliveryByChoices.SELLER:
                    data["buyer_phone"] = instance.recipient_phone or instance.buyer.contact_phone
        return data
