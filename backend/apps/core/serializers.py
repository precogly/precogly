"""
Custom serializers for authentication.
"""

from dj_rest_auth.registration.serializers import RegisterSerializer
from dj_rest_auth.serializers import (
    PasswordResetSerializer as BasePasswordResetSerializer,
)
from django.contrib.auth import get_user_model
from rest_framework import serializers

from .forms import CustomPasswordResetForm


class CustomPasswordResetSerializer(BasePasswordResetSerializer):
    """
    Custom password reset serializer that uses our custom form
    which generates frontend URLs instead of Django URLs.
    """

    password_reset_form_class = CustomPasswordResetForm


class SignUpSerializer(RegisterSerializer):
    """Sign up with an email address and a password. There are no usernames."""

    username = None
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)

    def custom_signup(self, request, user):
        user.name = self.validated_data.get("name", "")
        user.save(update_fields=["name"])

    def validate_email(self, email):
        """Refuse an address that has an account, verified or not.

        The library checks verified addresses only.
        """
        email = super().validate_email(email)
        if get_user_model().objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "There is already an account with this email address."
            )
        return email
