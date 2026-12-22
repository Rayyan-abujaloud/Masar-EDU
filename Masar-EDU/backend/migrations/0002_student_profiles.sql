-- Phase 05.3: private student profiles.
-- Identity is established by the trusted authentication backend.

CREATE TABLE masar.student_profiles (
    user_id uuid PRIMARY KEY,

    display_name text NOT NULL DEFAULT '',
    locale text NOT NULL DEFAULT 'ar',

    role text NOT NULL DEFAULT 'student',

    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),

    CONSTRAINT student_profiles_display_name_valid
        CHECK (
            char_length(display_name) <= 80
            AND display_name = btrim(display_name)
            AND display_name !~ '[[:cntrl:]]'
        ),

    CONSTRAINT student_profiles_locale_valid
        CHECK (locale IN ('ar', 'en')),

    CONSTRAINT student_profiles_role_valid
        CHECK (role = 'student')
);

-- Maintain timestamps on the database side.

CREATE FUNCTION masar.update_student_profile_timestamp()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
    NEW.updated_at := statement_timestamp();
    RETURN NEW;
END;
$$;

CREATE TRIGGER student_profiles_timestamp
BEFORE UPDATE ON masar.student_profiles
FOR EACH ROW
EXECUTE FUNCTION masar.update_student_profile_timestamp();

-- Explicit privilege restrictions.

REVOKE ALL ON TABLE masar.student_profiles FROM PUBLIC;
REVOKE ALL ON TABLE masar.student_profiles FROM masar_runtime;

REVOKE ALL ON FUNCTION
    masar.update_student_profile_timestamp()
    FROM PUBLIC, masar_runtime;

ALTER TABLE masar.student_profiles
    ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON masar.student_profiles
    TO masar_runtime;

GRANT INSERT (user_id)
    ON masar.student_profiles
    TO masar_runtime;

GRANT UPDATE (display_name, locale)
    ON masar.student_profiles
    TO masar_runtime;

-- A trusted backend transaction supplies the verified user UUID.

CREATE POLICY student_profile_select
ON masar.student_profiles
FOR SELECT
TO masar_runtime
USING (
    user_id::text =
    nullif(current_setting('masar.user_id', true), '')
);

CREATE POLICY student_profile_insert
ON masar.student_profiles
FOR INSERT
TO masar_runtime
WITH CHECK (
    user_id::text =
    nullif(current_setting('masar.user_id', true), '')
);

CREATE POLICY student_profile_update
ON masar.student_profiles
FOR UPDATE
TO masar_runtime
USING (
    user_id::text =
    nullif(current_setting('masar.user_id', true), '')
)
WITH CHECK (
    user_id::text =
    nullif(current_setting('masar.user_id', true), '')
);

-- No direct access through Supabase public API roles.

DO $$
DECLARE api_role text;
BEGIN
    FOR api_role IN
        SELECT rolname
        FROM pg_roles
        WHERE rolname IN (
            'anon',
            'authenticated',
            'service_role'
        )
    LOOP
        EXECUTE format(
            'REVOKE ALL ON TABLE masar.student_profiles FROM %I',
            api_role
        );

        EXECUTE format(
            'REVOKE ALL ON FUNCTION masar.update_student_profile_timestamp() FROM %I',
            api_role
        );
    END LOOP;
END;
$$;

-- Advance the schema version only from the expected baseline.

DO $$
BEGIN
    UPDATE masar.schema_state
    SET version = 2
    WHERE id = 1 AND version = 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unexpected database schema version';
    END IF;
END;
$$;
