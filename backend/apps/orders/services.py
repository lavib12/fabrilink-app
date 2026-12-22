from collections.abc import Iterable
from decimal import Decimal

from django.db import transaction

from apps.catalog.models import FabricRoll, RollStatusChoices
from apps.companies.models import Company, CompanyTypeChoices, CreditStatusChoices
from apps.inventory.models import StockLedger, StockTransactionTypeChoices
from common.exceptions import (
    InsufficientStockError,
    InvalidStateTransitionError,
    NotFoundError,
    PermissionDeniedError,
    RollBreakdownError,
    ValidationError,
)
from common.utils import generate_reference_code

from .models import (
    Cart,
    CartItem,
    DeliveryByChoices,
    Order,
    OrderItem,
    OrderStatusChoices,
    OrderTrackingEvent,
)

# What FabriLink charges
COMMISSION_RATE = Decimal("0.04")  # 4% of the sale, the only thing taken from the seller
STANDARD_DELIVERY_FEE = Decimal("120.00")  # ৳120 courier flat fee

PURCHASABLE_ROLL_STATUSES = (RollStatusChoices.ACTIVE, RollStatusChoices.RESERVED_PARTIAL)

# Forward-only fulfilment pipeline. The seller cuts and packs the fabric, then either
# delivers it or hands it to FabriLink's vehicle. Orders never move backwards.
FULFILMENT_PIPELINE = [
    OrderStatusChoices.PAID_CREDIT_APPROVED,
    OrderStatusChoices.PICKUP_SCHEDULED,
    OrderStatusChoices.PICKED_UP,
    OrderStatusChoices.AT_HUB,
    OrderStatusChoices.CUTTING,
    OrderStatusChoices.CUT_DONE,
    OrderStatusChoices.PACKED,
    OrderStatusChoices.OUT_FOR_DELIVERY,
    OrderStatusChoices.DELIVERED,
    OrderStatusChoices.COMPLETED,
]
# Steps from when fabric went through a cutting hub. Orders already there can still move
# on, but nothing new enters them.
RETIRED_STATUSES = {
    OrderStatusChoices.PICKUP_SCHEDULED,
    OrderStatusChoices.PICKED_UP,
    OrderStatusChoices.AT_HUB,
    OrderStatusChoices.CUT_DONE,
}
# Steps each seller finishes for their own lines, also stored on OrderItem.status.
ITEM_STEPS = (OrderStatusChoices.CUTTING, OrderStatusChoices.PACKED)
# Paid by sending money and proving it (TrxID / bank reference). These orders wait in
# REQUESTED ("awaiting payment") until an admin verifies the proof in apps.payments.
MANUAL_PAYMENT_METHODS = {"BKASH", "NAGAD", "BANK_TRANSFER", "SSLCOMMERZ"}

# Stock is only returned to the roll if the fabric hasn't been cut yet.
CANCELLABLE_STATUSES = {
    OrderStatusChoices.REQUESTED,
    OrderStatusChoices.PAID_CREDIT_APPROVED,
    OrderStatusChoices.PICKUP_SCHEDULED,
    OrderStatusChoices.PICKED_UP,
    OrderStatusChoices.AT_HUB,
}
EXCEPTION_TRANSITIONS = {
    OrderStatusChoices.DELIVERED: {OrderStatusChoices.DISPUTED},
    OrderStatusChoices.DISPUTED: {OrderStatusChoices.REFUNDED, OrderStatusChoices.COMPLETED},
    OrderStatusChoices.CANCELLED: {OrderStatusChoices.REFUNDED},
}

# Plain-language step names shown to buyers. The app shows its own translated wording
# per status; staff notes (if any) are kept in the event description.
STATUS_EVENT_TITLES = {
    OrderStatusChoices.PICKUP_SCHEDULED: "Pickup booked",
    OrderStatusChoices.PICKED_UP: "Collected from the mill",
    OrderStatusChoices.AT_HUB: "Arrived at the cutting hub",
    OrderStatusChoices.CUTTING: "Being cut",
    OrderStatusChoices.CUT_DONE: "Cutting finished",
    OrderStatusChoices.PACKED: "Packed",
    OrderStatusChoices.OUT_FOR_DELIVERY: "On the way to you",
    OrderStatusChoices.DELIVERED: "Delivered",
    OrderStatusChoices.COMPLETED: "Completed",
    OrderStatusChoices.CANCELLED: "Order cancelled",
    OrderStatusChoices.DISPUTED: "Problem reported",
    OrderStatusChoices.REFUNDED: "Refunded",
}


