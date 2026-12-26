"""The four threat sources of NIST SP 800-30 Rev. 1."""

from django.db import migrations

THREAT_SOURCES = [
    (
        "adversarial",
        "Adversarial",
        "Individuals, groups, organizations, or states that seek to exploit dependence on cyber resources.",
    ),
    (
        "accidental",
        "Accidental",
        "Erroneous actions taken by individuals in the course of executing their everyday responsibilities.",
    ),
    (
        "structural",
        "Structural",
        "Failures of equipment, environmental controls, or software due to aging, resource depletion, or other circumstances which exceed expected operating parameters.",
    ),
    (
        "environmental",
        "Environmental",
        "Natural disasters and failures of critical infrastructure on which the organization depends but which are outside the control of the organization.",
    ),
]


def add_threat_sources(apps, schema_editor):
    ThreatSource = apps.get_model("threats", "ThreatSource")
    for slug, name, description in THREAT_SOURCES:
        ThreatSource.objects.get_or_create(
            slug=slug, defaults={"name": name, "description": description}
        )


class Migration(migrations.Migration):
    dependencies = [("threats", "0001_initial")]
    operations = [migrations.RunPython(add_threat_sources, migrations.RunPython.noop)]
