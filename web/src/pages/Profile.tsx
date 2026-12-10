import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Save, ShieldCheck } from 'lucide-react';
import { api, errorMessage, type Profile } from '../lib/api';
import { CATEGORY_LABELS, EDUCATION_LABELS } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  Button,
  Checkbox,
  Field,
  Input,
  Progress,
  Select,
  Toggle,
} from '../components/ui';

interface FormState {
  country: string;
  age: string;
  educationLevel: string;
  fieldOfStudy: string;
  interests: string;
  languages: string;
  preferredCategories: string[];
  remotePreference: 'remote' | 'in_person' | 'either';
  willingToTravel: boolean;
  financialConstraint: 'can_pay' | 'need_free' | 'unknown';
  useForMatching: boolean;
}

function toForm(profile: Profile | null): FormState {
  return {
    country: profile?.country ?? '',
    age: profile?.age !== null && profile?.age !== undefined ? String(profile.age) : '',
    educationLevel: profile?.educationLevel ?? '',
    fieldOfStudy: profile?.fieldOfStudy ?? '',
    interests: (profile?.interests ?? []).join(', '),
    languages: (profile?.languages ?? []).join(', '),
    preferredCategories: profile?.preferredCategories ?? [],
    remotePreference: profile?.remotePreference ?? 'either',
    willingToTravel: profile?.willingToTravel ?? false,
    financialConstraint: profile?.financialConstraint ?? 'unknown',
    useForMatching: profile?.useForMatching ?? true,
  };
}

