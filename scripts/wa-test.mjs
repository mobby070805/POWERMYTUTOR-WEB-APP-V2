// Checks your WhatsApp credentials by sending Meta's built-in "hello_world" template.
// Usage: npm run wa:test -- 919840012345
// (Meta's test number can only message up to 5 numbers you've added as recipients in the app dashboard.)
const to = (process.argv[2] || '').replace(/\D/g, '');
const { WHATSAPP_TOKEN: token, WHATSAPP_PHONE_NUMBER_ID: id, WHATSAPP_GRAPH_VERSION: v = 'v23.0' } = process.env;

if (!token || !id) {
  console.error('Set WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID in .env.local first (see .env.example).');
  process.exit(1);
}
if (to.length < 11) {
  console.error('Give the number with country code, e.g. npm run wa:test -- 919840012345');
  process.exit(1);
}

const res = await fetch(`https://graph.facebook.com/${v}/${id}/messages`, {
  method: 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: 'hello_world', language: { code: 'en_US' } } }),
});
const json = await res.json();
if (res.ok) console.log('Sent. Message id:', json.messages?.[0]?.id);
else {
  console.error('Failed:', json.error?.message ?? res.status, json.error?.error_data?.details ?? '');
  process.exit(1);
}
