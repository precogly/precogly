"""Apply runtime privileges as the schema owner after migrate."""

from django.apps import apps
from django.core.management.base import BaseCommand
from django.db import connection, transaction
from psycopg import sql


class Command(BaseCommand):
    help = "Grant precogly_app access to Django tables, keeping audit rows append-only."

    @transaction.atomic
    def handle(self, **options):
        event_models = ()
        if apps.is_installed("pghistory"):
            from pghistory.models import Event

            event_models = (Event,)

        with connection.cursor() as cursor:
            cursor.execute("GRANT SELECT ON django_migrations TO precogly_app")
            for model in apps.get_models(include_auto_created=True):
                meta = model._meta
                if not meta.can_migrate(connection):
                    continue

                table = sql.Identifier(meta.db_table)
                if meta.label_lower == "audit.auditevent" or issubclass(
                    model, event_models
                ):
                    # Remove any wider grants left by an earlier deployment.
                    cursor.execute(
                        sql.SQL("REVOKE ALL ON {} FROM PUBLIC, precogly_app").format(
                            table
                        )
                    )
                    grant = sql.SQL("GRANT SELECT, INSERT ON {} TO precogly_app")
                else:
                    grant = sql.SQL(
                        "GRANT SELECT, INSERT, UPDATE, DELETE ON {} TO precogly_app"
                    )
                cursor.execute(grant.format(table))

            cursor.execute(
                "GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO precogly_app"
            )
