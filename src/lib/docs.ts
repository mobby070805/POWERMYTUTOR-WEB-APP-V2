/**
 * Formal A4 PDFs (invoice, receipt, report card, certificate, payslip) built from HTML with expo-print,
 * then shared (WhatsApp, email, print). One letterhead and one table style for every document.
 * Website colours only: ink #1C1917, muted #78716C, lines #EAE4DA, accent #EA5A2A.
 */
// Same document designs as the phone app (APP/mobile/src/lib/docs.ts): invoices, receipts, report cards,
// certificates and payslips. On the web they open in a new tab, ready to print or save as PDF.
import { US_SCALE_NOTE, dayMonth, formatMoneyExact, isUS, words, localDay } from './region';

/** Files are on this same website, so their links work as they are. */
const fileUrl = (u: string) => u;

export interface Inst { name: string; address?: string; phone?: string; email?: string; website?: string; logoUrl?: string | null; signatory?: string }

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const fmtDate = (iso: string) => (iso ? dayMonth(Number(iso.slice(8, 10)), MON[Number(iso.slice(5, 7)) - 1] ?? '', iso.slice(0, 4)) : '—');
export const money = (n: number) => formatMoneyExact(n);
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const initials = (n: string) => n.split(/\s+/).filter((w) => w && !['of', 'the', 'and'].includes(w.toLowerCase())).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

const CSS = `
@page { margin: 14mm; }
* { box-sizing: border-box; }
body { font-family: -apple-system, Roboto, 'Segoe UI', Arial, sans-serif; color: #1C1917; font-size: 11.5px; margin: 0; }
.lh { display: flex; align-items: center; gap: 14px; padding-bottom: 12px; border-bottom: 2px solid #EA5A2A; }
.logo { width: 58px; height: 58px; object-fit: contain; }
.ini { width: 58px; height: 58px; border-radius: 50%; background: #EA5A2A; color: #fff; font-weight: 800; font-size: 22px; display: flex; align-items: center; justify-content: center; }
.org { flex: 1; }
.org h1 { font-size: 18px; margin: 0 0 3px; letter-spacing: .2px; }
.org p { margin: 1px 0; color: #78716C; font-size: 10.5px; }
.doc { text-align: right; }
.doc h2 { font-size: 15px; letter-spacing: 2px; margin: 0 0 4px; color: #1C1917; }
.doc p { margin: 1px 0; font-size: 10.5px; color: #44403C; }
.boxes { display: flex; gap: 12px; margin: 14px 0; }
.box { flex: 1; border: 1px solid #EAE4DA; border-radius: 4px; padding: 9px 11px; }
.box h4 { margin: 0 0 5px; font-size: 9.5px; letter-spacing: 1px; color: #78716C; text-transform: uppercase; }
.box p { margin: 2px 0; }
table { width: 100%; border-collapse: collapse; }
th { background: #F5F1EA; text-align: left; font-size: 9.5px; letter-spacing: .8px; text-transform: uppercase; color: #44403C; padding: 7px 8px; border-bottom: 1px solid #D6CFC4; }
td { padding: 7px 8px; border-bottom: 1px solid #EAE4DA; vertical-align: top; }
.r { text-align: right; } .c { text-align: center; }
.tot td { border-bottom: none; padding: 4px 8px; }
.grand td { border-top: 1.5px solid #1C1917; font-weight: 700; font-size: 12.5px; padding-top: 7px; }
.stamp { display: inline-block; border: 2px solid; border-radius: 4px; padding: 3px 12px; font-weight: 800; letter-spacing: 2px; font-size: 13px; transform: rotate(-6deg); }
.note { color: #78716C; font-size: 10px; margin-top: 10px; }
.sign { display: flex; justify-content: space-between; margin-top: 46px; gap: 20px; }
.sign div { width: 44%; text-align: center; }
.line { border-top: 1px solid #1C1917; padding-top: 5px; font-size: 10.5px; }
.seal { width: 80px; height: 80px; border: 1px dashed #D6CFC4; border-radius: 50%; margin: 0 auto 8px; display: flex; align-items: center; justify-content: center; color: #A8A29E; font-size: 9px; }
.foot { margin-top: 20px; padding-top: 8px; border-top: 1px solid #EAE4DA; color: #A8A29E; font-size: 9.5px; text-align: center; }
`;

