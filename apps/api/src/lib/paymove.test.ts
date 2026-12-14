import { describe, it, expect, vi } from 'vitest';

// paymove.ts reads the validated env; replace it so the test needs no real variables
vi.mock('../config/env.js', () => ({
  env: { PAYMOVE_ENV: 'sandbox', PAYMOVE_API_KEY: undefined, PAYMOVE_PRODUCT_ID: undefined },
}));

import { verifyWebhookSignature, toGrosze, isValidPolishIban } from './paymove.js';

// Test vector from https://docs.paymove.io/en/webhook-signature.md
const SECRET = 'whsec_dGVzdHNlY3JldHRlc3RzZWNyZXR0ZXN0c2VjcmV0cw==';
const BODY = '{"event":"payment.completed"}';
const TS = 1708790400;
const SIG = '1rODbpFCfITTJax9V5WnIWRfrxR0cvvg3yXGVGhlV7s=';
const HEADER = `t=${TS},v1=${SIG}`;

describe('verifyWebhookSignature', () => {
  it('accepts the documented test vector', () => {
    expect(verifyWebhookSignature(BODY, HEADER, SECRET, TS)).toBe(true);
  });

  it('rejects a tampered body', () => {
    expect(verifyWebhookSignature(BODY + ' ', HEADER, SECRET, TS)).toBe(false);
  });

  it('rejects a wrong secret', () => {
    expect(verifyWebhookSignature(BODY, HEADER, SECRET + 'x', TS)).toBe(false);
  });

  it('rejects a timestamp older than 5 minutes', () => {
    expect(verifyWebhookSignature(BODY, HEADER, SECRET, TS + 301)).toBe(false);
    expect(verifyWebhookSignature(BODY, HEADER, SECRET, TS + 300)).toBe(true);
  });

  it('rejects missing or malformed headers', () => {
    expect(verifyWebhookSignature(BODY, undefined, SECRET, TS)).toBe(false);
    expect(verifyWebhookSignature(BODY, 'garbage', SECRET, TS)).toBe(false);
    expect(verifyWebhookSignature(BODY, `t=${TS}`, SECRET, TS)).toBe(false);
    expect(verifyWebhookSignature(BODY, `v1=${SIG}`, SECRET, TS)).toBe(false);
  });
});

describe('toGrosze', () => {
  it('rounds instead of truncating floats', () => {
    expect(toGrosze(12.99)).toBe(1299);
    expect(toGrosze(0.1 + 0.2)).toBe(30);
    expect(toGrosze(100)).toBe(10000);
  });
});

describe('isValidPolishIban', () => {
  it('requires PL + 26 digits without spaces', () => {
    expect(isValidPolishIban('PL61109010140000071219812874')).toBe(true);
    expect(isValidPolishIban('PL6110901014000007121981287')).toBe(false);
    expect(isValidPolishIban('DE61109010140000071219812874')).toBe(false);
    expect(isValidPolishIban('PL61 1090 1014 0000 0712 1981 2874')).toBe(false);
  });
});
