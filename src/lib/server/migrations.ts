/**
 * Database schema, applied in order on start-up. Never edit a shipped migration — add a new one.
 *
 * Tenancy: every customer gets a `workspace`. All of its data lives in `records`, keyed by
 * (workspace_id, kind, id), so one customer's rows can never collide with or be read as another's,
 * and per-customer size and activity are a simple GROUP BY away.
 */
export const MIGRATIONS: { version: number; sql: string[] }[] = [
  {
    version: 1,
    sql: [
      `create table workspaces (
        id text primary key,
        name text not null default '',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        last_active_at timestamptz
      )`,
      `create table users (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        email text not null unique,
        name text not null default '',
        password_hash text not null,
        role text not null default 'owner',
        created_at timestamptz not null default now(),
        last_login_at timestamptz
      )`,
      `create index users_workspace on users (workspace_id)`,
      `create table sessions (
        token_hash text primary key,
        user_id text not null references users(id) on delete cascade,
        expires_at timestamptz not null,
        created_at timestamptz not null default now(),
        user_agent text not null default '',
        ip text not null default ''
      )`,
      `create index sessions_user on sessions (user_id)`,
      `create table records (
        workspace_id text not null references workspaces(id) on delete cascade,
        kind text not null,
        id text not null,
        center_id text,
        data jsonb not null,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, kind, id)
      )`,
      `create index records_workspace_updated on records (workspace_id, updated_at)`,
      `create table login_attempts (
        key text primary key,
        count int not null default 0,
        window_start timestamptz not null default now()
      )`,
    ],
  },
  {
    // Google sign-in, email verification / password reset, and paid subscriptions (Dodo Payments).
    version: 2,
    sql: [
      `alter table users alter column password_hash drop not null`,
      `alter table users add column google_sub text unique`,
      `alter table users add column email_verified_at timestamptz`,
      // Accounts made before verification existed keep working (they'd otherwise be locked out).
      `update users set email_verified_at = created_at`,
      `alter table workspaces
         add column plan text,
         add column billing_interval text,
         add column sub_status text not null default 'none',
         add column extra_branches int not null default 0,
         add column dodo_customer_id text,
         add column dodo_subscription_id text,
         add column current_period_end timestamptz,
         add column cancel_at_period_end boolean not null default false,
         add column billing_updated_at timestamptz`,
      `create unique index workspaces_dodo_subscription on workspaces (dodo_subscription_id) where dodo_subscription_id is not null`,
      `create table email_tokens (
        token_hash text primary key,
        user_id text not null references users(id) on delete cascade,
        purpose text not null,
        expires_at timestamptz not null,
        created_at timestamptz not null default now()
      )`,
      `create index email_tokens_user on email_tokens (user_id)`,
      `create table webhook_events (
        id text primary key,
        type text not null,
        received_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // Shipped 2026-10-07: single published results (old /r/<token> links parents may still have).
    version: 3,
    sql: [
      `create table result_shares (
        token text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        title text not null,
        source jsonb not null,
        snapshot jsonb not null,
        active boolean not null default true,
        views int not null default 0,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`,
      `create index result_shares_workspace on result_shares (workspace_id, created_at desc)`,
    ],
  },
  {
    // A center's public results page: one link (app.powermytutor.com/c/<slug>, or the center's own
    // domain) where parents filter by class, exam type and test. Computed live from the marks.
    version: 4,
    sql: [
      `create table if not exists result_pages (
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text not null,
        slug text not null unique,
        domain text unique,
        active boolean not null default true,
        settings jsonb not null default '{}',
        views int not null default 0,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        primary key (workspace_id, center_id)
      )`,
    ],
  },
  {
    // Student photos: small squares kept apart from the records the app loads at start-up, so they
    // never slow it down; each is fetched only when shown.
    version: 5,
    sql: [
      `create table student_photos (
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        mime text not null,
        data bytea not null,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, student_id)
      )`,
    ],
  },
  {
    // The mobile app (APP/mobile). ADD-ONLY: new tables prefixed app_; no existing table or row is
    // altered. The app reads users / workspaces / records exactly as the website does.
    version: 6,
    sql: [
      // App sign-ins (bearer tokens; only the SHA-256 is stored). Kept apart from the website's sessions.
      // subject_kind 'user' = a website account (owner / super admin); 'account' = an app_accounts row.
      `create table app_sessions (
        token_hash text primary key,
        subject_kind text not null,
        subject_id text not null,
        workspace_id text not null references workspaces(id) on delete cascade,
        role text not null,
        expires_at timestamptz not null,
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        device text not null default ''
      )`,
      `create index app_sessions_subject on app_sessions (subject_kind, subject_id)`,
      // Teacher and parent/student logins, created by the institute owner (institute code + login + password).
      `create table app_accounts (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        role text not null,
        login text not null,
        display_name text not null default '',
        password_hash text not null,
        links jsonb not null default '{}',
        active boolean not null default true,
        created_at timestamptz not null default now(),
        last_login_at timestamptz,
        unique (workspace_id, role, login)
      )`,
      // The short code teachers and parents type to find their institute.
      `create table app_institute_codes (
        workspace_id text primary key references workspaces(id) on delete cascade,
        code text not null unique,
        created_at timestamptz not null default now()
      )`,
      `create table app_login_attempts (
        key text primary key,
        count int not null default 0,
        window_start timestamptz not null default now()
      )`,
      // Super Admin controls per client (trial extension, free access, block). Read by the app's checks.
      `create table app_workspace_controls (
        workspace_id text primary key references workspaces(id) on delete cascade,
        trial_ends_at timestamptz,
        free_access boolean not null default false,
        blocked boolean not null default false,
        note text not null default '',
        updated_at timestamptz not null default now(),
        updated_by text not null default ''
      )`,
      // Every Super Admin action and every view of a client's account.
      `create table app_audit_log (
        id text primary key,
        at timestamptz not null default now(),
        actor text not null,
        action text not null,
        workspace_id text,
        detail jsonb not null default '{}'
      )`,
      `create index app_audit_log_at on app_audit_log (at desc)`,
      // "What's new" and other notices from Power My Tutor to all institutes.
      `create table app_announcements (
        id text primary key,
        title text not null,
        body text not null,
        created_at timestamptz not null default now(),
        created_by text not null
      )`,
    ],
  },
  {
    // ADD-ONLY: a log of every fee reminder the app sends (WhatsApp / email), used for the
    // "at most once every 3 days per family" rule and the owner's reminder history.
    version: 7,
    sql: [
      `create table app_reminder_log (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        channel text not null,
        recipient text not null,
        status text not null,
        error text not null default '',
        message text not null default '',
        amount numeric not null default 0,
        sent_at timestamptz not null default now()
      )`,
      `create index app_reminder_log_ws on app_reminder_log (workspace_id, sent_at desc)`,
      `create index app_reminder_log_student on app_reminder_log (workspace_id, student_id, sent_at desc)`,
    ],
  },
  {
    // ADD-ONLY: announcements an institute's Admin posts in the app for its teachers (and later families).
    version: 8,
    sql: [
      `create table app_notices (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        audience text not null default 'teachers',
        title text not null,
        body text not null default '',
        created_by text not null default '',
        created_at timestamptz not null default now()
      )`,
      `create index app_notices_ws on app_notices (workspace_id, created_at desc)`,
    ],
  },
  {
    // ADD-ONLY: homework teachers give in the app (with who completed it), and the photos / PDFs
    // attached to it. Files are kept apart so the homework list stays small to load.
    version: 9,
    sql: [
      `create table app_homework (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        batch_id text not null,
        teacher_id text not null,
        title text not null,
        body text not null default '',
        due_on text not null,
        file_ids jsonb not null default '[]'::jsonb,
        done_ids jsonb not null default '[]'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`,
      `create index app_homework_batch on app_homework (workspace_id, batch_id, created_at desc)`,
      `create table app_files (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        access_key text not null,
        uploaded_by text not null,
        name text not null,
        mime text not null,
        size integer not null,
        data bytea not null,
        created_at timestamptz not null default now()
      )`,
      `create index app_files_ws on app_files (workspace_id)`,
    ],
  },
  {
    // ADD-ONLY: photos / PDFs on the Admin's notices (a new column on the app's own table).
    version: 10,
    sql: [`alter table app_notices add column file_ids jsonb not null default '[]'::jsonb`],
  },
  {
    // ADD-ONLY: app notifications. app_inbox is each person's bell list (also what gets pushed to
    // their phone); app_push_tokens are the phones that may receive pushes (one per person per phone).
    version: 11,
    sql: [
      `create table app_inbox (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        subject_kind text not null,
        subject_id text not null,
        kind text not null,
        title text not null,
        body text not null default '',
        url text not null default '',
        dedupe text unique,
        meta jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now(),
        read_at timestamptz
      )`,
      `create index app_inbox_subject on app_inbox (subject_kind, subject_id, created_at desc)`,
      `create table app_push_tokens (
        token text not null,
        subject_kind text not null,
        subject_id text not null,
        workspace_id text not null references workspaces(id) on delete cascade,
        platform text not null default '',
        created_at timestamptz not null default now(),
        last_seen_at timestamptz not null default now(),
        primary key (token, subject_kind, subject_id)
      )`,
      `create index app_push_tokens_subject on app_push_tokens (subject_kind, subject_id)`,
    ],
  },
  {
    // ADD-ONLY: academies of every kind — what an institute teaches, each batch's activity,
    // level lists, each student's level + skills, badges / certificates, events and the class gallery.
    version: 12,
    sql: [
      `create table app_academy (
        workspace_id text primary key references workspaces(id) on delete cascade,
        activities jsonb not null default '[]'::jsonb,
        other_label text not null default '',
        updated_at timestamptz not null default now()
      )`,
      `create table app_batch_activity (
        workspace_id text not null references workspaces(id) on delete cascade,
        batch_id text not null,
        activity text not null,
        primary key (workspace_id, batch_id)
      )`,
      `create table app_level_sets (
        workspace_id text not null references workspaces(id) on delete cascade,
        activity text not null,
        levels jsonb not null,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, activity)
      )`,
      `create table app_progress (
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        activity text not null,
        level_index integer not null default 0,
        skills_done jsonb not null default '[]'::jsonb,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, student_id, activity)
      )`,
      `create table app_awards (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        kind text not null,
        title text not null,
        detail text not null default '',
        activity text not null default '',
        event_id text,
        given_by text not null default '',
        created_at timestamptz not null default now()
      )`,
      `create index app_awards_student on app_awards (workspace_id, student_id, created_at desc)`,
      `create table app_events (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        kind text not null,
        title text not null,
        event_date text not null,
        place text not null default '',
        student_ids jsonb not null default '[]'::jsonb,
        results jsonb not null default '{}'::jsonb,
        results_at timestamptz,
        created_at timestamptz not null default now()
      )`,
      `create index app_events_ws on app_events (workspace_id, event_date desc)`,
      `create table app_gallery (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        batch_id text not null,
        teacher_id text not null,
        caption text not null default '',
        file_ids jsonb not null default '[]'::jsonb,
        created_at timestamptz not null default now()
      )`,
      `create index app_gallery_batch on app_gallery (workspace_id, batch_id, created_at desc)`,
    ],
  },
  {
    version: 13,
    sql: [
      `create table app_delete_requests (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        user_id text not null,
        email text not null,
        reason text not null default '',
        status text not null default 'open',
        created_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: a school's setup (country, terms, board, classes, sections, subjects, sports, grade bands).
    // The classes, sections (batches) and subjects themselves are written as normal website records.
    version: 14,
    sql: [
      `create table app_school (
        workspace_id text primary key references workspaces(id) on delete cascade,
        country text not null default '',
        board text not null default '',
        terms jsonb not null default '[]'::jsonb,
        classes jsonb not null default '[]'::jsonb,
        sections jsonb not null default '{}'::jsonb,
        subjects jsonb not null default '[]'::jsonb,
        sports jsonb not null default '[]'::jsonb,
        grade_bands jsonb not null default '{}'::jsonb,
        updated_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: schools — which teacher teaches which subject in which section (the class teacher stays
    // the website's batch teacher), homework tagged with a subject, and notices to one section's parents.
    version: 15,
    sql: [
      `create table app_subject_teachers (
        workspace_id text not null references workspaces(id) on delete cascade,
        batch_id text not null,
        subject_id text not null,
        teacher_id text not null,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, batch_id, subject_id)
      )`,
      `create index app_subject_teachers_teacher on app_subject_teachers (workspace_id, teacher_id)`,
      `alter table app_homework add column subject_id text not null default ''`,
      `alter table app_notices add column batch_id text`,
    ],
  },
  {
    // ADD-ONLY: school term results — which term an app-made exam belongs to (term exam or class test),
    // PE grades, class-teacher remarks, and the class teacher's "publish term result" per section.
    version: 16,
    sql: [
      `create table app_exam_meta (
        workspace_id text not null references workspaces(id) on delete cascade,
        exam_id text not null,
        term text not null,
        kind text not null default 'test',
        created_by text not null default '',
        created_at timestamptz not null default now(),
        primary key (workspace_id, exam_id)
      )`,
      `create table app_pe_grades (
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        term text not null,
        grade text not null,
        remark text not null default '',
        teacher_id text not null default '',
        updated_at timestamptz not null default now(),
        primary key (workspace_id, student_id, term)
      )`,
      `create table app_term_remarks (
        workspace_id text not null references workspaces(id) on delete cascade,
        student_id text not null,
        term text not null,
        remark text not null default '',
        teacher_id text not null default '',
        updated_at timestamptz not null default now(),
        primary key (workspace_id, student_id, term)
      )`,
      `create table app_term_publish (
        workspace_id text not null references workspaces(id) on delete cascade,
        batch_id text not null,
        term text not null,
        published_at timestamptz not null default now(),
        published_by text not null default '',
        primary key (workspace_id, batch_id, term)
      )`,
    ],
  },
  {
    // ADD-ONLY: password help in the app — the Admin's 6-digit email code, and teachers' / parents'
    // "ask my institute for a new password" requests.
    version: 17,
    sql: [
      `create table app_reset_codes (
        email text primary key,
        code_hash text not null,
        expires_at timestamptz not null,
        tries integer not null default 0,
        sent_at timestamptz not null default now()
      )`,
      `create table app_reset_requests (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        account_id text not null,
        created_at timestamptz not null default now(),
        handled_at timestamptz
      )`,
      `create index app_reset_requests_ws on app_reset_requests (workspace_id, created_at desc)`,
    ],
  },
  {
    // ADD-ONLY: school fees — fee parts per class, which term a bill is for, part payments (each with a
    // receipt) and the last fee reminder per bill. The bills themselves are the website's invoice records.
    version: 18,
    sql: [
      `create table app_fee_structure (
        workspace_id text not null references workspaces(id) on delete cascade,
        class_id text not null,
        items jsonb not null default '[]'::jsonb,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, class_id)
      )`,
      `create table app_fee_term (
        workspace_id text not null references workspaces(id) on delete cascade,
        invoice_id text not null,
        term text not null,
        primary key (workspace_id, invoice_id)
      )`,
      `create table app_fee_payments (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        invoice_id text not null,
        number text not null,
        amount numeric not null,
        method text not null,
        reference text not null default '',
        paid_on text not null,
        created_at timestamptz not null default now()
      )`,
      `create index app_fee_payments_inv on app_fee_payments (workspace_id, invoice_id)`,
      `create table app_fee_reminders (
        workspace_id text not null references workspaces(id) on delete cascade,
        invoice_id text not null,
        sent_at timestamptz not null default now(),
        primary key (workspace_id, invoice_id)
      )`,
    ],
  },
  {
    // ADD-ONLY: teachers' check-in / check-out, monthly salary and salary payments, and the institute's
    // expenses (for the monthly profit summary).
    version: 19,
    sql: [
      `create table app_staff_attendance (
        workspace_id text not null references workspaces(id) on delete cascade,
        teacher_id text not null,
        day text not null,
        in_at timestamptz,
        out_at timestamptz,
        source text not null default 'app',
        primary key (workspace_id, teacher_id, day)
      )`,
      `create table app_salary (
        workspace_id text not null references workspaces(id) on delete cascade,
        teacher_id text not null,
        monthly numeric not null default 0,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, teacher_id)
      )`,
      `create table app_salary_payments (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        teacher_id text not null,
        month text not null,
        amount numeric not null,
        method text not null,
        reference text not null default '',
        paid_on text not null,
        created_at timestamptz not null default now()
      )`,
      `create index app_salary_payments_ws on app_salary_payments (workspace_id, month)`,
      `create table app_expenses (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        category text not null,
        amount numeric not null,
        spent_on text not null,
        note text not null default '',
        file_id text,
        created_at timestamptz not null default now()
      )`,
      `create index app_expenses_ws on app_expenses (workspace_id, spent_on desc)`,
    ],
  },
  {
    // ADD-ONLY: school sports teams — teams (sport, coach, practice days), players from any class,
    // practice attendance, matches / tournaments with results, and fitness tests. Levels, skills and
    // badges reuse app_progress / app_level_sets / app_awards (activity = the sport).
    version: 20,
    sql: [
      `create table app_teams (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        sport text not null,
        name text not null,
        coach_id text not null default '',
        weekdays jsonb not null default '[]'::jsonb,
        start_time text not null default '',
        end_time text not null default '',
        active boolean not null default true,
        created_at timestamptz not null default now()
      )`,
      `create table app_team_members (
        workspace_id text not null references workspaces(id) on delete cascade,
        team_id text not null,
        student_id text not null,
        added_at timestamptz not null default now(),
        primary key (workspace_id, team_id, student_id)
      )`,
      `create table app_team_attendance (
        workspace_id text not null references workspaces(id) on delete cascade,
        team_id text not null,
        day text not null,
        absent_ids jsonb not null default '[]'::jsonb,
        primary key (workspace_id, team_id, day)
      )`,
      `create table app_team_matches (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        team_id text not null,
        kind text not null default 'match',
        title text not null,
        match_date text not null,
        place text not null default '',
        student_ids jsonb not null default '[]'::jsonb,
        results jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now()
      )`,
      `create table app_fitness (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        team_id text not null,
        student_id text not null,
        test text not null,
        value numeric not null,
        unit text not null default '',
        on_date text not null,
        created_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: each institute's own logo (and website) for invoices, certificates, report cards and the app.
    version: 21,
    sql: [
      `create table app_branding (
        workspace_id text primary key references workspaces(id) on delete cascade,
        logo_file_id text,
        website text not null default '',
        updated_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: the name printed above "Authorised signatory" on invoices, receipts, report cards and payslips.
    version: 22,
    sql: [`alter table app_branding add column signatory text not null default ''`],
  },
  {
    // ADD-ONLY: online classes. A teacher schedules one for a particular day for one of their batches
    // (or a sports team they coach) with a Google Meet or Zoom link; families of that batch / team see a
    // Join button and get a reminder ~15 minutes before. Cancelled ones are kept (status 'cancelled').
    version: 23,
    sql: [
      `create table app_online_classes (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        target_kind text not null default 'batch',
        target_id text not null,
        subject_id text not null default '',
        teacher_id text not null,
        on_date text not null,
        start_time text not null,
        end_time text not null,
        link text not null,
        provider text not null default 'meet',
        note text not null default '',
        status text not null default 'scheduled',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        cancelled_at timestamptz
      )`,
      `create index app_online_classes_ws on app_online_classes (workspace_id, on_date)`,
      `create index app_online_classes_target on app_online_classes (workspace_id, target_id, on_date)`,
    ],
  },
  {
    // ADD-ONLY: leave requests. Parents ask the child's class teacher; teachers ask the Admin.
    // Approved student leave still counts as absent (attendance records are not changed).
    // Teacher leave: `paid` is the Admin's choice for one leave (null = use the monthly paid-leave allowance).
    // app_settings: small per-institute settings (paid leaves per month, late fee…) as key → JSON value.
    version: 24,
    sql: [
      `create table app_leave (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        kind text not null,
        student_id text not null default '',
        batch_id text not null default '',
        teacher_id text not null default '',
        from_date text not null,
        to_date text not null,
        reason text not null,
        detail text not null default '',
        file_ids jsonb not null default '[]'::jsonb,
        status text not null default 'pending',
        paid boolean,
        decided_by text not null default '',
        decided_at timestamptz,
        decision_note text not null default '',
        created_by text not null default '',
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`,
      `create index app_leave_ws on app_leave (workspace_id, kind, from_date)`,
      `create table app_settings (
        workspace_id text not null references workspaces(id) on delete cascade,
        key text not null,
        value jsonb not null default '{}'::jsonb,
        updated_at timestamptz not null default now(),
        primary key (workspace_id, key)
      )`,
    ],
  },
  {
    // ADD-ONLY: lesson notes — what a teacher taught a class on a day (one note per class, day,
    // teacher and subject), with optional photos / PDFs. Parents of the class see them; no notification.
    version: 25,
    sql: [
      `create table app_lesson_notes (
        id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        center_id text,
        batch_id text not null,
        subject_id text not null default '',
        teacher_id text not null,
        on_date text not null,
        body text not null,
        file_ids jsonb not null default '[]'::jsonb,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now(),
        unique (workspace_id, batch_id, on_date, teacher_id, subject_id)
      )`,
      `create index app_lesson_notes_batch on app_lesson_notes (workspace_id, batch_id, on_date)`,
    ],
  },
  {
    // ADD-ONLY: late fees. Once per bill, a "Late fee" part is added to the bill (the website's invoice
    // record, like editing a bill's amounts) when it is unpaid N days after its due date; this table
    // remembers it (so it's added once) and whether the Admin waived it (the part is then removed).
    // Settings (on/off, amount, grace days, switched on date) live in app_settings key 'late_fee'.
    version: 26,
    sql: [
      `create table app_late_fees (
        workspace_id text not null references workspaces(id) on delete cascade,
        invoice_id text not null,
        amount numeric not null,
        added_on text not null,
        waived_at timestamptz,
        created_at timestamptz not null default now(),
        primary key (workspace_id, invoice_id)
      )`,
    ],
  },
  {
    // ADD-ONLY: optional tax (VAT / GST %). When the Admin switches it on, each new unpaid bill gets ONE
    // tax part (e.g. "VAT 5%") added to the bill itself, like the late fee; this table remembers which
    // bills got it so it is added once. Settings live in app_settings key 'tax'; the institute's
    // country / currency / time zone in 'region'; bank details and pay link in 'payment'.
    version: 27,
    sql: [
      `create table app_bill_tax (
        workspace_id text not null references workspaces(id) on delete cascade,
        invoice_id text not null,
        label text not null,
        amount numeric not null,
        added_on text not null,
        created_at timestamptz not null default now(),
        primary key (workspace_id, invoice_id)
      )`,
    ],
  },
  {
    // ADD-ONLY: the 5-day free trial. A new academy picks a plan and starts its trial once (web or app);
    // trial_ends_at (already used by Super Admin to extend a trial) is when it ends. app_trial_emails
    // remembers which emails have had a trial, so deleting and signing up again doesn't give another.
    version: 28,
    sql: [
      `alter table app_workspace_controls add column trial_plan text`,
      `alter table app_workspace_controls add column trial_started_at timestamptz`,
      `create table app_trial_emails (
        email text primary key,
        workspace_id text,
        used_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: paying by hand (one-time Dodo payments, no auto-renew). Each payment adds 30 or 365 days
    // to paid_until; when it passes, the app pauses until they pay again. Checkouts are remembered so the
    // payment can be confirmed with Dodo when the owner comes back (no webhook needed).
    version: 29,
    sql: [
      `alter table app_workspace_controls add column paid_plan text`,
      `alter table app_workspace_controls add column paid_interval text`,
      `alter table app_workspace_controls add column paid_until timestamptz`,
      `create table app_prepaid_checkouts (
        session_id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        plan text not null,
        billing_interval text not null,
        created_by text not null default '',
        created_at timestamptz not null default now(),
        payment_id text,
        applied_at timestamptz
      )`,
      `create table app_prepaid_payments (
        payment_id text primary key,
        workspace_id text not null references workspaces(id) on delete cascade,
        session_id text,
        plan text not null,
        billing_interval text not null,
        amount integer not null default 0,
        currency text not null default 'USD',
        period_start timestamptz not null,
        period_end timestamptz not null,
        paid_at timestamptz not null default now()
      )`,
    ],
  },
  {
    // ADD-ONLY: remembers which trial / plan reminder emails were sent, so each is sent once.
    version: 30,
    sql: [
      `create table app_plan_reminders (
        workspace_id text not null references workspaces(id) on delete cascade,
        kind text not null,
        ref text not null,
        sent_at timestamptz not null default now(),
        primary key (workspace_id, kind, ref)
      )`,
    ],
  },
];
