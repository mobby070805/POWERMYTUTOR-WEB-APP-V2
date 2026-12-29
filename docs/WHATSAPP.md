# WhatsApp invoices and reminders

Goal: every month, each tuition center's invoices reach parents on WhatsApp automatically, and the center pays Power My Tutor per message.

## How it works

- **Provider: Meta's WhatsApp Cloud API, directly.** No BSP (Interakt, AiSensy, Gupshup) in between, so there's no middleman markup. Meta bills Power My Tutor; Power My Tutor bills centers.
- **One verified sending number for now: "Power My Tutor".** Each message names the center inside the template, so parents know who it's from. Later, centers that want their own number can connect it through Meta's Embedded Signup (Phase C below).
- **Approved templates only.** WhatsApp only lets a business start a conversation with a pre-approved template. We use two **Utility** templates, `fee_invoice` and `fee_reminder` (exact wording below).
- **Consent first.** Only parents marked "agreed to WhatsApp updates" are messaged. This is WhatsApp policy, and it protects the number's quality rating. Collect it on the admission form, then tick it on the student (or use "Mark all as agreed" in Settings when the forms are in).
- **Prepaid balance per center.** Each successful message deducts your price from the center's balance. Failed sends cost nothing. If the balance runs out, sending stops and the center sees how many messages it can still afford.

## What's built (Oct 2026)

| Piece | Where |
|---|---|
| WhatsApp Cloud API client (send template, verify webhook signature, parse receipts and replies) | `src/lib/whatsapp/cloud.ts` |
| `GET /api/whatsapp/status`: is sending configured (no secrets returned) | `src/app/api/whatsapp/status/route.ts` |
| `POST /api/whatsapp/send`: sends templates, 4 at a time, max 200 per call. **Refuses in production until staff sign-in exists** | `src/app/api/whatsapp/send/route.ts` |
| `GET/POST /api/whatsapp/webhook`: Meta verification handshake, signature-checked delivery receipts and replies (logged until the DB exists) | `src/app/api/whatsapp/webhook/route.ts` |
| Who gets what (invoices, overdue reminders, consent, no phone, already sent), template variables, pricing | `src/lib/messaging.ts` |
| Settings → WhatsApp messaging: connection, balance (test credit in development), price, monthly estimate, auto-send, reminder timing, consent count, recent messages | `src/components/messaging/WhatsAppSettings.tsx` |
| Fees → Send on WhatsApp: preview, cost, balance check, send, per-parent errors (failed sends aren't charged) | `src/components/messaging/SendWhatsAppModal.tsx` |
| Student form: "Parent agreed to WhatsApp updates" | `src/components/forms/StudentForm.tsx` |
| Credential check script | `npm run wa:test -- 919840012345` |

The small WhatsApp buttons on each row still open WhatsApp on the staff member's own phone with the message filled in. That stays as the free option.

## Still needed to go live (with Phase 1: database and sign-in)

1. **Server-side truth.** The send route loads invoices and phone numbers from the database for the signed-in center, charges the balance in a ledger (`message_ledger`: top-ups, charges, refunds), and ignores anything the browser sends except "which invoices".
2. **Railway cron, daily at 9:00 IST.** Create the month's invoices on the billing day, send them to opted-in parents if auto-send is on, send overdue reminders, and alert the center when its balance is low.
3. **Webhook to database.** Receipts update message status (delivered, read). A `failed` status refunds the charge. Parent replies are shown to the center (and forwarded to the center's phone).
4. **Top-ups through Razorpay.** Packs such as ₹500 / ₹1,000 / ₹2,500, with a GST invoice. Optional auto-recharge.
5. **Invoice PDF.** Host the PDF (Cloudflare R2) and attach it as the template's document header, so parents get the actual invoice file.

Phase C (later): a center connects its own WhatsApp number through Meta's Embedded Signup. This needs Power My Tutor to become a Meta Tech Provider. Messages then come from the center's number, and Meta bills its own card or yours.

## Setting it up on Meta (do this once)

1. **Meta Business portfolio** at business.facebook.com for your company. Start **Business Verification** (company registration / GST documents). Verification raises sending limits and lets you use a custom display name.
2. **developers.facebook.com → Create app → Business → add WhatsApp.** You immediately get a free **test number** and a temporary token. That's enough to try everything with up to 5 recipient numbers you add in the dashboard.
3. **Add your real number** (a number not currently on the WhatsApp app). Set the display name "Power My Tutor" and wait for display-name approval.
4. **Permanent token.** In Business settings → System users, create an admin system user and assign it the WhatsApp Business Account. Then generate a token with `whatsapp_business_messaging` and `whatsapp_business_management`. That token goes in `WHATSAPP_TOKEN`.
5. **Payment method** in WhatsApp Manager. Meta charges this card for delivered messages.
6. **Templates.** In WhatsApp Manager → Message templates, create the two below: category **Utility**, language **English** (`en`). Approval usually takes minutes to hours.
7. **Webhook** (after deploying to Railway). In the app's WhatsApp → Configuration, set:
   - Callback URL: `https://<your-domain>/api/whatsapp/webhook`
   - Verify token: the same string as `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to **messages**
8. **Variables.** Copy `.env.example` to `.env.local` (local) or set them on the Railway service.
9. **Test.**
   - Run `npm run wa:test -- 91XXXXXXXXXX`. You should get Meta's "hello_world" message.
   - Then run the app locally. Settings → WhatsApp messaging should show **Connected**. Click **Add ₹100 test credit**, then go to Fees → **Send on WhatsApp**.

New numbers start with a daily cap on how many different people they can message. The cap rises automatically with good message quality and business verification. Keep templates factual and only message parents who agreed.

### Template: `fee_invoice` (Utility, English)

> Hello {{1}}, {{2}}'s fee at {{3}} for {{4}} is {{5}}, due by {{6}}. Invoice number: {{7}}. You can pay to {{8}}. If you have already paid, please ignore this message.
>
> Footer: Sent via Power My Tutor

### Template: `fee_reminder` (Utility, English)

> Hello {{1}}, this is a reminder that {{2}}'s fee at {{3}} for {{4}} ({{5}}) was due on {{6}}. Invoice number: {{7}}. You can pay to {{8}}. Please ignore this if you have already paid.
>
> Footer: Sent via Power My Tutor

Variables, in order:
1. parent name
2. student's first name
3. center name
4. month
5. amount
6. due date
7. invoice number
8. "UPI `id` (note `invoice no.`)", or "the `center` office" if the center has no UPI ID

Use sample values when submitting, e.g. Lakshmi / Arun / Sunrise Maths Academy / October 2026 / ₹2,500 / 10 Oct 2026 / SMA-2610-001 / UPI sma@okicici (note SMA-2610-001).

If Meta rejects a template for having too many variables for its length, add more fixed wording. Don't merge variables together.

## Pricing to centers

- **What it costs you.** Meta charges per delivered template message, by category (marketing / utility / authentication) and by the recipient's country. Utility templates sent while a parent's 24-hour customer-service window is open are free. Check the current India utility rate on Meta's official pricing page before setting your price. Rates change, so treat any number here as a placeholder.
- **What you charge.** `NEXT_PUBLIC_WA_PRICE_PAISE`, in paise (default 50 = ₹0.50 per message, a placeholder). Set it to Meta's rate plus your margin, which covers failed-payment risk, support and the platform.
- **GST.** Messaging credit sold to centers is your service. Charge GST on top-ups (confirm the rate and invoicing with your CA).
- **Example the app shows each center:** 120 invoices a month × ₹0.50 = ₹60 a month, plus reminders for unpaid ones.
