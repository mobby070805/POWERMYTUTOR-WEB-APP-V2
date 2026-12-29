/** The institute's own logo and website (server only). */
import type { Query } from './db';
import { fileInfos } from './appFiles';

export async function getBranding(q: Query, ws: string) {
  const { rows } = await q<{ logo_file_id: string | null; website: string; signatory: string }>(`select logo_file_id, website, signatory from app_branding where workspace_id = $1`, [ws]);
  const r = rows[0];
  const logo = r?.logo_file_id ? (await fileInfos(q, ws, [r.logo_file_id])).get(r.logo_file_id) : undefined;
  // Address / phone of the first branch, for documents the teacher app makes (payslips).
  const { rows: cr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'centers' order by updated_at limit 1`, [ws]);
  const c = cr[0] ? ((typeof cr[0].data === 'string' ? JSON.parse(cr[0].data) : cr[0].data) as { address?: string; city?: string; phone?: string; email?: string }) : null;
  return {
    logoUrl: logo?.url ?? null, website: r?.website ?? '', signatory: r?.signatory ?? '',
    address: [c?.address, c?.city].filter(Boolean).join(', '), phone: c?.phone ?? '', email: c?.email ?? '',
  };
}
