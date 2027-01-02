"""The organization, its OUs, its people and who can reach what."""

from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMessage
from django.db import transaction
from django.db.models import Count, Prefetch
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import (
    APIException,
    NotFound,
    PermissionDenied,
    ValidationError,
)
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ai.crypto import encrypt
from apps.core.actors import actor_of
from apps.core.address import address_open_in
from apps.core.forms import can_reset_by_email, password_reset_link
from apps.core.permissions import IsAdmin, IsAdminOrReadOnly
from apps.core.sign_ins import end_access
from apps.references.services import add_references
from config import version

from .access import (
    is_admin,
    levels_by_item,
    record_access_change,
    risk_assessments_are_on,
)
from .invitations import (
    ALREADY_USED,
    NOT_USABLE,
    accept,
    active_account,
    add_membership,
    invitation_behind,
    invite,
    levels_of,
    membership_values,
    open_invitation,
    send_invitation,
)
from .mail import email_is_set_up, smtp_connection, try_to_send
from .managing import Manager, ManagesAccess
from .models import (
    AccessChange,
    AccessLevel,
    EmailSettings,
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    OrgUnitInvitation,
    OrgUnitType,
    User,
)
from .presets import Area, preset_of
from .serializers import (
    AccessChangeSerializer,
    AccountSerializer,
    AddMemberSerializer,
    EmailSettingsSerializer,
    InvitationSerializer,
    MembershipSerializer,
    NodeTypeSerializer,
    OrganizationSerializer,
    OrgUnitSerializer,
)
from .setup import rename_organization
from .tree_csv import STANDARD_OU_TYPES, TreeCsvMixin
from .trees import (
    check_place,
    check_type_changes,
    ids_below,
    lock_trees,
    unit_ids_of,
)

SETTING_FIELDS = (
    "name",
    "threat_model_signoff",
    "second_approver",
    "risk_assessments_enabled",
)


def access_of(user) -> dict:
    """The person's Admin setting, memberships and highest level per area.

    The app's menus and MCP's ``whoami`` both read this.
    """
    levels = levels_by_item(user)
    risks_on = risk_assessments_are_on()
    memberships = []
    for membership in user.memberships.select_related("org_unit"):
        row_levels = levels_of(membership)
        if not risks_on:
            row_levels[f"{Area.RISK_ASSESSMENTS.value}_level"] = AccessLevel.INVISIBLE
        memberships.append(
            {
                "org_unit": membership.org_unit_id,
                "org_unit_name": membership.org_unit.name,
                "preset": preset_of(membership),
                "is_org_unit_admin": membership.is_org_unit_admin,
                **{
                    name: AccessLevel(level).name.lower()
                    for name, level in row_levels.items()
                },
            }
        )
    manager = Manager(user)
    return {
        "is_admin": manager.is_admin,
        "manages_people": manager.manages_people,
        # Admins and OU admins alike: a pack does nothing until it is set on an item.
        "can_import_packs": manager.manages_people,
        "reachable_item_count": len(levels),
        "highest_levels": {
            area.value: AccessLevel(
                max((item.on(area) for item in levels.values()), default=0)
            ).name.lower()
            for area in Area
        },
        "memberships": memberships,
    }


class MyAccessView(APIView):
    """What the caller may do, for the menus. ``/api/my-access/``."""

    permission_classes = [IsAuthenticated]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(
            {
                **access_of(request.user),
                "version": version.release(),
                "commit": version.commit(),
            }
        )


