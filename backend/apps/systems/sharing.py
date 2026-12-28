"""Sharing one item with a person, and who has access to it."""

from django.db import transaction
from django.db.models import F
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.organizations.access import record_access_change
from apps.organizations.invitations import active_account, invite, levels_of
from apps.organizations.managing import (
    Manager,
    ManagesAccess,
    member_levels_by_unit,
)
from apps.organizations.models import (
    AccessChange,
    OrganizationMember,
    OrgUnit,
    OrgUnitInvitation,
)
from apps.organizations.presets import Levels
from apps.organizations.serializers import InvitationSerializer, levels_as_words
from apps.organizations.trees import lock_trees, path_to
from apps.organizations.views import invitation_response

from .models import OrgUnitAccess, PersonAccess
from .portfolio_serializers import PersonAccessSerializer, ShareItemSerializer


@transaction.atomic
def share_item(*, user, item, levels, source, granted_by) -> PersonAccess:
    """Share an item with a person, or set their levels when it is already."""
    OrganizationMember.objects.get_or_create(organization=item.organization, user=user)
    existing = PersonAccess.objects.filter(user=user, portfolio_item=item).first()
    before = levels_of(existing) if existing else None
    access, _ = PersonAccess.objects.update_or_create(
        user=user,
        portfolio_item=item,
        defaults=levels,
        create_defaults={**levels, "source": source, "granted_by": granted_by},
    )
    if before != levels_of(access):
        _record(access, granted_by, before=before, after=levels_of(access))
    return access


def _record(access, changed_by, before=None, after=None):
    record_access_change(
        AccessChange.Kind.PERSON_ACCESS,
        changed_by=changed_by,
        person=access.user,
        item=access.portfolio_item,
        before=before,
        after=after,
    )


def who_has_access(item, manager, request) -> dict:
    """The Share dialog: what gives access to this item, and what may be added.

    ``via`` names the item above that the access comes from, where it is changed.
    """
    path = path_to(item)
    names = {node.pk: node.name for node in path}

    def via(item_id):
        return None if item_id == item.pk else names[item_id]

    units, listed = [], set()
    for node in reversed(path):
        if node.owning_org_unit_id not in listed:
            listed.add(node.owning_org_unit_id)
            units.append(
                {
                    "id": None,
                    "org_unit_name": node.owning_org_unit.name,
                    "owns": True,
                    "via": via(node.pk),
                }
            )
    given = OrgUnitAccess.objects.filter(portfolio_item__in=names)
    units += [
        {
            "id": access.pk,
            "org_unit_name": access.org_unit.name,
            "owns": False,
            "via": via(access.portfolio_item_id),
        }
        for access in given.select_related("org_unit")
    ]
    people = PersonAccess.objects.filter(portfolio_item__in=names).select_related(
        "user", "granted_by"
    )
    invitations = OrgUnitInvitation.objects.filter(
        portfolio_item=item, accepted_at=None
    ).select_related("portfolio_item")
    return {
        "may_give": levels_as_words(manager.may_share(item)),
        "org_units": units,
        "people": [
            {**PersonAccessSerializer(row).data, "via": via(row.portfolio_item_id)}
            for row in people
        ],
        "invitations": InvitationSerializer(
            invitations, many=True, context={"request": request, "manager": manager}
        ).data,
        "org_units_to_add": org_units_to_add(item, manager),
    }


def _org_units_with_access(items) -> set[int]:
    return {
        *(item.owning_org_unit_id for item in items),
        *OrgUnitAccess.objects.filter(portfolio_item__in=items).values_list(
            "org_unit_id", flat=True
        ),
    }


def new_member_levels(item) -> dict[int, Levels]:
    """What each OU's members would get on this item that they don't have yet."""
    return member_levels_by_unit(_org_units_with_access(path_to(item)))


def org_units_to_add(item, manager) -> list[dict]:
    """The OUs this item can still be given to. For an OU admin, only those whose
    members would get no more than the OU admin may give."""
    has_access = _org_units_with_access([item])
    limit = manager.may_share(item)
    units = (
        OrgUnit.objects.exclude(pk__in=has_access)
        .annotate(parent_name=F("parent__name"))
        .order_by("name")
    )
    member_levels = {} if manager.is_admin else new_member_levels(item)
    return [
        {"id": unit.pk, "name": unit.name, "parent_name": unit.parent_name}
        for unit in units
        if manager.is_admin or manager.holds(limit, member_levels[unit.pk].as_fields())
    ]


def check_members_levels(manager, item, org_unit) -> None:
    """An OU's members keep their own levels, so those count as given."""
    if not manager.is_admin:
        levels = new_member_levels(item)[org_unit.pk]
        manager.check_gives(manager.may_share(item), levels.as_fields())


class PersonAccessViewSet(
    mixins.ListModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Items shared with one person. For Admins, and for the admins of the OU
    that owns the item.

    POST shares by email: at once with someone who has an account, with an
    invitation for anyone else.
    """

    # drf-spectacular reads the model from here; requests go through get_queryset().
    queryset = PersonAccess.objects.none()
    serializer_class = PersonAccessSerializer
    permission_classes = [IsAuthenticated, ManagesAccess]
    pagination_class = None
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        return PersonAccess.objects.filter(
            Manager(self.request.user).in_reach(item="portfolio_item")
        ).select_related("user", "portfolio_item", "granted_by")

    @extend_schema(request=ShareItemSerializer, responses={201: dict})
    def create(self, request):
        serializer = ShareItemSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        levels = dict(serializer.validated_data)
        email, item = levels.pop("email"), levels.pop("portfolio_item")
        with transaction.atomic():
            lock_trees()
            manager = Manager(request.user)
            person = active_account(email)
            existing = PersonAccess.objects.filter(
                user=person, portfolio_item=item
            ).first()
            manager.check_gives(
                manager.may_share(item),
                levels,
                before=levels_of(existing) if existing else None,
                person=person,
            )
            if person is not None:
                access = share_item(
                    user=person,
                    item=item,
                    levels=levels,
                    source=PersonAccess.Source.MANUAL,
                    granted_by=request.user,
                )
                return Response(
                    {"access": PersonAccessSerializer(access).data},
                    status=status.HTTP_201_CREATED,
                )
            invitation = invite(
                email=email,
                portfolio_item=item,
                levels=levels,
                invited_by=request.user,
            )
        # Sent once it is saved, so a mail server that fails never loses it.
        return invitation_response(request, invitation, status.HTTP_201_CREATED)

    @transaction.atomic
    def perform_update(self, serializer):
        lock_trees()
        manager = Manager(self.request.user)
        access = serializer.instance
        before = levels_of(access)
        manager.check_gives(
            manager.may_share(access.portfolio_item),
            {**before, **serializer.validated_data},
            before=before,
            person=access.user,
        )
        access = serializer.save()
        if before != levels_of(access):
            _record(access, self.request.user, before=before, after=levels_of(access))

    @transaction.atomic
    def perform_destroy(self, instance):
        _record(instance, self.request.user, before=levels_of(instance))
        instance.delete()
