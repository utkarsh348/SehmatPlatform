import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@clickhouse/client';

const BASE_URL = process.env.INGEST_API_URL || 'http://ingest-api:3100';
const CLICKHOUSE_URL = process.env.CLICKHOUSE_URL || 'http://default:clickhouse@clickhouse:8123';

const expId = `e2e-pipeline-${Date.now()}`;
const skipE2E = !process.env.INGEST_API_URL && !process.env.CLICKHOUSE_URL;

const validEvent = {
  exp_id: expId,
  session_id: 's1',
  user_id: 'u1',
  event_category: 'INTERACTION',
  event_action: 'e2e_test_action',
  payload: {},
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

async function waitForClickHouse(maxAttempts = 30): Promise<void> {
  const client = createClient({ url: CLICKHOUSE_URL });
  for (let i = 0; i < maxAttempts; i++) {
    try {
      await client.query({ query: 'SELECT 1' });
      await client.close();
      return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error('ClickHouse did not become ready');
}

describe.skipIf(skipE2E)('Pipeline E2E (API -> Redis -> Worker -> ClickHouse)', () => {
  beforeAll(async () => {
    await waitForHealthy();
    await waitForClickHouse();
  });

  it('events flow from ingest API to ClickHouse', async () => {
    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-key',
      },
      body: JSON.stringify([validEvent]),
    });
    expect(r.status).toBe(200);

    await new Promise((resolve) => setTimeout(resolve, 6000));

    const client = createClient({ url: CLICKHOUSE_URL });
    const result = await client.query({
      query: `SELECT event_action, count() as cnt FROM sehmat_events WHERE exp_id = {expId:String} GROUP BY event_action`,
      query_params: { expId },
      format: 'JSONEachRow',
    });
    const rows = await result.json();
    await client.close();

    const e2eRow = (rows as { event_action: string; cnt: number | string }[]).find(
      (row) => row.event_action === 'e2e_test_action'
    );
    expect(e2eRow).toBeDefined();
    expect(Number(e2eRow!.cnt)).toBeGreaterThanOrEqual(1);
  }, 30000);
});
