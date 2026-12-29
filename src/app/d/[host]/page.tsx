import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { PrintButton } from '@/components/results/PrintButton';
import { PublicFrame, Unavailable } from '@/components/results/PublicFrame';
import { ResultsExplorer } from '@/components/results/ResultsExplorer';
import { db } from '@/lib/server/db';
import { CODES_COOKIE, DOMAIN, loadPublicPage, parseCodes } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ host: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.slice(0, 200) : undefined);

async function find(props: Props) {
  const host = decodeURIComponent((await props.params).host).toLowerCase();
  if (!DOMAIN.test(host)) return null;
  const q = await props.searchParams;
  const codes = parseCodes((await cookies()).get(CODES_COOKIE)?.value);
  return loadPublicPage((await db()).query, { domain: host }, { batchId: one(q.batch), groupId: one(q.type), test: one(q.test) }, codes).catch(() => null);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await find(props);
  return { title: page ? `Exam results · ${page.view.center.name}` : 'Exam results', robots: { index: false, follow: false } };
}

/**
 * A center's own address (e.g. results.yourcenter.com, pointed here by DNS). The middleware
 * rewrites every path on such a host to here, keeping ?batch=…&type=…&test=….
 */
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
        <Unavailable title="Not set up yet" text="This address isn’t connected to a results page yet." />
      )}
    </PublicFrame>
  );
}
