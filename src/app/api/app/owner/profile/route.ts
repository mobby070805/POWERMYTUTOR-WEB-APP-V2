import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { getRecord, pickCenter, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { getBranding } from '@/lib/server/appBranding';
import { loadRegion, phoneProblem, teacherLogin } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

interface Center { id: string; name: string; address?: string; city?: string; phone?: string; email?: string; [k: string]: unknown }

/** Institute profile: logo (app-side) + name, address, phone, email (the website's centre record) + website. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const centerId = await pickCenter(query, ws, req.nextUrl.searchParams.get('center'));
  const c = centerId ? await getRecord<Center>(query, ws, 'centers', centerId) : null;
  const b = await getBranding(query, ws);
  return json({ centerId, name: c?.name ?? '', address: c?.address ?? '', city: c?.city ?? '', phone: c?.phone ?? '', email: c?.email ?? '', website: b.website, signatory: b.signatory, logoUrl: b.logoUrl });
}

/** { centerId?, name, address, city, phone, email, website, logoFileId: string | null | undefined } */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (k: string, n: number) => String(b?.[k] ?? '').trim().slice(0, n);
  const name = str('name', 100);
  if (!name) return json({ error: 'Enter the institute’s name.' }, 400);
  const phone = str('phone', 16);
  const bad = phone ? phoneProblem(ws, phone, 'phone') : null;
  if (bad) return json({ error: bad }, 400);
  const { tx } = await db();
  const out = await tx(async (q) => {
    const centerId = await pickCenter(q, ws, b?.centerId);
    if (!centerId) return { error: 'Set up your institute first.' };
    const c = await getRecord<Center>(q, ws, 'centers', centerId);
    if (!c) return { error: 'Set up your institute first.' };
    await upsertRecord(q, ws, 'centers', centerId, centerId, { ...c, name, address: str('address', 200), city: str('city', 60), phone, email: str('email', 120) });
    if (b?.logoFileId !== undefined) {
      const fid = b.logoFileId === null ? null : String(b.logoFileId);
      if (fid) {
        const { rows } = await q<{ mime: string }>(`select mime from app_files where workspace_id = $1 and id = $2`, [ws, fid]);
        if (!rows[0] || !rows[0].mime.startsWith('image/')) return { error: 'The logo must be a photo (JPG or PNG).' };
      }
      await q(`insert into app_branding (workspace_id, logo_file_id, website, signatory, updated_at) values ($1, $2, $3, $4, now())
        on conflict (workspace_id) do update set logo_file_id = excluded.logo_file_id, website = excluded.website, signatory = excluded.signatory, updated_at = now()`, [ws, fid, str('website', 120), str('signatory', 80)]);
    } else {
      await q(`insert into app_branding (workspace_id, website, signatory, updated_at) values ($1, $2, $3, now())
        on conflict (workspace_id) do update set website = excluded.website, signatory = excluded.signatory, updated_at = now()`, [ws, str('website', 120), str('signatory', 80)]);
    }
    return { ok: true };
  });
  if ('error' in out) return json({ error: out.error }, 400);
  return json(out);
}