class SignInOptionsView(APIView):
    """What the sign-in page needs to know. Open to everyone."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(
            {
                "email_is_set_up": email_is_set_up(),
                "can_reset_by_email": can_reset_by_email(),
            }
        )


class OrganizationViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """The organization's settings.

    The setup page creates the one organization, and nothing deletes it.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Organization.objects.none()
    serializer_class = OrganizationSerializer
    permission_classes = [IsAuthenticated, IsAdminOrReadOnly]
    pagination_class = None

    def get_queryset(self):
        """Hidden from accounts nobody has added yet."""
        return Organization.objects.filter(members__user=self.request.user)

    @transaction.atomic
    def perform_update(self, serializer):
        before = {name: getattr(serializer.instance, name) for name in SETTING_FIELDS}
        organization = serializer.save()
        after = {name: getattr(organization, name) for name in SETTING_FIELDS}
        changed = [name for name in SETTING_FIELDS if before[name] != after[name]]
        if not changed:
            return
        if "name" in changed:
            rename_organization(organization, organization.name)
        record_access_change(
            AccessChange.Kind.ORGANIZATION_SETTING,
            changed_by=self.request.user,
            before={name: before[name] for name in changed},
            after={name: after[name] for name in changed},
        )


class NodeTypesView(APIView):
    """The ordered list of types of one tree.

    PUT replaces the whole list, as "Edit types" saves it: order gives the
    position, a row without an id is new, and a missing one is deleted.
    """

    permission_classes = [IsAuthenticated, IsAdminOrReadOnly]
    type_model = OrgUnitType
    node_model = OrgUnit

    def _rows(self):
        return NodeTypeSerializer(
            self.type_model.objects.order_by("position"), many=True
        ).data

    @extend_schema(responses=NodeTypeSerializer(many=True))
    def get(self, request):
        return Response(self._rows())

    @extend_schema(
        request=NodeTypeSerializer(many=True), responses=NodeTypeSerializer(many=True)
    )
    @transaction.atomic
    def put(self, request):
        organization = lock_trees()
        serializer = NodeTypeSerializer(data=request.data, many=True)
        serializer.is_valid(raise_exception=True)
        rows = serializer.validated_data
        names = [row["name"].strip().casefold() for row in rows]
        if len(set(names)) != len(names):
            raise ValidationError({"detail": "Two types have the same name."})
        existing = {
            row.pk: row
            for row in self.type_model.objects.filter(organization=organization)
        }
        kept_ids = {row["id"] for row in rows if row.get("id")}
        if kept_ids - set(existing):
            raise ValidationError({"detail": "One of these types no longer exists."})
        removed = [row for pk, row in existing.items() if pk not in kept_ids]
        for node_type in removed:
            if self.node_model.objects.filter(type=node_type).exists():
                raise ValidationError(
                    {
                        "detail": f"{node_type.name} is still used, so it can't be removed."
                    }
                )
            node_type.delete()
        # Out of the way first, so two names can be swapped.
        for pk in kept_ids:
            self.type_model.objects.filter(pk=pk).update(name=f"\x01{pk}")
        for position, row in enumerate(rows, start=1):
            values = {
                "name": row["name"].strip(),
                "can_nest": row["can_nest"],
                "position": position,
            }
            if row.get("id"):
                self.type_model.objects.filter(pk=row["id"]).update(**values)
            else:
                self.type_model.objects.create(organization=organization, **values)
        check_type_changes(self.node_model, self.type_model)
        return Response(self._rows())


class TreeNodeMixin:
    """Creating, moving and deleting a node of either tree."""

    node_model = None

    def _check_node(self, serializer, node=None):
        attrs = serializer.validated_data
        parent = attrs.get("parent", node.parent if node else None)
        node_type = attrs.get("type", node.type if node else None)
        if node is not None and node.parent_id is None:
            if attrs.get("parent") is not None or attrs.get("type") is not None:
                raise ValidationError(
                    {"detail": "This is the organization itself. It can't be moved."}
                )
        else:
            check_place(self.node_model, parent=parent, node_type=node_type, node=node)
        name = attrs.get("name", node.name if node else None)
        same_name = self.node_model.objects.filter(parent=parent, name__iexact=name)
        if node is not None:
            same_name = same_name.exclude(pk=node.pk)
        if parent is not None and same_name.exists():
            raise ValidationError(
                {"name": f"{parent.name} already has something called {name}."}
            )

    @transaction.atomic
    def perform_create(self, serializer):
        organization = lock_trees()
        self._check_node(serializer)
        serializer.save(organization=organization)

    @transaction.atomic
    def perform_update(self, serializer):
        organization = lock_trees()
        node = serializer.instance
        self._check_node(serializer, node)
        serializer.save()
        if node.parent_id is None and "name" in serializer.validated_data:
            rename_organization(organization, node.name)

    @transaction.atomic
    def perform_destroy(self, instance):
        lock_trees()
        if instance.parent_id is None:
            raise ValidationError(
                {"detail": "This is the organization itself. It can't be deleted."}
            )
        self.delete_node(instance)

    def delete_node(self, instance):
        """Delete the node with everything below it, and record who did."""
        raise NotImplementedError


