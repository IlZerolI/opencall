import { config } from '../config.ts';
import { CATEGORIES, EDUCATION_LEVELS } from '../lib/schemas.ts';

export type Confidence = 'high' | 'medium' | 'low';

export type FieldKey =
  | 'title'
  | 'organizationName'
  | 'category'
  | 'summary'
  | 'description'
  | 'location'
  | 'remote'
  | 'countriesAccepted'
  | 'ageMin'
  | 'ageMax'
  | 'educationLevels'
  | 'fieldsOfStudy'
  | 'financialRequirement'
  | 'participationCost'
  | 'benefits'
  | 'applicationDeadline'
  | 'deadlineNote'
  | 'applicationInstructions'
  | 'requiredDocuments'
  | 'applicationUrl'
  | 'sourceUrl';

export interface ExtractedField<T = unknown> {
  value: T;
  confidence: Confidence;
  evidence?: string;
}

export interface ExtractionResult {
  fields: Partial<Record<FieldKey, ExtractedField>>;
  missing: FieldKey[];
  warnings: string[];
  engine: 'rules' | 'rules+ai';
  sourceUrl?: string;
  textLength: number;
  pageTitle?: string;
}

const FIELD_KEYS: FieldKey[] = [
  'title',
  'organizationName',
  'category',
  'summary',
  'description',
  'location',
  'remote',
  'countriesAccepted',
  'ageMin',
  'ageMax',
  'educationLevels',
  'fieldsOfStudy',
  'financialRequirement',
  'participationCost',
  'benefits',
  'applicationDeadline',
  'deadlineNote',
  'applicationInstructions',
  'requiredDocuments',
  'applicationUrl',
  'sourceUrl',
];

const MONTHS: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4,
  may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9,
  september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12,
};

export interface ParsedDate {
  iso: string;
  raw: string;
  index: number;
  ambiguous: boolean;
}

