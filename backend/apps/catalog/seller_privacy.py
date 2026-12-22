"""
Buyers buy from FabriLink, not from a named mill: which company listed a fabric is
kept between FabriLink and that company. Only platform staff and the listing company
itself see the seller's name, id and phone.
"""

from apps.companies.selectors import get_user_primary_company

# Shown to buyers in place of the mill's name.
SELLER_LABEL = "FabriLink verified mill"

_CACHE_ATTR = "_fabrilink_viewer_company_id"


def viewer_is_staff(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and (user.is_staff or getattr(user, "role", None) in ("ADMIN", "HUB_STAFF"))
    )


def _viewer_company_id(request):
    """The viewer's company id, looked up once per request."""
    if not hasattr(request, _CACHE_ATTR):
        company = (
            get_user_primary_company(request.user.id)
            if request.user.is_authenticated
            else None
        )
        setattr(request, _CACHE_ATTR, str(company.id) if company else None)
    return getattr(request, _CACHE_ATTR)


def can_see_seller(request, factory_id) -> bool:
    """True for platform staff and for the company that listed the fabric."""
    if request is None:
        return False
    if viewer_is_staff(request.user):
        return True
    own = _viewer_company_id(request)
    return own is not None and own == str(factory_id)
