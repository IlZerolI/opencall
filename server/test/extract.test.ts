import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyCategory,
  extractCountries,
  extractDeadline,
  extractFromMarkup,
  extractFromText,
  findDates,
  quoteSupported,
} from '../src/services/extract.ts';
import { extractPdfText } from '../src/services/pdf.ts';

const ANNOUNCEMENT = `Summer Research Fellowship 2026

The Institute for Applied Computing invites undergraduate students from any country to apply for
an eight-week paid research fellowship. The fellowship is fully funded and can be completed remotely.

Applications close on 30 June 2026. Applicants must be aged 18-25.

Required documents:
- Academic transcript
- CV or résumé
- One reference letter
`;

test('dates in common formats parse to ISO with positions', () => {
  const dates = findDates('Deadline: 30 June 2026. Rolling until June 15, 2027. Also 2026-03-01.');
  const iso = dates.map((date) => date.iso).filter(Boolean);
  assert.ok(iso.includes('2026-06-30'));
  assert.ok(iso.includes('2027-06-15'));
  assert.ok(iso.includes('2026-03-01'));
});

test('invalid calendar dates are rejected', () => {
  const dates = findDates('31 February 2026');
  assert.equal(dates.filter((date) => date.iso).length, 0);
});

test('ambiguous numeric dates are not silently interpreted', () => {
  const dates = findDates('03/04/2026');
  assert.equal(dates.length, 1);
  assert.equal(dates[0]!.ambiguous, true);
  assert.equal(dates[0]!.iso, '');
});

test('deadline extraction prefers a deadline-labelled date', () => {
  const deadline = extractDeadline(
    'Programme starts 1 March 2026. Applications close on 30 June 2026.',
  );
  assert.equal(deadline?.value, '2026-06-30');
  assert.equal(deadline?.confidence, 'high');
  assert.match(deadline?.evidence ?? '', /Applications close/);
});

test('category classification recognises common opportunity types', () => {
  assert.equal(classifyCategory('A hackathon for student teams to build prototypes')?.value, 'hackathon');
  assert.equal(
    classifyCategory('This scholarship covers tuition and living costs for undergraduates')?.value,
    'scholarship',
  );
  assert.equal(
    classifyCategory('A paid internship where interns join a research lab for the summer')?.value,
    'internship',
  );
});

test('open-to-all country detection returns the wildcard token', () => {
  const countries = extractCountries(
    'The programme is open to applicants from any country and all nationalities are welcome.',
  );
  assert.deepEqual(countries?.value, ['*']);
});

test('explicit country lists are extracted only in eligibility context', () => {
  const countries = extractCountries(
    'Eligible countries: applicants must be citizens of English, Kenya or Bangladesh.',
  );
  assert.ok(countries?.value.includes('English'));
  assert.ok(countries?.value.includes('Kenya'));
});

test('JSON-LD structured data is used when present', () => {
  const html = `<html><head><title>Fallback</title>
    <script type="application/ld+json">${JSON.stringify({
      '@type': 'JobPosting',
      title: 'Machine Learning Intern',
      hiringOrganization: { name: 'Northwind Labs' },
      jobLocation: { address: { addressLocality: 'Berlin', addressCountry: 'DE' } },
    })}</script></head><body><p>${ANNOUNCEMENT}</p></body></html>`;
  const result = extractFromMarkup(html, 'https://example.org/job');
  assert.equal(result.fields.title?.value, 'Machine Learning Intern');
  assert.equal(result.fields.organizationName?.value, 'Northwind Labs');
  assert.equal(result.fields.location?.value, 'Berlin, DE');
});

test('unknown fields are listed as missing instead of invented', () => {
  const result = extractFromText('A short notice about a scholarship with no other details.');
  assert.ok(result.missing.includes('ageMin'));
  assert.ok(result.missing.includes('applicationUrl'));
  assert.equal(result.fields.applicationDeadline, undefined);
  assert.ok(result.warnings.some((warning) => /not found|left unknown/i.test(warning)));
});

test('plain text extraction finds deadline, education and documents', () => {
  const result = extractFromText(ANNOUNCEMENT, 'https://example.org/summer');
  assert.equal(result.fields.applicationDeadline?.value, '2026-06-30');
  assert.deepEqual(result.fields.countriesAccepted?.value, ['*']);
  assert.equal(result.fields.ageMin?.value, 18);
  assert.equal(result.fields.ageMax?.value, 25);
  const documents = result.fields.requiredDocuments?.value;
  assert.ok(Array.isArray(documents) && documents.length > 0);
  assert.equal(result.fields.sourceUrl?.value, 'https://example.org/summer');
});

test('AI quote verification only accepts verbatim source spans', () => {
  const source = 'Applications close on 30 June 2026 for all eligible students.';
  assert.equal(quoteSupported('Applications close on 30 June 2026', source), true);
  assert.equal(quoteSupported('Applications close on 31 July 2026', source), false);
  assert.equal(quoteSupported('short', source), false);
});

test('PDF extraction returns null for non-PDF input', () => {
  assert.equal(extractPdfText(Buffer.from('not a pdf at all')), null);
});
