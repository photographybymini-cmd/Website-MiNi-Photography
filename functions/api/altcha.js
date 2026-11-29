// Cloudflare Pages Function: liefert eine neue ALTCHA-Aufgabe für das Kontaktformular.
import { createChallenge, randomInt } from 'altcha-lib';
import { deriveKey } from 'altcha-lib/algorithms/web/pbkdf2';

// Wie lange eine Aufgabe gültig ist – großzügig, falls jemand länger schreibt
const GUELTIG_SEKUNDEN = 60 * 60;

export async function onRequestGet({ env }) {
  const challenge = await createChallenge({
    algorithm: 'PBKDF2/SHA-256',
    cost: 5_000,
    counter: randomInt(5_000, 10_000),
    deriveKey,
    expiresAt: Math.floor(Date.now() / 1000) + GUELTIG_SEKUNDEN,
    hmacSignatureSecret: env.ALTCHA_SECRET,
  });

  return Response.json(challenge, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
