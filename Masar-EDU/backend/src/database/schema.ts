import { sql } from 'drizzle-orm';
import { pgSchema, text, integer, primaryKey, foreignKey, check, index } from 'drizzle-orm/pg-core';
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