function letterhead(i: Inst, title: string, meta: string[]) {
  const logo = i.logoUrl ? `<img class="logo" src="${esc(fileUrl(i.logoUrl))}" />` : `<div class="ini">${esc(initials(i.name))}</div>`;
  return `<div class="lh">${logo}<div class="org"><h1>${esc(i.name)}</h1>${i.address ? `<p>${esc(i.address)}</p>` : ''}${[i.phone, i.email, i.website].filter(Boolean).length ? `<p>${esc([i.phone, i.email, i.website].filter(Boolean).join('  ·  '))}</p>` : ''}</div>
  <div class="doc"><h2>${esc(title)}</h2>${meta.map((m) => `<p>${m}</p>`).join('')}</div></div>`;
}
function signatures(i: Inst, left?: string) {
  return `<div class="sign"><div>${left ? `<div style="height:80px"></div><div class="line">${esc(left)}</div>` : '<div class="seal">Seal</div>'}</div>
  <div><div style="height:80px"></div><div class="line">${i.signatory ? `<b>${esc(i.signatory)}</b><br/>` : ''}Authorised signatory</div></div></div>`;
}
const page = (body: string, landscape = false) => `<html><head><meta charset="utf-8"/><style>${CSS}${landscape ? '@page{size:A4 landscape;}' : ''}</style></head><body>${body}</body></html>`;


export interface InvoiceDoc {
  number: string; title: string; issuedOn: string; dueOn: string; items: { label: string; amount: number }[]; total: number; paid: number; balance: number;
  status: string; student: { name: string; code: string; section: string; parent?: string }; payments: { number: string; amount: number; method: string; paidOn: string; reference?: string }[];
  upiId?: string; payExtra?: string; today: string;
}
const METHOD: Record<string, string> = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque', other: 'Other' };

export function invoiceHtml(i: Inst, d: InvoiceDoc) {
  const paidFull = d.balance <= 0 && d.status !== 'void';
  const overdue = !paidFull && d.dueOn < d.today;
  const stamp = paidFull ? '<span class="stamp" style="color:#168A4C;border-color:#168A4C">PAID</span>' : overdue ? '<span class="stamp" style="color:#B42318;border-color:#B42318">OVERDUE</span>' : d.paid > 0 ? '<span class="stamp" style="color:#EA5A2A;border-color:#EA5A2A">PART PAID</span>' : '';
  const rows = d.items.map((x, n) => `<tr><td class="c" style="width:28px">${n + 1}</td><td>${esc(x.label.replace(/ · Term \d+$/, ''))}</td><td class="r">${money(x.amount)}</td></tr>`).join('');
  const pays = d.payments.length ? `<p style="margin:14px 0 6px;font-weight:700">Payments received</p><table><tr><th>Receipt no.</th><th>Date</th><th>Mode</th><th class="r">Amount</th></tr>${d.payments.map((p) => `<tr><td>${esc(p.number)}</td><td>${fmtDate(p.paidOn)}</td><td>${esc(METHOD[p.method] ?? p.method)}${p.reference ? ` · ${esc(p.reference)}` : ''}</td><td class="r">${money(p.amount)}</td></tr>`).join('')}</table>` : '';
  return page(`${letterhead(i, 'FEE INVOICE', [`No. <b>${esc(d.number)}</b>`, `Date: ${fmtDate(d.issuedOn)}`])}
  <div class="boxes"><div class="box"><h4>Bill to</h4><p><b>${esc(d.student.name)}</b></p><p>${esc(d.student.section)}</p><p>Student ID: ${esc(d.student.code)}</p>${d.student.parent ? `<p>Parent: ${esc(d.student.parent)}</p>` : ''}</div>
  <div class="box"><h4>Details</h4><p>For: <b>${esc(d.title)}</b></p><p>Due date: <b style="${overdue ? 'color:#B42318' : ''}">${fmtDate(d.dueOn)}</b></p><p style="margin-top:6px">${stamp}</p></div></div>
  <table><tr><th class="c">#</th><th>Description</th><th class="r">Amount</th></tr>${rows}
  <tr class="tot"><td></td><td class="r">Subtotal</td><td class="r">${money(d.total)}</td></tr>
  ${d.paid > 0 ? `<tr class="tot"><td></td><td class="r">Paid</td><td class="r">− ${money(d.paid)}</td></tr>` : ''}
  <tr class="grand"><td></td><td class="r">${paidFull ? 'Balance' : 'Balance due'}</td><td class="r">${money(Math.max(d.balance, 0))}</td></tr></table>
  ${pays}
  ${!paidFull ? `<p class="note"><b>How to pay:</b> ${d.upiId ? `UPI ${esc(d.upiId)} · ` : ''}${d.payExtra ? `${esc(d.payExtra)} · ` : ''}at the office${i.phone ? ` (${esc(i.phone)})` : ''}. Please quote invoice no. ${esc(d.number)}.</p>` : ''}
  ${signatures(i)}<div class="foot">This is a computer-generated invoice.</div>`);
}