def seller_charges(line_total: Decimal) -> dict[str, Decimal]:
    """
    What FabriLink keeps from the seller for one line: a 4% commission and nothing else.
    The rest is the seller's payout. The buyer doesn't pay it.
    """
    cents = Decimal("0.01")
    commission = (line_total * COMMISSION_RATE).quantize(cents)
    return {"commission": commission, "payout": (line_total - commission).quantize(cents)}


def calculate_order_fees(lines: list[tuple[Decimal, Decimal]]) -> dict[str, Decimal]:
    """
    Order totals from (yards, line_total) pairs. The buyer pays the fabric price plus
    delivery. The commission is recorded on the order too, but it comes out of the
    sellers' payouts (see `seller_charges`), not the buyer's bill. The cutting fee and
    VAT are always zero now; the fields stay for orders made when they were charged.
    """
    zero = Decimal("0.00")
    lines = [(y, t) for y, t in lines if y > 0]
    if not lines:
        return {
            "items_subtotal": zero,
            "platform_commission_fee": zero,
            "cutting_fee": zero,
            "delivery_fee": zero,
            "vat_tax_amount": zero,
            "total_amount": zero,
        }
    subtotal = sum((t for _, t in lines), zero)
    commission = sum((seller_charges(t)["commission"] for _, t in lines), zero)
    delivery = STANDARD_DELIVERY_FEE
    total = (subtotal + delivery).quantize(Decimal("0.01"))

    return {
        "items_subtotal": subtotal.quantize(Decimal("0.01")),
        "platform_commission_fee": commission,
        "cutting_fee": zero,
        "delivery_fee": delivery,
        "vat_tax_amount": zero,
        "total_amount": total,
    }


def validate_roll_breakdown(roll: FabricRoll, requested_yards: Decimal) -> None:
    """
    Enforces the core roll-breakdown invariants:
    1. requested_yards >= min_cut_length_yards
    2. requested_yards <= available_yards
    3. leftover must be either 0 OR >= min_cut_length_yards
    """
    min_cut = roll.min_cut_length_yards
    avail = roll.available_yards

    if requested_yards <= 0:
        raise RollBreakdownError("Requested yards must be greater than zero.")

    if requested_yards < min_cut:
        raise RollBreakdownError(
            f"The minimum cut length for this roll is {min_cut} yards. Requested: {requested_yards} yards."
        )

    if requested_yards > avail:
        raise InsufficientStockError(
            f"Requested {requested_yards} yards exceeds current available roll stock ({avail} yards)."
        )

    leftover = avail - requested_yards
    if leftover > Decimal("0.00") and leftover < min_cut:
        raise RollBreakdownError(
            f"Invalid breakdown: Cutting {requested_yards} yards leaves an unsellable remnant of {leftover} yards. "
            f"Remaining piece must be 0 yards (take whole roll) or at least {min_cut} yards."
        )


def _assert_roll_purchasable(roll: FabricRoll, buyer: Company) -> None:
    if roll.status not in PURCHASABLE_ROLL_STATUSES:
        raise RollBreakdownError("This fabric roll is not currently available for purchase.")
    if roll.target_buyer_id and roll.target_buyer_id != buyer.id:
        # Don't reveal that another buyer's private profile exists.
        raise NotFoundError("Fabric roll not found.")
    if roll.factory_id == buyer.id:
        raise ValidationError("You cannot purchase your own fabric listing.")


@transaction.atomic
def add_item_to_cart(
    *,
    buyer: Company,
    roll_id: str,
    requested_yards: Decimal,
) -> CartItem:
    """Validates breakdown constraints and adds/updates an item in the buyer's cart."""
    if buyer.company_type != CompanyTypeChoices.BUYER:
        raise PermissionDeniedError("Only buyer accounts can purchase fabric.")

    roll = FabricRoll.objects.select_for_update().filter(id=roll_id, is_deleted=False).first()
    if not roll:
        raise NotFoundError("Fabric roll not found.")

    _assert_roll_purchasable(roll, buyer)
    validate_roll_breakdown(roll, requested_yards)

    cart, _ = Cart.objects.get_or_create(buyer=buyer)

    cart_item, created = CartItem.objects.get_or_create(
        cart=cart,
        fabric_roll=roll,
        defaults={"requested_yards": requested_yards, "unit_price": roll.price_per_yard},
    )
    if not created:
        cart_item.requested_yards = requested_yards
        cart_item.unit_price = roll.price_per_yard
        cart_item.save(update_fields=["requested_yards", "unit_price", "updated_at"])

    return cart_item


