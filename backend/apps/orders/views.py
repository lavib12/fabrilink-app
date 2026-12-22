from decimal import Decimal

from django.db.models import Prefetch
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.companies.models import CompanyTypeChoices, VerificationStatusChoices
from apps.companies.selectors import get_user_primary_company
from common.exceptions import NotFoundError, PermissionDeniedError, ValidationError

from .models import Cart, CartItem, Order, OrderItem, OrderStatusChoices
from .serializers import (
    AddToCartSerializer,
    CartItemSerializer,
    CheckoutRequestSerializer,
    OrderDetailSerializer,
    OrderStatusUpdateSerializer,
)
from .services import (
    add_item_to_cart,
    advance_order_as_seller,
    calculate_order_fees,
    checkout_cart,
    credit_summary,
    transition_order_status,
)


def _is_operations_staff(user) -> bool:
    return bool(user.is_staff or user.role == "ADMIN")


def _get_buyer_company(user):
    company = get_user_primary_company(user.id)
    if not company or company.company_type != CompanyTypeChoices.BUYER:
        raise PermissionDeniedError("Only buyer accounts can use the cart and checkout.")
    return company


def _scoped_orders(user):
    """Return the orders the user may see, with items limited to what they may see."""
    base_items = OrderItem.objects.select_related("fabric_roll__factory", "fabric_roll__location_address")
    if _is_operations_staff(user):
        return Order.objects.select_related("buyer").prefetch_related(
            Prefetch("items", queryset=base_items), "tracking_events", "payment_submissions"
        )

    company = get_user_primary_company(user.id)
    if not company:
        return Order.objects.none()

    if company.company_type == CompanyTypeChoices.FACTORY:
        # A factory only sees its own line items, not what the buyer bought from other mills,
        # and only once the order is paid (unpaid orders aren't theirs to prepare yet).
        return (
            Order.objects.filter(items__fabric_roll__factory=company)
            .exclude(status=OrderStatusChoices.REQUESTED)
            .distinct()
            .select_related("buyer")
            .prefetch_related(
                Prefetch("items", queryset=base_items.filter(fabric_roll__factory=company)),
                "tracking_events",
                "payment_submissions",
            )
        )

    return (
        Order.objects.filter(buyer=company)
        .select_related("buyer")
        .prefetch_related(
            Prefetch("items", queryset=base_items), "tracking_events", "payment_submissions"
        )
    )


class CartView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: CartItemSerializer(many=True)})
    def get(self, request):
        company = get_user_primary_company(request.user.id)
        if not company or company.company_type != CompanyTypeChoices.BUYER:
            return Response({"success": True, "data": {"items": [], "fees": {}}})

        cart, _ = Cart.objects.get_or_create(buyer=company)
        items = list(cart.items.select_related("fabric_roll").all())
        items_serializer = CartItemSerializer(items, many=True)

        fees = calculate_order_fees(
            [
                (item.requested_yards, (item.requested_yards * item.unit_price).quantize(Decimal("0.01")))
                for item in items
            ]
        )

        return Response(
            {
                "success": True,
                "data": {
                    "items": items_serializer.data,
                    "fees": {k: str(v) for k, v in fees.items()},
                },
            }
        )

    @extend_schema(request=AddToCartSerializer, responses={201: CartItemSerializer})
    def post(self, request):
        company = _get_buyer_company(request.user)

        serializer = AddToCartSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        cart_item = add_item_to_cart(
            buyer=company,
            roll_id=str(serializer.validated_data["fabric_roll_id"]),
            requested_yards=serializer.validated_data["requested_yards"],
        )

        return Response(
            {
                "success": True,
                "message": "Fabric roll breakdown added to cart.",
                "data": CartItemSerializer(cart_item).data,
            },
            status=status.HTTP_201_CREATED,
        )


class CartItemDeleteView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, item_id):
        company = get_user_primary_company(request.user.id)
        if not company:
            raise NotFoundError("Company not found.")

        item = CartItem.objects.filter(id=item_id, cart__buyer=company).first()
        if not item:
            raise NotFoundError("Cart item not found.")

        item.delete()
        return Response({"success": True, "message": "Item removed from cart."})


