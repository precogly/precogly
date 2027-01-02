"""Which records in other tools a record here belongs with.

A company often keeps the same control in Precogly and in a GRC tool, or the
same product in a CMDB. ``source`` names the other installation and
``external_id`` is the record's id there, so a sync finds the right record after
a rename on either side.
"""

from django.db import models

from apps.core.links import validate_web_link
from apps.core.models import TimestampedModel, exactly_one_set

# Only one record of these kinds can be the same as a given outside record.
UNIQUE_RECORD_FIELDS = (
    "portfolio_item",
    "requirement",
    "control",
    "threat",
    "risk",
    "org_unit",
)
# The same database can be drawn in many threat models, so for components there
# can be several.
RECORD_FIELDS = (*UNIQUE_RECORD_FIELDS, "component")


class ExternalReference(TimestampedModel):
    """One record in another tool, and how it relates to the record here."""

    class Relation(models.TextChoices):
        SAME_AS = "same-as", "Same as"
        RELATED = "related", "Related"

    portfolio_item = models.ForeignKey(
        "systems.PortfolioItem",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    requirement = models.ForeignKey(
        "compliance.StandardRequirement",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
        help_text="A portfolio item's own requirement, not one of a requirement set",
    )
    control = models.ForeignKey(
        "controls.Control",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    threat = models.ForeignKey(
        "threats.InstanceThreat",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    risk = models.ForeignKey(
        "risks.Risk",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    org_unit = models.ForeignKey(
        "organizations.OrgUnit",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    component = models.ForeignKey(
        "systems.OrgsystemComponent",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="external_references",
    )
    relation = models.CharField(
        max_length=20,
        choices=Relation.choices,
        help_text="same-as: the same record in another tool. "
        "related: something connected to it, such as a ticket",
    )
    source = models.CharField(
        max_length=100,
        blank=True,
        default="",
        help_text="A fixed short name for one installation of the other tool, "
        "such as jira-acme. Stored in lower case",
    )
    external_id = models.CharField(
        max_length=500, blank=True, default="", help_text="The record's id there"
    )
    url = models.CharField(
        max_length=2000, blank=True, default="", validators=[validate_web_link]
    )
    external_version = models.CharField(max_length=100, blank=True, default="")
    last_synced_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["id"]
        indexes = [models.Index(fields=["source", "external_id"])]
        constraints = [
            models.CheckConstraint(
                condition=exactly_one_set(RECORD_FIELDS),
                name="reference_one_record",
            ),
            *(
                models.UniqueConstraint(
                    fields=["source", "external_id"],
                    condition=models.Q(
                        relation="same-as", **{f"{name}__isnull": False}
                    ),
                    name=f"one_{name}_same_as",
                )
                for name in UNIQUE_RECORD_FIELDS
            ),
        ]

    def __str__(self):
        return self.label

    @property
    def record_field(self) -> str:
        return next(name for name in RECORD_FIELDS if getattr(self, f"{name}_id"))

    @property
    def record(self):
        return getattr(self, self.record_field)

    @property
    def label(self) -> str:
        return " ".join(filter(None, (self.source, self.external_id))) or self.url
