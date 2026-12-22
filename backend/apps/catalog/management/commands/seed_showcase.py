"""
Adds easy-to-remember accounts and low-priced listings for showing FabriLink to people:
three sellers with one fabric in every category, and one buyer.

Safe to run on every deploy: whatever exists already is left alone, so orders, edits and
removed listings stay as they are. Accounts get no password here; set_demo_passwords
gives them DEMO_USER_PASSWORD from the environment.
"""

from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.catalog.models import FabricCategory, FabricRoll, FabricRollImage, FabricType
from apps.companies.models import (
    AddressTypeChoices,
    Company,
    CompanyAddress,
    CompanyTypeChoices,
    VerificationStatusChoices,
)
from apps.users.models import RoleChoices, User

# email, phone, company, district, street
SELLERS = [
    ("seller1@fabrilink.com.bd", "+8801700000011", "Rongdhonu Fabrics", "Gazipur", "Demo Road 1, Tongi"),
    ("seller2@fabrilink.com.bd", "+8801700000012", "Shuta Kabbo Textiles", "Narayanganj", "Demo Road 2, Fatullah"),
    ("seller3@fabrilink.com.bd", "+8801700000013", "Bunon Ghor Mills", "Dhaka", "Demo Road 3, Savar"),
]
BUYER = ("buyer@fabrilink.com.bd", "+8801700000021", "Demo Boutique", "Dhaka", "Demo Road 4, Mirpur")
SHOWCASE_EMAILS = [s[0] for s in SELLERS] + [BUYER[0]]

KNIT = ("knit-fabrics", "Knit Fabrics")
WOVEN = ("woven-fabrics", "Woven Fabrics")
DENIM = ("denim-twill", "Denim & Twill")
SILK = ("luxury-silk", "Luxury & Silk")
ECO = ("eco-conscious-organic", "Sustainable & Eco-Conscious")

# seller, category, fabric type (slug, name), title, composition, gsm, width,
# colour, hex, pattern, price, yards, photo
LISTINGS = [
    (0, KNIT, ("single-jersey", "100% Cotton Single Jersey"), "Cotton Single Jersey — Cherry Red",
     "100% Cotton", 180, 60, "Cherry Red", "#A5122F", "Solid", 85, 200, "1614061650474-e3e715e45001"),
    (1, KNIT, ("micro-modal-rib-knit", "Micro-Modal Spandex 2x2 Rib Knit"), "Soft Rib Knit — Dusty Rose",
     "95% Modal, 5% Elastane", 210, 58, "Dusty Rose", "#B98F8C", "Fine Rib", 110, 150, "1650831341501-d7af25466ca9"),
    (2, KNIT, ("french-terry", "French Terry Knit"), "Open Texture Sweater Knit — Charcoal",
     "80% Cotton, 20% Polyester", 260, 62, "Charcoal Grey", "#4A4A4E", "Pointelle Knit", 130, 120, "1636716018862-6f00a2ab375b"),
    (0, WOVEN, ("slub-chambray", "Mercerized Indigo Slub Chambray"), "Basket Weave Cotton — Sky Blue",
     "100% Cotton", 150, 58, "Sky Blue", "#8FC1E3", "Basket Weave", 95, 180, "1542178623-549d77f5262e"),
    (1, WOVEN, ("pure-linen", "Pure European Flax Linen"), "Linen Blend — Cream",
     "55% Linen, 45% Cotton", 160, 56, "Cream", "#DDD0AC", "Plain Weave", 140, 160, "1686806374120-e7ae3f19801d"),
    (2, WOVEN, ("textured-suiting", "Textured Suiting"), "Textured Suiting — Rust",
     "65% Polyester, 35% Viscose", 240, 58, "Rust", "#8E4519", "Hopsack Weave", 120, 140, "1705493254146-710211d851fa"),
    (0, DENIM, ("stretch-indigo-denim", "Stretch Indigo Denim 11.5oz"), "Stretch Denim — Dark Indigo",
     "98% Cotton, 2% Elastane", 380, 58, "Dark Indigo", "#1F2538", "3/1 Twill", 160, 220, "1770795263937-cf927f63c001"),
    (1, DENIM, ("stretch-indigo-denim", "Stretch Indigo Denim 11.5oz"), "Washed Denim — Classic Blue",
     "100% Cotton", 360, 60, "Classic Blue", "#456FA6", "3/1 Twill", 150, 190, "1645859610425-f0f4177df5f0"),
    (2, DENIM, ("stretch-indigo-denim", "Stretch Indigo Denim 11.5oz"), "Light Denim — Steel Blue",
     "99% Cotton, 1% Elastane", 330, 58, "Steel Blue", "#5C7699", "Right Hand Twill", 140, 170, "1631112230741-446762ee05ac"),
    (0, SILK, ("silk-satin-charmeuse", "Lustrous Silk Satin Charmeuse"), "Silk Blend Satin — Ruby Red",
     "70% Viscose, 30% Silk", 110, 44, "Ruby Red", "#8C1113", "Satin", 220, 100, "1518893063132-36e46dbe2428"),
    (1, SILK, ("damask-jacquard-brocade", "Royal Damask Jacquard Brocade"), "Jacquard Brocade — Champagne Gold",
     "80% Viscose, 20% Metallic Yarn", 230, 46, "Champagne Gold", "#C2A36B", "Floral Jacquard", 240, 90, "1707569590646-2a51751bb9ef"),
    (2, SILK, ("silk-satin-charmeuse", "Lustrous Silk Satin Charmeuse"), "Shimmer Satin — Emerald",
     "75% Viscose, 25% Silk", 115, 44, "Emerald", "#3F9D6B", "Satin", 210, 110, "1527167598984-8802d8028eea"),
    (0, ECO, ("organic-cotton-poplin", "Organic Cotton Poplin"), "Organic Cotton Poplin — Forest Green",
     "100% Organic Cotton", 130, 58, "Forest Green", "#1E7A33", "Plain Weave", 115, 160, "1601370690183-1c7796ecec61"),
    (1, ECO, ("bamboo-loopback-terry", "Organic Bamboo Loopback Terry"), "Bamboo Cotton Fabric — Bottle Green",
     "70% Bamboo Viscose, 30% Organic Cotton", 220, 60, "Bottle Green", "#1C3322", "Solid", 135, 130, "1706192048400-884d17841d62"),
    (2, ECO, ("recycled-cotton-canvas", "Recycled Cotton Canvas"), "Recycled Cotton Canvas — Leaf Green",
     "80% Recycled Cotton, 20% Polyester", 280, 58, "Leaf Green", "#2DB56A", "Canvas", 100, 150, "1551968688-36310764a194"),
]