class CreditSummaryView(APIView):
    """Buyer's B2B credit line: limit, unsettled credit orders and what's left to spend."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: OpenApiResponse(description="Credit summary")})
    def get(self, request):
        company = _get_buyer_company(request.user)
        summary = credit_summary(company)
        data = {k: str(v) if isinstance(v, Decimal) else v for k, v in summary.items()}
        return Response({"success": True, "data": data})


def _require_receiving_account(payment_method: str) -> None:
    """
    Refuse bKash / Nagad / bank transfer until FabriLink has an account to receive it,
    so a buyer can't place an order they have no way to pay for.
    """
    from django.conf import settings

    from apps.payments.models import PaymentSettings

    gateway_live = not settings.SSLCOMMERZ_SANDBOX
    accounts = PaymentSettings.load()
    missing = (
        (payment_method == "BKASH" and not gateway_live and not accounts.bkash_number)
        or (payment_method == "NAGAD" and not gateway_live and not accounts.nagad_number)
        or (
            payment_method == "BANK_TRANSFER"
            and not (accounts.bank_account_number and accounts.bank_name)
        )
    )
    if missing:
        raise ValidationError(
            "This payment method isn't available yet. Please choose another one.",
            code="payment_method_unavailable",
        )


class CheckoutView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=CheckoutRequestSerializer, responses={201: OrderDetailSerializer})
    def post(self, request):
        company = _get_buyer_company(request.user)
        if company.verification_status != VerificationStatusChoices.APPROVED:
            raise PermissionDeniedError(
                "Your company's KYC verification must be approved before placing orders.",
                code="company_not_verified",
            )

        serializer = CheckoutRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        payment_method = serializer.validated_data.get("payment_method", "BKASH")
        _require_receiving_account(payment_method)

        order = checkout_cart(
            buyer=company,
            payment_method=payment_method,
            delivery_notes=serializer.validated_data.get("delivery_notes", ""),
            item_ids=serializer.validated_data.get("item_ids"),
            address_id=serializer.validated_data.get("address_id"),
            actor=request.user,
        )
        order = _scoped_orders(request.user).get(id=order.id)

        return Response(
            {
                "success": True,
                "message": (
                    "Order placed. Send the payment and submit the transaction ID."
                    if order.status == OrderStatusChoices.REQUESTED
                    else "Order created and payment authorized successfully."
                ),
                "data": OrderDetailSerializer(order, context={"request": request}).data,
            },
            status=status.HTTP_201_CREATED,
        )


class OrderListView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: OrderDetailSerializer(many=True)})
    def get(self, request):
        orders = _scoped_orders(request.user).order_by("-created_at")

        status_filter = request.query_params.get("status")
        if status_filter:
            orders = orders.filter(status=status_filter)

        serializer = OrderDetailSerializer(orders, many=True, context={"request": request})
        return Response({"success": True, "data": serializer.data})


class OrderDetailView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: OrderDetailSerializer})
    def get(self, request, order_id):
        order = _scoped_orders(request.user).filter(id=order_id).first()
        if not order:
            raise NotFoundError("Order not found.")
        return Response({"success": True, "data": OrderDetailSerializer(order, context={"request": request}).data})


class OrderStatusUpdateView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=OrderStatusUpdateSerializer, responses={200: OrderDetailSerializer})
    def patch(self, request, order_id):
        order = _scoped_orders(request.user).filter(id=order_id).first()
        if not order:
            raise NotFoundError("Order not found.")

        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]

        # The seller cuts, packs and may deliver; admins can move any order.
        # Buyers may only cancel their own order.
        delivery_by = serializer.validated_data.get("delivery_by", "")
        company = get_user_primary_company(request.user.id)
        is_ops = _is_operations_staff(request.user)
        if not is_ops and company and company.company_type == CompanyTypeChoices.FACTORY:
            # No free text from the seller: the buyer reads it, and the seller stays private.
            advance_order_as_seller(
                order_id=str(order.id),
                company=company,
                new_status=new_status,
                delivery_by=delivery_by,
                actor=request.user,
            )
            fresh_order = _scoped_orders(request.user).get(id=order.id)
            return Response({"success": True, "data": OrderDetailSerializer(fresh_order, context={"request": request}).data})

        if not is_ops:
            is_own_order = order.buyer.user_id == request.user.id
            if not (is_own_order and new_status == OrderStatusChoices.CANCELLED):
                raise PermissionDeniedError(
                    "You do not have permission to change this order's status."
                )
            # Once money has been sent, cancelling means a refund, which FabriLink handles.
            if order.payment_submissions.filter(status__in=("SUBMITTED", "VERIFIED")).exists():
                raise PermissionDeniedError(
                    "You have already paid for this order. Contact FabriLink to cancel it and get a refund.",
                    code="paid_order_cancel",
                )

        transition_order_status(
            order_id=str(order.id),
            new_status=new_status,
            actor=request.user,
            notes=serializer.validated_data.get("notes", ""),
            location=serializer.validated_data.get("location", ""),
            delivery_by=delivery_by,
        )

        fresh_order = _scoped_orders(request.user).get(id=order.id)
        return Response({"success": True, "data": OrderDetailSerializer(fresh_order, context={"request": request}).data})
