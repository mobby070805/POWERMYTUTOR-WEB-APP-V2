import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicFrame, Unavailable } from '@/components/results/PublicFrame';
import { ResultBoard } from '@/components/results/ResultBoard';
import type { ResultSnapshot } from '@/lib/results';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ token: string }> };

/**
 * Links from the first version of Results (one link per published result, Oct 2026). Parents may
 * still have them in WhatsApp, so they keep opening: the result as it was published, plus the way
 * to the center's results page with every class and test.
 */
async function load(token: string) {
  if (!/^[\w-]{10,64}$/.test(token)) return null;
  const { query } = await db();
  const { rows } = await query<{ snapshot: ResultSnapshot | string; active: boolean; workspace_id: string; center_id: string | null }>(
    `select snapshot, active, workspace_id, center_id from result_shares where token = $1`,
    [token],
  );
  const r = rows[0];
  if (!r) return null;
  const { rows: pages } = await query<{ slug: string }>(
    `select slug from result_pages where workspace_id = $1 and active and ($2::text is null or center_id = $2) limit 1`,
    [r.workspace_id, r.center_id],
  );
  return {
    active: r.active,
    snap: typeof r.snapshot === 'string' ? (JSON.parse(r.snapshot) as ResultSnapshot) : r.snapshot,
    slug: pages[0]?.slug ?? null,
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load((await params).token).catch(() => null);
  return { title: found?.active ? `${found.snap.title} · ${found.snap.center.name}` : 'Exam result', robots: { index: false, follow: false } };
}

export default async function Page({ params }: Props) {
  const found = await load((await params).token).catch(() => null);
  return (
    <PublicFrame>
      {found?.slug && (
        <Link href={`/c/${found.slug}`} className="btn-primary mb-4 w-full py-2.5">
          See every class and test →
        </Link>
      )}
      {found?.active ? (
        <ResultBoard snap={found.snap} search />
      ) : (
        <Unavailable title="This result isn’t available" text="Please ask the center for its results link." />
      )}
    </PublicFrame>
  );
}
