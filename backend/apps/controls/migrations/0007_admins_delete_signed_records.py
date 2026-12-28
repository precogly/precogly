"""An Admin can delete an item with what was signed in it.

Changing a signed record stays impossible. Deleting one is refused too, except
inside ``apps.core.signed_records.deleting_signed_records()``, which sets
``precogly.deletes_signed`` for that piece of one transaction.
"""

from django.db import migrations

VERSION_GUARD = """
CREATE OR REPLACE FUNCTION keep_signed_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    {allow}
    IF old.state IN ('attested', 'approved') THEN
        RAISE EXCEPTION 'A signed version never changes'
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN CASE WHEN tg_op = 'DELETE' THEN old ELSE new END;
END $$;
"""

ASSESSMENT_GUARD = """
CREATE OR REPLACE FUNCTION keep_approved_assessment() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    {allow}
    IF old.status IN ('approved', 'superseded') THEN
        IF tg_op = 'UPDATE' AND old.status = 'approved' AND new.status = 'superseded'
           AND to_jsonb(old) - 'status' - 'updated_at'
             = to_jsonb(new) - 'status' - 'updated_at' THEN
            RETURN new;
        END IF;
        RAISE EXCEPTION 'An approved assessment never changes'
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN CASE WHEN tg_op = 'DELETE' THEN old ELSE new END;
END $$;
"""

ASSESSMENT_PART_GUARD = """
CREATE OR REPLACE FUNCTION keep_approved_assessment_part() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    parent_ids bigint[];
    part_key text := tg_argv[0];
BEGIN
    {allow}
    IF tg_op <> 'INSERT' THEN
        parent_ids := parent_ids || (to_jsonb(old) ->> part_key)::bigint;
    END IF;
    IF tg_op <> 'DELETE' THEN
        parent_ids := parent_ids || (to_jsonb(new) ->> part_key)::bigint;
    END IF;
    IF EXISTS (
        SELECT 1 FROM risks_riskassessment
        WHERE id = ANY (parent_ids) AND status IN ('approved', 'superseded')
    ) THEN
        RAISE EXCEPTION 'An approved assessment never changes'
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN CASE WHEN tg_op = 'DELETE' THEN old ELSE new END;
END $$;
"""

ALLOW_ADMIN_DELETE = """
    IF tg_op = 'DELETE' AND current_setting('precogly.deletes_signed', true) = 'on' THEN
        RETURN old;
    END IF;
"""

GUARDS = VERSION_GUARD + ASSESSMENT_GUARD + ASSESSMENT_PART_GUARD


class Migration(migrations.Migration):
    dependencies = [("controls", "0006_computed_status")]

    operations = [
        migrations.RunSQL(
            GUARDS.replace("{allow}", ALLOW_ADMIN_DELETE),
            GUARDS.replace("{allow}", ""),
        ),
    ]
