"""
The organization, its org units (OUs), its people and what they may do.

An installation holds exactly one organization, created by the setup page. A
person can do something on a portfolio item because one of their OUs, or an OU
below it, has access to that item or to an item above it. ``access.py`` is the
one place that works this out.
"""

import uuid

from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models.functions import Lower

from apps.core.models import TimestampedModel, new_ref_id


class UserManager(BaseUserManager):
    """Accounts are found and created by email, ignoring case."""

    use_in_migrations = True

    def get_by_natural_key(self, email):
        return self.get(email__iexact=email)

    def create_user(self, email, password=None, **fields):
        if not email:
            raise ValueError("An account needs an email address.")
        user = self.model(email=email, **fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **fields):
        fields.setdefault("is_staff", True)
        fields.setdefault("is_superuser", True)
        return self.create_user(email, password, **fields)


def languages():
    return settings.LANGUAGES


class User(AbstractBaseUser, PermissionsMixin, TimestampedModel):
    """A sign-in account.

    Someone who leaves is deactivated, not deleted, so approvals and history
    keep their name.
    """

    email = models.EmailField(max_length=254, unique=True)
    name = models.CharField(max_length=255, blank=True, default="")
    # A function, so that adding a language needs no migration.
    language = models.CharField(max_length=10, choices=languages, default="en")
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(
        default=False, help_text="Can sign in to the Django admin site"
    )
    ref_id = models.CharField(max_length=255, unique=True, default=new_ref_id)

    objects = UserManager()

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS = []

    class Meta:
        ordering = ["email"]
        constraints = [
            models.UniqueConstraint(Lower("email"), name="unique_user_email_any_case")
        ]

    def __str__(self):
        return self.email

    def save(self, *args, **kwargs):
        # Stored in lower case, so every lookup finds it however it was typed.
        # The database constraint covers writes that do not come through here.
        self.email = (self.email or "").strip().lower()
        super().save(*args, **kwargs)

    def get_full_name(self) -> str:
        return self.name

    def get_short_name(self) -> str:
        return self.name or self.email


class Organization(TimestampedModel):
    """The company this installation belongs to, and its settings."""

    class ThreatModelSignoff(models.TextChoices):
        TEAM_ATTESTS = "team-attests", "Team attests"
        SECURITY_APPROVES = "security-approves", "Security approves"

    class SecondApprover(models.TextChoices):
        OFF = "off", "Off"
        ADMIN_OVERRIDE = "admin-override", "On, Admin may override"
        STRICT = "strict", "Strict"

    class SetupStep(models.TextChoices):
        """The steps of the setup list, in order. An Admin ticks them by hand."""

        LIBRARY_PACK = "library-pack", "Import a library pack"
        PORTFOLIO_TYPES = "portfolio-types", "Define your portfolio types"
        FIRST_ITEM = "first-item", "Add a product or system"
        FIRST_DIAGRAM = "first-diagram", "Draw its first threat model"
        THREAT_AND_CONTROL = "threat-and-control", "Add a threat and a control"
        ORG_UNIT_TYPES = "org-unit-types", "Define your OU types"
        ORG_UNITS = "org-units", "Build your OU tree"
        PORTFOLIO = "portfolio", "Add the rest of your portfolio"
        SETTINGS = "settings", "Choose sign-off and approval settings"
        EMAIL = "email", "Set up email"
        PEOPLE = "people", "Invite your team"

    name = models.CharField(max_length=255)
    threat_model_signoff = models.CharField(
        max_length=20,
        choices=ThreatModelSignoff.choices,
        default=ThreatModelSignoff.TEAM_ATTESTS,
    )
    second_approver = models.CharField(
        max_length=20,
        choices=SecondApprover.choices,
        default=SecondApprover.ADMIN_OVERRIDE,
    )
    risk_assessments_enabled = models.BooleanField(default=True)
    reviewed_setup_steps = ArrayField(
        models.CharField(max_length=20, choices=SetupStep.choices),
        default=list,
        blank=True,
    )
    setup_checklist_hidden_at = models.DateTimeField(null=True, blank=True)
    portfolio_serial_number = models.UUIDField(
        default=uuid.uuid4, unique=True, editable=False
    )

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name

    def save(self, *args, **kwargs):
        is_new = self._state.adding
        super().save(*args, **kwargs)
        if is_new:
            OrganizationState.objects.get_or_create(organization=self)