def _generate_order_number() -> str:
    number = generate_reference_code(prefix="ORD", length=8)
    while Order.objects.filter(order_number=number).exists():
        number = generate_reference_code(prefix="ORD", length=8)
    return number


CREDIT_SETTLED_STATUSES = (
    OrderStatusChoices.COMPLETED,
    OrderStatusChoices.CANCELLED,
    OrderStatusChoices.REFUNDED,
)


def outstanding_credit(buyer: Company) -> Decimal:
    """Total of the buyer's B2B-credit orders that haven't been settled yet."""
    return sum(
        (
            o.total_amount
            for o in Order.objects.filter(buyer=buyer, payment_method="B2B_CREDIT").exclude(
                status__in=CREDIT_SETTLED_STATUSES
            )
        ),
        Decimal("0.00"),
    )


def credit_summary(buyer: Company) -> dict:
    limit = buyer.credit_limit or Decimal("0.00")
    outstanding = outstanding_credit(buyer)
    usable = buyer.credit_status in (CreditStatusChoices.ELIGIBLE, CreditStatusChoices.ACTIVE)
    return {
        "credit_limit": limit,
        "outstanding": outstanding,
        "available": max(limit - outstanding, Decimal("0.00")) if usable else Decimal("0.00"),
        "credit_terms_days": buyer.credit_terms_days,
        "credit_status": buyer.credit_status,
        "can_use_credit": usable and limit > outstanding,
    }


def _assert_credit_available(buyer: Company, amount: Decimal) -> None:
    if buyer.credit_status not in (CreditStatusChoices.ELIGIBLE, CreditStatusChoices.ACTIVE):
        raise ValidationError(
            "Your company is not approved for B2B credit. Choose another payment method.",
            code="credit_not_available",
        )
    outstanding = outstanding_credit(buyer)
    if outstanding + amount > buyer.credit_limit:
        raise ValidationError(
            f"This order exceeds your available B2B credit (limit ৳{buyer.credit_limit}, "
            f"outstanding ৳{outstanding}).",
            code="credit_limit_exceeded",
        )


