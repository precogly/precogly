"""The organization, its OUs, its people and who can reach what."""

from django.core.exceptions import ImproperlyConfigured
from django.core.mail import EmailMessage
from django.db import transaction
from django.db.models import Count, ProtectedError, RestrictedError
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.ai.crypto import encrypt
from apps.core.forms import password_reset_link
from apps.core.permissions import IsAdmin, IsAdminOrReadOnly
from apps.core.sign_ins import end_access

from .access import (
    is_admin,
    levels_by_item,
    record_access_change,
    risk_assessments_are_on,
)
from .invitations import (
    accept,
    add_membership,
    invite,
    levels_of,
    open_invitation,
    send_invitation,
)
from .mail import email_is_set_up, smtp_connection, try_to_send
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
from .trees import check_place, check_type_changes, ids_below, lock_trees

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
                **{
                    name: AccessLevel(level).name.lower()
                    for name, level in row_levels.items()
                },
            }
        )
    return {
        "is_admin": is_admin(user),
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
        return Response(access_of(request.user))


class SignInOptionsView(APIView):
    """What the sign-in page needs to know. Open to everyone."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response({"email_is_set_up": email_is_set_up()})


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
        if instance.children.exists():
            raise ValidationError(
                {"detail": f"Move or delete what is under {instance.name} first."}
            )
        self.check_can_delete(instance)
        try:
            instance.delete()
        except (ProtectedError, RestrictedError) as error:
            raise ValidationError(
                {"detail": f"{instance.name} is still in use, so it can't be deleted."}
            ) from error

    def check_can_delete(self, instance):
        """What else stops a delete."""


class OrgUnitViewSet(TreeNodeMixin, viewsets.ModelViewSet):
    """The OU tree. Admins see all of it; others see their OUs and those below."""

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = OrgUnit.objects.none()
    serializer_class = OrgUnitSerializer
    permission_classes = [IsAuthenticated, IsAdminOrReadOnly]
    pagination_class = None
    node_model = OrgUnit

    def get_queryset(self):
        units = OrgUnit.objects.select_related("type", "parent").annotate(
            member_count=Count("memberships", distinct=True)
        )
        if is_admin(self.request.user):
            return units.prefetch_related("owned_items", "given_items__portfolio_item")
        own_ids = self.request.user.memberships.values_list("org_unit_id", flat=True)
        visible = set()
        for unit_id in own_ids:
            visible |= ids_below(OrgUnit, unit_id)
        return units.filter(pk__in=visible)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["with_items"] = is_admin(self.request.user)
        return context

    def check_can_delete(self, unit):
        owned = list(unit.owned_items.values_list("name", flat=True)[:3])
        if owned:
            raise ValidationError(
                {
                    "detail": f"{unit.name} owns {', '.join(owned)}. "
                    "Give those items another owner first."
                }
            )
        if unit.memberships.exists():
            raise ValidationError(
                {"detail": f"{unit.name} still has members. Remove them first."}
            )


class AccountViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    """Everyone with an account, for People and access. Admins only."""

    queryset = User.objects.prefetch_related(
        "organization_memberships", "memberships__org_unit"
    ).order_by("name", "email")
    serializer_class = AccountSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    pagination_class = None
    http_method_names = ["get", "patch", "post", "head", "options"]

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
        return Response({"link": password_reset_link(person)})

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["post"], url_path="send-reset")
    def send_reset(self, request, pk=None):
        person = self._active_person()
        problem = try_to_send(
            subject="Reset your Precogly password",
            body="An Admin sent you this link to set a new password:\n\n"
            f"{password_reset_link(person)}\n",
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
    """Who is in which OU, with a level per area. Admins only.

    POST adds someone by email: a membership when they have an account, an
    invitation when they don't.
    """

    queryset = Membership.objects.select_related("user", "org_unit").order_by(
        "user__name", "user__email", "org_unit__name"
    )
    serializer_class = MembershipSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    pagination_class = None

    @extend_schema(request=AddMemberSerializer, responses={201: dict})
    def create(self, request):
        serializer = AddMemberSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        details = dict(serializer.validated_data)
        email, org_unit = details.pop("email"), details.pop("org_unit")
        person = User.objects.filter(email__iexact=email).first()
        if person is not None and not person.is_active:
            raise ValidationError(
                {"email": "This account is deactivated. Activate it first."}
            )
        if person is not None:
            membership = add_membership(
                user=person,
                org_unit=org_unit,
                levels=details,
                source=Membership.Source.MANUAL,
                added_by=request.user,
            )
            return Response(
                {"membership": MembershipSerializer(membership).data},
                status=status.HTTP_201_CREATED,
            )
        # Saved first, so a mail server that fails never loses the invitation.
        with transaction.atomic():
            invitation = invite(
                email=email, org_unit=org_unit, levels=details, invited_by=request.user
            )
        problem = send_invitation(invitation)
        return Response(
            {
                "invitation": InvitationSerializer(invitation).data,
                "email_sent": not problem,
                "email_problem": problem,
            },
            status=status.HTTP_201_CREATED,
        )

    @transaction.atomic
    def perform_update(self, serializer):
        before = levels_of(serializer.instance)
        membership = serializer.save()
        after = levels_of(membership)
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
            before=levels_of(instance),
        )
        instance.delete()


class InvitationViewSet(
    mixins.ListModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Open invitations. Deleting one cancels it. Admins only."""

    queryset = OrgUnitInvitation.objects.filter(accepted_at=None).select_related(
        "org_unit"
    )
    serializer_class = InvitationSerializer
    permission_classes = [IsAuthenticated, IsAdmin]
    pagination_class = None

    @extend_schema(request=None, responses=dict)
    @action(detail=True, methods=["post"])
    def renew(self, request, pk=None):
        """Another two weeks, and the email again when there is email."""
        old = self.get_object()
        invitation = invite(
            email=old.email,
            org_unit=old.org_unit,
            levels=levels_of(old),
            invited_by=request.user,
        )
        problem = send_invitation(invitation)
        return Response(
            {
                "invitation": InvitationSerializer(invitation).data,
                "email_sent": not problem,
                "email_problem": problem,
            }
        )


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
        if invitation is None:
            raise NotFound(
                "This invitation can't be used any more. Ask an Admin for a new one."
            )
        return invitation

    @extend_schema(responses=dict)
    def get(self, request, token):
        invitation = self._invitation(token)
        return Response(
            {
                "email": invitation.email,
                "org_unit_name": invitation.org_unit.name,
                "organization_name": invitation.org_unit.organization.name,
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
    """The checklist on an Admin's empty Portfolio.

    A step is ticked when its page has content. OU access, email and settings
    are ticked once an Admin has looked at them: POST ``{"reviewed": step}``.
    POST ``{"hidden": true}`` puts the checklist away.
    """

    permission_classes = [IsAuthenticated, IsAdmin]

    @extend_schema(responses=dict)
    def get(self, request):
        return Response(self._state(Organization.objects.get()))

    @extend_schema(request=dict, responses=dict)
    @transaction.atomic
    def post(self, request):
        from django.utils import timezone

        organization = lock_trees()
        step = request.data.get("reviewed")
        if step is not None:
            if step not in Organization.SetupStep.values:
                raise ValidationError({"reviewed": "This is not a checklist step."})
            if step not in organization.reviewed_setup_steps:
                organization.reviewed_setup_steps.append(step)
        if "hidden" in request.data:
            organization.setup_checklist_hidden_at = (
                timezone.now() if request.data["hidden"] else None
            )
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
        from apps.packs.models import LibraryPack
        from apps.systems.models import OrgUnitAccess, PortfolioItem

        reviewed = set(organization.reviewed_setup_steps)
        done = {
            "library-packs": LibraryPack.objects.exists(),
            "org-units": OrgUnit.objects.exclude(parent=None).exists(),
            "portfolio": PortfolioItem.objects.exclude(parent=None).exists(),
            "org-unit-access": "org-unit-access" in reviewed
            or OrgUnitAccess.objects.exists(),
            "email": "email" in reviewed or email_is_set_up(),
            "people": Membership.objects.values("user").distinct().count() > 1
            or OrgUnitInvitation.objects.filter(accepted_at=None).exists(),
            "settings": "settings" in reviewed,
        }
        return {
            "steps": [{"id": step, "done": is_done} for step, is_done in done.items()],
            "hidden": organization.setup_checklist_hidden_at is not None,
            "has_second_admin": OrganizationMember.objects.filter(
                is_admin=True, user__is_active=True
            ).count()
            > 1,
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
