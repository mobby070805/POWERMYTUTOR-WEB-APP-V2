# Power My Tutor: status

*20 October 2026*

**Live app:** https://app.powermytutor.com. The last deploy was on 7 October.

**Local test copy:** http://localhost:3100. Its login is in [LOCAL_TESTING.md](LOCAL_TESTING.md).

---

## 1. Live now (what customers use)

| Area | Status |
|---|---|
| **Sign up and log in** | "Continue with Google" works. Email + password sign-up is switched off on the live site until email sending (Resend) is set up. |
| **Payment before use** | Dodo Payments, live mode. Starter $9 (300 students), Growth $19 (1,000), Pro $49 (unlimited); extra branch $5. Yearly = 10× monthly. No free trial. |
| **Center setup (onboarding)** | Works. Every account starts empty, with no sample data. |
| **Separate data per customer** | Each customer has their own workspace. The server only ever reads and writes the signed-in customer's data. |
| **Plan limits** | Enforced by the server: active students per plan, and branches. |
| **Settings → Billing** | Shows the plan and usage, change plan, add branches, and card / invoices / cancel through Dodo. |
| **Admin page (`/admin`)** | Customers, plan and payment status, monthly revenue, download or delete a customer, and database health. |
| **Free access** | Admin emails (free, no limits) are set in `ADMIN_EMAILS`; emails with Pro for free (unlimited students, 1 branch) in `FREE_ACCESS_EMAILS`. |
| **Students, batches, exams, marks, attendance, fees, invoices, reports** | Live. |
| **Results, version 1** | One link per published result (`/r/…`). |
| **Domain and security** | `app.powermytutor.com` with a valid HTTPS certificate. The Railway address forwards to it, and browsers are told to always use the secure address. |
| **Logo and favicon** | Your logo is used, and the wordmark is plain black. |
| **Database care** | Expired logins, used email links and old payment notifications are cleared every 6 hours. The Database card on `/admin` shows size and rows. |

## 2. Built, but only on your computer (not live yet)

| Change | What it does |
|---|---|
| **Results, version 2: one link for everything** | `app.powermytutor.com/c/<center>`. Parents choose a class, then an exam type, then **Overall** or a single test. It updates by itself as marks are entered. |
| Parent page design | Phone-first: dark header, gold/silver/bronze podium, search for a child, compact rows. |
| Center controls | Choose which classes and exam types parents can see. Show a test only once all its marks are in (on by default). Live/off switch and a view count. |
| Center's own address | `results.yourcenter.com` can show the same page. Each domain is connected by hand on Railway. |
| **Fixed today** | The new version would have broken on the live database because it reused a database step number, and old `/r/…` links would have stopped working. Both are fixed. Old links now open as before, with a button to the full results page. I tested the live upgrade path on a copy. |

**To make these live**, say "make it live". Existing data is not touched; the update only adds one table.

## 3. Waiting on you

| # | Task | Why it matters | Status |
|---|---|---|---|
| 1 | **Railway → Postgres → Backups: turn on a daily + weekly schedule** | Right now there is **no backup** of customer data. | Not confirmed |
| 2 | **Rotate the Dodo API key** (it was pasted in chat), then put the new key in Railway `DODO_API_KEY` | Security | Not confirmed |
| 3 | **Google Cloud → OAuth consent screen → Publish app** | While it's in "Testing", only listed test users can sign in with Google | Not confirmed |
| 4 | Railway dashboard: Singapore region (app + Postgres), Serverless on for the app only, limits 0.5 vCPU / 512 MB, usage alert at about $4 | Speed for Indian users, and cost control | Not confirmed |
| 5 | Resend account + DNS records on GoDaddy, then `RESEND_API_KEY` and `EMAIL_FROM` on Railway | Turns on email sign-up, email confirmation and **password reset** on the live site | Not started (`RESEND_API_KEY` is not on Railway) |
| 6 | Delete `railway-test@example.com` from `/admin` | Leftover test account | Not confirmed |
| 7 | Google Cloud: add the JavaScript origin `https://app.powermytutor.com` and the redirect `https://app.powermytutor.com/api/google/callback` | Needed for Google Meet / Calendar scheduling (not for sign-in) | Not confirmed |
| 8 | Fully restart Chrome (`chrome://restart`) | Clears the old "Not secure" label; the certificate itself is valid | Your PC only |

## 4. Not built yet

1. **Password reset on the live site.** The code is ready; it needs Resend (item 5 above).
2. **WhatsApp sending:** the code is ready but switched off. It needs Meta WhatsApp Business setup and approved message templates.
3. **Separate logins for teachers and parents.** The teacher app and parent portal currently need the owner's login. (The results link doesn't need a login.)
4. **Google Calendar updates** when a batch's schedule changes.
5. **Off-Railway backups:** a nightly copy to Cloudflare R2 (free at this size), so one provider failing can't lose data.
6. **Faster loading for very large centers:** the app loads a whole center at once. That's fine for thousands of students; later, load the current year first.
7. **Automatic custom-domain connection** for centers. Today it's done by hand. At scale, use Cloudflare for SaaS (Railway limits the number of custom domains).
8. **Deploy configuration:** Railway is retiring its old config file (deadline 1 Dec 2026). The new format needs Node 22 on this PC (it has Node 20).

## 5. Costs (as of today)

| Item | Per month |
|---|---|
| Railway: app + database | about $2–4, taken from your $20 Pro plan credit |
| Domain | about $1.50 |
| Email (Resend), Google, backups (R2) | $0 at this size |
| Dodo fee per payment | about 4.5–6% + $0.15 |

At 100 centers, expect about $10–15 a month in total. Storage is a small part of that; memory and CPU are the main costs.

## 6. Data safety

- Updating the app never touches the database. Database changes only add things, and are never edited once they've gone live.
- Student data has no expiry date. It is deleted only when a person deletes it in the app, or when you delete a customer in `/admin`.
- If a customer stops paying, the app locks but **their data is kept**.
- **The gap:** there are no backups until item 1 above is done.