export default function ProfilePage() {
  const { profile, updateProfile } = useAuth();
  const [form, setForm] = useState<FormState>(() => toForm(profile));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();

  useEffect(() => {
    setForm(toForm(profile));
  }, [profile]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const age = form.age.trim() === '' ? null : Number(form.age);
      if (age !== null && (!Number.isInteger(age) || age < 10 || age > 100)) {
        setError('Age must be a whole number between 10 and 100.');
        return;
      }
      const result = await api.put<{ profile: Profile }>('/api/profile', {
        country: form.country.trim() || null,
        age,
        educationLevel: form.educationLevel || null,
        fieldOfStudy: form.fieldOfStudy.trim() || null,
        interests: form.interests
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        languages: form.languages
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        preferredCategories: form.preferredCategories,
        remotePreference: form.remotePreference,
        willingToTravel: form.willingToTravel,
        financialConstraint: form.financialConstraint,
        useForMatching: form.useForMatching,
      });
      updateProfile(result.profile);
      toast.success('Profile saved', 'Your eligibility results are now up to date.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const completeness = profile?.completeness ?? 0;

  return (
    <div className="max-w-3xl">
      <div className="mb-5">
        <h1 className="text-xl font-semibold text-slate-50 sm:text-2xl">Student profile</h1>
        <p className="mt-1 text-[13px] text-slate-400">
          OPENCALL only asks for what it needs to compare you against opportunity requirements.
        </p>
      </div>

      <div className="card mb-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-slate-200">Profile completeness</p>
          <span className="text-[12px] tabular-nums text-slate-400">{completeness}%</span>
        </div>
        <Progress value={completeness} className="mt-2" />
        <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
          Missing answers do not block you from browsing — they simply make some eligibility checks
          inconclusive, and OPENCALL will say so rather than guess.
        </p>
      </div>

      <form onSubmit={submit} className="space-y-4" noValidate>
        {error && (
          <div role="alert" className="rounded-lg border border-danger/25 bg-danger/[0.07] px-3 py-2.5 text-[13px] text-danger">
            {error}
          </div>
        )}

        <section className="card p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-slate-100">Where you are</h2>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Used to check country restrictions. “Open internationally” opportunities match any answer.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Country of residence" htmlFor="country" hint="Use the country name, e.g. Canada.">
              <Input
                id="country"
                value={form.country}
                onChange={(event) => set('country', event.target.value)}
                placeholder="Canada"
                autoComplete="country-name"
              />
            </Field>
            <Field label="Age" htmlFor="age" hint="Only used for age-limited opportunities.">
              <Input
                id="age"
                type="number"
                min={10}
                max={100}
                value={form.age}
                onChange={(event) => set('age', event.target.value)}
                placeholder="20"
              />
            </Field>
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-slate-100">Study</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Current education level" htmlFor="education">
              <Select
                id="education"
                value={form.educationLevel}
                onChange={(event) => set('educationLevel', event.target.value)}
              >
                <option value="">Not specified</option>
                {Object.entries(EDUCATION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Field of study" htmlFor="field" hint="e.g. Computer Science">
              <Input
                id="field"
                value={form.fieldOfStudy}
                onChange={(event) => set('fieldOfStudy', event.target.value)}
                placeholder="Computer Science"
              />
            </Field>
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-slate-100">Interests</h2>
          <p className="mt-0.5 text-[12px] text-slate-500">
            Used to rank recommendations, never to claim eligibility.
          </p>
          <div className="mt-4 space-y-4">
            <Field label="Areas of interest" htmlFor="interests" hint="Separate with commas.">
              <Input
                id="interests"
                value={form.interests}
                onChange={(event) => set('interests', event.target.value)}
                placeholder="artificial intelligence, climate, open source"
              />
            </Field>

            <div>
              <p className="label">Preferred categories</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <Checkbox
                    key={value}
                    label={label}
                    checked={form.preferredCategories.includes(value)}
                    onChange={(checked) =>
                      set(
                        'preferredCategories',
                        checked
                          ? [...form.preferredCategories, value]
                          : form.preferredCategories.filter((item) => item !== value),
                      )
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="card p-4 sm:p-5">
          <h2 className="text-[15px] font-semibold text-slate-100">Practical constraints</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Remote or in person" htmlFor="remote-pref">
              <Select
                id="remote-pref"
                value={form.remotePreference}
                onChange={(event) =>
                  set('remotePreference', event.target.value as FormState['remotePreference'])
                }
              >
                <option value="either">Either is fine</option>
                <option value="remote">Remote only</option>
                <option value="in_person">In person preferred</option>
              </Select>
            </Field>
            <Field label="Languages" htmlFor="languages" hint="Separate with commas.">
              <Input
                id="languages"
                value={form.languages}
                onChange={(event) => set('languages', event.target.value)}
                placeholder="English"
              />
            </Field>
            <Field label="Participation costs" htmlFor="financial" hint="Affects fee-based opportunities.">
              <Select
                id="financial"
                value={form.financialConstraint}
                onChange={(event) =>
                  set('financialConstraint', event.target.value as FormState['financialConstraint'])
                }
              >
                <option value="unknown">Prefer not to say</option>
                <option value="need_free">I need fully funded opportunities</option>
                <option value="can_pay">I can cover participation costs</option>
              </Select>
            </Field>
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-slate-300">Willing to travel</span>
                <Toggle
                  checked={form.willingToTravel}
                  onChange={(value) => set('willingToTravel', value)}
                  label="Willing to travel"
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-[13px] text-slate-300">
                  Use my profile for eligibility matching
                </span>
                <Toggle
                  checked={form.useForMatching}
                  onChange={(value) => set('useForMatching', value)}
                  label="Use profile for matching"
                />
              </div>
            </div>
          </div>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Lock size={12} /> Your profile is private and never shown to other users.
          </p>
          <Button type="submit" variant="primary" loading={saving}>
            <Save size={14} /> Save profile
          </Button>
        </div>
      </form>

      <section className="mt-4 rounded-xl border border-white/[0.07] bg-ink-900/40 p-4">
        <h2 className="flex items-center gap-2 text-[13px] font-semibold text-slate-200">
          <ShieldCheck size={14} className="text-accent-300" /> Privacy
        </h2>
        <ul className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-slate-500">
          <li>We collect your country, age, education, interests and constraints — nothing more.</li>
          <li>Your profile is used only to evaluate opportunities you open or browse.</li>
          <li>No profile data is shared with organisations; you apply on their own sites.</li>
          <li>
            You can delete your account and all associated data from{' '}
            <Link to="/app/settings" className="text-accent-300 hover:text-accent-200">
              Settings
            </Link>
            .
          </li>
        </ul>
      </section>
    </div>
  );
}