/** Parse a set of common date formats into ISO dates with positions. */
export function findDates(text: string): ParsedDate[] {
  const out: ParsedDate[] = [];
  const seen = new Set<string>();
  const push = (iso: string, raw: string, index: number, ambiguous = false) => {
    const key = `${iso}@${index}`;
    if (seen.has(key)) return;
    const d = new Date(`${iso}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return;
    const [y, m, day] = iso.split('-').map(Number) as [number, number, number];
    if (m < 1 || m > 12 || day < 1 || day > 31) return;
    if (d.getUTCMonth() + 1 !== m) return; // e.g. 31 Feb
    seen.add(key);
    out.push({ iso, raw, index, ambiguous });
  };

  // ISO
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
    push(m[0], m[0], m.index ?? 0);
  }
  // 30 June 2026 / 30 Jun 2026
  for (const m of text.matchAll(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/g)) {
    const month = MONTHS[m[2]!.toLowerCase()];
    if (!month) continue;
    const day = Number(m[1]);
    if (day < 1 || day > 31) continue;
    push(
      `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      m[0],
      m.index ?? 0,
    );
  }
  // June 30, 2026
  for (const m of text.matchAll(/\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/g)) {
    const month = MONTHS[m[1]!.toLowerCase()];
    if (!month) continue;
    const day = Number(m[2]);
    if (day < 1 || day > 31) continue;
    push(
      `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      m[0],
      m.index ?? 0,
    );
  }
  // 30/06/2026 — only when unambiguous (day > 12 or month > 12)
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a > 12 && b <= 12) push(`${m[3]}-${String(b).padStart(2, '0')}-${String(a).padStart(2, '0')}`, m[0], m.index ?? 0);
    else if (b > 12 && a <= 12) push(`${m[3]}-${String(a).padStart(2, '0')}-${String(b).padStart(2, '0')}`, m[0], m.index ?? 0);
    else out.push({ iso: '', raw: m[0], index: m.index ?? 0, ambiguous: true });
  }
  return out.filter((d) => d.iso || d.ambiguous);
}

const DEADLINE_KEYWORDS =
  /(deadline|applications?\s+(close|closed|closing)|apply\s+by|closing\s+date|due\s+(date|by)|submission\s+deadline|nomination\s+deadline)/i;

export function extractDeadline(text: string): ExtractedField<string> | null {
  const dates = findDates(text);
  if (!dates.length) return null;
  let best: { date: ParsedDate; score: number } | null = null;
  for (const date of dates) {
    if (date.ambiguous || !date.iso) continue;
    // A deadline label normally precedes its date, e.g. "Applications close on
    // 30 June 2026". Only the preceding window is checked so that an unrelated
    // earlier date cannot borrow the next sentence's "close on".
    const context = text.slice(Math.max(0, date.index - 120), date.index);
    const keywordMatch = DEADLINE_KEYWORDS.test(context);
    const future = new Date(`${date.iso}T23:59:59Z`).getTime() > Date.now() ? 30 : 0;
    const score = (keywordMatch ? 100 : 0) + future;
    if (!best || score > best.score) best = { date, score };
  }
  if (!best) return null;
  const { date, score } = best;
  const windowStart = Math.max(0, date.index - 200);
  const evidence = text.slice(windowStart, Math.min(text.length, date.index + date.raw.length + 60)).trim();
  return {
    value: date.iso,
    confidence: score >= 100 ? 'high' : score >= 30 ? 'medium' : 'low',
    evidence,
  };
}

const CATEGORY_KEYWORDS: Record<string, RegExp> = {
  scholarship: /(scholarship|bursary|tuition|financial aid|grant for (studies|study))/i,
  internship: /(internship|intern\b|work placement|summer analyst|co-?op)/i,
  hackathon: /(hackathon|hack\s?week|buildathon|codefest)/i,
  competition: /(competition|contest|olympiad|challenge|prize|award)/i,
  research: /(research (programme|program|internship|assistantship|fellowship)|summer research|lab position)/i,
  grant: /(\bgrant\b|seed funding|microgrant)/i,
  student_programme: /(student (programme|program)|youth programme|ambassador programme|bootcamp)/i,
  fellowship: /(fellowship|fellow programme|residency)/i,
  education: /(online course|mooc|summer school|exchange programme|study abroad|training programme)/i,
};

export function classifyCategory(text: string): { value: string; confidence: Confidence } | null {
  const scores: { category: string; score: number }[] = [];
  for (const category of CATEGORIES) {
    const regex = CATEGORY_KEYWORDS[category];
    if (!regex) continue;
    const matches = text.match(new RegExp(regex.source, 'gi'));
    if (matches) scores.push({ category, score: matches.length });
  }
  if (!scores.length) return null;
  scores.sort((a, b) => b.score - a.score);
  const top = scores[0]!;
  const second = scores[1];
  const confidence: Confidence =
    top.score >= 3 && (!second || top.score > second.score) ? 'high' : 'medium';
  return { value: top.category, confidence };
}

const COUNTRY_NAMES = [
  'Afghanistan', 'Albania', 'Algeria', 'Argentina', 'Armenia', 'Australia', 'Austria',
  'Bangladesh', 'Belgium', 'Bolivia', 'Bosnia and Herzegovina', 'Brazil', 'Bulgaria',
  'Cambodia', 'Cameroon', 'Canada', 'Chile', 'China', 'Colombia', 'Costa Rica', 'Croatia',
  'Cyprus', 'Czechia', 'Denmark', 'Ecuador', 'Egypt', 'Estonia', 'Ethiopia', 'Finland',
  'France', 'Georgia', 'Germany', 'Ghana', 'Greece', 'Guatemala', 'Hungary', 'Iceland',
  'English', 'Indonesia', 'Iran', 'Iraq', 'Ireland', 'Israel', 'Italy', 'Jamaica', 'Japan',
  'Jordan', 'Kazakhstan', 'Kenya', 'Kuwait', 'Latvia', 'Lebanon', 'Lithuania', 'Luxembourg',
  'Malaysia', 'Mexico', 'Moldova', 'Mongolia', 'Morocco', 'Nepal', 'Netherlands',
  'New Zealand', 'Nigeria', 'Norway', 'Pakistan', 'Palestine', 'Panama', 'Paraguay', 'Peru',
  'Philippines', 'Poland', 'Portugal', 'Qatar', 'Romania', 'Russia', 'Rwanda',
  'Saudi Arabia', 'Senegal', 'Serbia', 'Singapore', 'Slovakia', 'Slovenia', 'South Africa',
  'South Korea', 'Spain', 'Sri Lanka', 'Sweden', 'Switzerland', 'Taiwan', 'Tanzania',
  'Thailand', 'Tunisia', 'Turkey', 'Turkiye', 'Uganda', 'Ukraine', 'United Arab Emirates',
  'United Kingdom', 'United States', 'Uruguay', 'Uzbekistan', 'Venezuela', 'Vietnam',
  'Zambia', 'Zimbabwe',
];

const OPEN_TO_ALL =
  /(open (to|worldwide)|(applicants?|students?|candidates?) from (any|all) countr|from any country|international applicants|open internationally|worldwide|globally|any nationality|all nationalities|regardless of nationality)/i;

export function extractCountries(text: string): ExtractedField<string[]> | null {
  if (OPEN_TO_ALL.test(text)) {
    const match = OPEN_TO_ALL.exec(text);
    return {
      value: ['*'],
      confidence: 'medium',
      evidence: match ? snippetAround(text, match.index) : undefined,
    };
  }
  const contextRegex =
    /(eligible|open to|applicants? from|citizens? of|nationals? of|residents? of)[^.]{0,400}/gi;
  const found = new Set<string>();
  let evidence: string | undefined;
  for (const match of text.matchAll(contextRegex)) {
    const window = match[0];
    for (const country of COUNTRY_NAMES) {
      if (new RegExp(`\\b${escapeRegex(country)}\\b`, 'i').test(window)) {
        found.add(country);
        evidence ??= window.trim().slice(0, 400);
      }
    }
  }
  if (!found.size) return null;
  return { value: [...found].slice(0, 40), confidence: found.size <= 8 ? 'medium' : 'low', evidence };
}

export function extractAge(text: string): { min: ExtractedField<number> | null; max: ExtractedField<number> | null } {
  const range = /(?:aged?|ages?|between)\s*(\d{1,2})\s*(?:-|–|to|and)\s*(\d{1,2})/i.exec(text);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    if (min >= 5 && max <= 100 && min <= max) {
      const evidence = snippetAround(text, range.index);
      return {
        min: { value: min, confidence: 'high', evidence },
        max: { value: max, confidence: 'high', evidence },
      };
    }
  }
  const under = /(?:under|below|younger than)\s+(\d{2})/i.exec(text);
  const over = /(?:at least|minimum age(?: of)?|over|aged)\s+(\d{2})/i.exec(text);
  if (under) {
    const max = Number(under[1]);
    if (max > 5 && max <= 100) {
      const evidence = snippetAround(text, under.index);
      return { min: null, max: { value: max, confidence: 'medium', evidence } };
    }
  }
  if (over) {
    const min = Number(over[1]);
    if (min >= 5 && min <= 100) {
      const evidence = snippetAround(text, over.index);
      return { min: { value: min, confidence: 'medium', evidence }, max: null };
    }
  }
  return { min: null, max: null };
}

export function extractEducation(text: string): ExtractedField<string[]> | null {
  const levels = new Set<string>();
  if (/\bhigh[- ]school(er|ers)?\b|\bsecondary school\b|\bA-levels?\b|\bpre-university\b/i.test(text)) levels.add('high_school');
  if (/\bundergraduate\b|\bbachelor|\bBSc\b|\bBA\b|\bcollege students?\b|\buniversity students?\b/i.test(text)) levels.add('undergraduate');
  if (/\bmaster'?s?\b|\bgraduate (student|programme|program|level)\b|\bMSc\b|\bpostgraduate\b/i.test(text)) levels.add('graduate');
  if (/\bPhD\b|\bdoctoral\b|\bdoctorate\b/i.test(text)) levels.add('phd');
  if (!levels.size) return null;
  const evidence = snippetAround(
    text,
    text.search(/\bhigh[- ]school|\bundergraduate\b|\bPhD\b|\bdoctoral\b/i),
  );
  return {
    value: [...levels].filter((l) => (EDUCATION_LEVELS as readonly string[]).includes(l)),
    confidence: 'medium',
    evidence,
  };
}

export function extractFinancial(text: string): ExtractedField<string> | null {
  if (/(fully funded|full funding|all expenses (covered|paid)|no participation fee|free to (attend|participate)|no cost)/i.test(text)) {
    return { value: 'none', confidence: 'medium', evidence: matchSnippet(text, /fully funded|no participation fee|free to (attend|participate)|no cost/i) };
  }
  if (/(participation fee|registration fee|tuition fee|programme fee|entry fee|costs? of (attendance|participation))/i.test(text)) {
    return { value: 'paid', confidence: 'medium', evidence: matchSnippet(text, /participation fee|registration fee|tuition fee|programme fee|entry fee/i) };
  }
  if (/(stipend|scholarship|financial support|travel grant|covered by the organisers)/i.test(text)) {
    return { value: 'varies', confidence: 'low', evidence: matchSnippet(text, /stipend|scholarship|financial support|travel grant/i) };
  }
  return null;
}

export function extractRemote(text: string): ExtractedField<boolean> | null {
  if (/\b(remote(ly)?|online|virtual|from anywhere|distributed)\b/i.test(text)) {
    return { value: true, confidence: 'medium', evidence: matchSnippet(text, /remotely|remote|online|virtual/i) };
  }
  if (/\b(in[- ]person|on[- ]campus|on[- ]site)\b/i.test(text)) {
    return { value: false, confidence: 'medium', evidence: matchSnippet(text, /in[- ]person|on[- ]campus|on[- ]site/i) };
  }
  return null;
}

export function extractRequiredDocuments(text: string): ExtractedField<string[]> | null {
  const heading = /(required documents|documents required|you (will )?need to (submit|provide)|application requirements)/i.exec(text);
  if (!heading) return null;
  const start = (heading.index ?? 0) + heading[0].length;
  const segment = text.slice(start, start + 900);
  const items = segment
    .split(/\n|•|·|\u2022|\s-\s|\d\.\s/)
    .map((line) => line.trim())
    .filter((line) => line.length > 3 && line.length < 120)
    .filter((line) => /(transcript|letter|recommendation|cv|resume|passport|essay|statement|portfolio|certificate|form|id\b|identification|proposal|budget)/i.test(line))
    .slice(0, 12);
  if (!items.length) return null;
  return { value: items, confidence: 'low', evidence: segment.slice(0, 300).trim() };
}

export function extractApplicationUrl(html: string, baseUrl?: string): ExtractedField<string> | null {
  const links: { href: string; text: string }[] = [];
  for (const m of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]{0,200}?)<\/a>/gi)) {
    links.push({ href: m[1] ?? '', text: stripTags(m[2] ?? '') });
  }
  const preferred = links.find((l) =>
    /(apply now|apply here|start (your )?application|application form|apply online|\bapply\b|nominate)/i.test(l.text),
  );
  const candidate = preferred ?? links.find((l) => /(apply|application|admissions?)/i.test(l.href));
  if (!candidate) return null;
  try {
    const url = new URL(candidate.href, baseUrl ?? 'https://example.invalid').toString();
    if (!/^https?:/i.test(url)) return null;
    return { value: url, confidence: preferred ? 'high' : 'medium', evidence: candidate.text.slice(0, 200) };
  } catch {
    return null;
  }
}

export function htmlToText(html: string): string {
  return stripTags(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h[1-6]|tr|section)>/gi, '\n'),
  );
}

function stripTags(value: string): string {
  return value
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&rsquo;/gi, "'")
    .replace(/&mdash;/gi, '—')
    .replace(/&ndash;/gi, '–')
    .replace(/&#(\d+);/g, (_m, code: string) => String.fromCharCode(Number(code)))
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

function snippetAround(text: string, index: number, radius = 140): string {
  if (index < 0) return '';
  return text.slice(Math.max(0, index - radius), Math.min(text.length, index + radius)).trim();
}

function matchSnippet(text: string, regex: RegExp): string | undefined {
  const m = regex.exec(text);
  return m ? snippetAround(text, m.index).slice(0, 300) : undefined;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

interface JsonLdNode {
  '@type'?: string | string[];
  [key: string]: unknown;
}

function readJsonLd(html: string): JsonLdNode[] {
  const nodes: JsonLdNode[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const raw = (m[1] ?? '').trim();
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as unknown;
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        if (item && typeof item === 'object') nodes.push(item as JsonLdNode);
      }
    } catch {
      // Ignore malformed structured data — never guess.
    }
  }
  return nodes;
}

function jsonLdType(node: JsonLdNode, type: string): boolean {
  const value = node['@type'];
  if (typeof value === 'string') return value.toLowerCase() === type.toLowerCase();
  if (Array.isArray(value)) return value.some((v) => String(v).toLowerCase() === type.toLowerCase());
  return false;
}

/** Deterministic extraction. Always available; never invents values. */
export function extractFromMarkup(html: string, sourceUrl?: string): ExtractionResult {
  const text = htmlToText(html);
  const fields: Partial<Record<FieldKey, ExtractedField>> = {};
  const warnings: string[] = [];

  const jsonLd = readJsonLd(html);
  const job = jsonLd.find((n) => jsonLdType(n, 'JobPosting'));
  const event = jsonLd.find((n) => jsonLdType(n, 'Event'));
  const course = jsonLd.find((n) => jsonLdType(n, 'Course'));

  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1];
  const ogTitle = /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
  const metaDescription =
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ??
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];
  const siteName = /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1];

  const title = stripTags(String(job?.title ?? event?.name ?? course?.name ?? h1 ?? ogTitle ?? titleTag ?? '')).trim();
  if (title && title.length >= 3) {
    fields.title = { value: title.slice(0, 200), confidence: h1 || job ? 'high' : 'medium', evidence: title.slice(0, 200) };
  }

  const orgFromLd =
    (job?.hiringOrganization as { name?: string } | undefined)?.name ??
    (event?.organizer as { name?: string } | undefined)?.name ??
    (course?.provider as { name?: string } | undefined)?.name;
  const org = stripTags(String(orgFromLd ?? siteName ?? '')).trim();
  if (org) {
    fields.organizationName = { value: org.slice(0, 160), confidence: orgFromLd ? 'high' : 'medium' };
  } else if (sourceUrl) {
    try {
      const host = new URL(sourceUrl).hostname.replace(/^www\./, '');
      const label = host.split('.')[0] ?? host;
      fields.organizationName = {
        value: label.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 160),
        confidence: 'low',
      };
    } catch {
      // no-op
    }
  }

  const category = classifyCategory(`${title}\n${text.slice(0, 6000)}`);
  if (category) fields.category = { value: category.value, confidence: category.confidence };

  if (metaDescription) {
    fields.summary = { value: stripTags(metaDescription).slice(0, 400), confidence: 'medium' };
  }
  const paragraphs = text
    .split('\n')
    .map((p) => p.trim())
    .filter((p) => p.length > 90 && !/cookie|privacy policy|subscribe|newsletter/i.test(p));
  const description = paragraphs.slice(0, 4).join('\n\n').slice(0, 6000);
  if (description.length >= 90) {
    fields.description = { value: description, confidence: 'medium', evidence: description.slice(0, 300) };
  }
  if (!fields.summary && description) {
    fields.summary = { value: description.slice(0, 300), confidence: 'low' };
  }

  const deadline = extractDeadline(text);
  if (deadline) fields.applicationDeadline = deadline;
  else warnings.push('No application deadline could be identified in the source.');

  const countries = extractCountries(text);
  if (countries) fields.countriesAccepted = countries;

  const ages = extractAge(text);
  if (ages.min) fields.ageMin = ages.min;
  if (ages.max) fields.ageMax = ages.max;

  const education = extractEducation(text);
  if (education) fields.educationLevels = education;

  const financial = extractFinancial(text);
  if (financial) fields.financialRequirement = financial;

  const remote = extractRemote(text);
  if (remote) fields.remote = remote;

  const documents = extractRequiredDocuments(text);
  if (documents) fields.requiredDocuments = documents;

  const applyUrl = extractApplicationUrl(html, sourceUrl);
  if (applyUrl) fields.applicationUrl = applyUrl;
  else if (sourceUrl) warnings.push('No dedicated application link was found; the source URL is used instead.');

  const location =
    (job?.jobLocation as { address?: { addressLocality?: string; addressCountry?: string } } | undefined)?.address;
  if (location) {
    const label = [location.addressLocality, location.addressCountry].filter(Boolean).join(', ');
    if (label) fields.location = { value: label, confidence: 'high' };
  }

  if (sourceUrl) fields.sourceUrl = { value: sourceUrl, confidence: 'high' };

  const missing = FIELD_KEYS.filter((key) => fields[key] === undefined);
  for (const key of missing) {
    if (key === 'applicationDeadline') continue;
    warnings.push(`“${labelForField(key)}” was not found in the source and is left unknown.`);
  }

  return {
    fields,
    missing,
    warnings,
    engine: 'rules',
    sourceUrl,
    textLength: text.length,
    pageTitle: title || undefined,
  };
}

function labelForField(key: FieldKey): string {
  const labels: Record<FieldKey, string> = {
    title: 'Title',
    organizationName: 'Organization',
    category: 'Category',
    summary: 'Summary',
    description: 'Description',
    location: 'Location',
    remote: 'Remote status',
    countriesAccepted: 'Eligible countries',
    ageMin: 'Minimum age',
    ageMax: 'Maximum age',
    educationLevels: 'Education level',
    fieldsOfStudy: 'Fields of study',
    financialRequirement: 'Participation cost',
    participationCost: 'Cost details',
    benefits: 'Benefits',
    applicationDeadline: 'Deadline',
    deadlineNote: 'Deadline note',
    applicationInstructions: 'Application instructions',
    requiredDocuments: 'Required documents',
    applicationUrl: 'Application link',
    sourceUrl: 'Source URL',
  };
  return labels[key];
}

/** Extract from pasted plain text (no markup). */
export function extractFromText(text: string, sourceUrl?: string): ExtractionResult {
  const pseudoHtml = text
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`)
    .join('\n');
  const firstLine = text.split('\n').map((l) => l.trim()).find((l) => l.length > 3) ?? '';
  const result = extractFromMarkup(`<h1>${firstLine.replace(/[<&]/g, '')}</h1>${pseudoHtml}`, sourceUrl);
  if (firstLine && !result.fields.title) {
    result.fields.title = { value: firstLine.slice(0, 200), confidence: 'medium', evidence: firstLine };
  }
  return result;
}

// ── Optional AI second pass ──────────────────────────────────

const AI_SCHEMA_HINT = `{
  "title": string, "organizationName": string, "category": one of ${CATEGORIES.join('|')},
  "summary": string, "description": string, "location": string|null,
  "remote": boolean|null, "countriesAccepted": string[]|null,
  "ageMin": number|null, "ageMax": number|null,
  "educationLevels": (${EDUCATION_LEVELS.join('|')})[]|null,
  "fieldsOfStudy": string[]|null,
  "financialRequirement": "none"|"free"|"paid"|"varies"|"unknown",
  "benefits": string|null, "applicationDeadline": "YYYY-MM-DD"|null,
  "applicationInstructions": string|null, "requiredDocuments": string[]|null,
  "applicationUrl": string|null
}`;

interface AiField {
  value: unknown;
  quote: string;
}

function normalizeForQuote(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').replace(/[“”"']/g, '').trim();
}