class OrgUnitViewSet(TreeCsvMixin, TreeNodeMixin, viewsets.ModelViewSet):
    """The OU tree. Admins see all of it; others see their OUs and those below."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = OrgUnit.objects.none()
    serializer_class = OrgUnitSerializer
    permission_classes = [IsAuthenticated, IsAdminOrReadOnly]
    pagination_class = None
    node_model = OrgUnit
    type_model = OrgUnitType
    csv_name = "ou-tree"
    csv_columns = ("path", "type", "code")
    csv_types = STANDARD_OU_TYPES

    def csv_example_cells(self, names):
        # A code for the ones at the top: DA for Department A.
        return [names[0][0].upper() + names[0][-1] if len(names) == 1 else ""]

    def csv_cells(self, unit):
        return [unit.code]

    def csv_values(self, cells):
        return {"code": cells["code"]} if cells.get("code") else {}

    def get_queryset(self):
        units = (
            OrgUnit.objects.select_related("type", "parent")
            .prefetch_related("external_references")
            .annotate(member_count=Count("memberships", distinct=True))
        )
        if is_admin(self.request.user):
            return units.prefetch_related("owned_items", "given_items__portfolio_item")
        return units.filter(pk__in=unit_ids_of(self.request.user))

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["manager"] = Manager(self.request.user)
        context["with_items"] = context["manager"].is_admin
        return context

    @transaction.atomic
    def perform_create(self, serializer):
        super().perform_create(serializer)
        add_references(
            "org_unit",
            serializer.instance,
            serializer.given_references,
            actor_of(self.request),
        )

    def delete_node(self, unit):
        """The OUs below go too. Their items move to the parent OU, which nobody
        gains from: its members reach everything in the OUs below already."""
        from apps.systems.models import OrgUnitAccess, PortfolioItem

        gone = what_an_org_unit_leaves(unit)
        unit_ids = ids_below(OrgUnit, unit.pk)
        owned = PortfolioItem.objects.filter(owning_org_unit__in=unit_ids)
        # An owner needs no access row of its own.
        OrgUnitAccess.objects.filter(
            org_unit=unit.parent_id, portfolio_item__in=owned
        ).delete()
        owned.update(owning_org_unit=unit.parent_id)
        OrgUnit.objects.filter(pk__in=unit_ids).delete()
        record_access_change(
            AccessChange.Kind.ORG_UNIT,
            changed_by=self.request.user,
            before={
                "name": unit.name,
                "org_units": gone["org_units"],
                "members": gone["members"],
                "items": gone["items"],
                "moved_to": unit.parent.name,
            },
        )

    @extend_schema(responses=dict)
    @action(
        detail=True,
        methods=["get"],
        url_path="delete-preview",
        permission_classes=[IsAuthenticated, IsAdmin],
    )
    def delete_preview(self, request, pk=None):
        """What deleting this OU does to its members and items."""
        unit = self.get_object()
        return Response(
            {
                **what_an_org_unit_leaves(unit),
                "moved_to": unit.parent.name if unit.parent else None,
            }
        )


def what_an_org_unit_leaves(unit) -> dict:
    """The names of the OUs below, and of the people and items that lose this OU."""
    from apps.systems.models import PortfolioItem

    unit_ids = ids_below(OrgUnit, unit.pk)
    return {
        "org_units": list(
            OrgUnit.objects.filter(pk__in=unit_ids - {unit.pk})
            .order_by("name")
            .values_list("name", flat=True)
        ),
        "members": sorted(
            {
                person.name or person.email
                for person in User.objects.filter(memberships__org_unit__in=unit_ids)
            }
        ),
        "invitations": OrgUnitInvitation.objects.filter(
            org_unit__in=unit_ids, accepted_at=None
        ).count(),
        "items": list(
            PortfolioItem.objects.filter(owning_org_unit__in=unit_ids)
            .order_by("name")
            .values_list("name", flat=True)
        ),
    }


class AccountViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """Everyone with an account, for People and access.

    An OU admin sees the people of their OUs, and only those memberships. The
    account itself (Admin, active, password) is for Admins.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = User.objects.none()
    serializer_class = AccountSerializer
    pagination_class = None
    http_method_names = ["get", "patch", "post", "head", "options"]

    def get_permissions(self):
        reads = self.action in ("list", "retrieve")
        return [IsAuthenticated(), ManagesAccess() if reads else IsAdmin()]

    def get_queryset(self):
        manager = Manager(self.request.user)
        shown = Membership.objects.filter(
            manager.in_reach(org_unit="org_unit")
        ).select_related("org_unit", "user")
        people = User.objects.prefetch_related(
            "organization_memberships", Prefetch("memberships", queryset=shown)
        ).order_by("name", "email")
        if manager.is_admin:
            return people
        return people.filter(pk__in=shown.values("user"))

    @transaction.atomic
    def perform_update(self, serializer):
        organization = lock_trees()
        person = serializer.instance
        was_admin = is_admin(person)
        was_active = person.is_active
        make_admin = self.request.data.get("is_admin", was_admin)
        if not isinstance(make_admin, bool):
            raise ValidationError({"is_admin": "This is either true or false."})
        if make_admin and not was_admin and person.last_login is None:
            raise ValidationError(
                {"is_admin": "Only someone who has signed in can be made Admin."}
            )
        person = serializer.save()
        if make_admin != was_admin:
            OrganizationMember.objects.update_or_create(
                organization=organization,
                user=person,
                defaults={"is_admin": make_admin},
            )
            record_access_change(
                AccessChange.Kind.ADMIN,
                changed_by=self.request.user,
                person=person,
                before={"is_admin": was_admin},
                after={"is_admin": make_admin},
            )
        if was_active and not person.is_active:
            # Or they would work again if the account is reactivated.
            end_access(person)
        if person.is_active != was_active:
            record_access_change(
                AccessChange.Kind.MEMBERSHIP,
                changed_by=self.request.user,
                person=person,
                before={"is_active": was_active},
                after={"is_active": person.is_active},
            )
        if not OrganizationMember.objects.filter(
            is_admin=True, user__is_active=True
        ).exists():
            raise ValidationError(
                {"detail": "The organization always needs at least one active Admin."}
            )
        # The rows fetched before the change are stale.
        person._prefetched_objects_cache = {}

    def _record_reset(self, person):
        record_access_change(
            AccessChange.Kind.PASSWORD_RESET_LINK,
            changed_by=self.request.user,
            person=person,
        )

    def _active_person(self):
        person = self.get_object()
        if not person.is_active:
            raise ValidationError({"detail": "This account is deactivated."})
        return person

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["post"], url_path="reset-link")
    def reset_link(self, request, pk=None):
        """A password reset link to copy. Recorded: its holder can sign in as them."""
        person = self._active_person()
        self._record_reset(person)
        return Response(
            {"link": password_reset_link(person, address_open_in(self.request))}
        )

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["post"], url_path="send-reset")
    def send_reset(self, request, pk=None):
        person = self._active_person()
        problem = try_to_send(
            subject="Reset your Precogly password",
            body="An Admin sent you this link to set a new password:\n\n"
            f"{password_reset_link(person, address_open_in(self.request))}\n",
            to=person.email,
        )
        if problem:
            raise ValidationError({"detail": problem})
        self._record_reset(person)
        return Response({"sent_to": person.email})


