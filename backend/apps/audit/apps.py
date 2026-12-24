from django.apps import AppConfig
from django.contrib.auth.signals import (
    user_logged_in,
    user_logged_out,
    user_login_failed,
)


class AuditConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.audit"
    verbose_name = "Audit"

    def ready(self):
        # Imported here, not at the top: the receivers' module imports the
        # AuditEvent model, which cannot load until every app's config has.
        from apps.audit.signals import record_failed_logon, record_logoff, record_logon

        user_logged_in.connect(record_logon)
        user_login_failed.connect(record_failed_logon)
        user_logged_out.connect(record_logoff)
