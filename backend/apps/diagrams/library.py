"""Which library component a diagram node means.

A node names a component by ``component_ref`` (``aws/s3``, or ``s3``) or by the
technology someone typed. Several versions of a pack can be in the library, so
the version the portfolio item uses comes first, then the version the diagram's
template came with, then the newest one.
"""

from apps.packs.demo_packs import is_demo_pack
from apps.packs.placement import packs_of_item
from apps.systems.models import ComponentLibrary


class ComponentFinder:
    """Finds library components for one threat model."""

    def __init__(self, threat_model=None, template_pack=None):
        packs = (
            packs_of_item(threat_model.portfolio_item_id).values()
            if threat_model is not None
            else ()
        )
        self.packs = list(packs)
        self._set_here = {pack.pk for pack in self.packs}
        self._template_pack = template_pack

    def _pick(self, candidates):
        """One row when several match, and the same one every time. A full pack
        comes before the demo pack that has the same component."""
        template_id = self._template_pack.pk if self._template_pack else None
        return min(
            candidates.select_related("source_pack"),
            key=lambda row: (
                row.source_pack_id not in self._set_here,
                row.source_pack_id != template_id,
                is_demo_pack(row.source_pack.slug),
                [-part for part in row.source_pack.version_key] + [1],
                row.pk,
            ),
            default=None,
        )

    def by_ref(self, component_ref):
        if not isinstance(component_ref, str) or not component_ref:
            return None
        pack_slug, separator, slug = component_ref.partition("/")
        if separator:
            return self._pick(
                ComponentLibrary.objects.filter(source_pack__slug=pack_slug, slug=slug)
            )
        entries = ComponentLibrary.objects.filter(slug=component_ref)
        if self._template_pack is not None:
            # A bare ref in a template means the template's own pack.
            own = self._pick(entries.filter(source_pack__slug=self._template_pack.slug))
            if own is not None:
                return own
        return self._pick(entries)

    def by_technology(self, technology, category=None):
        """By slug, then name, then part of the name."""
        if not isinstance(technology, str) or not technology:
            return None
        entries = ComponentLibrary.objects.all()
        if category:
            entries = entries.filter(category=category)
        for lookup in ("slug", "name__iexact", "name__icontains"):
            found = self._pick(entries.filter(**{lookup: technology}))
            if found is not None:
                return found
        return None
