from django.apps import AppConfig


class CoreConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "apps.core"
    verbose_name = "Core"

    def ready(self):
        # Importing registers the checks and the lockout signal receiver.
        from apps.core import checks, lockout  # noqa: F401
