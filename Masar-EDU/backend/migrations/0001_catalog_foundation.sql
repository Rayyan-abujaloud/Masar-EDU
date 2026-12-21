-- Phase 05.2: dedicated non-exposed catalog schema; no student/auth data.
CREATE ROLE masar_runtime NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA masar;
REVOKE ALL ON SCHEMA masar FROM PUBLIC;
CREATE TABLE masar.schema_state (
 id integer PRIMARY KEY, version integer NOT NULL,
 CONSTRAINT schema_state_singleton CHECK (id = 1), CONSTRAINT schema_state_version_positive CHECK (version > 0)
);
CREATE TABLE masar.courses (
 slug text PRIMARY KEY, title_ar text NOT NULL, title_en text NOT NULL,
 CONSTRAINT courses_slug_format CHECK (slug ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 CONSTRAINT courses_titles_nonempty CHECK (length(trim(title_ar)) > 0 AND length(trim(title_en)) > 0)
);
CREATE TABLE masar.chapters (
 course_slug text NOT NULL REFERENCES masar.courses(slug), number integer NOT NULL, title_ar text NOT NULL, title_en text NOT NULL,
 PRIMARY KEY (course_slug, number), CONSTRAINT chapters_positive CHECK (number > 0),
 CONSTRAINT chapters_titles_nonempty CHECK (length(trim(title_ar)) > 0 AND length(trim(title_en)) > 0)
);
CREATE TABLE masar.concepts (
 course_slug text NOT NULL, key text NOT NULL, chapter_number integer NOT NULL, title_ar text NOT NULL, title_en text NOT NULL,
 PRIMARY KEY (course_slug, key), CONSTRAINT concepts_chapter_fk FOREIGN KEY (course_slug, chapter_number) REFERENCES masar.chapters(course_slug, number),
 CONSTRAINT concepts_key_format CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
 CONSTRAINT concepts_titles_nonempty CHECK (length(trim(title_ar)) > 0 AND length(trim(title_en)) > 0)
);
CREATE INDEX concepts_chapter_idx ON masar.concepts(course_slug, chapter_number);
INSERT INTO masar.schema_state(id, version) VALUES (1, 1);
INSERT INTO masar.courses (slug,title_ar,title_en) VALUES
 ('java', 'أساسيات البرمجة بلغة Java', 'Java Programming Fundamentals');
INSERT INTO masar.chapters (course_slug,number,title_ar,title_en) VALUES
 ('java', 1, 'مقدمة في البرمجة', 'Computers, programs & Java'),
 ('java', 2, 'بنية برنامج Java', 'Syntax, identifiers & output'),
 ('java', 3, 'العمليات والتعبيرات', 'Operators & precedence'),
 ('java', 4, 'الإدخال والإخراج', 'Scanner & strings'),
 ('java', 5, 'الشروط واتخاذ القرار', 'if, switch & ternary'),
 ('java', 6, 'الحلقات والتكرار', 'while, for & nested loops'),
 ('java', 7, 'الدوال والكائنات', 'Methods, constructors & this');
INSERT INTO masar.concepts (course_slug,key,chapter_number,title_ar,title_en) VALUES
 ('java', 'compiler', 1, 'المترجم وJVM', 'Compiler & JVM'),
 ('java', 'computer', 1, 'الحاسوب والذاكرة', 'Computer & memory'),
 ('java', 'entry', 2, 'بنية البرنامج', 'Program structure'),
 ('java', 'output', 2, 'الطباعة والمحارف الخاصة', 'Output & escapes'),
 ('java', 'identifiers', 2, 'المعرّفات والصياغة', 'Identifiers & syntax'),
 ('java', 'datatypes', 2, 'أنواع البيانات', 'Data types'),
 ('java', 'division', 3, 'القسمة والباقي والتحويل', 'Division, remainder & casting'),
 ('java', 'increment', 3, 'الزيادة والإسناد', 'Increment & assignment'),
 ('java', 'precedence', 3, 'أولوية العمليات', 'Operator precedence'),
 ('java', 'logic', 3, 'المنطق والاختصار', 'Logic & short circuit'),
 ('java', 'scanner', 4, 'Scanner والمدخلات', 'Scanner & input'),
 ('java', 'concat', 4, 'دمج النصوص', 'String concatenation'),
 ('java', 'if', 5, 'الشروط والحدود', 'Conditions & boundaries'),
 ('java', 'switch', 5, 'Switch و fall-through', 'Switch & fall-through'),
 ('java', 'ternary', 5, 'المعامل الشرطي', 'Ternary operator'),
 ('java', 'for', 6, 'حلقة for وحدودها', 'For loop & boundaries'),
 ('java', 'while', 6, 'while و do-while', 'While & do-while'),
 ('java', 'nested', 6, 'الحلقات المتداخلة', 'Nested loops'),
 ('java', 'break', 6, 'break و continue', 'Break & continue'),
 ('java', 'accumulator', 6, 'التجميع وشرط التوقف', 'Accumulation & sentinel'),
 ('java', 'methods', 7, 'الدوال والقيم المرجعة', 'Methods & returns'),
 ('java', 'pass', 7, 'تمرير المعاملات', 'Parameter passing'),
 ('java', 'overload', 7, 'التحميل الزائد', 'Overloading'),
 ('java', 'string', 7, 'دوال النصوص', 'String methods'),
 ('java', 'math', 7, 'دوال Math', 'Math methods'),
 ('java', 'constructor', 7, 'Constructors و this', 'Constructors & this');
REVOKE ALL ON ALL TABLES IN SCHEMA masar FROM PUBLIC;
GRANT USAGE ON SCHEMA masar TO masar_runtime;
ALTER TABLE masar.schema_state ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON masar.schema_state TO masar_runtime;
CREATE POLICY runtime_read ON masar.schema_state FOR SELECT TO masar_runtime USING (true);
ALTER TABLE masar.courses ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON masar.courses TO masar_runtime;
CREATE POLICY runtime_read ON masar.courses FOR SELECT TO masar_runtime USING (true);
ALTER TABLE masar.chapters ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON masar.chapters TO masar_runtime;
CREATE POLICY runtime_read ON masar.chapters FOR SELECT TO masar_runtime USING (true);
ALTER TABLE masar.concepts ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON masar.concepts TO masar_runtime;
CREATE POLICY runtime_read ON masar.concepts FOR SELECT TO masar_runtime USING (true);
-- Supabase may have default grants; restrict this private schema explicitly.
DO $$
DECLARE api_role text;
BEGIN
 FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
  EXECUTE format('REVOKE ALL ON SCHEMA masar FROM %I', api_role);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA masar FROM %I', api_role);
  EXECUTE format('REVOKE ALL ON SCHEMA masar_migrations FROM %I', api_role);
  EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA masar_migrations FROM %I', api_role);
 END LOOP;
END $$;