class Command(BaseCommand):
    help = "Adds the showcase sellers, buyer and low-priced listings, if they are missing."

    @transaction.atomic
    def handle(self, *args, **options):
        sellers = [
            self._company(*s, RoleChoices.FACTORY, CompanyTypeChoices.FACTORY, AddressTypeChoices.FACTORY_PREMISES)
            for s in SELLERS
        ]
        self._company(*BUYER, RoleChoices.BUYER, CompanyTypeChoices.BUYER, AddressTypeChoices.DELIVERY)

        added = 0
        # Seller by seller, so the newest listings mix categories and colours.
        for number, item in enumerate(sorted(LISTINGS, key=lambda x: x[0]), start=1):
            added += self._listing(f"ROL-SHOW-{number:02d}", sellers, item)
        self.stdout.write(f"Showcase ready: {added} new listing(s).")

    def _company(self, email, phone, name, district, street, role, company_type, address_type):
        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(email=email, phone=phone, role=role, is_verified=True)
        company = Company.objects.filter(user=user).first()
        if company is None:
            company = Company.objects.create(
                user=user,
                name=name,
                company_type=company_type,
                verification_status=VerificationStatusChoices.APPROVED,
                contact_email=email,
                contact_phone=phone,
            )
            CompanyAddress.objects.create(
                company=company,
                address_type=address_type,
                division="Dhaka",
                district=district,
                upazila_thana=district,
                street_address=street,
                postal_code="1200",
                is_default=True,
            )
        return company

    def _listing(self, roll_code, sellers, item) -> bool:
        # all_objects: a listing someone removed must not come back.
        if FabricRoll.all_objects.filter(roll_code=roll_code).exists():
            return False
        seller, (cat_slug, cat_name), (type_slug, type_name), title, composition, gsm, width = item[:7]
        colour, hex_code, pattern, price, yards, photo = item[7:]
        category, _ = FabricCategory.objects.get_or_create(slug=cat_slug, defaults={"name": cat_name})
        fabric_type, _ = FabricType.objects.get_or_create(
            slug=type_slug, defaults={"name": type_name, "category": category}
        )
        company = sellers[seller]
        roll = FabricRoll.objects.create(
            roll_code=roll_code,
            factory=company,
            fabric_type=fabric_type,
            title=title,
            composition=composition,
            gsm=gsm,
            width_inches=Decimal(width),
            color_name=colour,
            color_hex=hex_code,
            pattern=pattern,
            total_yards=Decimal(yards),
            available_yards=Decimal(yards),
            min_cut_length_yards=Decimal(5),
            price_per_yard=Decimal(price),
            sample_price=Decimal(50),
            location_address=company.addresses.first(),
        )
        FabricRollImage.objects.create(
            fabric_roll=roll,
            image_url=f"https://images.unsplash.com/photo-{photo}?auto=format&fit=crop&w=1000&q=80",
            is_primary=True,
        )
        return True