export function receiptHtml(i: Inst, d: InvoiceDoc, p: InvoiceDoc['payments'][number], balanceAfter: number) {
  return page(`${letterhead(i, 'PAYMENT RECEIPT', [`No. <b>${esc(p.number)}</b>`, `Date: ${fmtDate(p.paidOn)}`])}
  <div class="boxes"><div class="box"><h4>Received from</h4><p><b>${esc(d.student.parent || d.student.name)}</b></p><p>For ${esc(d.student.name)} · ${esc(d.student.section)}</p><p>Student ID: ${esc(d.student.code)}</p></div>
  <div class="box"><h4>Against</h4><p>Invoice ${esc(d.number)}</p><p>${esc(d.title)}</p><p>Mode: ${esc(METHOD[p.method] ?? p.method)}${p.reference ? ` · Ref ${esc(p.reference)}` : ''}</p></div></div>
  <table><tr><th>Description</th><th class="r">Amount</th></tr><tr><td>Amount received</td><td class="r"><b>${money(p.amount)}</b></td></tr>
  <tr class="tot"><td class="r">Invoice total</td><td class="r">${money(d.total)}</td></tr><tr class="grand"><td class="r">Balance after this payment</td><td class="r">${money(balanceAfter)}</td></tr></table>
  ${signatures(i)}<div class="foot">This is a computer-generated receipt.</div>`);
}

export interface ReportDoc {
  term: string; board?: string; publishedAt?: string; student: { name: string; code: string; section: string; roll?: string };
  subjects: { name: string; marks: number | null; max: number; absent: boolean; percent: number | null; grade: string | null }[];
  total: number; max: number; percent: number | null; grade: string | null; pe: { grade: string; remark: string } | null; remark: string; classTeacher?: string;
  bands: { A: number; B: number; C: number; D: number };
  /** US academies: GPA on the 4.0 scale. */
  gpa?: number | null;
}
export function reportHtml(i: Inst, d: ReportDoc) {
  const rows = d.subjects.map((x, n) => `<tr><td class="c">${n + 1}</td><td>${esc(x.name)}</td><td class="r">${x.absent ? 'AB' : x.marks ?? '—'}</td><td class="r">${x.max || '—'}</td><td class="r">${x.percent != null ? x.percent.toFixed(1) : '—'}</td><td class="c">${x.grade ?? '—'}</td></tr>`).join('');
  const pe = d.pe ? `<tr><td class="c">${d.subjects.length + 1}</td><td>Physical Education</td><td class="r">—</td><td class="r">—</td><td class="r">—</td><td class="c">${esc(d.pe.grade)}</td></tr>` : '';
  const b = d.bands;
  const us = isUS();
  const scale = us ? US_SCALE_NOTE : `A ${b.A}–100 · B ${b.B}–${b.A - 1} · C ${b.C}–${b.B - 1} · D ${b.D}–${b.C - 1} · E below ${b.D}.`;
  const gpaRow = us && d.gpa != null ? `<p class="note"><b>GPA: ${d.gpa.toFixed(2)}</b> (4.0 scale)</p>` : '';
  return page(`${letterhead(i, 'REPORT CARD', [`<b>${esc(d.term)}</b>`, d.board ? esc(d.board) : '', d.publishedAt ? `Issued: ${fmtDate(localDay(d.publishedAt))}` : ''].filter(Boolean))}
  <div class="boxes"><div class="box"><h4>Student</h4><p><b>${esc(d.student.name)}</b></p><p>Student ID: ${esc(d.student.code)}</p></div>
  <div class="box"><h4>Class</h4><p><b>${esc(d.student.section)}</b></p>${d.student.roll ? `<p>Roll no.: ${esc(d.student.roll)}</p>` : ''}</div></div>
  <table><tr><th class="c">#</th><th>Subject</th><th class="r">${us ? 'Score' : 'Marks'}</th><th class="r">Max</th><th class="r">%</th><th class="c">Grade</th></tr>${rows}${pe}
  <tr class="grand"><td></td><td>Total</td><td class="r">${d.percent != null ? d.total : '—'}</td><td class="r">${d.max || '—'}</td><td class="r">${d.percent != null ? d.percent.toFixed(1) : '—'}</td><td class="c">${d.grade ?? '—'}</td></tr></table>
  ${gpaRow}<p class="note">Grades: ${scale} AB = absent.</p>
  ${d.pe?.remark ? `<div class="box" style="margin-top:12px"><h4>Physical Education</h4><p>${esc(d.pe.remark)}</p></div>` : ''}
  ${d.remark ? `<div class="box" style="margin-top:10px"><h4>${words().classTeacher}’s remark</h4><p>${esc(d.remark)}</p></div>` : ''}
  ${signatures(i, `${d.classTeacher ? `${d.classTeacher} · ` : ''}${words().classTeacher}`)}<div class="foot">This is a computer-generated report card.</div>`);
}

