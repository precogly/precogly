"""The setup page's API. Open without signing in: the link is the credential."""

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.organizations.models import Organization, User
from apps.organizations.setup import (
    SetupClosed,
    create_organization,
    setup_token_is_valid,
)

LINK_REFUSED = (
    "This setup link is not valid any more. Run `python manage.py admin_link` "
    "on the server to get a new one."
)
ALREADY_SET_UP = "Precogly is already set up. Sign in instead."


class SetupStateSerializer(serializers.Serializer):
    organization_name = serializers.CharField()
    admin_email = serializers.CharField()


class SetupSerializer(serializers.Serializer):
    token = serializers.CharField(write_only=True)
    organization_name = serializers.CharField(max_length=255)
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate(self, attrs):
        try:
            validate_password(attrs["password"], User(email=attrs["email"]))
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages}) from error
        return attrs


class SetupView(APIView):
    """Check a setup link, and create the organization with it."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses=SetupStateSerializer)
    def get(self, request):
        refused = self._refusal(request.query_params.get("token", ""))
        if refused:
            return refused
        return Response(
            {
                "organization_name": settings.SETUP_ORGANIZATION_NAME,
                "admin_email": settings.SETUP_ADMIN_EMAIL,
            }
        )

    @extend_schema(request=SetupSerializer, responses={201: SetupStateSerializer})
    def post(self, request):
        refused = self._refusal(str(request.data.get("token", "")))
        if refused:
            return refused
        serializer = SetupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        details = serializer.validated_data
        try:
            user = create_organization(
                organization_name=details["organization_name"],
                name=details.get("name", ""),
                email=details["email"],
                password=details["password"],
            )
        except SetupClosed:
            return Response({"detail": ALREADY_SET_UP}, status=status.HTTP_410_GONE)
        return Response(
            {
                "organization_name": details["organization_name"],
                "admin_email": user.email,
            },
            status=status.HTTP_201_CREATED,
        )

    @staticmethod
    def _refusal(token: str):
        if Organization.objects.exists():
            return Response({"detail": ALREADY_SET_UP}, status=status.HTTP_410_GONE)
        if not setup_token_is_valid(token):
            return Response({"detail": LINK_REFUSED}, status=status.HTTP_403_FORBIDDEN)
        return None
