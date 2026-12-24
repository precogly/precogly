"""Exercise PostgreSQL's permission checks using a separate application login."""

import os
from unittest.mock import patch

import psycopg
import pytest
from django.apps import apps
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.db import connection, models
from django.test.utils import isolate_apps


@pytest.mark.skipif(
    not os.environ.get("PRECOGLY_APP_PASSWORD"),
    reason="Requires the Compose roles and an owner-run test database",
)
@pytest.mark.django_db(transaction=True)
@isolate_apps()
def test_audit_permissions():
    class AuditEvent(models.Model):
        event = models.TextField()

        class Meta:
            app_label = "audit"
            db_table = "test_audit_event"

    with connection.schema_editor() as editor:
        editor.create_model(AuditEvent)
    try:
        with connection.cursor() as cursor:
            cursor.execute("GRANT ALL ON test_audit_event TO precogly_app")
            cursor.execute(
                "CREATE TRIGGER check_event BEFORE UPDATE ON test_audit_event "
                "FOR EACH ROW EXECUTE FUNCTION suppress_redundant_updates_trigger()"
            )
        with patch.object(apps, "get_models", return_value=[AuditEvent, Group]):
            call_command("grant_app_access")

        params = connection.get_connection_params()
        params.update(user="precogly_app", password=os.environ["PRECOGLY_APP_PASSWORD"])
        with psycopg.connect(**params, autocommit=True) as app:
            app.execute("INSERT INTO auth_group (name) VALUES ('reviewers')")
            app.execute(
                "UPDATE auth_group SET name = 'editors' WHERE name = 'reviewers'"
            )
            assert (
                app.execute("DELETE FROM auth_group WHERE name = 'editors'").rowcount
                == 1
            )
            app.execute("INSERT INTO test_audit_event (event) VALUES ('login')")
            for statement in (
                "UPDATE test_audit_event SET event = 'changed'",
                "DELETE FROM test_audit_event",
                "TRUNCATE test_audit_event",
                "DROP TRIGGER check_event ON test_audit_event",
                "SET session_replication_role = replica",
                "SET ROLE precogly_owner",
            ):
                with pytest.raises(psycopg.errors.InsufficientPrivilege):
                    app.execute(statement)
            assert app.execute("SELECT event FROM test_audit_event").fetchall() == [
                ("login",)
            ]
    finally:
        with connection.schema_editor() as editor:
            editor.delete_model(AuditEvent)
