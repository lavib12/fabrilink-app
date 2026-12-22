"""
Who gets a push, and what it says, when something happens to an order, payment,
sample or company. Wired up with signals in apps.py, plus direct calls for KYC.
"""

from django.db.models.signals import post_save
from django.dispatch import receiver

from apps.orders.models import DeliveryByChoices, OrderTrackingEvent
from apps.orders.models import OrderStatusChoices as S
from apps.samples.models import SampleRequest, SampleStatus

from .services import notify, staff_users

PAYMENT_SUBMITTED_TITLE = "Payment details submitted"
PAYMENT_REJECTED_TITLE = "Payment not confirmed"

# What the buyer reads for each step of their order.
BUYER_STATUS_TEXT = {
    S.REQUESTED: ("Order placed. Send the payment to start cutting.", "অর্ডার হয়েছে। কাটা শুরু করতে টাকা পাঠান।"),
    S.PAID_CREDIT_APPROVED: ("Payment confirmed. The seller will cut your fabric soon.", "পেমেন্ট নিশ্চিত হয়েছে। শিগগিরই আপনার কাপড় কাটা হবে।"),
    S.PICKUP_SCHEDULED: ("Pickup from the mill is booked.", "মিল থেকে কাপড় আনার সময় ঠিক হয়েছে।"),
    S.PICKED_UP: ("Collected from the mill.", "মিল থেকে কাপড় সংগ্রহ করা হয়েছে।"),
    S.AT_HUB: ("Your fabric reached the cutting hub.", "কাপড় কাটার হাবে পৌঁছেছে।"),
    S.CUTTING: ("Your fabric is being cut.", "আপনার কাপড় কাটা হচ্ছে।"),
    S.CUT_DONE: ("Cutting finished.", "কাটা শেষ হয়েছে।"),
    S.PACKED: ("Packed and ready to send.", "প্যাক করা হয়েছে, পাঠানোর জন্য তৈরি।"),
    S.OUT_FOR_DELIVERY: ("On the way to you.", "আপনার কাছে আসছে।"),
    S.DELIVERED: ("Delivered. Check the fabric and let us know if anything is wrong.", "ডেলিভারি হয়েছে। কাপড় দেখে নিন, সমস্যা থাকলে জানান।"),
    S.COMPLETED: ("Order completed. Thank you!", "অর্ডার সম্পন্ন। ধন্যবাদ!"),
    S.CANCELLED: ("Order cancelled.", "অর্ডার বাতিল হয়েছে।"),
    S.DISPUTED: ("We got your problem report and will look into it.", "আপনার সমস্যার কথা পেয়েছি, আমরা দেখছি।"),
    S.REFUNDED: ("Your money has been refunded.", "আপনার টাকা ফেরত দেওয়া হয়েছে।"),
}

# What the mill reads when its fabric is involved.
MILL_STATUS_TEXT = {
    S.PAID_CREDIT_APPROVED: ("New paid order. Cut and pack the fabric.", "নতুন পেইড অর্ডার। কাপড় কেটে প্যাক করুন।"),
    S.PICKUP_SCHEDULED: ("Pickup booked for your fabric.", "আপনার কাপড় আনার সময় ঠিক হয়েছে।"),
    S.CANCELLED: ("An order for your fabric was cancelled. The yards are back in stock.", "আপনার কাপড়ের একটি অর্ডার বাতিল হয়েছে। গজ আবার স্টকে ফিরেছে।"),
    S.COMPLETED: ("Order completed. Your payout is on the way.", "অর্ডার সম্পন্ন। আপনার পেমেন্ট আসছে।"),
}


def _text(pair):
    return {"en": pair[0], "bn": pair[1]}


def _order_title(order):
    return {"en": f"Order {order.order_number}", "bn": f"অর্ডার {order.order_number}"}


def _mill_users(order):
    seen, users = set(), []
    for item in order.items.select_related("fabric_roll__factory__user"):
        user = item.fabric_roll.factory.user
        if user.id not in seen:
            seen.add(user.id)
            users.append(user)
    return users


