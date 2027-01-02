"""What goes when a threat or one of its targets is deleted.

Written as delete handlers so the rules hold whichever path deletes the row:
the API, a diagram save, a blueprint delete or a cascade.

- A threat goes with its last target, unless it applies to the whole system.
- A vulnerability goes with its last threat.
- The requirement a threat saved stays, and remembers where it came from.

A control always stays: a person chose it.
"""

from django.db.models.signals import post_delete, pre_delete
from django.dispatch import receiver
from django.utils import timezone


def _origin_model(origin):
    """The model class of a delete's origin (an instance or a queryset)."""
    if origin is None:
        return None
    return getattr(origin, "model", None) or type(origin)


def _model_is_going(origin) -> bool:
    from apps.organizations.models import Organization
    from apps.threat_models.models import ThreatModel

    return _origin_model(origin) in (ThreatModel, Organization)


@receiver(post_delete, sender="threats.InstanceThreatTarget")
def delete_threat_that_lost_its_last_target(sender, instance, origin=None, **kwargs):
    from apps.threats.models import InstanceThreat

    if _origin_model(origin) is InstanceThreat or _model_is_going(origin):
        return
    threat = InstanceThreat.objects.filter(pk=instance.threat_id).first()
    if threat is None or threat.whole_system or threat.targets.exists():
        return
    threat.delete()


@receiver(pre_delete, sender="threats.InstanceThreat")
def keep_origin_of_saved_requirement(sender, instance, **kwargs):
    from apps.compliance.models import StandardRequirement

    StandardRequirement.objects.filter(source_threat_id=instance.pk).update(
        source_label=f"{instance.display_number} · {instance.threat_model.name}",
        source_deleted_at=timezone.now(),
    )


@receiver(post_delete, sender="threats.InstanceThreat")
def delete_vulnerabilities_without_threats(sender, instance, origin=None, **kwargs):
    from apps.threats.models import ThreatModelVulnerability

    if _model_is_going(origin):
        return
    ThreatModelVulnerability.objects.filter(
        threat_model_id=instance.threat_model_id, threats__isnull=True
    ).delete()
