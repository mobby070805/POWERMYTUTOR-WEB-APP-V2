'use client';

import { Check, Copy, Pencil, RefreshCw, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/Modal';
import { CardHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { WhatsAppLogo } from '@/components/ui/WhatsAppLogo';
import { formatShortDate } from '@/lib/format';
import { PASSWORD, examBatches, normPassword, shortName } from '@/lib/results';
import { useStore } from '@/lib/store';
import type { Exam } from '@/lib/types';

/** A fresh 6-digit code not used by any other exam of this center (`taken` holds normalised passwords). */
function newCode(taken: Set<string>) {
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    const code = String(100000 + (buf[0] % 900000));
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
}

interface Row {
  key: string; // test key + batch
  name: string;
  classId: string;
  batchId: string;
  date: string;
  exams: Exam[];
  code: string;
  ready: boolean;
}

/**
 * Exam passwords for parents: one per test and batch (every subject of a test shares it). Made
 * automatically; the center can set its own and sends each batch its password with the results link.
 * On the Results page it lists every exam of the year; with `exam` (the exam page) just that test.
 */
export function ExamCodes({ link: given, exam }: { link?: string; exam?: Exam }) {
  const { center, exams, batches, classNames, setExamCodes, progress } = useStore();
  const toast = useToast();
  const [renew, setRenew] = useState<Row | null>(null);
  const year = useMemo(
    () =>
      exam
        ? exams.filter((e) => e.classId === exam.classId && e.groupId === exam.groupId && e.name === exam.name)
        : exams.filter((e) => e.academicYear === center.activeYear),
    [exams, exam, center.activeYear],
  );

  // The parents' link (their own domain if set): given by the Results page, else looked up here.
  const [fetched, setFetched] = useState<string | null | undefined>(given === undefined ? undefined : given);
  useEffect(() => {
    if (given !== undefined) return;
    fetch(`/api/results/page?centerId=${encodeURIComponent(center.id)}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { page: null }))
      .then((j: { page: { slug: string; domain: string | null; active: boolean } | null }) =>
        setFetched(j.page?.active ? (j.page.domain ? `https://${j.page.domain}` : `${window.location.origin}/c/${j.page.slug}`) : null),
      )
      .catch(() => setFetched(null));
  }, [given, center.id]);
  const link = given ?? fetched ?? '';

  // Give every test × batch a code (shared by the test's subject exams) if it doesn't have one yet.
  useEffect(() => {
    const taken = new Set(exams.flatMap((e) => Object.values(e.parentCodes ?? {}).map(normPassword)));
    const tests = new Map<string, Exam[]>();
    for (const e of year) tests.set(`${e.classId}|${e.groupId}|${e.name}`, [...(tests.get(`${e.classId}|${e.groupId}|${e.name}`) ?? []), e]);
    const updates: Record<string, Record<string, string>> = {};
    for (const list of tests.values()) {
      for (const b of new Set(list.flatMap((e) => examBatches(e, batches)))) {
        const mine = list.filter((e) => examBatches(e, batches).includes(b));
        if (mine.every((e) => e.parentCodes?.[b])) continue;
        const code = mine.find((e) => e.parentCodes?.[b])?.parentCodes?.[b] ?? newCode(taken);
        for (const e of mine) if (!e.parentCodes?.[b]) (updates[e.id] ??= {})[b] = code;
      }
    }
    if (Object.keys(updates).length) setExamCodes(updates);
  }, [year, exams, batches, setExamCodes]);

  const rows = useMemo(() => {
    const out = new Map<string, Row>();
    for (const e of year) {
      for (const b of examBatches(e, batches)) {
        const key = `${e.classId}|${e.groupId}|${e.name}|${b}`;
        const r = out.get(key) ?? { key, name: e.name, classId: e.classId, batchId: b, date: e.date, exams: [], code: '', ready: true };
        r.exams.push(e);
        r.code ||= e.parentCodes?.[b] ?? '';
        r.date = r.date > e.date ? r.date : e.date;
        r.ready &&= progress.get(e.id)?.status === 'completed';
        out.set(key, r);
      }
    }
    return [...out.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name));
  }, [year, batches, progress]);

  const batchName = (id: string) => batches.find((b) => b.id === id)?.name ?? '';
  const message = (r: Row) =>
    `*${center.name}*\n${shortName(r.name)} results — ${classNames.get(r.classId) ?? ''} ${batchName(r.batchId)}\n\nOpen: ${link}\nExam password: *${r.code}*`;

  // Every password in use (all years), normalised — a password must open exactly one exam/batch.
  const usedElsewhere = (r: Row) =>
    new Set(
      exams.flatMap((e) =>
        Object.entries(e.parentCodes ?? {})
          .filter(([b]) => !(r.exams.some((x) => x.id === e.id) && b === r.batchId))
          .map(([, c]) => normPassword(c)),
      ),
    );

  function setPassword(r: Row, code: string) {
    setExamCodes(Object.fromEntries(r.exams.map((e) => [e.id, { [r.batchId]: code }])));
  }

  function regenerate(r: Row) {
    const code = newCode(usedElsewhere(r));
    setPassword(r, code);
    toast(`New password for ${shortName(r.name)} · ${batchName(r.batchId)}: ${code}. The old one no longer works.`);
  }

  const [editing, setEditing] = useState<{ key: string; value: string; error: string } | null>(null);

  function saveEdit(r: Row) {
    if (!editing) return;
    const value = editing.value.trim();
    if (!PASSWORD.test(value)) return setEditing({ ...editing, error: 'Use 4–20 letters or numbers (no spaces).' });
    if (usedElsewhere(r).has(normPassword(value))) return setEditing({ ...editing, error: 'Another exam or batch already uses this password.' });
    setPassword(r, value);
    setEditing(null);
    toast(`Password for ${shortName(r.name)} · ${batchName(r.batchId)} is now ${value}. The old one no longer works.`);
  }

  return (
    <section className="card mt-4 overflow-hidden">
      <div className="p-4 sm:p-5">
        <CardHeader
          title={exam ? 'Share with parents' : 'Exam passwords for parents'}
          sub={
            exam
              ? 'Each batch has its own password for this exam — parents only see their own batch. Set your own with ✎, then send it with the link.'
              : 'Parents need the password to open an exam — and only see their own batch. Set your own with ✎, or use the one made for you. Send each batch its password with the link.'
          }
        />
        {fetched === null && (
          <p className="mt-3 rounded-2xl bg-cream-soft p-3 text-[13px] text-ink-soft">
            Your parents’ results link isn’t switched on yet.{' '}
            <Link href="/results" className="font-semibold text-ink underline">
              Set it up in Results
            </Link>{' '}
            to send passwords with it.
          </p>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-ink-muted">No exams this year yet. Passwords appear here as you add exams.</p>
      ) : (
        <ul className="max-h-[480px] divide-y divide-ink/[0.06] overflow-y-auto border-t border-ink/[0.06]">
          {rows.map((r) => (
            <li key={r.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-ink" title={r.name}>
                  {r.name}
                </p>
                <p className="text-[12px] text-ink-muted">
                  {classNames.get(r.classId)} · {batchName(r.batchId)} · {formatShortDate(r.date)} ·{' '}
                  <span className={r.ready ? 'text-green' : ''}>{r.ready ? 'marks complete' : 'marks pending'}</span>
                </p>
              </div>
              {editing?.key === r.key ? (
                <form
                  className="flex flex-wrap items-start gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    saveEdit(r);
                  }}
                >
                  <div>
                    <input
                      autoFocus
                      className={`input h-9 w-44 py-1 font-display text-[15px] font-bold tracking-[0.12em] ${editing.error ? 'input-error' : ''}`}
                      value={editing.value}
                      maxLength={20}
                      autoCapitalize="none"
                      spellCheck={false}
                      onChange={(e) => setEditing({ key: r.key, value: e.target.value.replace(/[^A-Za-z0-9]/g, ''), error: '' })}
                      aria-label={`Password for ${shortName(r.name)} ${batchName(r.batchId)}`}
                    />
                    {editing.error && <p className="mt-1 max-w-[16rem] text-[12px] font-medium text-danger">{editing.error}</p>}
                  </div>
                  <button className="btn-ink btn-sm h-9">Save</button>
                  <button type="button" className="icon-btn h-9 w-9" aria-label="Cancel" onClick={() => setEditing(null)}>
                    <X className="h-4 w-4" strokeWidth={1.8} />
                  </button>
                </form>
              ) : (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="num rounded-xl bg-cream-soft px-3 py-1.5 font-display text-[15px] font-extrabold tracking-[0.12em]">{r.code || '······'}</span>
                <button className="icon-btn h-8 w-8" title="Set your own password" aria-label="Edit password" onClick={() => setEditing({ key: r.key, value: r.code, error: '' })}>
                  <Pencil className="h-4 w-4" strokeWidth={1.8} />
                </button>
                {link && (
                  <>
                    <CopyText text={message(r)} />
                    <a className="btn-ghost btn-sm" href={`https://wa.me/?text=${encodeURIComponent(message(r))}`} target="_blank" rel="noreferrer">
                      <WhatsAppLogo className="h-4 w-4" />
                      WhatsApp
                    </a>
                  </>
                )}
                <button className="icon-btn h-8 w-8" title="Make a new random password (the old one stops working)" aria-label="New password" onClick={() => setRenew(r)}>
                  <RefreshCw className="h-4 w-4" strokeWidth={1.8} />
                </button>
              </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(renew)}
        onClose={() => setRenew(null)}
        onConfirm={() => {
          if (renew) regenerate(renew);
          setRenew(null);
        }}
        title="Make a new password?"
        message="The old password stops working straight away — on every phone, even where it was already entered. Send the new one to this batch’s parents."
        confirmLabel="New password"
        destructive={false}
      />
    </section>
  );
}

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      className="btn-ghost btn-sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1800);
        } catch {
          window.prompt('Copy this message', text);
        }
      }}
    >
      {done ? <Check className="h-4 w-4" strokeWidth={2.2} /> : <Copy className="h-4 w-4" strokeWidth={1.8} />}
      {done ? 'Copied' : 'Copy message'}
    </button>
  );
}
