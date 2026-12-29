# Subscriptions with Dodo Payments

Customers pay before they can use the app; there's no free trial. Dodo Payments is the merchant of
record, so it handles checkout, tax (GST/VAT), invoices, failed-payment retries and the
customer's self-service portal.

## Pricing (keep `src/lib/plans.ts` in step with Dodo)

| Plan | Monthly | Yearly (optional) | Active students |
|---|---|---|---|
| Starter | $9 | $90 | 300 |
| Growth | $19 | $190 | 1,000 |
| Pro | $49 | $490 | Unlimited |
| Extra branch (add-on, any plan) | $5 | $50 | — |

Every plan includes one branch (one "center" in the app). Inactive students don't count.

## How it works

1. A new owner signs up with Google, or with email and then confirms the email.
2. `/billing` → they pick a plan → `POST /api/billing/checkout` creates a Dodo checkout session with
   `metadata.workspace_id` → they pay on Dodo.
3. Dodo redirects back to `/billing?subscription_id=…`. The app reads that subscription from Dodo,
   checks it belongs to this workspace and opens the app (→ onboarding).
4. Dodo also sends webhooks (`/api/billing/webhook`, Standard Webhooks signature). Each one makes the
   app re-read the subscription from Dodo, so renewals, failures and cancellations are applied even
   if the customer never comes back.
5. Access is open while the status is `active` or `past_due` (Dodo's retry window). `on_hold`,
   `cancelled`, `expired`, `failed` or `paused` lock the app to `/billing` ("Renew your plan"). Data
   is never deleted.
6. Settings → Billing: change plan (pro-rated now), add or remove extra branches, and open Dodo's portal
   for card, invoices and cancelling.
7. The server enforces the limits on every save: it won't save a new active student above the plan's
   limit, or a new center beyond 1 plus the extra branches.

Admins (`ADMIN_EMAILS`) never need a subscription.

## What's set up (live, 2026-10-03)

- Brand **Power My Tutor** (`brnd_0NovpenncetaUeyvGKYZm`) in the existing Dodo business, with the logo.
- Six subscription products ("Power My Tutor Starter/Growth/Pro (Monthly/Yearly)") and the two
  "Extra branch" add-ons, attached to them.
- Webhook `ep_3KBHzOd7zlW3GyDjOTRVgitp3wA` → `https://app.powermytutor.com/api/billing/webhook`.
  It receives every event of the business; events for other brands' subscriptions carry no
  `workspace_id` and are ignored.
- All ids, the API key and the webhook secret are Railway variables (`DODO_*`).

## Setup in the Dodo dashboard (test mode first)

1. **Products → Create product → Subscription**, one for each plan, billed monthly, in USD:
   - Starter, $9
   - Growth, $19
   - Pro, $49

   Optional yearly products: $90 / $190 / $490 billed yearly.

   Copy each product id (`pdt_…`).
2. **Add-ons → Create add-on** "Extra branch", $5. Make a second one at $50 if you offer yearly.
   Attach them to the subscription products. Copy the add-on ids.
3. **Developer → API keys**: create a key.
4. **Developer → Webhooks**: add `https://app.powermytutor.com/api/billing/webhook`. Subscribe to
   the `subscription.*` events (or all of them) and copy the signing secret (`whsec_…`).
5. Put these on the Railway service. Type them into Railway directly; never paste keys in chat.

   ```
   DODO_API_KEY=…
   DODO_ENVIRONMENT=test_mode          # live_mode when you go live (live keys + live product ids)
   DODO_WEBHOOK_SECRET=whsec_…
   DODO_PRODUCT_STARTER_MONTHLY=pdt_…
   DODO_PRODUCT_GROWTH_MONTHLY=pdt_…
   DODO_PRODUCT_PRO_MONTHLY=pdt_…
   DODO_ADDON_BRANCH_MONTHLY=adn_…
   # optional yearly:
   DODO_PRODUCT_STARTER_YEARLY=…  DODO_PRODUCT_GROWTH_YEARLY=…  DODO_PRODUCT_PRO_YEARLY=…  DODO_ADDON_BRANCH_YEARLY=…
   ```

   A plan without a product id shows as "Coming soon". The yearly toggle appears only when yearly ids
   are set.
6. Test with Dodo's test cards. Then switch to `live_mode` with the live key, live webhook secret
   and live product ids.

## Local testing

Without `DODO_API_KEY`, billing is off locally. `BILLING_REQUIRED=true` turns the gate on. With a
local `DODO_WEBHOOK_SECRET`, signed test webhooks are applied from their body (no API call).
