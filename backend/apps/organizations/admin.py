from django.contrib import admin
from django.contrib.auth import get_user_model
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin
from django.contrib.auth.forms import AdminUserCreationForm

from .models import (
    AccessChange,
    Membership,
    Organization,
    OrganizationMember,
    OrgUnit,
    OrgUnitInvitation,
    OrgUnitType,
)

User = get_user_model()


class OrganizationMemberInline(admin.TabularInline):
    model = OrganizationMember
    extra = 1


class UserOrganizationMemberInline(admin.TabularInline):
    """Inline for OrganizationMember on the User admin page."""

    model = OrganizationMember
    extra = 0
    fields = ["organization", "is_admin"]


class UserAddForm(AdminUserCreationForm):
    class Meta:
        model = User
        fields = ["email", "name"]


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    add_form = UserAddForm
    ordering = ["email"]
    list_display = ["email", "name", "is_active", "is_staff", "is_admin"]
    search_fields = ["email", "name"]
    readonly_fields = ["last_login", "created_at"]
    fieldsets = [
        (None, {"fields": ["email", "name", "language", "password"]}),
        (
            "Permissions",
            {
                "fields": [
                    "is_active",
                    "is_staff",
                    "is_superuser",
                    "groups",
                    "user_permissions",
                ]
            },
        ),
        ("Dates", {"fields": ["last_login", "created_at"]}),
    ]
    add_fieldsets = [
        (
            None,
            {
                "classes": ["wide"],
                "fields": [
                    "email",
                    "name",
                    "usable_password",
                    "password1",
                    "password2",
                ],
            },
        )
    ]
    inlines = [UserOrganizationMemberInline]

    @admin.display(description="Admin", boolean=True)
    def is_admin(self, person):
        return person.organization_memberships.filter(is_admin=True).exists()


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ["name", "created_at"]
    inlines = [OrganizationMemberInline]


@admin.register(OrgUnitType)
class OrgUnitTypeAdmin(admin.ModelAdmin):
    list_display = ["name", "position", "can_nest"]


@admin.register(OrgUnit)
class OrgUnitAdmin(admin.ModelAdmin):
    list_display = ["name", "type", "parent", "code"]
    search_fields = ["name", "code"]


@admin.register(Membership)
class MembershipAdmin(admin.ModelAdmin):
    list_display = [
        "user",
        "org_unit",
        "threat_models_level",
        "risk_assessments_level",
        "verifications_level",
    ]
    search_fields = ["user__email", "org_unit__name"]


@admin.register(OrgUnitInvitation)
class OrgUnitInvitationAdmin(admin.ModelAdmin):
    list_display = ["email", "org_unit", "portfolio_item", "expires_at", "accepted_at"]
    search_fields = ["email"]


@admin.register(AccessChange)
class AccessChangeAdmin(admin.ModelAdmin):
    """The record is only ever added to."""

    list_display = ["created_at", "kind", "changed_by", "person", "org_unit"]
    list_filter = ["kind"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
