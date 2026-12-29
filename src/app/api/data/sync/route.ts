import type { NextRequest } from 'next/server';
import { billingFor, gateFor } from '@/lib/server/access';
import { getSession, json, sameOrigin } from '@/lib/server/auth';
import { type Query, db } from '@/lib/server/db';
import { KINDS, type SyncOp } from '@/lib/sync';

export const dynamic = 'force-dynamic';

const MAX_OPS = 3000;
const MAX_BODY = 8 * 1024 * 1024;
const MAX_ROW = 400 * 1024; // a center row can carry its logo
const KIND_SET = new Set<string>(KINDS);
const ID = /^[\w:.\-]{1,160}$/;

/**
 * Saves changed rows for the signed-in user's workspace. The workspace comes from the session,
 * never from the request, so one customer can't write into another's data.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const user = await getSession(req);
  if (!user) return json({ error: 'Sign in required.' }, 401);
  const billing = await billingFor(user);
  const gate = gateFor(user, billing);
  if (gate) return json({ error: gate === 'verify' ? 'Confirm your email first.' : 'Choose a plan to continue.', gate }, 403);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return json({ error: 'Too much data in one save.' }, 413);

  const body = (await req.json().catch(() => null)) as { ops?: SyncOp[]; workspaceName?: string } | null;
  const ops = Array.isArray(body?.ops) ? body.ops : [];
  if (ops.length > MAX_OPS) return json({ error: `Send at most ${MAX_OPS} changes at a time.` }, 413);

  const upserts: { kind: string; id: string; centerId: string | null; json: string }[] = [];
  const deletes = new Map<string, string[]>();
  for (const op of ops) {
    if (!op || !KIND_SET.has(op.kind) || typeof op.id !== 'string' || !ID.test(op.id)) return json({ error: 'Invalid change.' }, 400);
    const centerId = typeof op.centerId === 'string' && ID.test(op.centerId) ? op.centerId : null;
    if (op.data === null) {
      deletes.set(op.kind, [...(deletes.get(op.kind) ?? []), op.id]);
      continue;
    }
    if (typeof op.data !== 'object') return json({ error: 'Invalid change.' }, 400);
    const text = JSON.stringify(op.data);
    if (text.length > MAX_ROW) return json({ error: `A ${op.kind} record is too large.` }, 413);
    upserts.push({ kind: op.kind, id: op.id, centerId, json: text });
  }

  const ws = user.workspaceId;
  const { students: maxStudents, branches: maxBranches } = billing.limits;
  const counts = (q: Query) =>
    q<{ students: number; centers: number }>(
      `select count(*) filter (where kind = 'students' and data->>'status' = 'active')::int as students,
              count(*) filter (where kind = 'centers')::int as centers
         from records where workspace_id = $1`,
      [ws],
    ).then((r) => r.rows[0]);
  const { tx } = await db();
  const updatedAt = await tx(async (q) => {
    const before = maxStudents != null || maxBranches != null ? await counts(q) : null;
    for (const [kind, ids] of deletes) {
      await q(`delete from records where workspace_id = $1 and kind = $2 and id = any($3)`, [ws, kind, ids]);
      if (kind === 'students') await q(`delete from student_photos where workspace_id = $1 and student_id = any($2)`, [ws, ids]);
    }
    // Multi-row upserts in chunks keep a big import to a handful of statements.
    for (let i = 0; i < upserts.length; i += 200) {
      const chunk = upserts.slice(i, i + 200);
      const params: unknown[] = [ws];
      const values = chunk.map((u) => {
        params.push(u.kind, u.id, u.centerId, u.json);
        const n = params.length;
        return `($1, $${n - 3}, $${n - 2}, $${n - 1}, $${n}::jsonb, now())`;
      });
      await q(
        `insert into records (workspace_id, kind, id, center_id, data, updated_at) values ${values.join(', ')}
         on conflict (workspace_id, kind, id) do update set data = excluded.data, center_id = excluded.center_id, updated_at = now()`,
        params,
      );
    }
    // Plan limits: a save may not push the workspace over them (one already over — after a
    // downgrade — can still edit, just not grow). Throwing rolls the whole save back.
    if (before) {
      const after = await counts(q);
      if (maxStudents != null && after.students > maxStudents && after.students > before.students)
        throw new LimitError('students', maxStudents);
      if (maxBranches != null && after.centers > maxBranches && after.centers > before.centers) throw new LimitError('branches', maxBranches);
    }
    const name = typeof body?.workspaceName === 'string' ? body.workspaceName.trim().slice(0, 120) : null;
    const { rows } = await q<{ updated_at: string }>(
      `update workspaces set updated_at = now(), last_active_at = now(), name = coalesce($2, name) where id = $1 returning updated_at`,
      [ws, name || null],
    );
    return new Date(rows[0].updated_at).toISOString();
  }).catch((e) => {
    if (e instanceof LimitError) return e;
    throw e;
  });
  if (updatedAt instanceof LimitError) {
    const what = updatedAt.kind === 'students' ? `${updatedAt.limit} active students` : `${updatedAt.limit} branch${updatedAt.limit === 1 ? '' : 'es'}`;
    return json({ error: `Your plan allows ${what}.`, code: 'limit', kind: updatedAt.kind, limit: updatedAt.limit }, 402);
  }
  return json({ ok: true, updatedAt, saved: upserts.length, deleted: ops.length - upserts.length });
}

class LimitError extends Error {
  constructor(
    readonly kind: 'students' | 'branches',
    readonly limit: number,
  ) {
    super('plan limit');
  }
}