class OrganizationState(models.Model):
    """The counters of one organization.

    Kept off ``Organization``, because saving an old copy of that row could
    move a counter back and give a number out twice.
    """

    organization = models.OneToOneField(
        Organization, on_delete=models.CASCADE, related_name="state"
    )
    next_control_number = models.PositiveIntegerField(default=1)
    next_requirement_number = models.PositiveIntegerField(default=1)
    document_version = models.PositiveIntegerField(default=0)
    document_digest = models.CharField(max_length=64, blank=True, default="")

    def __str__(self):
        return f"Counters of {self.organization}"


class EmailSettings(TimestampedModel):
    """The mail server for invitations and password resets. Optional."""

    class Security(models.TextChoices):
        STARTTLS = "starttls", "STARTTLS"
        TLS = "tls", "TLS"
        NONE = "none", "None"

    organization = models.OneToOneField(
        Organization, on_delete=models.CASCADE, related_name="email_settings"
    )
    host = models.CharField(max_length=255)
    port = models.PositiveIntegerField(default=587)
    security = models.CharField(
        max_length=10, choices=Security.choices, default=Security.STARTTLS
    )
    username = models.CharField(max_length=255, blank=True, default="")
    encrypted_password = models.TextField(blank=True, default="")
    from_address = models.EmailField(max_length=254)

    class Meta:
        verbose_name_plural = "Email settings"

    def __str__(self):
        return f"{self.host}:{self.port}"


class NodeType(TimestampedModel):
    """A level the Admin names in one of the two trees, such as "Squad"."""

    name = models.CharField(max_length=100)
    position = models.PositiveIntegerField(help_text="Order from the top of the tree")
    can_nest = models.BooleanField(
        default=False, help_text="Can contain the same type, such as an Area in an Area"
    )

    class Meta:
        abstract = True
        ordering = ["position"]

    def __str__(self):
        return self.name


class OrgUnitType(NodeType):
    """A level of the OU tree. Precogly has none built in."""

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="org_unit_types"
    )

    class Meta(NodeType.Meta):
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "name"], name="unique_org_unit_type_name"
            ),
            # Checked at the end of the transaction, so types can swap places.
            models.UniqueConstraint(
                fields=["organization", "position"],
                name="unique_org_unit_type_position",
                deferrable=models.Deferrable.DEFERRED,
            ),
        ]


class OrgUnit(TimestampedModel):
    """An organizational unit: who people are and where they sit.

    The root is the organization itself. ``trees.py`` holds the rules for
    creating and moving one.
    """

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="org_units"
    )
    parent = models.ForeignKey(
        "self",
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="children",
    )
    type = models.ForeignKey(
        OrgUnitType,
        on_delete=models.RESTRICT,
        null=True,
        blank=True,
        related_name="org_units",
    )
    name = models.CharField(max_length=255)
    code = models.CharField(max_length=50, blank=True, default="")
    ref_id = models.CharField(max_length=255, unique=True, default=new_ref_id)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["organization"],
                condition=models.Q(parent__isnull=True),
                name="one_root_org_unit",
            ),
            models.UniqueConstraint(
                fields=["parent", "name"], name="unique_org_unit_name_among_siblings"
            ),
            models.UniqueConstraint(
                fields=["organization", "code"],
                condition=~models.Q(code=""),
                name="unique_org_unit_code",
            ),
        ]

    def __str__(self):
        return self.name


