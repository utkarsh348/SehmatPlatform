import { describe, it, expect, beforeAll } from 'vitest';

const BASE_URL = process.env.INGEST_API_URL || 'http://ingest-api:3100';
const skipE2E = !process.env.INGEST_API_URL && !process.env.CLICKHOUSE_URL;

const validEvent = {
  exp_id: 'e2e-api-test',
  session_id: 's1',
  user_id: 'u1',
  event_category: 'SYSTEM',
  event_action: 'session_start',
  payload: { referrer: '', page_url: 'http://test' },
  timestamp: Date.now(),
};

async function waitForHealthy(maxAttempts = 30): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const r = await fetch(`${BASE_URL}/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('Ingest API did not become healthy');
}

describe.skipIf(skipE2E)('Ingest API E2E', () => {
  beforeAll(async () => {
    await waitForHealthy();
  });

  it('GET /health returns 200', async () => {
    const r = await fetch(`${BASE_URL}/health`);
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toHaveProperty('status', 'ok');
  });

  it('POST /v1/ingest without auth returns 401', async () => {
    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify([validEvent]),
    });
    expect(r.status).toBe(401);
  });

  it('POST /v1/ingest with invalid key returns 401', async () => {
    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer wrong-key',
      },
      body: JSON.stringify([validEvent]),
    });
    expect(r.status).toBe(401);
  });

  it('POST /v1/ingest with valid batch returns 200', async () => {
    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-key',
      },
      body: JSON.stringify([validEvent]),
    });
    expect(r.status).toBe(200);
    const body = await r.json();
    expect(body).toHaveProperty('accepted', 1);
  });

  it('POST /v1/ingest with invalid payload returns 400', async () => {
    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-key',
      },
      body: JSON.stringify([{ exp_id: 'x', session_id: 's' }]),
    });
    expect(r.status).toBe(400);
  });

  it('rate limit returns 429 after exceeding limit', async () => {
    const payload = JSON.stringify([validEvent]);
    const limit = 35;
    let got429 = false;
    for (let i = 0; i < limit; i++) {
      const r = await fetch(`${BASE_URL}/v1/ingest`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: 'Bearer test-key',
        },
        body: payload,
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  }, 60000);
});