export function quoteSupported(quote: string, source: string, minLength = 10): boolean {
  const q = normalizeForQuote(quote);
  if (q.length < minLength) return false;
  return normalizeForQuote(source).includes(q);
}

/**
 * Ask an OpenAI-compatible model to fill only fields the rules pass missed.
 * Every returned value must carry a verbatim quote from the source; values
 * whose quote cannot be found are dropped. This prevents silent fabrication.
 */
export async function aiExtract(
  text: string,
  sourceUrl: string | undefined,
  wanted: FieldKey[],
): Promise<{ fields: Partial<Record<FieldKey, ExtractedField>>; warnings: string[] }> {
  const warnings: string[] = [];
  if (!config.ai.apiKey) return { fields: {}, warnings };
  if (!wanted.length) return { fields: {}, warnings };

  const truncated = text.slice(0, 24_000);
  const prompt = `You extract structured data for a student opportunity directory from the announcement text below.

Return ONLY a JSON object whose keys are the fields requested and whose values are objects:
{ "<field>": { "value": <value>, "quote": "<verbatim span from the text that supports it>" } }

Requested fields: ${wanted.join(', ')}
Field schema: ${AI_SCHEMA_HINT}

Rules:
- Use the exact wording of the source. If a value is not clearly stated, omit the field entirely.
- Never guess a deadline, amount, eligibility rule or URL. No field may be inferred.
- "quote" MUST be copied character-for-character from the text below (10-400 chars).
- countriesAccepted may contain "*" only if the text explicitly says all countries / worldwide.
- applicationDeadline must be ISO (YYYY-MM-DD) and derived from a date in the quote.

TEXT:
"""
${truncated}
"""`;

  try {
    const response = await fetch(`${config.ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.ai.apiKey}`,
      },
      body: JSON.stringify({
        model: config.ai.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: 'You are a careful, literal data extraction engine. Never fabricate.' },
          { role: 'user', content: prompt },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      warnings.push(`AI assist unavailable (HTTP ${response.status}); deterministic extraction was used.`);
      return { fields: {}, warnings };
    }
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) {
      warnings.push('AI assist returned no content; deterministic extraction was used.');
      return { fields: {}, warnings };
    }
    const parsed = JSON.parse(content) as Record<string, AiField>;
    const fields: Partial<Record<FieldKey, ExtractedField>> = {};
    for (const [key, entry] of Object.entries(parsed)) {
      if (!wanted.includes(key as FieldKey)) continue;
      if (!entry || typeof entry !== 'object') continue;
      const quote = typeof entry.quote === 'string' ? entry.quote : '';
      if (!quoteSupported(quote, truncated)) {
        warnings.push(`AI suggestion for “${key}” was rejected: the supporting quote is not in the source.`);
        continue;
      }
      const coerced = coerceField(key as FieldKey, entry.value);
      if (coerced === undefined) continue;
      fields[key as FieldKey] = {
        value: coerced,
        confidence: 'medium',
        evidence: quote.slice(0, 400),
      };
    }
    return { fields, warnings };
  } catch (err) {
    warnings.push(`AI assist failed (${(err as Error).message}); deterministic extraction was used.`);
    return { fields: {}, warnings };
  }
}

