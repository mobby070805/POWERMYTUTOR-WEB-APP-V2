# Local testing

The local test copy runs at **http://localhost:3100** (launch config `power-my-tutor-verify`). It
uses its own throwaway database in `.data/pglite-verify` — nothing here touches the live app.

Test login (local only, not a real account):

- Email: `browser-owner@example.test`
- Password: `local-browser-pass-1`

That account is set as admin in the local launch config (`ADMIN_EMAILS`), so it skips payment, and
it has the sample center "Sunrise Maths Academy" loaded.

Parents' results link: http://localhost:3100/c/sunrisemaths
