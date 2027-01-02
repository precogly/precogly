"""The first screen's API. Open to anyone, until the organization exists."""

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.organizations.models import Organization, User
from apps.organizations.setup import SetupClosed, create_organization

ALREADY_SET_UP = "Precogly is already set up. Sign in instead."


class SetupStateSerializer(serializers.Serializer):
    is_open = serializers.BooleanField()


class SetupSerializer(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    name = serializers.CharField(max_length=255)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    organization_name = serializers.CharField(max_length=255)

    def validate_email(self, email):
        # Someone with access to the server can have made it. Setting its password
        # from here would let any visitor take it over.
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError(
                "There is already an account with this email address."
            )
        return email

    def validate(self, attrs):
        person = User(email=attrs["email"], name=attrs["name"])
        try:
            validate_password(attrs["password"], person)
        except DjangoValidationError as error:
            raise serializers.ValidationError({"password": error.messages}) from error
        return attrs


class SetupView(APIView):
    """Whether Precogly still needs its organization, and creating it."""

    authentication_classes = []
    permission_classes = [AllowAny]

    @extend_schema(responses=SetupStateSerializer)
    def get(self, request):
        return Response({"is_open": not Organization.objects.exists()})

    @extend_schema(request=SetupSerializer, responses={201: SetupStateSerializer})
    def post(self, request):
        # Asked before anything else, so a closed page tells nothing about accounts.
        if Organization.objects.exists():
            return self._closed()
        serializer = SetupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            create_organization(**serializer.validated_data)
        except SetupClosed:
            return self._closed()
        return Response({"is_open": False}, status=status.HTTP_201_CREATED)

    @staticmethod
    def _closed():
        return Response({"detail": ALREADY_SET_UP}, status=status.HTTP_410_GONE)
