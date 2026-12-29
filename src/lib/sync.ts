/**
 * How the in-browser store maps onto the database: each list in AppData is a "kind", each item a
 * row. Saving sends only the rows that changed since the last save (the store updates immutably,
 * so an unchanged row keeps the same object and is skipped without comparing contents).
 */
import type { BillingSummary } from '@/lib/plans';
import type { AppData } from './types';

export const KINDS = [
  'centers',
  'groups',
  'classes',
  'batches',
  'subjects',
  'teachers',
  'students',
  'exams',
  'marks',
  'attendance',
  'contacts',
  'invoices',
  'messages',
] as const;

export type Kind = (typeof KINDS)[number];

export interface SyncOp {
  kind: Kind;
  id: string;
  centerId: string | null;
  /** null = delete */
  data: unknown | null;
}

type Item = Record<string, unknown>;

/** Row key: the item's id; marks have none, so exam + student identify them. */
export function keyOf(kind: Kind, item: Item): string {
  if (kind === 'marks') return `${item.examId}:${item.studentId}`;
  return String(item.id);
}

function listOf(data: Partial<AppData>, kind: Kind): Item[] {
  return ((data as Record<string, unknown>)[kind] as Item[] | undefined) ?? [];
}

/** Changes needed to turn `prev` into `next`. */
export function diffData(prev: Partial<AppData> | null, next: Partial<AppData>): SyncOp[] {
  const ops: SyncOp[] = [];
  const examCenter = new Map(listOf(next, 'exams').map((e) => [String(e.id), String(e.centerId)]));
  for (const kind of KINDS) {
    const before = new Map(listOf(prev ?? {}, kind).map((i) => [keyOf(kind, i), i]));
    const seen = new Set<string>();
    for (const item of listOf(next, kind)) {
      const id = keyOf(kind, item);
      seen.add(id);
      const old = before.get(id);
      if (old === item) continue;
      if (old && JSON.stringify(old) === JSON.stringify(item)) continue;
      const centerId =
        kind === 'centers' ? id : kind === 'marks' ? (examCenter.get(String(item.examId)) ?? null) : ((item.centerId as string | undefined) ?? null);
      ops.push({ kind, id, centerId, data: item });
    }
    for (const [id, old] of before) {
      if (!seen.has(id)) ops.push({ kind, id, centerId: kind === 'centers' ? id : ((old.centerId as string | undefined) ?? null), data: null });
    }
  }
  return ops;
}

/** Shape of GET /api/data. */
export interface ServerData {
  user: { id: string; email: string; name: string; role: string; admin: boolean };
  workspace: { id: string; name: string };
  billing: BillingSummary;
  collections: Partial<Record<Kind, unknown[]>>;
  updatedAt: string;
}
