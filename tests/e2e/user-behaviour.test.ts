import { describe, it, expect, beforeAll } from 'vitest';
import { createClient } from '@clickhouse/client';

const BASE_URL = process.env.INGEST_API_URL || 'http://ingest-api:3100';
const CLICKHOUSE_URL = process.env.CLICKHOUSE_URL || 'http://default:clickhouse@clickhouse:8123';

const expId = `e2e-user-behaviour-${Date.now()}`;
const skipE2E = !process.env.INGEST_API_URL && !process.env.CLICKHOUSE_URL;

const USER_FINISHER = 'user-finisher-e2e';
const USER_DROPOFF = 'user-dropoff-e2e';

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

function event(
  userId: string,
  sessionId: string,
  category: string,
  action: string,
  payload: Record<string, unknown> = {}
) {
  return {
    exp_id: expId,
    session_id: sessionId,
    user_id: userId,
    event_category: category,
    event_action: action,
    payload,
    timestamp: Date.now(),
  };
}

describe.skipIf(skipE2E)('User behaviour E2E (multi-user, finisher vs dropoff)', () => {
  beforeAll(async () => {
    await waitForHealthy();
    await waitForClickHouse();
  });

  it('tracks unique users and distinguishes finisher vs dropoff behaviour', async () => {
    // User A (finisher): views screen → clicks start → completes quiz
    const finisherEvents = [
      event(USER_FINISHER, 's-finisher', 'IMPRESSION', 'screen_viewed', { screen: 'start' }),
      event(USER_FINISHER, 's-finisher', 'INTERACTION', 'clicked_start', {}),
      event(USER_FINISHER, 's-finisher', 'CONVERSION', 'quiz_completed', { score: 90 }),
    ];

    // User B (dropoff): views screen → clicks start → drops off (never completes)
    const dropoffEvents = [
      event(USER_DROPOFF, 's-dropoff', 'IMPRESSION', 'screen_viewed', { screen: 'start' }),
      event(USER_DROPOFF, 's-dropoff', 'INTERACTION', 'clicked_start', {}),
      event(USER_DROPOFF, 's-dropoff', 'SYSTEM', 'dropoff_stage', {
        last_screen: 'quiz',
        progress_pct: 50,
      }),
    ];

    const allEvents = [...finisherEvents, ...dropoffEvents];

    const r = await fetch(`${BASE_URL}/v1/ingest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer test-key',
      },
      body: JSON.stringify(allEvents),
    });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { accepted?: number };
    expect(body.accepted).toBe(allEvents.length);

    // Wait for worker to process (Redis → Worker → ClickHouse)
    await new Promise((resolve) => setTimeout(resolve, 8000));

    const client = createClient({ url: CLICKHOUSE_URL });

    // 1. Verify unique user count = 2
    const uniqueUsersResult = await client.query({
      query: `SELECT uniq(user_id) as unique_users FROM sehmat_events WHERE exp_id = {expId:String}`,
      query_params: { expId },
      format: 'JSONEachRow',
    });
    const uniqueUsersRows = (await uniqueUsersResult.json()) as { unique_users: number | string }[];
    expect(uniqueUsersRows.length).toBe(1);
    expect(Number(uniqueUsersRows[0]!.unique_users)).toBe(2);

    // 2. Verify finisher: has quiz_completed, no dropoff_stage
    const finisherResult = await client.query({
      query: `SELECT event_action FROM sehmat_events WHERE exp_id = {expId:String} AND user_id = {userId:String}`,
      query_params: { expId, userId: USER_FINISHER },
      format: 'JSONEachRow',
    });
    const finisherActions = (await finisherResult.json()) as { event_action: string }[];
    const finisherActionNames = finisherActions.map((r) => r.event_action);

    expect(finisherActionNames).toContain('quiz_completed');
    expect(finisherActionNames).not.toContain('dropoff_stage');

    // 3. Verify dropoff: has dropoff_stage, no quiz_completed
    const dropoffResult = await client.query({
      query: `SELECT event_action FROM sehmat_events WHERE exp_id = {expId:String} AND user_id = {userId:String}`,
      query_params: { expId, userId: USER_DROPOFF },
      format: 'JSONEachRow',
    });
    const dropoffActions = (await dropoffResult.json()) as { event_action: string }[];
    const dropoffActionNames = dropoffActions.map((r) => r.event_action);

    expect(dropoffActionNames).toContain('dropoff_stage');
    expect(dropoffActionNames).not.toContain('quiz_completed');

    // 4. Verify both users logged in (have screen_viewed)
    expect(finisherActionNames).toContain('screen_viewed');
    expect(dropoffActionNames).toContain('screen_viewed');

    await client.close();
  }, 30000);
});
