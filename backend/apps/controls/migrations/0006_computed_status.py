"""The computed answers, as database views.

One definition each of "available", "verified", "met", "exposed" and "how much
do the controls lower this risk", used by every page, API call and export
through ``apps.controls.status``. Nothing here is stored. The words are those of
the design: verified, failing, not-checked, not-applicable, met, no-control.
"""

from django.db import migrations

CREATE_VIEWS = """
CREATE VIEW status_item_ancestor AS
WITH RECURSIVE tree AS (
    SELECT id AS item_id, id AS ancestor_id, parent_id AS next_id
    FROM systems_portfolioitem
    UNION ALL
    SELECT tree.item_id, item.id, item.parent_id
    FROM tree JOIN systems_portfolioitem item ON item.id = tree.next_id
)
SELECT item_id, ancestor_id FROM tree;

-- Controls ------------------------------------------------------------------

CREATE VIEW status_control_opted_out AS
SELECT DISTINCT line.item_id, opt_out.control_id
FROM controls_inheritanceoptout opt_out
JOIN status_item_ancestor line ON line.ancestor_id = opt_out.portfolio_item_id
WHERE opt_out.control_id IS NOT NULL
  AND opt_out.state = 'approved' AND opt_out.ended_at IS NULL;

CREATE VIEW status_available_control AS
SELECT line.item_id, control.id AS control_id
FROM controls_control control
JOIN status_item_ancestor line ON line.ancestor_id = control.portfolio_item_id
WHERE NOT EXISTS (
    SELECT 1 FROM status_control_opted_out opted
    WHERE opted.item_id = line.item_id AND opted.control_id = control.id
);

-- A pass clears a failure only if its evidence was added after the failure was
-- recorded, and counts only if it was added after the control last left
-- Implemented.
CREATE VIEW status_control AS
WITH result AS (
    SELECT target.control_id,
           max(record.reviewed_at) FILTER (WHERE target.outcome = 'fail') AS failed_at,
           max(record.added_at) FILTER (WHERE target.outcome = 'pass') AS passed_at
    FROM controls_evidencetarget target
    JOIN controls_evidencerecord record ON record.id = target.record_id
    WHERE record.state = 'reviewed' AND target.control_id IS NOT NULL
    GROUP BY target.control_id
)
SELECT control.id AS control_id, control.portfolio_item_id AS item_id,
       control.status, control.effectiveness, result.passed_at,
       CASE
           WHEN control.status IN ('rejected', 'decommissioned') THEN 'not-applicable'
           WHEN result.failed_at IS NOT NULL
                AND (result.passed_at IS NULL OR result.passed_at <= result.failed_at)
               THEN 'failing'
           WHEN control.status <> 'implemented' OR result.passed_at IS NULL
                OR result.passed_at <= control.left_implemented_at
               THEN 'not-checked'
           ELSE 'verified'
       END AS verification
FROM controls_control control
LEFT JOIN result ON result.control_id = control.id;

-- Requirements --------------------------------------------------------------

-- The same requirement in two versions of a framework has one key, so links,
-- opt-outs and tests on one count for the other when its text did not change.
CREATE VIEW status_requirement_key AS
SELECT requirement.id AS requirement_id,
       CASE WHEN framework.id IS NULL THEN 'R' || requirement.id
            ELSE framework.slug || '|' || requirement.section_code || '|'
                 || requirement.text_digest
       END AS same_key,
       requirement.closed_at
FROM compliance_standardrequirement requirement
LEFT JOIN compliance_standardframework framework
       ON framework.id = requirement.framework_id;

CREATE FUNCTION status_applicable_requirements(scope bigint[])
RETURNS TABLE (item_id bigint, requirement_id bigint) LANGUAGE sql STABLE AS $$
    WITH line AS MATERIALIZED (
        SELECT * FROM status_item_ancestor ancestor WHERE ancestor.item_id = ANY (scope)
    )
    SELECT line.item_id, requirement.id
    FROM compliance_itemframework chosen
    JOIN line ON line.ancestor_id = chosen.portfolio_item_id
    JOIN compliance_standardrequirement requirement
      ON requirement.framework_id = chosen.framework_id
    WHERE chosen.includes_all
    UNION
    SELECT line.item_id, subset.standardrequirement_id
    FROM compliance_itemframework chosen
    JOIN line ON line.ancestor_id = chosen.portfolio_item_id
    JOIN compliance_itemframework_requirements subset
      ON subset.itemframework_id = chosen.id
    WHERE NOT chosen.includes_all
    UNION
    SELECT requirement.portfolio_item_id, requirement.id
    FROM compliance_standardrequirement requirement
    WHERE requirement.portfolio_item_id = ANY (scope)
    UNION
    SELECT line.item_id, requirement.id
    FROM compliance_standardrequirement requirement
    JOIN line ON line.ancestor_id = requirement.portfolio_item_id
    WHERE requirement.source IN ('written', 'test')
$$;

CREATE FUNCTION status_requirements(scope bigint[])
RETURNS TABLE (item_id bigint, requirement_id bigint, status text, opted_out boolean)
LANGUAGE sql STABLE AS $$
WITH line AS MATERIALIZED (
    SELECT * FROM status_item_ancestor ancestor WHERE ancestor.item_id = ANY (scope)
), keys AS MATERIALIZED (
    SELECT * FROM status_requirement_key
), applies AS MATERIALIZED (
    SELECT * FROM status_applicable_requirements(scope)
), opted_control AS MATERIALIZED (
    SELECT DISTINCT line.item_id, opt_out.control_id
    FROM controls_inheritanceoptout opt_out
    JOIN line ON line.ancestor_id = opt_out.portfolio_item_id
    WHERE opt_out.control_id IS NOT NULL
      AND opt_out.state = 'approved' AND opt_out.ended_at IS NULL
), opted_requirement AS MATERIALIZED (
    SELECT DISTINCT line.item_id, keys.same_key
    FROM controls_inheritanceoptout opt_out
    JOIN line ON line.ancestor_id = opt_out.portfolio_item_id
    JOIN keys ON keys.requirement_id = opt_out.requirement_id
    WHERE opt_out.state = 'approved' AND opt_out.ended_at IS NULL
), control_states AS MATERIALIZED (
    SELECT * FROM status_control
), worst AS MATERIALIZED (
    SELECT line.item_id, keys.same_key,
           min(CASE state.verification WHEN 'failing' THEN 0
                                       WHEN 'not-checked' THEN 1 ELSE 2 END) AS rank
    FROM controls_controlrequirement link
    JOIN keys ON keys.requirement_id = link.requirement_id
    JOIN line ON line.ancestor_id = link.portfolio_item_id
    JOIN control_states state ON state.control_id = link.control_id
    JOIN line owner ON owner.item_id = line.item_id AND owner.ancestor_id = state.item_id
    LEFT JOIN opted_control opted
           ON opted.item_id = line.item_id AND opted.control_id = link.control_id
    WHERE opted.control_id IS NULL
      AND state.status NOT IN ('recommended', 'rejected', 'decommissioned')
    GROUP BY line.item_id, keys.same_key
), tested AS MATERIALIZED (
    SELECT record.portfolio_item_id AS item_id, keys.same_key,
           max(record.reviewed_at) FILTER (WHERE target.outcome = 'fail') AS failed_at,
           max(record.added_at) FILTER (WHERE target.outcome = 'pass') AS passed_at
    FROM controls_evidencetarget target
    JOIN controls_evidencerecord record ON record.id = target.record_id
    JOIN keys ON keys.requirement_id = target.requirement_id
    WHERE record.state = 'reviewed' AND record.portfolio_item_id = ANY (scope)
    GROUP BY record.portfolio_item_id, keys.same_key
)
SELECT applies.item_id, applies.requirement_id,
       CASE
           WHEN keys.closed_at IS NOT NULL OR opted.same_key IS NOT NULL
               THEN 'not-applicable'
           WHEN tested.failed_at IS NOT NULL
                AND (tested.passed_at IS NULL OR tested.passed_at <= tested.failed_at)
               THEN 'failing'
           WHEN worst.rank IS NULL THEN 'no-control'
           WHEN worst.rank = 0 THEN 'failing'
           WHEN worst.rank = 1 THEN 'not-checked'
           ELSE 'met'
       END,
       opted.same_key IS NOT NULL
FROM applies
JOIN keys ON keys.requirement_id = applies.requirement_id
LEFT JOIN opted_requirement opted
       ON opted.item_id = applies.item_id AND opted.same_key = keys.same_key
LEFT JOIN worst ON worst.item_id = applies.item_id AND worst.same_key = keys.same_key
LEFT JOIN tested ON tested.item_id = applies.item_id AND tested.same_key = keys.same_key
$$;

-- Threats and risks ---------------------------------------------------------

-- The controls that count for a threat: past Recommended, not stopped, and
-- still available to the threat's item.
CREATE VIEW status_counted_threat_control AS
SELECT link.threat_id, link.control_id, state.status, state.verification,
       state.effectiveness
FROM threats_threatcontrollink link
JOIN threats_instancethreat threat ON threat.id = link.threat_id
JOIN threat_models_threatmodel model ON model.id = threat.threat_model_id
JOIN status_control state ON state.control_id = link.control_id
JOIN status_available_control available
  ON available.control_id = link.control_id
 AND available.item_id = model.portfolio_item_id
WHERE state.status NOT IN ('recommended', 'rejected', 'decommissioned');

CREATE VIEW status_threat AS
SELECT threat.id AS threat_id, threat.threat_model_id,
       CASE
           WHEN threat.triage_status NOT IN ('open', 'mitigate') THEN NULL
           WHEN count(counted.control_id) FILTER (WHERE counted.status <> 'proposed') = 0
                OR bool_or(counted.verification = 'failing') THEN 'exposed'
           WHEN bool_and(counted.verification = 'verified') THEN 'mitigated'
           ELSE 'being-addressed'
       END AS status
FROM threats_instancethreat threat
LEFT JOIN status_counted_threat_control counted ON counted.threat_id = threat.id
GROUP BY threat.id;

-- How far a control lowers a likelihood: 0 to 1.
CREATE VIEW status_control_share AS
SELECT control_id, item_id, status,
       CASE
           WHEN verification = 'failing' OR status <> 'implemented' THEN 0
           WHEN effectiveness IS NOT NULL THEN effectiveness
           WHEN verification = 'verified' THEN 1
           ELSE 0.7
       END AS share
FROM status_control;

-- The weakest control that counts for each risk. A linked threat with no
-- control that counts makes it 0. A risk without a row has nothing that counts.
CREATE VIEW status_risk_share AS
WITH counted AS (
    SELECT link.risk_id, min(coalesce(control.share, 0)) AS share
    FROM risks_riskthreat link
    JOIN threats_instancethreat threat
      ON threat.id = link.threat_id AND threat.triage_status IN ('open', 'mitigate')
    JOIN threat_models_threatmodel model
      ON model.id = threat.threat_model_id AND model.retired_at IS NULL
    LEFT JOIN status_counted_threat_control counted_control
           ON counted_control.threat_id = threat.id
    LEFT JOIN status_control_share control
           ON control.control_id = counted_control.control_id
    GROUP BY link.risk_id
    UNION ALL
    SELECT response.risk_id, min(control.share)
    FROM risks_riskresponsecontrol link
    JOIN risks_riskresponse response
      ON response.id = link.response_id AND response.strategy = 'reduce'
    JOIN risks_risk risk ON risk.id = response.risk_id
    JOIN status_control_share control ON control.control_id = link.control_id
    WHERE control.status NOT IN ('recommended', 'rejected', 'decommissioned')
      AND EXISTS (
          SELECT 1 FROM status_item_ancestor line
          WHERE (line.item_id = risk.portfolio_item_id
                 AND line.ancestor_id = control.item_id)
             OR (line.item_id = control.item_id
                 AND line.ancestor_id = risk.portfolio_item_id)
      )
      AND NOT EXISTS (
          SELECT 1 FROM status_control_opted_out opted
          WHERE opted.item_id = risk.portfolio_item_id
            AND opted.control_id = control.control_id
      )
    GROUP BY response.risk_id
)
SELECT risk_id, min(share) AS share FROM counted GROUP BY risk_id;
"""

