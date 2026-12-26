"""Rows every threat model carries from the moment it exists.

A threat model always has at least one blueprint and one state row (the threat
counter and the document version). The API, the seed command, the importers and
many tests create models with ``ThreatModel.objects.create`` directly, so both
are created here, on save.

The default blueprint takes the model's name. When the model is renamed, a
blueprint still carrying the old name follows it, so the first name does not
outlive the model (S6).
"""

from django.db.models.signals import post_save, pre_save
from django.dispatch import receiver

from .models import Blueprint, ThreatModel, ThreatModelState


@receiver(pre_save, sender=ThreatModel)
def remember_previous_name(sender, instance, **kwargs):
    if instance.pk is None:
        instance._previous_name = None
        return
    instance._previous_name = (
        ThreatModel.objects.filter(pk=instance.pk)
        .values_list("name", flat=True)
        .first()
    )


@receiver(post_save, sender=ThreatModel)
def ensure_default_rows(sender, instance, created, **kwargs):
    if created:
        if not Blueprint.objects.filter(threat_model=instance).exists():
            Blueprint.objects.create(threat_model=instance, name=instance.name)
        ThreatModelState.objects.get_or_create(threat_model=instance)
        # An item's first model is its main one, until someone picks another.
        has_main = ThreatModel.objects.filter(
            portfolio_item_id=instance.portfolio_item_id, is_main=True
        ).exists()
        if not has_main:
            ThreatModel.objects.filter(pk=instance.pk).update(is_main=True)
            instance.is_main = True
        return

    previous_name = getattr(instance, "_previous_name", None)
    if previous_name and previous_name != instance.name:
        Blueprint.objects.filter(threat_model=instance, name=previous_name).update(
            name=instance.name
        )