class MembershipViewSet(
    mixins.ListModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Who is in which OU, with a level per area. For Admins, and for OU admins in
    their own OUs.

    POST adds someone by email: a membership when they have an account, an
    invitation when they don't.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = Membership.objects.none()
    serializer_class = MembershipSerializer
    permission_classes = [IsAuthenticated, ManagesAccess]
    pagination_class = None

    def get_queryset(self):
        return (
            Membership.objects.filter(
                Manager(self.request.user).in_reach(org_unit="org_unit")
            )
            .select_related("user", "org_unit")
            .order_by("user__name", "user__email", "org_unit__name")
        )

    @extend_schema(request=AddMemberSerializer, responses={201: dict})
    def create(self, request):
        serializer = AddMemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        levels = dict(serializer.validated_data)
        email, org_unit = levels.pop("email"), levels.pop("org_unit")
        make_admin = levels.pop("is_org_unit_admin")
        with transaction.atomic():
            lock_trees()
            manager = Manager(request.user)
            person = active_account(email)
            existing = Membership.objects.filter(user=person, org_unit=org_unit).first()
            manager.check_gives(
                manager.may_give_in(org_unit.pk),
                levels,
                before=levels_of(existing) if existing else None,
                person=person,
            )
            if person is not None:
                membership = add_membership(
                    user=person,
                    org_unit=org_unit,
                    levels=levels,
                    source=Membership.Source.MANUAL,
                    added_by=request.user,
                    is_org_unit_admin=make_admin,
                )
                return Response(
                    {"membership": MembershipSerializer(membership).data},
                    status=status.HTTP_201_CREATED,
                )
            invitation = invite(
                email=email,
                org_unit=org_unit,
                levels=levels,
                invited_by=request.user,
                is_org_unit_admin=make_admin,
            )
        # Sent once it is saved, so a mail server that fails never loses it.
        return invitation_response(request, invitation, status.HTTP_201_CREATED)

    @transaction.atomic
    def perform_update(self, serializer):
        lock_trees()
        manager = Manager(self.request.user)
        membership = serializer.instance
        before = membership_values(membership)
        manager.check_gives(
            manager.may_give_in(membership.org_unit_id),
            {**before, **serializer.validated_data},
            before=before,
            person=membership.user,
        )
        membership = serializer.save()
        after = membership_values(membership)
        if before != after:
            record_access_change(
                AccessChange.Kind.MEMBERSHIP,
                changed_by=self.request.user,
                person=membership.user,
                org_unit=membership.org_unit,
                before=before,
                after=after,
            )

    @transaction.atomic
    def perform_destroy(self, instance):
        record_access_change(
            AccessChange.Kind.MEMBERSHIP,
            changed_by=self.request.user,
            person=instance.user,
            org_unit=instance.org_unit,
            before=membership_values(instance),
        )
        instance.delete()


def invitation_response(request, invitation, status_code=status.HTTP_200_OK):
    """Email an invitation, and give back its link and whether the email went."""
    problem = send_invitation(invitation, address_open_in(request))
    context = {"request": request, "manager": Manager(request.user)}
    return Response(
        {
            "invitation": InvitationSerializer(invitation, context=context).data,
            "email_sent": not problem,
            "email_problem": problem,
        },
        status=status_code,
    )


class InvitationViewSet(
    mixins.ListModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Open invitations. Deleting one cancels it. For Admins, and for OU admins
    those to their own OUs and items."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = OrgUnitInvitation.objects.none()
    serializer_class = InvitationSerializer
    permission_classes = [IsAuthenticated, ManagesAccess]
    pagination_class = None

    def get_queryset(self):
        manager = Manager(self.request.user)
        return OrgUnitInvitation.objects.filter(
            manager.in_reach(org_unit="org_unit", item="portfolio_item"),
            accepted_at=None,
        ).select_related("org_unit", "portfolio_item")

    def get_serializer_context(self):
        return {
            **super().get_serializer_context(),
            "manager": Manager(self.request.user),
        }

    @transaction.atomic
    def perform_update(self, serializer):
        lock_trees()
        manager = Manager(self.request.user)
        invitation = serializer.instance
        before = levels_of(invitation)
        manager.check_gives(
            manager.limit_of(invitation),
            {**before, **serializer.validated_data},
            before=before,
        )
        if invitation.portfolio_item_id and serializer.validated_data.get(
            "is_org_unit_admin"
        ):
            raise ValidationError(
                {"is_org_unit_admin": "This invitation is to an item, not to an OU."}
            )
        serializer.save()

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["post"])
    def renew(self, request, pk=None):
        """Another two weeks, and the email again when there is email."""
        with transaction.atomic():
            lock_trees()
            old = self.get_object()
            manager = Manager(request.user)
            manager.check_gives(manager.limit_of(old), levels_of(old))
            invitation = invite(
                email=old.email,
                org_unit=old.org_unit,
                portfolio_item=old.portfolio_item,
                levels=levels_of(old),
                invited_by=request.user,
                is_org_unit_admin=old.is_org_unit_admin,
            )
        return invitation_response(request, invitation)


class InvitationUsed(APIException):
    status_code = status.HTTP_410_GONE
    default_detail = ALREADY_USED


class AcceptInvitationView(APIView):
    """The page behind an invitation link.

    GET is open, because the person may not have an account yet. POST needs
    the account the invitation names.
    """

    def get_permissions(self):
        if self.request.method == "GET":
            return [AllowAny()]
        return [IsAuthenticated()]

    def _invitation(self, token):
        invitation = open_invitation(token)
        if invitation is not None:
            return invitation
        used = invitation_behind(token)
        if used is not None and used.accepted_at is not None:
            # Whoever comes back to their link has an account: they need to sign in.
            raise InvitationUsed
        raise NotFound(NOT_USABLE)

    @extend_schema(responses=dict)
    def get(self, request, token):
        invitation = self._invitation(token)
        return Response(
            {
                "email": invitation.email,
                "place_name": invitation.place.name,
                "portfolio_item": invitation.portfolio_item_id,
                "organization_name": Organization.objects.get().name,
                "has_account": User.objects.filter(
                    email__iexact=invitation.email
                ).exists(),
            }
        )

    @extend_schema(request=None, responses=dict)
    def post(self, request, token):
        invitation = self._invitation(token)
        if request.user.email.lower() != invitation.email.lower():
            raise PermissionDenied(
                f"This invitation is for {invitation.email}. "
                f"You are signed in as {request.user.email}."
            )
        accept(invitation, request.user)
        return Response(access_of(request.user))


class EmailSettingsView(APIView):
    """The mail server. The password is never returned."""

    permission_classes = [IsAuthenticated, IsAdmin]

    @extend_schema(responses=EmailSettingsSerializer)
    def get(self, request):
        email_settings = EmailSettings.objects.first()
        if email_settings is None:
            return Response(None)
        return Response(EmailSettingsSerializer(email_settings).data)

    @extend_schema(request=EmailSettingsSerializer, responses=EmailSettingsSerializer)
    @transaction.atomic
    def put(self, request):
        organization = lock_trees()
        current = EmailSettings.objects.first()
        serializer = EmailSettingsSerializer(current, data=request.data)
        serializer.is_valid(raise_exception=True)
        password = serializer.validated_data.pop("password", None)
        # A saved password goes only to the server it was entered for.
        moved = current is not None and (
            current.host != serializer.validated_data["host"]
            or current.port != serializer.validated_data["port"]
            or current.security != serializer.validated_data["security"]
        )
        if moved and current.encrypted_password and password is None:
            raise ValidationError(
                {"password": "Enter the password again for the new mail server."}
            )
        email_settings = serializer.save(organization=organization)
        if password is not None:
            try:
                email_settings.encrypted_password = encrypt(password)
            except ImproperlyConfigured as error:
                raise ValidationError(
                    {
                        "password": "Set AI_SECRET_KEY on the server first. "
                        "It encrypts this password."
                    }
                ) from error
            email_settings.save(update_fields=["encrypted_password", "updated_at"])
        self._record({"email": email_settings.host})
        return Response(EmailSettingsSerializer(email_settings).data)

    @transaction.atomic
    def delete(self, request):
        if EmailSettings.objects.exists():
            EmailSettings.objects.all().delete()
            self._record({"email": None})
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _record(self, after):
        record_access_change(
            AccessChange.Kind.ORGANIZATION_SETTING,
            changed_by=self.request.user,
            after=after,
        )


class TestEmailView(APIView):
    """Send a test email to the caller, and say what went wrong if it fails."""

    permission_classes = [IsAuthenticated, IsAdmin]

    @extend_schema(request=None, responses=dict)
    def post(self, request):
        email_settings = EmailSettings.objects.first()
        if email_settings is None:
            raise ValidationError({"detail": "Save the mail server first."})
        try:
            EmailMessage(
                subject="Precogly test email",
                body="Email works. Precogly uses it for invitations and password "
                "resets.",
                from_email=email_settings.from_address,
                to=[request.user.email],
                connection=smtp_connection(email_settings),
            ).send()
        except Exception as error:
            raise ValidationError(
                {"detail": f"The test email could not be sent: {error}"}
            ) from error
        return Response({"sent_to": request.user.email})


class AccessChangeViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Who changed access, a setting or the portfolio, newest first. Admins only."""

    queryset = AccessChange.objects.select_related(
        "changed_by", "person", "org_unit", "portfolio_item"
    )
    serializer_class = AccessChangeSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    filterset_fields = ["kind", "person", "org_unit", "portfolio_item"]


class SetupChecklistView(APIView):
    """The setup list on Portfolio, one for all Admins. Nothing ticks by itself.

    POST ``{"step": step, "done": true}`` ticks a step, and ``false`` unticks it.
    POST ``{"hidden": true}`` puts the list away, and ``false`` brings it back.
    """

    permission_classes = [IsAuthenticated, IsAdmin]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(self._state(Organization.objects.get()))

    @extend_schema(request=dict, responses=dict)
    @transaction.atomic
    def post(self, request):
        organization = lock_trees()
        ticked = set(organization.reviewed_setup_steps)
        if "step" in request.data:
            step, done = request.data["step"], request.data.get("done")
            if step not in Organization.SetupStep.values:
                raise ValidationError({"step": "This is not a step of the list."})
            if not isinstance(done, bool):
                raise ValidationError({"done": "This is either true or false."})
            ticked = ticked | {step} if done else ticked - {step}
        if "hidden" in request.data:
            organization.setup_checklist_hidden_at = (
                timezone.now() if request.data["hidden"] else None
            )
        organization.reviewed_setup_steps = [
            step for step in Organization.SetupStep.values if step in ticked
        ]
        organization.save(
            update_fields=[
                "reviewed_setup_steps",
                "setup_checklist_hidden_at",
                "updated_at",
            ]
        )
        return Response(self._state(organization))

    @staticmethod
    def _state(organization) -> dict:
        return {
            "steps": [
                {"id": step, "done": step in organization.reviewed_setup_steps}
                for step in Organization.SetupStep.values
            ],
            "hidden": organization.setup_checklist_hidden_at is not None,
        }


class ScopeView(APIView):
    """The remembered scope of Portfolio, Risk Register and Verifications."""

    permission_classes = [IsAuthenticated]

    @staticmethod
    def _state(member) -> dict:
        return {
            "org_unit": member.scope_org_unit_id if member else None,
            "includes_children": member.scope_includes_children if member else True,
        }

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(self._state(request.user.organization_memberships.first()))

    @extend_schema(
        request=dict,
        responses=dict,
        parameters=[OpenApiParameter("org_unit", int, required=False)],
    )
    def put(self, request):
        member = request.user.organization_memberships.first()
        if member is None:
            raise PermissionDenied("Nobody has added you to an OU yet.")
        unit_id = request.data.get("org_unit")
        if unit_id is not None:
            visible = OrgUnitViewSet(request=request).get_queryset()
            if not str(unit_id).isdecimal() or not visible.filter(pk=unit_id).exists():
                raise ValidationError({"org_unit": "Choose one of your OUs."})
        member.scope_org_unit_id = unit_id
        member.scope_includes_children = bool(
            request.data.get("includes_children", True)
        )
        member.save(
            update_fields=["scope_org_unit", "scope_includes_children", "updated_at"]
        )
        return Response(self._state(member))
