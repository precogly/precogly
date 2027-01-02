"""
Diagrams models - DFDs and DFD templates.
"""

from django.conf import settings
from django.db import models

from apps.core.models import TimestampedModel
from apps.packs.models import LibraryEntry


class DFDTemplatesLibrary(LibraryEntry):
    """DFD template library."""

    class DiagramType(models.TextChoices):
        CONTEXT = "context", "Context"
        LEVEL1 = "level1", "Level 1"
        LEVEL2 = "level2", "Level 2"

    category = models.CharField(
        max_length=50,
        help_text="Freeform category (e.g., webapp, serverless, microservices)",
    )
    diagram_type = models.CharField(max_length=20, choices=DiagramType.choices)
    maintained_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="maintained_templates",
    )
    # Store the ReactFlow JSON structure
    canvas_data = models.JSONField(default=dict, blank=True)

    class Meta(LibraryEntry.Meta):
        verbose_name_plural = "DFD templates library"
        ordering = ["category", "name"]


class DFD(TimestampedModel):
    """Data Flow Diagram."""

    class DiagramType(models.TextChoices):
        CONTEXT = "context", "Context"
        LEVEL1 = "level1", "Level 1"
        LEVEL2 = "level2", "Level 2"

    name = models.CharField(max_length=255)
    diagram_type = models.CharField(
        max_length=20,
        choices=DiagramType.choices,
        default=DiagramType.LEVEL1,
    )
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_dfds",
    )
    template_library = models.ForeignKey(
        DFDTemplatesLibrary,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="instantiated_dfds",
    )
    # A DFD is a visualization of one blueprint. The blueprint's primary DFD is
    # the one that syncs to rows; the others are reference views.
    blueprint = models.ForeignKey(
        "threat_models.Blueprint",
        on_delete=models.CASCADE,
        related_name="dfds",
    )
    is_primary = models.BooleanField(
        default=False,
        help_text="Only the primary DFD of a blueprint syncs nodes to components/threats.",
    )
    # Store the ReactFlow JSON structure (nodes, edges)
    canvas_data = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "DFD"
        verbose_name_plural = "DFDs"
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(
                fields=["blueprint"],
                condition=models.Q(is_primary=True),
                name="unique_primary_dfd_per_blueprint",
            ),
        ]

    @property
    def threat_model(self):
        return self.blueprint.threat_model

    def __str__(self):
        return f"{self.name} ({self.diagram_type})"
