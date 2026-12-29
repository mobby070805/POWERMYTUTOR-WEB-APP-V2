import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { PrintButton } from '@/components/results/PrintButton';
import { PublicFrame, Unavailable } from '@/components/results/PublicFrame';
import { ResultsExplorer } from '@/components/results/ResultsExplorer';
import { db } from '@/lib/server/db';
import { CODES_COOKIE, SLUG, loadPublicPage, parseCodes } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.slice(0, 200) : undefined);

async function find(props: Props) {
  const { slug } = await props.params;
  if (!SLUG.test(slug)) return null;
  const q = await props.searchParams;
  const codes = parseCodes((await cookies()).get(CODES_COOKIE)?.value);
  return loadPublicPage((await db()).query, { slug }, { batchId: one(q.batch), groupId: one(q.type), test: one(q.test) }, codes).catch(() => null);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await find(props);
  // Shared with parents only: never listed by search engines.
  return { title: page ? `Exam results · ${page.view.center.name}` : 'Exam results', robots: { index: false, follow: false } };
}

/** A center's one results link: app.powermytutor.com/c/<name>?batch=…&type=…&test=… */
export default async function Page(props: Props) {
  const page = await find(props);
  return (
    <PublicFrame>
      {page ? (
        <>
          <ResultsExplorer view={page.view} slug={page.slug} />
          {page.view.board && (
            <div className="no-print mt-6 flex justify-center">
              <PrintButton />
            </div>
          )}
        </>
      ) : (
        <Unavailable title="Results aren’t available" text="Check the link, or ask the center — they may have switched this page off." />
      )}
    </PublicFrame>
  );
}
