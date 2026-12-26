-- Phase 05.5: private Java 1 learning progress; no migration of browser data.
-- The backend derives identity from a verified session and supplies it locally
-- inside a transaction. Bit n-1 is the completion flag for item n.
CREATE TABLE masar.student_learning_progress (
    user_id uuid PRIMARY KEY REFERENCES masar.student_profiles(user_id) ON DELETE CASCADE,
    revision integer NOT NULL DEFAULT 0,
    completed_chapters_mask smallint NOT NULL DEFAULT 0,
    passed_labs_mask smallint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT student_learning_revision_valid CHECK (revision BETWEEN 0 AND 2147483647),
    CONSTRAINT student_learning_chapters_valid CHECK (completed_chapters_mask BETWEEN 0 AND 127),
    CONSTRAINT student_learning_labs_valid CHECK (passed_labs_mask BETWEEN 0 AND 255)
);

CREATE TRIGGER student_learning_timestamp
BEFORE UPDATE ON masar.student_learning_progress
FOR EACH ROW EXECUTE FUNCTION masar.update_student_profile_timestamp();

ALTER TABLE masar.student_learning_progress ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE masar.student_learning_progress FROM PUBLIC, masar_runtime;
GRANT SELECT ON masar.student_learning_progress TO masar_runtime;
GRANT INSERT (user_id) ON masar.student_learning_progress TO masar_runtime;
GRANT UPDATE (revision, completed_chapters_mask, passed_labs_mask)
ON masar.student_learning_progress TO masar_runtime;

CREATE POLICY student_learning_select ON masar.student_learning_progress
FOR SELECT TO masar_runtime
USING (user_id::text = nullif(current_setting('masar.user_id', true), ''));

CREATE POLICY student_learning_insert ON masar.student_learning_progress
FOR INSERT TO masar_runtime
WITH CHECK (user_id::text = nullif(current_setting('masar.user_id', true), ''));

CREATE POLICY student_learning_update ON masar.student_learning_progress
FOR UPDATE TO masar_runtime
USING (user_id::text = nullif(current_setting('masar.user_id', true), ''))
WITH CHECK (user_id::text = nullif(current_setting('masar.user_id', true), ''));

-- Explicitly revoke API roles' defaults and fail closed if an effective grant
-- remains (for example through an inherited role). No direct provider access.
DO $$
DECLARE api_role text;
BEGIN
    FOR api_role IN SELECT rolname FROM pg_roles
        WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE masar.student_learning_progress FROM %I', api_role);
        IF has_table_privilege(api_role, 'masar.student_learning_progress',
              'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
           OR has_any_column_privilege(api_role, 'masar.student_learning_progress',
              'SELECT,INSERT,UPDATE,REFERENCES') THEN
            RAISE EXCEPTION 'Unexpected public API learning progress privilege';
        END IF;
    END LOOP;
END;
$$;

-- Our runtime must remain a restricted non-owner without memberships allowing
-- SET ROLE into a more privileged role.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_roles
        WHERE rolname = 'masar_runtime'
          AND (rolsuper OR rolcreaterole OR rolcreatedb OR rolbypassrls OR rolreplication OR rolinherit)
    ) OR EXISTS (
        SELECT 1 FROM pg_auth_members m
        JOIN pg_roles r ON r.oid = m.member
        WHERE r.rolname = 'masar_runtime'
    ) OR EXISTS (
        SELECT 1 FROM pg_class c
        JOIN pg_roles r ON r.oid = c.relowner
        WHERE c.oid = 'masar.student_learning_progress'::regclass
          AND r.rolname = 'masar_runtime'
    ) THEN
        RAISE EXCEPTION 'Unexpected learning progress runtime role privileges';
    END IF;

    UPDATE masar.schema_state SET version = 4 WHERE id = 1 AND version = 3;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unexpected database schema version';
    END IF;
END;
$$;
