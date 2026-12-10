import type { Db } from '../db.ts';
import { jsonArray } from '../db.ts';
import { nowIso } from '../lib/utils.ts';
import type { EligibilityProfile } from './eligibility.ts';

export interface ProfileRow {
  user_id: string;
  country: string | null;
  age: number | null;
  education_level: string | null;
  field_of_study: string | null;
  interests: string;
  preferred_categories: string;
  remote_preference: string;
  languages: string;
  willing_to_travel: number;
  financial_constraint: string;
  use_for_matching: number;
  updated_at: string;
}

export interface ProfileDTO {
  userId: string;
  country: string | null;
  age: number | null;
  educationLevel: string | null;
  fieldOfStudy: string | null;
  interests: string[];
  preferredCategories: string[];
  remotePreference: 'remote' | 'in_person' | 'either';
  languages: string[];
  willingToTravel: boolean;
  financialConstraint: 'can_pay' | 'need_free' | 'unknown';
  useForMatching: boolean;
  updatedAt: string | null;
  completeness: number;
}

const ESSENTIAL_FIELDS = [
  'country',
  'age',
  'educationLevel',
  'fieldOfStudy',
  'interests',
  'preferredCategories',
] as const;

export function toProfileDTO(row: ProfileRow | undefined): ProfileDTO {
  if (!row) {
    return {
      userId: '',
      country: null,
      age: null,
      educationLevel: null,
      fieldOfStudy: null,
      interests: [],
      preferredCategories: [],
      remotePreference: 'either',
      languages: [],
      willingToTravel: false,
      financialConstraint: 'unknown',
      useForMatching: true,
      updatedAt: null,
      completeness: 0,
    };
  }
  const dto: ProfileDTO = {
    userId: row.user_id,
    country: row.country,
    age: row.age,
    educationLevel: row.education_level,
    fieldOfStudy: row.field_of_study,
    interests: jsonArray(row.interests),
    preferredCategories: jsonArray(row.preferred_categories),
    remotePreference: (row.remote_preference as ProfileDTO['remotePreference']) ?? 'either',
    languages: jsonArray(row.languages),
    willingToTravel: row.willing_to_travel === 1,
    financialConstraint: (row.financial_constraint as ProfileDTO['financialConstraint']) ?? 'unknown',
    useForMatching: row.use_for_matching === 1,
    updatedAt: row.updated_at,
    completeness: 0,
  };
  const filled = ESSENTIAL_FIELDS.filter((key) => {
    const value = dto[key];
    if (Array.isArray(value)) return value.length > 0;
    return value !== null && value !== '';
  }).length;
  dto.completeness = Math.round((filled / ESSENTIAL_FIELDS.length) * 100);
  return dto;
}

export function getProfileRow(db: Db, userId: string): ProfileRow | undefined {
  return db.prepare('SELECT * FROM profiles WHERE user_id = ?').get(userId) as unknown as ProfileRow | undefined;
}

export function getProfile(db: Db, userId: string): ProfileDTO {
  return toProfileDTO(getProfileRow(db, userId));
}

export function ensureProfile(db: Db, userId: string): void {
  const existing = getProfileRow(db, userId);
  if (existing) return;
  db.prepare('INSERT INTO profiles (user_id, updated_at) VALUES (?, ?)').run(userId, nowIso());
}

/** Profile as the eligibility engine expects it. */
export function toEligibilityProfile(profile: ProfileDTO): EligibilityProfile {
  return {
    country: profile.country,
    age: profile.age,
    educationLevel: profile.educationLevel,
    fieldOfStudy: profile.fieldOfStudy,
    interests: profile.interests,
    languages: profile.languages,
    remotePreference: profile.remotePreference,
    willingToTravel: profile.willingToTravel,
    financialConstraint: profile.financialConstraint,
  };
}
