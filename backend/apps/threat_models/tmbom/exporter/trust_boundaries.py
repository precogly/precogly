"""``threats.trustBoundaries[]``.

One entry per boundary of type ``trust``, with its own refId. ``trustLevel`` is
written only when both zones have a level, and is then the lower of the two
mapped by fixed ranges. ``threatsAtBoundary`` and ``controlsAtBoundary`` come
from the threats that target the boundary.
"""

from django.db.models import Q

from apps.threats.models import InstanceThreatTarget, ThreatControlLink

from ..refs import RefRegistry
from ..spec_values import trust_level_name
from .use_cases import unique


def export_trust_boundaries(threat_model, refs: RefRegistry) -> list[dict]:
    entries = []
    boundaries = (
        threat_model.boundaries.filter(boundary_type="trust")
        .select_related("zone_a", "zone_b")
        .order_by("id")
    )
    for boundary in boundaries:
        entry = {
            "refId": refs.part(boundary, "trust"),
            "boundary": refs.ref(boundary),
        }
        if boundary.label:
            entry["name"] = boundary.label
        if boundary.description:
            entry["description"] = boundary.description
        levels = [boundary.zone_a.trust_level, boundary.zone_b.trust_level]
        if all(level is not None for level in levels):
            entry["trustLevel"] = trust_level_name(min(levels))
        threats = [
            refs.ref(row.threat)
            for row in InstanceThreatTarget.objects.filter(boundary=boundary)
            .select_related("threat")
            .order_by("threat__number")
        ]
        if threats:
            entry["threatsAtBoundary"] = threats
        controls = [
            refs.ref(link.control)
            for link in ThreatControlLink.objects.filter(
                Q(targets__isnull=True) | Q(targets__boundary=boundary),
                threat__targets__boundary=boundary,
            )
            .select_related("control")
            .order_by("control__number")
        ]
        if controls:
            entry["controlsAtBoundary"] = unique(controls)
        entries.append(entry)
    return entries
