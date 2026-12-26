"""The three areas, a level for each, and the presets that fill all three."""

from dataclasses import dataclass

from django.db import models

from .models import AccessLevel


class Area(models.TextChoices):
    THREAT_MODELS = "threat_models", "Threat Models"
    RISK_ASSESSMENTS = "risk_assessments", "Risk Assessments"
    VERIFICATIONS = "verifications", "Verifications"


@dataclass(frozen=True)
class Levels:
    """A person's level per area on one item."""

    threat_models: int = AccessLevel.INVISIBLE
    risk_assessments: int = AccessLevel.INVISIBLE
    verifications: int = AccessLevel.INVISIBLE

    def on(self, area) -> int:
        return getattr(self, Area(area).value)

    def as_fields(self) -> dict[str, int]:
        return {f"{area.value}_level": int(self.on(area)) for area in Area}


NO_ACCESS = Levels()

PRESETS = {
    "engineer": Levels(2, 0, 2),
    "security": Levels(3, 1, 3),
    "grc": Levels(1, 3, 1),
    "auditor": Levels(1, 1, 1),
}


def preset_of(row) -> str:
    """The preset whose three levels match, or "custom". It is never stored."""
    levels = Levels(
        row.threat_models_level, row.risk_assessments_level, row.verifications_level
    )
    return next(
        (name for name, preset in PRESETS.items() if preset == levels), "custom"
    )