function coerceField(key: FieldKey, value: unknown): unknown {
  switch (key) {
    case 'remote':
      return typeof value === 'boolean' ? value : undefined;
    case 'ageMin':
    case 'ageMax':
      return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
    case 'countriesAccepted':
    case 'educationLevels':
    case 'fieldsOfStudy':
    case 'requiredDocuments':
      return Array.isArray(value) && value.every((v) => typeof v === 'string') ? value : undefined;
    case 'category':
      return typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value)
        ? value
        : undefined;
    case 'applicationDeadline':
      return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
    case 'applicationUrl':
    case 'sourceUrl':
      return typeof value === 'string' && /^https?:\/\//i.test(value) ? value : undefined;
    case 'financialRequirement':
      return typeof value === 'string' &&
        ['none', 'free', 'paid', 'varies', 'unknown'].includes(value)
        ? value
        : undefined;
    default:
      return typeof value === 'string' ? value.slice(0, 8000) : undefined;
  }
}

/** Full pipeline: deterministic first, optional AI gap-fill, strict merge. */
export async function runExtraction(params: {
  html?: string;
  text?: string;
  sourceUrl?: string;
  useAi?: boolean;
}): Promise<ExtractionResult> {
  const base = params.html
    ? extractFromMarkup(params.html, params.sourceUrl)
    : extractFromText(params.text ?? '', params.sourceUrl);

  if (!params.useAi || !config.ai.apiKey) return base;

  // Only ask the model for fields the deterministic pass could not find,
  // and skip fields that must never be model-derived.
  const wanted = base.missing.filter(
    (key) => !['sourceUrl', 'organizationName'].includes(key),
  );
  const ai = await aiExtract(params.html ? htmlToText(params.html) : (params.text ?? ''), params.sourceUrl, wanted);
  const merged: ExtractionResult = {
    ...base,
    fields: { ...base.fields },
    warnings: [...base.warnings, ...ai.warnings],
    engine: 'rules+ai',
  };
  for (const [key, field] of Object.entries(ai.fields) as [FieldKey, ExtractedField][]) {
    if (merged.fields[key] === undefined) merged.fields[key] = field;
  }
  merged.missing = FIELD_KEYS.filter((key) => merged.fields[key] === undefined);
  return merged;
}
