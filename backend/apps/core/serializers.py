"""
Custom serializers for authentication.
"""

from dj_rest_auth.registration.serializers import RegisterSerializer
from dj_rest_auth.serializers import (
    PasswordChangeSerializer,
    PasswordResetConfirmSerializer,
    UserDetailsSerializer,
)
from dj_rest_auth.serializers import (
    PasswordResetSerializer as BasePasswordResetSerializer,
)
from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

from .forms import CustomPasswordResetForm
from .sign_ins import end_access


class ProfileSerializer(UserDetailsSerializer):
    """The signed-in person: who they are and the language they read."""

    class Meta(UserDetailsSerializer.Meta):
        fields = (*UserDetailsSerializer.Meta.fields, "language")


class CustomPasswordResetSerializer(BasePasswordResetSerializer):
    """
    Custom password reset serializer that uses our custom form
    which generates frontend URLs instead of Django URLs.
    """

    password_reset_form_class = CustomPasswordResetForm


class EndingPasswordResetConfirmSerializer(PasswordResetConfirmSerializer):
    """A reset also ends every sign-in and app access: someone else may have had them."""

    def save(self):
        saved = super().save()
        end_access(self.user)
        return saved


class EndingPasswordChangeSerializer(PasswordChangeSerializer):
    """The same for a password someone changes. The page signs them in again."""

    def save(self):
        super().save()
        end_access(self.user)


class SignUpSerializer(RegisterSerializer):
    """Sign up with an invitation, for the address it names. There are no usernames.

    Without this anyone could take the address of a future colleague, and get the
    access an Admin later gives to it.
    """

    username = None
    invitation = serializers.CharField(write_only=True)
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)

    @transaction.atomic
    def save(self, request):
        return super().save(request)

    def custom_signup(self, request, user):
        from apps.organizations.invitations import accept

        user.name = self.validated_data.get("name", "")
        user.save(update_fields=["name"])
        accept(self.open_invitation, user)

    def validate(self, data):
        from apps.organizations.invitations import NOT_USABLE, open_invitation

        data = super().validate(data)
        invitation = open_invitation(data["invitation"])
        if invitation is None:
            raise serializers.ValidationError({"invitation": NOT_USABLE})
        self.open_invitation = invitation
        if data["email"].lower() != invitation.email.lower():
            raise serializers.ValidationError(
                {"email": f"This invitation is for {invitation.email}."}
            )
        # Verified or not: the library checks verified addresses only.
        if get_user_model().objects.filter(email__iexact=data["email"]).exists():
            raise serializers.ValidationError(
                {"email": "There is already an account with this email address."}
            )
        return data
