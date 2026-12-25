-- Phase 05.4: optional private student profile details, separate from identity.
-- The profile row is created lazily; existing student_profiles are untouched.
CREATE TABLE masar.student_profile_details (
    user_id uuid PRIMARY KEY REFERENCES masar.student_profiles(user_id) ON DELETE CASCADE,
    university text,
    major text,
    bio text,
    learning_goal text,
    academic_year integer,
    programming_level text,
    weekly_goal_minutes integer,
    learning_format text,
    preferred_languages text[] NOT NULL DEFAULT '{}'::text[],
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT student_details_university_valid CHECK (university IS NULL OR (char_length(university) BETWEEN 1 AND 120 AND university = btrim(university) AND university !~ '[[:cntrl:]]')),
    CONSTRAINT student_details_major_valid CHECK (major IS NULL OR (char_length(major) BETWEEN 1 AND 120 AND major = btrim(major) AND major !~ '[[:cntrl:]]')),
    CONSTRAINT student_details_bio_valid CHECK (bio IS NULL OR (char_length(bio) BETWEEN 1 AND 500 AND bio = btrim(bio) AND bio !~ '[[:cntrl:]]')),
    CONSTRAINT student_details_learning_goal_valid CHECK (learning_goal IS NULL OR (char_length(learning_goal) BETWEEN 1 AND 500 AND learning_goal = btrim(learning_goal) AND learning_goal !~ '[[:cntrl:]]')),
    CONSTRAINT student_details_academic_year_valid CHECK (academic_year BETWEEN 1 AND 10),
    CONSTRAINT student_details_programming_level_valid CHECK (programming_level IN ('beginner', 'intermediate', 'advanced')),
    CONSTRAINT student_details_weekly_goal_minutes_valid CHECK (weekly_goal_minutes BETWEEN 0 AND 10080),
    CONSTRAINT student_details_learning_format_valid CHECK (learning_format IN ('reading', 'practice', 'visual', 'mixed')),
    CONSTRAINT student_details_preferred_languages_valid CHECK (cardinality(preferred_languages) <= 12 AND (cardinality(preferred_languages) = 0 OR (array_ndims(preferred_languages) = 1 AND array_lower(preferred_languages, 1) = 1)) AND array_position(preferred_languages, NULL) IS NULL AND preferred_languages <@ ARRAY['java', 'python', 'sql', 'javascript', 'typescript', 'html', 'css', 'c', 'cpp', 'csharp', 'php', 'go']::text[])
);

CREATE TRIGGER student_details_timestamp
BEFORE UPDATE ON masar.student_profile_details
FOR EACH ROW EXECUTE FUNCTION masar.update_student_profile_timestamp();

ALTER TABLE masar.student_profile_details ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE masar.student_profile_details FROM PUBLIC, masar_runtime;
GRANT SELECT ON masar.student_profile_details TO masar_runtime;
GRANT INSERT (user_id) ON masar.student_profile_details TO masar_runtime;
GRANT UPDATE (university, major, bio, learning_goal, academic_year, programming_level, weekly_goal_minutes, learning_format, preferred_languages) ON masar.student_profile_details TO masar_runtime;

CREATE POLICY student_details_select ON masar.student_profile_details
FOR SELECT TO masar_runtime
USING (user_id::text = nullif(current_setting('masar.user_id', true), ''));
CREATE POLICY student_details_insert ON masar.student_profile_details
FOR INSERT TO masar_runtime
WITH CHECK (user_id::text = nullif(current_setting('masar.user_id', true), ''));
CREATE POLICY student_details_update ON masar.student_profile_details
FOR UPDATE TO masar_runtime
USING (user_id::text = nullif(current_setting('masar.user_id', true), ''))
WITH CHECK (user_id::text = nullif(current_setting('masar.user_id', true), ''));

DO $$
DECLARE api_role text;
BEGIN
    FOR api_role IN SELECT rolname FROM pg_roles
        WHERE rolname IN ('anon', 'authenticated', 'service_role')
    LOOP
        EXECUTE format('REVOKE ALL ON TABLE masar.student_profile_details FROM %I', api_role);
    END LOOP;
END;
$$;

DO $$
BEGIN
    UPDATE masar.schema_state SET version = 3 WHERE id = 1 AND version = 2;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Unexpected database schema version';
    END IF;
END;
$$;
