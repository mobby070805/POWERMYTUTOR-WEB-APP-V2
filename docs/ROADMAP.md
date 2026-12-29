# Power My Tutor — backend, deployment and roadmap

Status (29 Sep 2026): the app is feature-complete for academics (students, batches, exams, marks, analytics, report cards) but stores data **in the browser**. Before real customers use it, it needs a database, logins and hosting.

## Decisions

| Layer | Choice | Why |
|---|---|---|
| Hosting | **Railway**, region **Singapore** | Closest Railway region to India; one project holds app + database |
| Database | **PostgreSQL** (Railway managed) | Relational data (students → exams → marks), strong constraints, easy backups |
| ORM / migrations | **Drizzle ORM + drizzle-kit** | TypeScript-first, plain SQL migrations, light at runtime |
| Auth | **Better Auth** (email + password, Google sign-in, organization plugin) | Self-hosted in our Postgres, no per-user fees; "organization" = a center, with owner / admin / teacher roles and email invites |
| Email | **Resend** | Invites, password reset, later report emails |
| File storage (later) | **Cloudflare R2** | Center logos, uploaded sheets, generated PDFs; S3-compatible, no egress fees |
| Errors | **Sentry** | Know about crashes before customers call |
| Payments (later) | **Razorpay Subscriptions** | INR, UPI, GST invoices for your SaaS plans |
| WhatsApp | **Meta WhatsApp Cloud API directly** (no BSP markup), one verified "Power My Tutor" number; centers prepay a message balance and are charged per message | Built in Oct 2026 (sending, webhook, consent, balance, bulk send) — goes live with Phase 1 sign-in. Setup, templates and pricing: [WHATSAPP.md](WHATSAPP.md) |
| Calendar & video | **Google Calendar API** (OAuth, `calendar.events` scope) — each batch is a recurring event; online/hybrid batches get a Google Meet link; teacher and parents invited | Built Oct 2026 in the Create batch wizard; needs a Google Cloud OAuth client and, before public use, Google app verification. Setup: [GOOGLE_MEET.md](GOOGLE_MEET.md) |

## How it plugs in

- Every screen already talks to one store (`src/lib/store.tsx`). Phase 1 swaps its localStorage load/save for server calls; screens don't change.
- Tables mirror `src/lib/types.ts`: `centers`, `members` (user ↔ center + role), `assessment_groups`, `classes`, `batches`, `subjects`, `teachers`, `students`, `exams`, `exam_batches`, `marks` (primary key `exam_id + student_id`).
- **Every row carries `center_id`**, and every query is scoped to the signed-in user's active center on the server. This is the multi-tenant safety line.
- Existing browsers' data moves over with the backup file: Settings → Download backup, then an import endpoint writes it to Postgres.

## Railway setup (Phase 1)

1. Create a Railway project → add **PostgreSQL** → add a service from the GitHub repo (root: `power-my-tutor/`).
2. Variables: `DATABASE_URL` (reference the Postgres service), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`, `SENTRY_DSN`.
3. Build `npm run build`, start `npm run start` (Next reads `PORT`), pre-deploy `npm run db:migrate`.
4. Two environments: **staging** (auto-deploys `main`) and **production** (promote manually).
5. Custom domain: `app.<yourdomain>` CNAME → Railway.
6. Backups: Railway Postgres backups on, plus a nightly `pg_dump` to R2 once R2 is set up.

## Phases

1. **Go live safely** — database, sign-up/login, one center per signup, data isolation, migrate store to server, backup import, staging + production on Railway, Sentry.
2. **Teams** — invite staff by email; roles (owner / admin / teacher — teachers only see and enter marks for their batches); audit log of mark edits; student CSV import; year-end promotion (move a class up in bulk).
3. **Daily operations** — built (Oct 2026): attendance, monthly fee invoices (billing day, due days, UPI ID, auto-create, mark paid, receipts, overdue), the teacher attendance app (`/teacher`, one-time-code access). Going live needs: a daily server job (Railway cron) that creates invoices **and sends them** on the billing day — WhatsApp through a Meta-approved BSP (Interakt / AiSensy / Gupshup) with an approved "fee invoice" utility template, email through Resend with the PDF attached — plus overdue reminders (e.g. 3 days after due); Razorpay payment links / UPI intent so payments mark invoices paid by themselves; teachers set their own password at first sign-in (Better Auth) instead of reusing the code; the teacher app published to the Play Store as a Trusted Web Activity (same code, no separate Android build).
4. **Parents** — the parent portal UI, attendance and parent-contact log are built (Sep 2026); going live needs: OTP sign-in by SMS/WhatsApp instead of mobile + student ID, per-center custom domains (`parents.<center-domain>` CNAME → Railway custom domain, or Cloudflare for SaaS once there are many centers), portal reads scoped server-side to the parent’s own children. Then WhatsApp Cloud API for bulk results / fee reminders and PDF report cards emailed.
5. **Business** — pricing plans + Razorpay subscriptions, usage limits per plan, marketing site (can reuse the rulethetop playbook).

## Decisions needed from you

- Domain for the app (e.g. `app.powermytutor.in`).
- Sign-in options: email + password only, or also Google?
- Do teachers get their own logins in the first release, or only the owner?
- Pricing: per center per month, or per student?
- Parent sign-in: one-time code by SMS (per-message cost) or WhatsApp (an authentication template on the same number), or keep mobile + student ID for launch?
- WhatsApp price per message to centers (Meta's India utility rate + your margin), and top-up pack sizes.