@transaction.atomic
def checkout_cart(
    *,
    buyer: Company,
    payment_method: str = "BKASH",
    delivery_notes: str = "",
    item_ids: Iterable[str] | None = None,
    address_id: str | None = None,
    actor=None,
) -> Order:
    """
    Converts Cart (or a subset of its items) into an Order:
    1. Locks all affected rolls with select_for_update() in a stable order (avoids deadlocks).
    2. Re-validates availability and breakdown rules at current prices.
    3. Deducts available yards atomically and writes append-only StockLedger rows.
    4. Creates Order, OrderItems, and initial OrderTrackingEvent.
    5. Removes the checked-out items from the cart.
    """
    recipient = {}
    if address_id:
        address = buyer.addresses.filter(id=address_id).first()
        if address is None:
            raise NotFoundError("That delivery address was not found. Choose another one.")
        delivery_notes = address.one_line
        recipient = {
            "recipient_name": address.contact_name,
            "recipient_phone": address.contact_phone,
        }

    cart = Cart.objects.filter(buyer=buyer).first()
    if not cart:
        raise RollBreakdownError("Cart is empty. Add a fabric roll breakdown first.")

    cart_items = cart.items.all()
    if item_ids is not None:
        item_ids = [str(i) for i in item_ids]
        cart_items = cart_items.filter(id__in=item_ids)
        if cart_items.count() != len(set(item_ids)):
            raise NotFoundError("One or more selected cart items were not found.")

    cart_items = list(cart_items.order_by("fabric_roll_id"))
    if not cart_items:
        raise RollBreakdownError("Cart is empty. Add a fabric roll breakdown first.")

    roll_ids = [item.fabric_roll_id for item in cart_items]
    rolls = {
        roll.id: roll
        for roll in FabricRoll.objects.select_for_update()
        .filter(id__in=roll_ids, is_deleted=False)
        .order_by("id")
    }

    total_yards = Decimal("0.00")
    lines = []
    for item in cart_items:
        roll = rolls.get(item.fabric_roll_id)
        if roll is None:
            raise NotFoundError("A fabric roll in your cart is no longer available.")
        _assert_roll_purchasable(roll, buyer)
        validate_roll_breakdown(roll, item.requested_yards)

        line_total = (item.requested_yards * roll.price_per_yard).quantize(Decimal("0.01"))
        total_yards += item.requested_yards
        lines.append((roll, item.requested_yards, roll.price_per_yard, line_total))

    fees = calculate_order_fees([(yards, line_total) for _, yards, _, line_total in lines])

    if payment_method == "B2B_CREDIT":
        _assert_credit_available(buyer, fees["total_amount"])

    awaiting_payment = payment_method in MANUAL_PAYMENT_METHODS
    order = Order.objects.create(
        order_number=_generate_order_number(),
        buyer=buyer,
        status=(
            OrderStatusChoices.REQUESTED
            if awaiting_payment
            else OrderStatusChoices.PAID_CREDIT_APPROVED
        ),
        payment_method=payment_method,
        delivery_notes=delivery_notes,
        **recipient,
        **fees,
    )

    for roll, yards, unit_price, line_total in lines:
        roll.available_yards -= yards
        roll.status = (
            RollStatusChoices.SOLD_OUT
            if roll.available_yards == Decimal("0.00")
            else RollStatusChoices.RESERVED_PARTIAL
        )
        roll.save(update_fields=["available_yards", "status", "updated_at"])

        StockLedger.objects.create(
            fabric_roll=roll,
            transaction_type=StockTransactionTypeChoices.ORDER_CUT,
            yards_change=-yards,
            balance_after=roll.available_yards,
            reference_id=order.order_number,
            actor=actor,
            notes=f"Order checkout hold by {buyer.name}",
        )

        OrderItem.objects.create(
            order=order,
            fabric_roll=roll,
            requested_yards=yards,
            unit_price=unit_price,
            subtotal=line_total,
            min_cut_length_snapshot=roll.min_cut_length_yards,
            remaining_yards_snapshot=roll.available_yards,
            factory_payout_amount=seller_charges(line_total)["payout"],
            status="PENDING",
        )

    OrderTrackingEvent.objects.create(
        order=order,
        from_status=OrderStatusChoices.DRAFT,
        to_status=order.status,
        title="Order placed, awaiting payment" if awaiting_payment else "Order Placed & Payment Authorized",
        description=(
            f"{total_yards} yards held for you. Send the payment and submit the transaction ID in the app "
            "to start cutting. On an older app version, send the transaction ID to FabriLink support."
            if awaiting_payment
            else f"Breakdown hold confirmed for {total_yards} yards. The seller will cut and pack them."
        ),
        location="FabriLink Central Clearing",
        actor=actor,
    )

    CartItem.objects.filter(id__in=[item.id for item in cart_items]).delete()

    return order


def is_valid_transition(from_status: str, to_status: str) -> bool:
    if from_status == to_status or to_status in RETIRED_STATUSES:
        return False
    if to_status == OrderStatusChoices.CANCELLED:
        return from_status in CANCELLABLE_STATUSES
    if to_status in EXCEPTION_TRANSITIONS.get(from_status, set()):
        return True
    if from_status in FULFILMENT_PIPELINE and to_status in FULFILMENT_PIPELINE:
        return FULFILMENT_PIPELINE.index(to_status) > FULFILMENT_PIPELINE.index(from_status)
    return False


def _restock_cancelled_order(order: Order, actor=None) -> None:
    items = list(order.items.all())
    rolls = {
        roll.id: roll
        for roll in FabricRoll.all_objects.select_for_update()
        .filter(id__in=[i.fabric_roll_id for i in items])
        .order_by("id")
    }
    for item in items:
        roll = rolls[item.fabric_roll_id]
        roll.available_yards += item.requested_yards
        if roll.status in (RollStatusChoices.SOLD_OUT, RollStatusChoices.RESERVED_PARTIAL):
            roll.status = (
                RollStatusChoices.ACTIVE
                if roll.available_yards >= roll.total_yards
                else RollStatusChoices.RESERVED_PARTIAL
            )
        roll.save(update_fields=["available_yards", "status", "updated_at"])
        StockLedger.objects.create(
            fabric_roll=roll,
            transaction_type=StockTransactionTypeChoices.RETURN_RESTOCK,
            yards_change=item.requested_yards,
            balance_after=roll.available_yards,
            reference_id=order.order_number,
            actor=actor,
            notes=f"Restocked after cancellation of {order.order_number}",
        )
        item.status = "CANCELLED"
        item.save(update_fields=["status", "updated_at"])


