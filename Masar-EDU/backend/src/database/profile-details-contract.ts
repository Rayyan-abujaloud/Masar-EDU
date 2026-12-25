// Stable data contract independent of database transport and UI.
export const studioLanguageIds = ['java', 'python', 'sql', 'javascript', 'typescript',
  'html', 'css', 'c', 'cpp', 'csharp', 'php', 'go'] as const;
const levels = ['beginner', 'intermediate', 'advanced'] as const;
const formats = ['reading', 'practice', 'visual', 'mixed'] as const;

export interface AcademicDetails {
  university: string | null;
  major: string | null;
  bio: string | null;
  learningGoal: string | null;
  academicYear: number | null;
  weeklyGoalMinutes: number | null;
  programmingLevel: typeof levels[number] | null;
  learningFormat: typeof formats[number] | null;
  preferredLanguages: (typeof studioLanguageIds[number])[];
}
export type AcademicPatch = Partial<AcademicDetails>;
export interface StudentDetails extends AcademicDetails {
  userId: string;
  createdAt: string;
  updatedAt: string;
}

function invalid(): never { throw new Error('Invalid academic profile update'); }

function optionalText(value: unknown, max: number): string | null {
  if (value === null) return null;
  if (typeof value !== 'string' || /\p{Cc}/u.test(value)) invalid();
  const normalized = value.trim();
  if ([...normalized].length > max) invalid();
  return normalized || null;
}

function optionalInteger(value: unknown, min: number, max: number): number | null {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) invalid();
  return value;
}

function optionalEnum<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  if (value === null) return null;
  const match = allowed.find(item => item === value);
  if (match === undefined) invalid();
  return match;
}

export function parseAcademicPatch(value: unknown): AcademicPatch {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
  const entries = Object.entries(value);
  if (!entries.length) invalid();
  const patch: AcademicPatch = {};
  for (const [key, field] of entries) {
    switch (key) {
      case 'university': case 'major': patch[key] = optionalText(field, 120); break;
      case 'bio': case 'learningGoal': patch[key] = optionalText(field, 500); break;
      case 'academicYear': patch.academicYear = optionalInteger(field, 1, 10); break;
      case 'weeklyGoalMinutes': patch.weeklyGoalMinutes = optionalInteger(field, 0, 10080); break;
      case 'programmingLevel': patch.programmingLevel = optionalEnum(field, levels); break;
      case 'learningFormat': patch.learningFormat = optionalEnum(field, formats); break;
      case 'preferredLanguages': {
        if (!Array.isArray(field) || field.length > studioLanguageIds.length) invalid();
        const items = field.map(item => {
          const match = studioLanguageIds.find(id => id === item);
          if (match === undefined) invalid();
          return match;
        });
        patch.preferredLanguages = [...new Set(items)];
        break;
      }
      default: invalid();
    }
  }
  return patch;
}

const nullableText = (maxLength: number) => ({ anyOf: [{ type: 'string', maxLength }, { type: 'null' }] });
const nullableInteger = (minimum: number, maximum: number) => ({ anyOf: [{ type: 'integer', minimum, maximum }, { type: 'null' }] });
const nullableEnum = (values: readonly string[]) => ({ anyOf: [{ type: 'string', enum: [...values] }, { type: 'null' }] });
const languageList = { type: 'array', maxItems: 12, items: { type: 'string', enum: [...studioLanguageIds] } };
const editableProperties = {
  university: nullableText(120), major: nullableText(120),
  bio: nullableText(500), learningGoal: nullableText(500),
  academicYear: nullableInteger(1, 10), weeklyGoalMinutes: nullableInteger(0, 10080),
  programmingLevel: nullableEnum(levels), learningFormat: nullableEnum(formats),
  preferredLanguages: languageList,
};

export const academicPatchSchema = {
  type: 'object', additionalProperties: false, minProperties: 1,
  properties: editableProperties,
};
export const academicResponseSchema = {
  type: 'object', additionalProperties: false, required: ['details'],
  properties: {
    details: {
      type: 'object', additionalProperties: false,
      required: ['userId', 'createdAt', 'updatedAt', ...Object.keys(editableProperties)],
      properties: {
        ...editableProperties,
        userId: { type: 'string' },
        createdAt: { type: 'string' }, updatedAt: { type: 'string' },
      },
    },
  },
};
