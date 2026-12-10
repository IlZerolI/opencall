import type { Db } from '../db.ts';
import {
  ApiError,
  assertSameOrigin,
  json,
  jsonList,
  noContent,
  readJson,
  route,
} from '../lib/http.ts';
import { uuid } from '../lib/crypto.ts';
import { nowIso } from '../lib/utils.ts';
import { extractSchema, opportunityInputSchema } from '../lib/schemas.ts';
import { requireUser, recordAudit } from '../auth.ts';
import { runExtraction } from '../services/extract.ts';
import { FetchBlockedError, safeFetch } from '../services/fetch-url.ts';
import { extractPdfText } from '../services/pdf.ts';
import { createOpportunity } from '../services/opportunity-write.ts';
import { mapOpportunity, getOpportunityRow } from '../services/opportunities.ts';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

interface JobRow {
  id: string;
  user_id: string | null;
  input_type: string;
  source_url: string | null;
  status: string;
  input_excerpt: string | null;
  fields_json: string;
  missing_json: string;
  warnings_json: string;
  engine: string;
  error: string | null;
  opportunity_id: string | null;
  created_at: string;
  updated_at: string;
}

function serializeJob(row: JobRow) {
  const parse = <T>(raw: string, fallback: T): T => {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  };
  return {
    id: row.id,
    inputType: row.input_type,
    sourceUrl: row.source_url,
    status: row.status,
    inputExcerpt: row.input_excerpt,
    fields: parse<Record<string, unknown>>(row.fields_json, {}),
    missing: parse<string[]>(row.missing_json, []),
    warnings: parse<string[]>(row.warnings_json, []),
    engine: row.engine,
    error: row.error,
    opportunityId: row.opportunity_id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function readRaw(req: Request, max: number): Promise<Buffer> {
  const length = Number(req.headers.get('content-length') ?? 0);
  if (length > max) throw new ApiError(413, 'too_large', 'That file is larger than 5 MB.');
  const buffer = Buffer.from(await req.arrayBuffer());
  if (buffer.byteLength > max) throw new ApiError(413, 'too_large', 'That file is larger than 5 MB.');
  return buffer;
}

export function extractRoutes(db: Db) {
  return [
    route(
      'POST',
      '/api/extract',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const body = await readJson(ctx.req, extractSchema);
        const id = uuid();
        const now = nowIso();
        ctx.db
          .prepare(
            `INSERT INTO extraction_jobs (id, user_id, input_type, source_url, status, input_excerpt,
              fields_json, missing_json, warnings_json, engine, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(
            id,
            user.id,
            body.inputType,
            body.url ?? null,
            'running',
            (body.text ?? body.url ?? '').slice(0, 500),
            '{}',
            '[]',
            '[]',
            'rules',
            now,
            now,
          );

        try {
          let extraction;
          if (body.inputType === 'url') {
            const fetched = await safeFetch(body.url!);
            if (fetched.contentType.includes('application/pdf')) {
              throw ApiError.badRequest(
                'That URL points to a PDF. Download it and use the file upload instead.',
              );
            }
            extraction = await runExtraction({
              html: fetched.body,
              sourceUrl: fetched.finalUrl,
              useAi: true,
            });
          } else {
            extraction = await runExtraction({ text: body.text!, useAi: true });
          }
          ctx.db
            .prepare(
              `UPDATE extraction_jobs SET status = 'completed', fields_json = ?, missing_json = ?,
                warnings_json = ?, engine = ?, updated_at = ? WHERE id = ?`,
            )
            .run(
              JSON.stringify(extraction.fields),
              JSON.stringify(extraction.missing),
              JSON.stringify(extraction.warnings),
              extraction.engine,
              nowIso(),
              id,
            );
          const row = ctx.db.prepare('SELECT * FROM extraction_jobs WHERE id = ?').get(id) as unknown as JobRow;
          return json({ job: serializeJob(row), extraction }, 201);
        } catch (err) {
          const message =
            err instanceof FetchBlockedError
              ? `That URL cannot be fetched: ${err.reason}.`
              : err instanceof ApiError
                ? err.message
                : (err as Error).message;
          ctx.db
            .prepare('UPDATE extraction_jobs SET status = ?, error = ?, updated_at = ? WHERE id = ?')
            .run('failed', message, nowIso(), id);
          if (err instanceof ApiError) throw err;
          throw ApiError.badRequest(message);
        }
      },
      { guard: 'auth', rateLimit: { scope: 'extract', limit: 12, windowMs: 10 * 60_000 } },
    ),

    route(
      'POST',
      '/api/extract/file',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const contentType = (ctx.req.headers.get('content-type') ?? '').toLowerCase();
        const filename = ctx.req.headers.get('x-filename') ?? 'upload';
        const buffer = await readRaw(ctx.req, MAX_UPLOAD_BYTES);

        let text: string;
        let inputType: 'pdf' | 'file' = 'file';
        if (contentType.includes('application/pdf') || filename.toLowerCase().endsWith('.pdf')) {
          inputType = 'pdf';
          if (!buffer.subarray(0, 5).toString('latin1').startsWith('%PDF')) {
            throw ApiError.badRequest('That file is not a valid PDF document.');
          }
          const extracted = extractPdfText(buffer);
          if (!extracted) {
            throw ApiError.unprocessable('No selectable text was found in that PDF. Paste the announcement text instead.');
          }
          text = extracted;
        } else if (
          contentType.includes('text/plain') ||
          contentType.includes('text/markdown') ||
          filename.toLowerCase().endsWith('.txt') ||
          filename.toLowerCase().endsWith('.md')
        ) {
          text = buffer.toString('utf8');
        } else {
          throw ApiError.badRequest('Upload a PDF or plain-text (.txt) file.');
        }
        if (text.trim().length < 40) {
          throw ApiError.unprocessable('That document does not contain enough text to extract from.');
        }

        const id = uuid();
        const now = nowIso();
        ctx.db
          .prepare(
            `INSERT INTO extraction_jobs (id, user_id, input_type, source_url, status, input_excerpt,
              fields_json, missing_json, warnings_json, engine, created_at, updated_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
          )
          .run(id, user.id, inputType, null, 'running', text.slice(0, 500), '{}', '[]', '[]', 'rules', now, now);

        try {
          const extraction = await runExtraction({ text, useAi: true });
          ctx.db
            .prepare(
              `UPDATE extraction_jobs SET status='completed', fields_json=?, missing_json=?, warnings_json=?,
                engine=?, updated_at=? WHERE id=?`,
            )
            .run(
              JSON.stringify(extraction.fields),
              JSON.stringify(extraction.missing),
              JSON.stringify(extraction.warnings),
              extraction.engine,
              nowIso(),
              id,
            );
          const row = ctx.db.prepare('SELECT * FROM extraction_jobs WHERE id = ?').get(id) as unknown as JobRow;
          return json({ job: serializeJob(row), extraction }, 201);
        } catch (err) {
          ctx.db
            .prepare('UPDATE extraction_jobs SET status=?, error=?, updated_at=? WHERE id=?')
            .run('failed', (err as Error).message, nowIso(), id);
          throw ApiError.badRequest((err as Error).message);
        }
      },
      { guard: 'auth', rateLimit: { scope: 'extract-file', limit: 10, windowMs: 10 * 60_000 } },
    ),

    route(
      'GET',
      '/api/extract',
      (ctx) => {
        const user = requireUser(ctx);
        const rows = ctx.db
          .prepare(
            user.role === 'admin'
              ? 'SELECT * FROM extraction_jobs ORDER BY created_at DESC LIMIT 100'
              : 'SELECT * FROM extraction_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
          )
          .all(...(user.role === 'admin' ? [] : [user.id])) as unknown as JobRow[];
        return jsonList(rows.map(serializeJob), { total: rows.length });
      },
      { guard: 'auth' },
    ),

    route(
      'GET',
      '/api/extract/:id',
      (ctx) => {
        const user = requireUser(ctx);
        const row = ctx.db.prepare('SELECT * FROM extraction_jobs WHERE id = ?').get(ctx.params.id!) as
          | JobRow
          | undefined;
        if (!row) throw ApiError.notFound('Extraction job not found.');
        if (user.role !== 'admin' && row.user_id !== user.id) throw ApiError.forbidden();
        return json(serializeJob(row));
      },
      { guard: 'auth' },
    ),

    route(
      'POST',
      '/api/extract/:id/publish',
      async (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const job = ctx.db.prepare('SELECT * FROM extraction_jobs WHERE id = ?').get(ctx.params.id!) as
          | JobRow
          | undefined;
        if (!job) throw ApiError.notFound('Extraction job not found.');
        if (user.role !== 'admin' && job.user_id !== user.id) throw ApiError.forbidden();
        if (job.status === 'published') throw ApiError.conflict('This extraction has already been published.');

        const raw = await readJson(ctx.req, opportunityInputSchema);
        const status = user.role === 'admin' ? 'published' : 'draft';
        const id = createOpportunity(ctx.db, { ...raw, status }, {
          createdBy: user.id,
          status,
          isSample: false,
        });
        ctx.db
          .prepare('UPDATE extraction_jobs SET status = ?, opportunity_id = ?, updated_at = ? WHERE id = ?')
          .run('published', id, nowIso(), job.id);
        recordAudit(ctx.db, user.id, 'extraction.publish', 'opportunity', id, `job=${job.id}`);
        return json(mapOpportunity(getOpportunityRow(ctx.db, id)!), 201);
      },
      { guard: 'auth' },
    ),

    route(
      'DELETE',
      '/api/extract/:id',
      (ctx) => {
        assertSameOrigin(ctx);
        const user = requireUser(ctx);
        const job = ctx.db.prepare('SELECT * FROM extraction_jobs WHERE id = ?').get(ctx.params.id!) as
          | JobRow
          | undefined;
        if (!job) throw ApiError.notFound('Extraction job not found.');
        if (user.role !== 'admin' && job.user_id !== user.id) throw ApiError.forbidden();
        ctx.db.prepare('DELETE FROM extraction_jobs WHERE id = ?').run(job.id);
        return noContent();
      },
      { guard: 'auth' },
    ),
  ];
}
