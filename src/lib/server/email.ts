/**
 * Transactional email through Resend (server only).
 *
 * Env:
 *   RESEND_API_KEY   API key; the sending domain (powermytutor.com) must be verified in Resend
 *   EMAIL_FROM       e.g. "Power My Tutor <no-reply@powermytutor.com>"
 *
 * Without a key, development prints the email (and its link) to the server log instead.
 */
import { APP_NAME } from '@/lib/nav';

const env = (k: string) => process.env[k]?.trim() ?? '';

export function emailConfigured() {
  return Boolean(env('RESEND_API_KEY'));
}

/** Password sign-ups need a working inbox check: real email in production, the log in development. */
export function passwordSignupsEnabled() {
  return emailConfigured() || process.env.NODE_ENV !== 'production';
}

async function send(to: string, subject: string, html: string, text: string) {
  if (!emailConfigured()) {
    if (process.env.NODE_ENV === 'production') throw new Error('Email is not set up.');
    console.info(`\n[email] to ${to} — ${subject}\n${text}\n`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('EMAIL_FROM') || `${APP_NAME} <no-reply@powermytutor.com>`, to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`Email failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
}

const LOGO = `${(env('APP_URL') || 'https://app.powermytutor.com').replace(/\/$/, '')}/brand/logo-160.png`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** One plain, brand-coloured layout: headline, a line of copy, one orange button, a fallback link. */
function layout(heading: string, body: string, button: string, link: string, footnote: string) {
  return `<!doctype html><html><body style="margin:0;background:#F7F3EC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#141414">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;padding:32px">
<tr><td style="font-weight:800;font-size:15px;padding-bottom:24px"><img src="${LOGO}" width="28" height="28" alt="" style="vertical-align:middle;margin-right:8px;border:0">Power My Tutor</td></tr>
<tr><td style="font-weight:800;font-size:22px;line-height:1.3;padding-bottom:10px">${esc(heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#4A4A4A;padding-bottom:24px">${esc(body)}</td></tr>
<tr><td style="padding-bottom:24px"><a href="${esc(link)}" style="display:inline-block;background:#EA5A2A;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:999px">${esc(button)}</a></td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#8A8A8A">If the button doesn’t work, paste this link into your browser:<br><span style="word-break:break-all">${esc(link)}</span><br><br>${esc(footnote)}</td></tr>
</table></td></tr></table></body></html>`;
}

export function sendVerifyEmail(to: string, name: string, link: string) {
  const hi = name ? `Hi ${name.split(' ')[0]}, confirm` : 'Confirm';
  return send(
    to,
    `Confirm your email for ${APP_NAME}`,
    layout('Confirm your email', `${hi} this is your email address to finish creating your ${APP_NAME} account.`, 'Confirm email', link, 'The link works for 24 hours. If you didn’t sign up, ignore this email.'),
    `${hi} your email for ${APP_NAME}: ${link}\n\nThe link works for 24 hours. If you didn’t sign up, ignore this email.`,
  );
}

export function sendResetEmail(to: string, link: string) {
  return send(
    to,
    `Reset your ${APP_NAME} password`,
    layout('Reset your password', 'Someone (hopefully you) asked to reset the password for this account. Choose a new one below.', 'Choose a new password', link, 'The link works for 1 hour and only once. If you didn’t ask for this, ignore this email — your password stays the same.'),
    `Reset your ${APP_NAME} password: ${link}\n\nThe link works for 1 hour and only once. If you didn’t ask for this, ignore this email.`,
  );
}

/** Trial / plan reminders: one heading, one line, a button to the plans page. */
export function sendPlanEmail(to: string, subject: string, heading: string, body: string, link: string) {
  return send(
    to,
    subject,
    layout(heading, body, 'Choose a plan', link, 'You get this email because you run an academy on Power My Tutor.'),
    `${heading}\n\n${body}\n\n${link}`,
  );
}

/** The mobile app's "forgot password": a 6-digit code to type into the app (no link). */
export function sendResetCodeEmail(to: string, code: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#F7F3EC;font-family:Inter,Segoe UI,Arial,sans-serif;color:#141414">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:20px;padding:32px">
<tr><td style="font-weight:800;font-size:15px;padding-bottom:24px"><img src="${LOGO}" width="28" height="28" alt="" style="vertical-align:middle;margin-right:8px;border:0">Power My Tutor</td></tr>
<tr><td style="font-weight:800;font-size:22px;line-height:1.3;padding-bottom:10px">Your password reset code</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#4A4A4A;padding-bottom:20px">Type this code in the Power My Tutor app to choose a new password.</td></tr>
<tr><td style="font-weight:800;font-size:34px;letter-spacing:8px;color:#EA5A2A;padding-bottom:20px">${esc(code)}</td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#8A8A8A">The code works for 10 minutes. If you didn’t ask for this, ignore this email — your password stays the same.</td></tr>
</table></td></tr></table></body></html>`;
  return send(to, `${code} is your ${APP_NAME} reset code`, html, `Your ${APP_NAME} password reset code: ${code}

It works for 10 minutes. If you didn’t ask for this, ignore this email.`);
}
