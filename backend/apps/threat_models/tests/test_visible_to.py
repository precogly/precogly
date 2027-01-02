"""Who may read which threat models.

``ThreatModelQuerySet.visible_to`` is the entire read boundary: a person reads
the models of every item where their level on Threat Models is at least Read.
"""

from django.contrib.auth import get_user_model
from django.test import TestCase

from apps.organizations.testing import (
    add_member,
    add_to_unit,
    make_item,
    make_organization,
    make_unit,
    root_item,
    root_unit,
)
from apps.threat_models.models import ThreatModel

User = get_user_model()


def names(queryset):
    return sorted(model.name for model in queryset)


class VisibleToTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.organization = make_organization("Kestrel")
        cls.platform = make_unit(root_unit(cls.organization), "Platform")
        cls.payments = make_unit(root_unit(cls.organization), "Payments")
        root = root_item(cls.organization)
        cls.ingest = make_item(root, "Ingest", cls.platform)
        cls.vault = make_item(root, "Vault", cls.payments)
        for item, name in (
            (root, "Shared platform"),
            (cls.ingest, "Ingest pipeline"),
            (cls.vault, "Card vault"),
        ):
            ThreatModel.objects.create(portfolio_item=item, name=name)

    def account(self, email="someone@kestrel.test"):
        return User.objects.create_user(email=email, password="testpass123")

    def seen_by(self, user):
        return names(ThreatModel.objects.visible_to(user))

    def test_an_ou_member_reads_only_what_the_ou_reaches(self):
        user = self.account()
        add_to_unit(self.platform, user)
        self.assertEqual(self.seen_by(user), ["Ingest pipeline"])

    def test_the_root_ou_reads_everything(self):
        user = self.account()
        add_member(self.organization, user, "auditor")
        self.assertEqual(
            self.seen_by(user), ["Card vault", "Ingest pipeline", "Shared platform"]
        )

    def test_invisible_on_threat_models_reads_none(self):
        user = self.account()
        add_to_unit(self.platform, user, threat_models_level=0)
        self.assertEqual(self.seen_by(user), [])

    def test_the_admin_setting_alone_reads_nothing(self):
        user = self.account()
        member = self.organization.members.create(user=user, is_admin=True)
        self.assertTrue(member.is_admin)
        self.assertEqual(self.seen_by(user), [])

    def test_an_account_in_no_ou_reads_nothing(self):
        self.assertEqual(self.seen_by(self.account()), [])
