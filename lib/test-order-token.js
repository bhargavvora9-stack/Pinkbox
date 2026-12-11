import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const PURPOSE = 'pinkbox-test-order';
const TOKEN_LIFETIME_SECONDS = 180;

function signingSecret() {
  return String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

function signatureFor(encodedPayload, secret) {
  return createHmac('sha256', secret)
    .update(`pinkbox:test-order:v1:${encodedPayload}`)
    .digest('base64url');
}

export function createWebsiteTestOrderToken(companyId) {
  const secret = signingSecret();
  if (!secret || !companyId) return null;

  const now = Math.floor(Date.now() / 1000);
  const payload = {
    purpose: PURPOSE,
    company_id: String(companyId),
    issued_at: now,
    expires_at: now + TOKEN_LIFETIME_SECONDS,
    nonce: randomBytes(16).toString('hex'),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${encodedPayload}.${signatureFor(encodedPayload, secret)}`;
}

export function verifyWebsiteTestOrderToken(token, companyId) {
  if (typeof token !== 'string' || !companyId) return false;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;

  const secret = signingSecret();
  if (!secret) return false;

  const expected = Buffer.from(signatureFor(parts[0], secret), 'utf8');
  const received = Buffer.from(parts[1], 'utf8');
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) return false;

  try {
    const payload = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const now = Math.floor(Date.now() / 1000);
    return payload?.purpose === PURPOSE
      && payload?.company_id === String(companyId)
      && typeof payload?.nonce === 'string'
      && payload.nonce.length >= 24
      && Number.isInteger(payload?.issued_at)
      && Number.isInteger(payload?.expires_at)
      && payload.expires_at > now
      && payload.expires_at > payload.issued_at
      && payload.expires_at - payload.issued_at <= TOKEN_LIFETIME_SECONDS
      && payload.issued_at <= now + 30
      && now - payload.issued_at <= TOKEN_LIFETIME_SECONDS;
  } catch {
    return false;
  }
}
