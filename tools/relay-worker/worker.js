// NOT IN USE (optional, for later). The game has no TURN relay right now
// (src/net/transport.js). Deploy this only if you add
// Cloudflare TURN, which needs a payment method on the Cloudflare account.
//
// BlockParty relay helper: hands each player a short-lived TURN login.
//
// Players whose network blocks direct connections (school / work Wi-Fi,
// some mobile data) play through a TURN relay. Cloudflare's TURN service
// only gives out logins that expire, made with a secret API token, so this
// tiny Worker keeps the token and asks Cloudflare for a fresh login whenever
// the game calls it. The game (src/net/transport.js, RELAY_URL) fetches it
// once and again before it runs out.
//
// Setup (Cloudflare dashboard):
//  1. Realtime > TURN > Create TURN key. Note the Key ID and the API token.
//  2. Workers & Pages > Create > Worker. Paste this file, Deploy.
//  3. The Worker's Settings > Variables and Secrets > add two SECRETS:
//       TURN_KEY_ID     = the Key ID
//       TURN_API_TOKEN  = the API token
//     (Optional plain variable ALLOW_ORIGIN = https://your-game-site, so only
//      your site can use it. Leave it out to allow any site.)
//  4. Put the Worker's address (https://....workers.dev) in RELAY_URL.
// No secrets live in this file or in the game: only in the Worker's settings.

const TTL = 86400;   // each login works for a day

export default {
  async fetch(request, env) {
    const origin = env.ALLOW_ORIGIN || '*';
    const cors = {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, OPTIONS',
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (request.method !== 'GET') return new Response('{"error":"GET only"}', { status: 405, headers: cors });
    if (env.ALLOW_ORIGIN) {
      const from = request.headers.get('Origin');
      if (from && from !== env.ALLOW_ORIGIN) return new Response('{"error":"not allowed"}', { status: 403, headers: cors });
    }
    if (!env.TURN_KEY_ID || !env.TURN_API_TOKEN) return new Response('{"error":"relay not set up"}', { status: 500, headers: cors });

    const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.TURN_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: TTL }),
    });
    if (!r.ok) return new Response(JSON.stringify({ error: `cloudflare ${r.status}` }), { status: 502, headers: cors });
    const data = await r.json();
    // Cloudflare answers { iceServers: [...] } (or one object on older keys).
    const iceServers = [].concat(data.iceServers ?? []);
    return new Response(JSON.stringify({ iceServers, ttl: TTL }), { headers: cors });
  },
};