class OrganizationMember(TimestampedModel):
    """A person of the organization.

    Being a member shows nothing: they also need a ``Membership`` in an OU.
    """

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="members"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="organization_memberships",
    )
    is_admin = models.BooleanField(default=False)
    # The remembered scope of Portfolio, Risk Register and the root item's
    # Verifications tab. Empty means everything the person can reach.
    scope_org_unit = models.ForeignKey(
        OrgUnit, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    scope_includes_children = models.BooleanField(default=True)

    class Meta:
        ordering = ["organization", "user"]
        constraints = [
            models.UniqueConstraint(
                fields=["organization", "user"], name="unique_organization_member"
            )
        ]

    def __str__(self):
        return f"{self.user} @ {self.organization}"


class AccessLevel(models.IntegerChoices):
    """Numbers, so the highest of several memberships is simply the maximum."""

    INVISIBLE = 0, "Invisible"
    READ = 1, "Read"
    WRITE = 2, "Write"
    APPROVE = 3, "Approve"


class AccessLevels(models.Model):
    """One level per area."""

    threat_models_level = models.PositiveSmallIntegerField(choices=AccessLevel.choices)
    risk_assessments_level = models.PositiveSmallIntegerField(
        choices=AccessLevel.choices
    )
    verifications_level = models.PositiveSmallIntegerField(choices=AccessLevel.choices)

    class Meta:
        abstract = True
        constraints = [
            models.CheckConstraint(
                condition=models.Q(
                    threat_models_level__lte=3,
                    risk_assessments_level__lte=3,
                    verifications_level__lte=3,
                ),
                name="%(class)s_known_levels",
            )
        ]


class Membership(AccessLevels, TimestampedModel):
    """A person in an OU, with a level per area. Applies to the OUs below too."""

    class Source(models.TextChoices):
        INSTALL = "install", "Install"
        MANUAL = "manual", "Added by an Admin"
        INVITATION = "invitation", "Invitation"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="memberships"
    )
    org_unit = models.ForeignKey(
        OrgUnit, on_delete=models.CASCADE, related_name="memberships"
    )
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    source = models.CharField(
        max_length=20, choices=Source.choices, default=Source.MANUAL
    )
    # Looks after the people here and in the OUs below. See ``managing.py``.
    is_org_unit_admin = models.BooleanField(default=False)

    class Meta:
        ordering = ["user", "org_unit"]
        constraints = [
            *AccessLevels.Meta.constraints,
            models.UniqueConstraint(
                fields=["user", "org_unit"], name="unique_membership"
            ),
        ]

    def __str__(self):
        return f"{self.user} @ {self.org_unit}"


class OrgUnitInvitation(AccessLevels, TimestampedModel):
    """For someone with no account yet, to an OU or to one item. Deleting the row
    cancels it.

    The link is signed from the row's id and never stored, so an Admin can copy
    it at any time.
    """

    org_unit = models.ForeignKey(
        OrgUnit,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="invitations",
    )
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="invitations",
    )
    is_org_unit_admin = models.BooleanField(default=False)
    email = models.EmailField(max_length=254)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="+"
    )
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["email", "org_unit"]
        constraints = [
            *AccessLevels.Meta.constraints,
            models.UniqueConstraint(
                Lower("email"),
                "org_unit",
                condition=models.Q(accepted_at__isnull=True),
                name="unique_open_invitation",
            ),
            models.UniqueConstraint(
                Lower("email"),
                "portfolio_item",
                condition=models.Q(accepted_at__isnull=True),
                name="unique_open_item_invitation",
            ),
            models.CheckConstraint(
                condition=models.Q(org_unit__isnull=False, portfolio_item__isnull=True)
                | models.Q(
                    org_unit__isnull=True,
                    portfolio_item__isnull=False,
                    is_org_unit_admin=False,
                ),
                name="invitation_to_one_place",
            ),
        ]

    def __str__(self):
        return f"{self.email} to {self.place}"

    @property
    def place(self):
        """The OU or the item it is for."""
        return self.org_unit or self.portfolio_item


class AccessChange(models.Model):
    """Who changed access or an organization setting, and when. Only added to.

    It also keeps who created, renamed or deleted a portfolio item, who set or
    removed its packs, requirement sets and taxonomies, and who
    deleted an OU, a threat model, a control or a risk. Those rows hold the name
    in ``before`` or ``after``, because they outlive what they are about.
    """

    class Kind(models.TextChoices):
        MEMBERSHIP = "membership", "Membership"
        ORG_UNIT_ACCESS = "org-unit-access", "OU access"
        PERSON_ACCESS = "person-access", "Shared item"
        ADMIN = "admin", "Admin setting"
        ORGANIZATION_SETTING = "organization-setting", "Organization setting"
        PASSWORD_RESET_LINK = "password-reset-link", "Password reset link"
        PORTFOLIO_ITEM = "portfolio-item", "Portfolio item"
        ITEM_LIBRARIES = "item-libraries", "Packs of an item"
        ORG_UNIT = "org-unit", "OU"
        THREAT_MODEL = "threat-model", "Threat model"
        CONTROL = "control", "Control"
        RISK = "risk", "Risk"

    organization = models.ForeignKey(
        Organization, on_delete=models.CASCADE, related_name="access_changes"
    )
    changed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    kind = models.CharField(max_length=30, choices=Kind.choices)
    person = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    org_unit = models.ForeignKey(
        OrgUnit, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    before = models.JSONField(null=True, blank=True)
    after = models.JSONField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"{self.get_kind_display()} at {self.created_at}"