export function certificateHtml(i: Inst, c: { kind: 'level' | 'event'; name: string; title: string; detail: string; date: string; by?: string }) {
  const logo = i.logoUrl ? `<img style="width:70px;height:70px;object-fit:contain" src="${esc(fileUrl(i.logoUrl))}"/>` : `<div class="ini" style="margin:0 auto;width:70px;height:70px">${esc(initials(i.name))}</div>`;
  return page(`<div style="border:2px solid #1C1917;padding:6px;height:520px"><div style="border:1px solid #EA5A2A;height:100%;padding:26px 40px;text-align:center">
  ${logo}<div style="font-size:16px;font-weight:700;margin-top:8px">${esc(i.name)}</div>${i.address ? `<div style="color:#78716C;font-size:10px">${esc(i.address)}</div>` : ''}
  <div style="font-size:24px;letter-spacing:5px;margin-top:22px;font-weight:300">CERTIFICATE</div><div style="font-size:11px;letter-spacing:3px;color:#EA5A2A;margin-top:2px">${c.kind === 'event' ? 'OF ACHIEVEMENT' : 'OF COMPLETION'}</div>
  <div style="margin-top:22px;color:#44403C">This is to certify that</div>
  <div style="font-size:28px;font-weight:700;margin:8px 0 4px;font-family:Georgia,serif">${esc(c.name)}</div>
  <div style="width:240px;margin:0 auto;border-top:1px solid #D6CFC4"></div>
  <div style="margin-top:12px;color:#44403C">${c.kind === 'event' ? 'has achieved' : 'has successfully completed'}</div>
  <div style="font-size:16px;font-weight:700;margin-top:4px">${esc(c.title)}</div><div style="color:#78716C;margin-top:3px">${esc(c.detail)}</div>
  <div style="display:flex;justify-content:space-between;margin-top:44px;font-size:10.5px"><div style="width:30%;border-top:1px solid #1C1917;padding-top:5px">Date: ${fmtDate(c.date)}</div>
  <div style="width:30%;border-top:1px solid #1C1917;padding-top:5px">${c.by ? `${esc(c.by)}<br/>` : ''}${c.kind === 'event' ? 'Coach / Teacher' : 'Teacher'}</div>
  <div style="width:30%;border-top:1px solid #1C1917;padding-top:5px">${i.signatory ? `${esc(i.signatory)}<br/>` : ''}Authorised signatory</div></div></div></div>`, true);
}

export function payslipHtml(i: Inst, p: { month: string; teacher: string; mobile: string; days: number; monthly: number; amount: number; paidOn: string; method: string; reference?: string; id: string }) {
  return page(`${letterhead(i, 'SALARY PAYSLIP', [`<b>${esc(p.month)}</b>`, `Paid: ${fmtDate(p.paidOn)}`])}
  <div class="boxes"><div class="box"><h4>Employee</h4><p><b>${esc(p.teacher)}</b></p><p>Mobile: ${esc(p.mobile)}</p></div>
  <div class="box"><h4>Attendance</h4><p>Days checked in: <b>${p.days}</b></p><p>Mode: ${esc(METHOD[p.method] ?? p.method)}${p.reference ? ` · ${esc(p.reference)}` : ''}</p></div></div>
  <table><tr><th>Description</th><th class="r">Amount</th></tr><tr><td>Monthly salary</td><td class="r">${p.monthly ? money(p.monthly) : '—'}</td></tr>
  <tr class="grand"><td>Net amount paid</td><td class="r">${money(p.amount)}</td></tr></table>
  ${signatures(i, 'Employee signature')}<div class="foot">This is a computer-generated payslip.</div>`);
}

/** Opens the document in a new tab and shows the print dialog (print, or "Save as PDF"). */
export function printHtml(html: string, landscape = false) {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.open();
  w.document.write(html.replace('</style>', `${landscape ? '@page{size:A4 landscape;}' : '@page{size:A4;}'}</style>`));
  w.document.close();
  w.onload = () => w.print();
  setTimeout(() => { try { w.print(); } catch { /* already printing */ } }, 600);
  return true;
}
