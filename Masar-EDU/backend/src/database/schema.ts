import { sql } from 'drizzle-orm';
import { pgSchema, text, integer, smallint, primaryKey, foreignKey, check, index, uuid, timestamp } from 'drizzle-orm/pg-core';
export const masar = pgSchema('masar');
export const schemaState = masar.table('schema_state', {
  id: integer('id').primaryKey(), version: integer('version').notNull(),
}, t => [check('schema_state_singleton', sql`${t.id} = 1`), check('schema_state_version_positive', sql`${t.version} > 0`)]);
export const courses = masar.table('courses', {
  slug: text('slug').primaryKey(), titleAr: text('title_ar').notNull(), titleEn: text('title_en').notNull(),
}, t => [check('courses_slug_format', sql`${t.slug} ~ '^[a-z0-9][a-z0-9-]{0,63}$'`), check('courses_titles_nonempty', sql`length(trim(${t.titleAr})) > 0 AND length(trim(${t.titleEn})) > 0`)]);
export const chapters = masar.table('chapters', {
  courseSlug: text('course_slug').notNull().references(() => courses.slug), number: integer('number').notNull(),
  titleAr: text('title_ar').notNull(), titleEn: text('title_en').notNull(),
}, t => [primaryKey({ columns: [t.courseSlug, t.number] }), check('chapters_positive', sql`${t.number} > 0`), check('chapters_titles_nonempty', sql`length(trim(${t.titleAr})) > 0 AND length(trim(${t.titleEn})) > 0`)]);
export const concepts = masar.table('concepts', {
  courseSlug: text('course_slug').notNull(), key: text('key').notNull(), chapterNumber: integer('chapter_number').notNull(),
  titleAr: text('title_ar').notNull(), titleEn: text('title_en').notNull(),
}, t => [primaryKey({ columns: [t.courseSlug, t.key] }), foreignKey({ name: 'concepts_chapter_fk', columns: [t.courseSlug, t.chapterNumber], foreignColumns: [chapters.courseSlug, chapters.number] }), index('concepts_chapter_idx').on(t.courseSlug, t.chapterNumber), check('concepts_key_format', sql`${t.key} ~ '^[a-z0-9][a-z0-9_-]{0,63}$'`), check('concepts_titles_nonempty', sql`length(trim(${t.titleAr})) > 0 AND length(trim(${t.titleEn})) > 0`)]);

export const studentProfiles = masar.table('student_profiles', {
  userId: uuid('user_id').primaryKey(),

  displayName: text('display_name')
    .notNull()
    .default(''),

  locale: text('locale')
    .notNull()
    .default('ar'),

  role: text('role')
    .notNull()
    .default('student'),

  createdAt: timestamp('created_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull().defaultNow(),

  updatedAt: timestamp('updated_at', {
    withTimezone: true,
    mode: 'date',
  }).notNull().defaultNow(),
}, t => [
  check(
    'student_profiles_display_name_valid',
    sql`char_length(${t.displayName}) <= 80 AND ${t.displayName} = btrim(${t.displayName}) AND ${t.displayName} !~ '[[:cntrl:]]'`
  ),

  check(
    'student_profiles_locale_valid',
    sql`${t.locale} IN ('ar', 'en')`
  ),

  check(
    'student_profiles_role_valid',
    sql`${t.role} = 'student'`
  ),
]);


export const studentProfileDetails = masar.table('student_profile_details', {
  userId: uuid('user_id').primaryKey().references(() => studentProfiles.userId, { onDelete: 'cascade' }),
  university: text('university'),
  major: text('major'),
  bio: text('bio'),
  learningGoal: text('learning_goal'),
  academicYear: integer('academic_year'),
  programmingLevel: text('programming_level'),
  weeklyGoalMinutes: integer('weekly_goal_minutes'),
  learningFormat: text('learning_format'),
  preferredLanguages: text('preferred_languages').array().notNull().default(sql`'{}'::text[]`),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('student_details_university_valid', sql`${t.university} IS NULL OR (char_length(${t.university}) BETWEEN 1 AND 120 AND ${t.university} = btrim(${t.university}) AND ${t.university} !~ '[[:cntrl:]]')`),
  check('student_details_major_valid', sql`${t.major} IS NULL OR (char_length(${t.major}) BETWEEN 1 AND 120 AND ${t.major} = btrim(${t.major}) AND ${t.major} !~ '[[:cntrl:]]')`),
  check('student_details_bio_valid', sql`${t.bio} IS NULL OR (char_length(${t.bio}) BETWEEN 1 AND 500 AND ${t.bio} = btrim(${t.bio}) AND ${t.bio} !~ '[[:cntrl:]]')`),
  check('student_details_learning_goal_valid', sql`${t.learningGoal} IS NULL OR (char_length(${t.learningGoal}) BETWEEN 1 AND 500 AND ${t.learningGoal} = btrim(${t.learningGoal}) AND ${t.learningGoal} !~ '[[:cntrl:]]')`),
  check('student_details_academic_year_valid', sql`${t.academicYear} BETWEEN 1 AND 10`),
  check('student_details_programming_level_valid', sql`${t.programmingLevel} IN ('beginner', 'intermediate', 'advanced')`),
  check('student_details_weekly_goal_minutes_valid', sql`${t.weeklyGoalMinutes} BETWEEN 0 AND 10080`),
  check('student_details_learning_format_valid', sql`${t.learningFormat} IN ('reading', 'practice', 'visual', 'mixed')`),
  check('student_details_preferred_languages_valid', sql`cardinality(${t.preferredLanguages}) <= 12 AND (cardinality(${t.preferredLanguages}) = 0 OR (array_ndims(${t.preferredLanguages}) = 1 AND array_lower(${t.preferredLanguages}, 1) = 1)) AND array_position(${t.preferredLanguages}, NULL) IS NULL AND ${t.preferredLanguages} <@ ARRAY['java', 'python', 'sql', 'javascript', 'typescript', 'html', 'css', 'c', 'cpp', 'csharp', 'php', 'go']::text[]`),
]);

export const studentLearningProgress = masar.table('student_learning_progress', {
  userId: uuid('user_id').primaryKey().references(() => studentProfiles.userId, { onDelete: 'cascade' }),
  revision: integer('revision').notNull().default(0),
  completedChaptersMask: smallint('completed_chapters_mask').notNull().default(0),
  passedLabsMask: smallint('passed_labs_mask').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, t => [
  check('student_learning_revision_valid', sql`${t.revision} BETWEEN 0 AND 2147483647`),
  check('student_learning_chapters_valid', sql`${t.completedChaptersMask} BETWEEN 0 AND 127`),
  check('student_learning_labs_valid', sql`${t.passedLabsMask} BETWEEN 0 AND 255`),
]);
