# Google Calendar & Meet for batches

When a center creates a batch, Power My Tutor can put it on Google Calendar as one **recurring event** (the batch's days and times, from its first to last day). For online and hybrid batches the event gets a **Google Meet link**, the same link for every class. The teacher, and optionally the parents, receive calendar invites.

## How it works

1. Settings → Integrations → **Connect Google**. The owner signs in with the Google account whose calendar should hold the classes. We ask for exactly two things: their email address, and permission to create and edit calendar events (`calendar.events`). We can't read their mail or files.
2. The **Create batch** wizard (Classes & batches → Add batch) goes Details → Teacher & mode → Students → Schedule. On the last step it shows the first classes, then creates the batch, moves or adds the students, and creates the calendar event with its Meet link.
3. The Meet link is saved on the batch. Its card shows **Join class**, and the edit form shows the link.

| Piece | File |
|---|---|
| OAuth, encrypted token cookie, recurring event with Meet | `src/lib/google/server.ts` |
| Connect / callback / status / disconnect / create event | `src/app/api/google/*/route.ts` |
| Client hooks | `src/lib/google/client.ts` |
| Settings → Integrations | `src/components/settings/IntegrationsSection.tsx` |
| Create batch wizard | `src/components/batches/BatchWizard.tsx` |

**Where the Google connection is kept.** The connected account's refresh token is stored in an encrypted, httpOnly cookie (AES-256-GCM, key from `GOOGLE_TOKEN_SECRET`). Page scripts can't read it, and only the browser that connected can create events. With the Phase 1 database it moves to a per-center record, so every staff member of the center can use it.

## One-time setup (Google Cloud)

1. **Project.** console.cloud.google.com → create a project, e.g. "Power My Tutor".
2. **Enable the API.** APIs & Services → Library → **Google Calendar API** → Enable.
3. **OAuth consent screen.**
   - User type **External**, app name "Power My Tutor", support email, your logo and your domain.
   - Scopes: `openid`, `email`, `.../auth/calendar.events`.
   - While in **Testing**, add the Google accounts that may connect (up to 100). Their access expires after 7 days, so they'll need to reconnect.
4. **Credentials.** Create credentials → OAuth client ID → **Web application**. Authorised redirect URIs:
   - `http://localhost:3000/api/google/callback` (local, Calendar)
   - `https://app.powermytutor.com/api/google/callback` (production, Calendar)
   - `http://localhost:3000/api/auth/google/callback` (local, "Continue with Google" sign-in)
   - `https://app.powermytutor.com/api/auth/google/callback` (production, sign-in)

   Authorised JavaScript origin: `https://app.powermytutor.com`.
5. **Variables.** Put the client ID and secret in `.env.local` (local) or on the Railway service, with:
   - `GOOGLE_TOKEN_SECRET`: a long random string
   - `GOOGLE_REDIRECT_URI`: the production callback URL
6. **Go public.** `calendar.events` is a sensitive scope. Before centers outside your test list can connect, submit the app for **Google verification**:
   - privacy policy and terms pages on your domain;
   - a short video showing how the calendar permission is used;
   - a verified domain.

   Until then, connected accounts must be on the test-user list.

## Behaviour details

- **Time zone.** Events use the browser's time zone (India → Asia/Kolkata). The first event is the first selected weekday on or after the start date.
- **End date.** An end date stops the series; leave it empty for an open-ended batch.
- **Invites.** Invites go out by email from Google (`sendUpdates=all`). Teachers need an email on the Teachers page; parents need one on the student.
- **No Google connection?** The batch is still created. Online batches can paste any link (Meet, Zoom, Teams) instead.
- **If Google fails after the batch is created**, the wizard keeps the batch and offers **Try again** or **Skip**. It never creates a second batch.
- **Disconnecting** revokes access at Google. Events already created stay in the calendar.

## Next

- Edit or cancel the calendar event when a batch's timing changes or the batch is removed (store `calendarEventId`; PATCH or DELETE the event).
- One-off sessions (extra classes, exams) as single events.
- Move tokens to the database (Phase 1) so all of a center's staff share one connection.

## Sign in with Google

"Continue with Google" on the login and sign-up pages uses the same OAuth client but asks only for
`openid email profile`. Those are non-sensitive scopes, so sign-in works for everyone as soon as the
consent screen is **In production**. No verification is needed for it, and no "unverified app" warning
appears. Brand verification is optional; it shows your name and logo on Google's screen.
Calendar access is requested separately, from Settings → Integrations, so its verification status
never affects signing in.
