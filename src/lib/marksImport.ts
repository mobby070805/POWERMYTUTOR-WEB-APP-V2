/**
 * Reading pasted or uploaded marks: one student per line — an ID, name or roll number, then the
 * marks (or AB), then an optional remark. Columns may be separated by tabs (Excel), commas (CSV)
 * or spaces (typed or copied from a PDF/WhatsApp).
 *
 * A line is only ever matched to a student by an exact ID, name or roll number. Anything unclear
 * is skipped with a reason — never guessed — so marks can't land on the wrong student.
 */
import type { Student } from './types';

export interface ImportedMark {
  studentId: string;
  name: string;
  marks: number | null;
  absent: boolean;
  remarks?: string;
}

export interface ImportResult {
  ok: ImportedMark[];
  bad: { line: string; reason: string }[];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const isAbsent = (c: string) => /^(a|ab|absent)$/i.test(c);
const isNumber = (c: string) => /^\d+(\.\d+)?$/.test(c);

/** Exact lookups; a key two students share (same name or roll) is marked ambiguous instead. */
function index(students: Student[], keyOf: (s: Student) => string) {
  const map = new Map<string, Student | 'ambiguous'>();
  for (const s of students) {
    const k = norm(keyOf(s));
    if (!k) continue;
    map.set(k, map.has(k) ? 'ambiguous' : s);
  }
  return map;
}

function splitLine(line: string) {
  if (line.includes('\t')) return line.split('\t');
  if (line.includes(',')) return line.split(',');
  return line.split(/\s{2,}/); // columns lined up with spaces
}

export function parseMarks(text: string, roster: Student[], maxMarks: number, late: Student[] = []): ImportResult {
  const byCode = index(roster, (s) => s.code);
  const byName = index(roster, (s) => s.name);
  const byRoll = index(roster, (s) => s.rollNumber);
  // Plain roll numbers ("4" = "04") only when the exam has one batch, so a roll can't mean two students.
  const singleBatch = new Set(roster.map((s) => s.batchId)).size === 1;
  const byRollNumber = index(
    roster.filter((s) => /^\d+$/.test(s.rollNumber.trim())),
    (s) => String(Number(s.rollNumber)),
  );

  const find = (raw: string): Student | 'ambiguous' | undefined => {
    const k = norm(raw);
    if (!k) return undefined;
    return byCode.get(k) ?? byName.get(k) ?? byRoll.get(k) ?? (singleBatch && /^\d+$/.test(k) ? byRollNumber.get(String(Number(k))) : undefined);
  };

  const ok: ImportedMark[] = [];
  const bad: ImportResult['bad'] = [];
  const seen = new Set<string>();

  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line, n) => {
      const cells = splitLine(line).map((c) => c.trim().replace(/^"|"$/g, '').trim());
      if (n === 0 && /^(student|id|roll|name|sl|s\.?\s?no)/i.test(cells[0]) && !find(cells[0])) return; // header row

      // 1) A cell that is exactly an ID, name or roll number (looking at the first three).
      let student: Student | 'ambiguous' | undefined;
      let rest: string[] = [];
      for (let i = 0; i < Math.min(cells.length, 3) && !student; i++) {
        student = find(cells[i]);
        if (student) rest = cells.slice(i + 1);
      }
      // 2) Single spaces only ("STU-1004 PRATYOOSH 25 nil"): the longest run of leading words
      //    that is an ID, name or roll number — then the marks follow.
      if (!student) {
        const words = line.split(/\s+/);
        for (let start = 0; start < Math.min(words.length, 3) && !student; start++) {
          for (let end = Math.min(words.length, start + 6); end > start && !student; end--) {
            const hit = find(words.slice(start, end).join(' '));
            if (hit) {
              student = hit;
              rest = words.slice(end);
            }
          }
        }
      }

      if (student === 'ambiguous') return bad.push({ line, reason: 'Two students share this name or roll — use the Student ID' });
      if (!student) {
        const words = norm(line);
        const lateOne = late.find((x) => words.includes(norm(x.code)) || words.includes(norm(x.name)));
        return bad.push({ line, reason: lateOne ? 'Joined after this exam — close this and tap “Include” first' : 'No student with this ID or name in this exam' });
      }
      if (seen.has(student.id)) return bad.push({ line, reason: `${student.name} is listed twice` });

      // Marks = the first value after the student that is a number or AB; what follows is the remark.
      const restCells = rest.filter((c) => c !== '');
      const mi = restCells.findIndex((c) => isNumber(c) || isAbsent(c));
      if (mi < 0) return bad.push({ line, reason: 'No marks found on this line' });
      const raw = restCells[mi];
      const absent = isAbsent(raw);
      const value = Number(raw);
      if (!absent && (value < 0 || value > maxMarks)) return bad.push({ line, reason: `Marks must be 0–${maxMarks} or AB` });
      seen.add(student.id);
      const remarks = restCells.slice(mi + 1).join(' ').trim();
      ok.push({ studentId: student.id, name: student.name, marks: absent ? null : value, absent, remarks: remarks || undefined });
    });

  return { ok, bad };
}