@receiver(post_save, sender=OrderTrackingEvent, dispatch_uid="push_on_order_event")
def on_order_event(sender, instance: OrderTrackingEvent, created, **kwargs):
    if not created or kwargs.get("raw"):
        return
    event = instance
    order = event.order
    buyer_user = order.buyer.user
    url = f"/order/{order.id}"
    moved = event.from_status != event.to_status

    # Buyer: every step of their own order, except things they did themselves.
    if event.actor_id != buyer_user.id and event.title != PAYMENT_SUBMITTED_TITLE:
        if event.title == PAYMENT_REJECTED_TITLE:
            body = {
                "en": "We couldn't match your payment. Check the details and submit again.",
                "bn": "আপনার পেমেন্ট মেলানো যায়নি। তথ্য দেখে আবার জমা দিন।",
            }
        elif moved and event.to_status in BUYER_STATUS_TEXT:
            body = _text(BUYER_STATUS_TEXT[event.to_status])
        else:
            body = None
        if body:
            notify([buyer_user], title=_order_title(order), body=body, url=url)

    # Admins: a payment to check, or a problem report.
    if event.title == PAYMENT_SUBMITTED_TITLE:
        notify(
            staff_users("ADMIN"),
            title={"en": "Payment to check", "bn": "পেমেন্ট যাচাই করুন"},
            body={
                "en": f"{order.buyer.name} sent money for {order.order_number}.",
                "bn": f"{order.buyer.name} {order.order_number} অর্ডারের টাকা পাঠিয়েছে।",
            },
            url="/admin/payments",
        )
    if moved and event.to_status == S.DISPUTED:
        notify(
            staff_users("ADMIN"),
            title=_order_title(order),
            body={"en": "The buyer reported a problem.", "bn": "ক্রেতা একটি সমস্যা জানিয়েছেন।"},
            url=url,
        )

    if not moved:
        return

    # Mill: new paid order, pickup, cancellation, completion.
    if event.to_status in MILL_STATUS_TEXT:
        notify(_mill_users(order), title=_order_title(order), body=_text(MILL_STATUS_TEXT[event.to_status]), url=url)

    # Admins: a new order with no payment to check first, e.g. cash on delivery.
    if event.from_status == S.DRAFT and event.to_status == S.PAID_CREDIT_APPROVED:
        cod = order.payment_method == "COD"
        notify(
            staff_users("ADMIN"),
            title=(
                {"en": "New cash on delivery order", "bn": "নতুন ক্যাশ অন ডেলিভারি অর্ডার"}
                if cod
                else {"en": "New order", "bn": "নতুন অর্ডার"}
            ),
            body={
                "en": f"{order.buyer.name} placed {order.order_number}. Total: BDT {order.total_amount:,.0f}.",
                "bn": f"{order.buyer.name} {order.order_number} অর্ডার দিয়েছে। মোট: ৳{order.total_amount:,.0f}।",
            },
            url=url,
        )

    # Admins: packed fabric waiting for FabriLink's vehicle.
    if event.to_status == S.PACKED and order.delivery_by == DeliveryByChoices.FABRILINK:
        notify(
            staff_users("ADMIN"),
            title={"en": "Ready to collect", "bn": "কাপড় আনতে হবে"},
            body={
                "en": f"{order.order_number} is packed. Send the vehicle to the seller.",
                "bn": f"{order.order_number} প্যাক হয়েছে। বিক্রেতার কাছে গাড়ি পাঠান।",
            },
            url=url,
        )


SAMPLE_BUYER_TEXT = {
    SampleStatus.ACCEPTED: ("FabriLink accepted your sample request.", "FabriLink আপনার স্যাম্পল অনুরোধ গ্রহণ করেছে।"),
    SampleStatus.SHIPPED: ("Your sample is on the way.", "আপনার স্যাম্পল পাঠানো হয়েছে।"),
    SampleStatus.DECLINED: ("FabriLink can't send this sample.", "FabriLink এই স্যাম্পলটি পাঠাতে পারছে না।"),
}
SAMPLE_ADMIN_TEXT = {
    SampleStatus.CANCELLED: ("A buyer cancelled a sample request.", "একজন ক্রেতা স্যাম্পল অনুরোধ বাতিল করেছেন।"),
    SampleStatus.DELIVERED: ("Your sample was received by the buyer.", "ক্রেতা আপনার স্যাম্পল পেয়েছেন।"),
}


@receiver(post_save, sender=SampleRequest, dispatch_uid="push_on_sample")
def on_sample_saved(sender, instance: SampleRequest, created, update_fields=None, **kwargs):
    if kwargs.get("raw"):
        return
    sample = instance
    title = {"en": "Sample request", "bn": "স্যাম্পল অনুরোধ"}
    if created:
        notify(
            staff_users("ADMIN"),
            title=title,
            body={
                "en": f"{sample.buyer.name} wants a sample of {sample.fabric_roll.title}.",
                "bn": f"{sample.buyer.name} {sample.fabric_roll.title} এর স্যাম্পল চান।",
            },
            url="/samples",
        )
        return
    if update_fields is not None and "status" not in update_fields:
        return
    if sample.status in SAMPLE_BUYER_TEXT:
        notify([sample.buyer.user], title=title, body=_text(SAMPLE_BUYER_TEXT[sample.status]), url="/samples")
    elif sample.status in SAMPLE_ADMIN_TEXT:
        notify(staff_users("ADMIN"), title=title, body=_text(SAMPLE_ADMIN_TEXT[sample.status]), url="/samples")


def company_reviewed(company, action: str) -> None:
    """Tell a company the result of its KYC check."""
    texts = {
        "APPROVE": ("Your company is verified. You can start trading.", "আপনার প্রতিষ্ঠান যাচাই হয়েছে। এখন কেনাবেচা শুরু করতে পারেন।"),
        "REJECT": ("Your KYC was not approved. Open the app to see why.", "আপনার KYC অনুমোদন হয়নি। কারণ জানতে অ্যাপ খুলুন।"),
        "SUSPEND": ("Your account was suspended. Contact FabriLink.", "আপনার অ্যাকাউন্ট স্থগিত করা হয়েছে। FabriLink-এর সাথে যোগাযোগ করুন।"),
    }
    if action in texts:
        notify([company.user], title={"en": "FabriLink account", "bn": "FabriLink অ্যাকাউন্ট"}, body=_text(texts[action]), url="/")
