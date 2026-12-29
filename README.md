# Power My Tutor

Tuition center management app: students, classes & batches, exams, marks entry, performance analytics and printable report cards. Supports several centers per account.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run build && npm run start
```

## What's inside

| Screen | What it does |
|---|---|
| Dashboard | Greeting, pending-marks callout, 4 key numbers, class average trend, assessment plan progress, needs attention, most improved, top performers, upcoming exams, latest results |
| Students | Search + filters, CSV export, profile with score-vs-class chart, rank, group breakdown, parent contact (call / WhatsApp / email), exam history |
| Classes & batches | Classes with batch cards. Batches have their own days (tap-to-pick), time, subjects, mode (in person / online / hybrid), teacher, room, seats, monthly fee, start date and notes; Duplicate copies a batch |
| Exams | Status tabs (upcoming / marks pending / completed), group + class filters; exam page with grade distribution, batch averages and ranked results |
| Attendance | Per batch per day: everyone starts present, tap to mark absent, save; WhatsApp absent students’ parents; 30-day batch rates and low-attendance list |
| Marks entry | Keyboard-first sheet: type a mark, Enter for next, A for absent; live %, grade and average; paste / CSV import with preview |
| Performance | Per-class analytics with batch + group filters, rankings, CSV |
| Insights | Top students (per class + leaderboard), weak students (low marks, dropping, low attendance, missed exams — with last parent contact), teacher performance, parent engagement |
| Reports | Printable report cards (single or whole batch), exam result sheets, CSV exports |
| Setup | Subjects, teachers, academic years, settings (profile, grading, exam types with quick-add names, parent portal, backup/restore) |
| Parent portal (`/parent`) | Parents sign in with their mobile number + child’s student ID and see marks vs class average, rank, an attendance calendar, upcoming exams and batch details. A center’s `parents.<their-domain>` address opens only this portal (see `src/middleware.ts`) |

Exam status is derived, not stored: **Upcoming** (future, nothing entered), **Marks pending** (held, nothing entered), **Partly entered** (some students in — shown as “12/21 entered”), **Completed** (every student who had joined by the exam date has a mark or AB). Partly entered exams already count towards averages.

**WhatsApp Business (Meta Cloud API):** Fees → *Send on WhatsApp* sends a month's invoices or overdue reminders from a verified business number to parents who agreed to WhatsApp updates; each message is charged to the center's prepaid balance (Settings → WhatsApp messaging). Setup, templates and pricing: [docs/WHATSAPP.md](docs/WHATSAPP.md).

Phones get a bottom tab bar (Home, Students, Marks, Exams, More). Parents can be sent a pre-filled WhatsApp message with a student's recent results, or one exam's result — staff review it in WhatsApp before sending.

## Data

- All data lives in the browser (`localStorage` key `pmt:data`) through one store: `src/lib/store.tsx`. Swap its load/save for an API when a backend is added — screens only talk to the store.
- First visit loads a **sample** dataset (`src/lib/seed.ts`), generated relative to today so dates never go stale. Every number on screen is computed from records in `src/lib/analytics.ts`; nothing is hard-coded.
- Settings → Data & backup: download / restore a JSON backup, reload the sample, or **start fresh** with one empty center.
- Saved data is migrated forward on load, never replaced by sample data. Open tabs stay in sync.

## Deploy (Railway)

- Live: https://power-my-tutor-production.up.railway.app — project `power-my-tutor`, service `power-my-tutor`.
- Deploy from this folder: `railway up --service power-my-tutor --ci` (uploads source; `.railwayignore` keeps `.env.local`, `node_modules` and build folders out).
- Railway runs `npm run build` (standalone bundle) and `npm start` (lean server, 256 MB heap cap, health check at `/api/health`).
- Dashboard settings (not in code): region Singapore, Serverless on, resource limits 0.5 vCPU / 512 MB.

## Next

Backend, logins and Railway deployment plan: [docs/ROADMAP.md](docs/ROADMAP.md).

## Design

Follows the rulethetop playbook's visual language, adapted for an app: Sora + Inter, ink / cream / white surfaces, orange only for primary actions, green for the one accent word and positive signals, outline Lucide icons, black numbered dots for ranks and steps, pill buttons, lift-on-hover cards, no rainbow category colours.

One deliberate addition: a restrained red (`danger`, #B42318) for validation errors, destructive actions and below-pass scores, since the brand palette has no negative colour.