DROP_VIEWS = """
DROP VIEW status_risk_share, status_control_share, status_threat,
          status_counted_threat_control;
DROP FUNCTION status_requirements(bigint[]);
DROP FUNCTION status_applicable_requirements(bigint[]);
DROP VIEW status_requirement_key, status_control, status_available_control,
          status_control_opted_out, status_item_ancestor;
"""

# What someone signed never changes and is never deleted, whichever code asks.
CREATE_TRIGGERS = """
CREATE FUNCTION keep_signed_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF old.state IN ('attested', 'approved') THEN
        RAISE EXCEPTION 'A signed version never changes'
            USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN CASE WHEN tg_op = 'DELETE' THEN old ELSE new END;
END $$;
CREATE TRIGGER keep_signed_version BEFORE UPDATE OR DELETE
    ON threat_models_threatmodelversion
    FOR EACH ROW EXECUTE FUNCTION keep_signed_version();

CREATE FUNCTION keep_approved_assessment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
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
CREATE TRIGGER keep_approved_assessment BEFORE UPDATE OR DELETE
    ON risks_riskassessment
    FOR EACH ROW EXECUTE FUNCTION keep_approved_assessment();

CREATE FUNCTION keep_approved_assessment_part() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    parent_ids bigint[];
    part_key text := tg_argv[0];
BEGIN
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
CREATE TRIGGER keep_approved_assessment_part BEFORE INSERT OR UPDATE OR DELETE
    ON risks_riskassessmentrisk
    FOR EACH ROW EXECUTE FUNCTION keep_approved_assessment_part('assessment_id');
"""

DROP_TRIGGERS = """
DROP TRIGGER keep_approved_assessment_part ON risks_riskassessmentrisk;
DROP TRIGGER keep_approved_assessment ON risks_riskassessment;
DROP TRIGGER keep_signed_version ON threat_models_threatmodelversion;
DROP FUNCTION keep_approved_assessment_part();
DROP FUNCTION keep_approved_assessment();
DROP FUNCTION keep_signed_version();
"""


class Migration(migrations.Migration):
    dependencies = [
        ("compliance", "0002_initial"),
        ("controls", "0005_initial"),
        ("risks", "0003_initial"),
        ("systems", "0002_initial"),
        ("threat_models", "0002_initial"),
        ("threats", "0002_threat_sources"),
    ]

    operations = [
        migrations.RunSQL(CREATE_VIEWS, DROP_VIEWS),
        migrations.RunSQL(CREATE_TRIGGERS, DROP_TRIGGERS),
    ]
