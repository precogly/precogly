"""Shared endpoints."""

from rest_framework.response import Response
from rest_framework.views import APIView


class HealthCheckView(APIView):
    """Health check endpoint (no auth required)."""

    permission_classes = []

    def get(self, request):
        """Return health status."""
        return Response({"status": "healthy"})