@transaction.atomic
def transition_order_status(
    *,
    order_id: str,
    new_status: str,
    actor=None,
    notes: str = "",
    location: str = "",
    delivery_by: str = "",
    sync_items: bool = True,
) -> Order:
    """
    Moves an order through its lifecycle, recording an auditable tracking event.
    `sync_items` marks every line as cut/packed too; sellers mark only their own lines
    (see `advance_order_as_seller`).
    """
    order = Order.objects.select_for_update().filter(id=order_id).first()
    if not order:
        raise NotFoundError("Order not found.")

    if new_status not in OrderStatusChoices.values:
        raise ValidationError(f"Unknown order status: {new_status}")

    from_status = order.status
    if not is_valid_transition(from_status, new_status):
        raise InvalidStateTransitionError(
            f"Cannot move order {order.order_number} from {from_status} to {new_status}."
        )

    if new_status == OrderStatusChoices.CANCELLED:
        _restock_cancelled_order(order, actor=actor)
        order.cancellation_reason = notes

    if new_status in ITEM_STEPS and sync_items:
        order.items.update(status=new_status)
    if new_status in (OrderStatusChoices.PACKED, OrderStatusChoices.OUT_FOR_DELIVERY):
        order.delivery_by = delivery_by or order.delivery_by or DeliveryByChoices.FABRILINK

    order.status = new_status
    order.save(update_fields=["status", "cancellation_reason", "delivery_by", "updated_at"])

    OrderTrackingEvent.objects.create(
        order=order,
        from_status=from_status,
        to_status=new_status,
        title=STATUS_EVENT_TITLES.get(new_status, "Order updated"),
        # Only a real note from staff or the buyer; the app explains each step itself.
        description=notes,
        location=location,
        actor=actor,
    )
    return order


def can_seller_deliver(order: Order) -> bool:
    """
    A seller may deliver an order themselves only when all of it is theirs and it is
    already paid. Cash on delivery goes with FabriLink's vehicle, which collects the money.
    """
    sellers = {item.fabric_roll.factory_id for item in order.items.select_related("fabric_roll")}
    return len(sellers) == 1 and order.payment_method != "COD"


def seller_next_status(order: Order, company: Company) -> str | None:
    """The one step this seller can take now, or None if it isn't their turn."""
    mine = {
        item.status
        for item in order.items.select_related("fabric_roll")
        if item.fabric_roll.factory_id == company.id
    }
    if not mine:
        return None
    if order.status in (
        OrderStatusChoices.PAID_CREDIT_APPROVED,
        OrderStatusChoices.PICKUP_SCHEDULED,
        OrderStatusChoices.CUTTING,
        OrderStatusChoices.CUT_DONE,
    ):
        if "PENDING" in mine and order.status != OrderStatusChoices.CUT_DONE:
            return OrderStatusChoices.CUTTING
        return None if mine == {OrderStatusChoices.PACKED} else OrderStatusChoices.PACKED
    if order.delivery_by == DeliveryByChoices.SELLER:
        return {
            OrderStatusChoices.PACKED: OrderStatusChoices.OUT_FOR_DELIVERY,
            OrderStatusChoices.OUT_FOR_DELIVERY: OrderStatusChoices.DELIVERED,
        }.get(order.status)
    return None


@transaction.atomic
def advance_order_as_seller(
    *, order_id: str, company: Company, new_status: str, delivery_by: str = "", actor=None
) -> Order:
    """
    The seller's own step: cut, pack, and (if they deliver it) send and hand over.
    An order can hold fabric from several sellers, so it is packed only when they all are.
    """
    order = Order.objects.select_for_update().filter(id=order_id).first()
    if not order:
        raise NotFoundError("Order not found.")
    if new_status != seller_next_status(order, company):
        raise InvalidStateTransitionError(
            f"Order {order.order_number} can't be moved to {new_status} by the seller now."
        )

    if new_status in ITEM_STEPS:
        if new_status == OrderStatusChoices.PACKED:
            delivery_by = delivery_by or DeliveryByChoices.FABRILINK
            if delivery_by == DeliveryByChoices.SELLER and not can_seller_deliver(order):
                raise ValidationError(
                    "FabriLink's vehicle delivers this order. Choose FabriLink delivery.",
                    code="seller_delivery_not_allowed",
                )
        order.items.filter(fabric_roll__factory=company).update(status=new_status)
        waiting_for_others = (
            new_status == OrderStatusChoices.PACKED
            and order.items.exclude(status=OrderStatusChoices.PACKED).exists()
        )
        if waiting_for_others or order.status == new_status:
            return order

    return transition_order_status(
        order_id=order_id,
        new_status=new_status,
        actor=actor,
        delivery_by=delivery_by,
        sync_items=False,
    )
