// Cloudflare Pages Function: prüft Kontaktanfragen und leitet sie an Static Forms weiter.
// Der Static-Forms-Schlüssel liegt nur hier als geheime Variable, nicht mehr im HTML.
// Nach Änderung eines Secrets bei Cloudflare muss neu deployt werden, sonst gilt der alte Wert.
import { verifySolution } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/web/pbkdf2';

const STATICFORMS_URL = 'https://api.staticforms.xyz/submit';
const PFLICHTFELDER = ['name', 'email', 'thema', 'nachricht'];

export async function onRequestPost({ request, env }) {
  let data;
  try {
    data = await request.formData();
  } catch {
    return antwort(false, 400);
  }

  // Honeypot ausgefüllt: Bot. Erfolg vortäuschen, damit er nicht weiterprobiert.
  if (data.get('honeypot')) return antwort(true);

  if (PFLICHTFELDER.some((feld) => !String(data.get(feld) ?? '').trim())) {
    return antwort(false, 400);
  }

  const payload = parsePayload(data.get('altcha'));
  if (!payload) return antwort(false, 403);

  const result = await verifySolution({
    challenge: payload.challenge,
    solution: payload.solution,
    deriveKey,
    hmacSignatureSecret: env.ALTCHA_SECRET,
  });
  if (!result.verified) return antwort(false, 403);

  // Jede gelöste Aufgabe darf nur einmal verwendet werden
  if (await bereitsVerwendet(payload.challenge.parameters.nonce)) {
    return antwort(false, 403);
  }

  const weiter = new FormData();
  weiter.set('accessKey', env.STATICFORMS_ACCESS_KEY);
  weiter.set('replyTo', '@');
  for (const feld of PFLICHTFELDER) weiter.set(feld, String(data.get(feld)).trim());

  try {
    const res = await fetch(STATICFORMS_URL, { method: 'POST', body: weiter });
    const json = await res.json();
    if (!json.success) console.error('Static Forms lehnt ab:', json.error ?? res.status);
    return antwort(Boolean(json.success), json.success ? 200 : 500);
  } catch (err) {
    console.error('Static Forms nicht erreichbar:', err);
    return antwort(false, 500);
  }
}

function antwort(success, status = 200) {
  return Response.json({ success }, { status });
}

function parsePayload(value) {
  try {
    const payload = JSON.parse(atob(String(value)));
    return payload?.challenge?.parameters && payload.solution ? payload : null;
  } catch {
    return null;
  }
}

// Merkt sich verwendete Aufgaben im Cloudflare-Cache (pro Rechenzentrum, ohne Zusatzkosten)
async function bereitsVerwendet(nonce) {
  const cache = caches.default;
  const key = new Request(`https://altcha.invalid/verwendet/${encodeURIComponent(nonce)}`);
  if (await cache.match(key)) return true;
  await cache.put(key, new Response('1', { headers: { 'Cache-Control': 'max-age=3600' } }));
  return false;
}
