import type { Exporter, EnrichedEvent } from './types.js';

// GA4 Measurement Protocol
// Docs: https://developers.google.com/analytics/devguides/collection/protocol/ga4
// Rate limit: no hard limit for server-side, but batch to reduce calls

export class GA4Exporter implements Exporter {
  name = 'ga4';
  private url: string;

  constructor(private measurementId: string, private apiSecret: string) {
    this.url = `https://www.google-analytics.com/mp/collect?measurement_id=${measurementId}&api_secret=${apiSecret}`;
  }

  async send(events: EnrichedEvent[]): Promise<void> {
    // GA4 allows up to 25 events per request
    const chunks = this.chunk(events, 25);

    for (const chunk of chunks) {
      const body = {
        client_id: chunk[0].session_id, // Use session as client_id
        events: chunk.map((e) => ({
          name: e.event_action, // e.g. "cta_click", "session_start"
          params: {
            engagement_time_msec: '1',
            event_category: e.event_category,
            exp_id: e.exp_id,
            session_id: e.session_id,
            ...this.flattenPayload(e.payload),
          },
        })),
      };

      const res = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        throw new Error(`GA4 MP returned ${res.status}`);
      }
    }
  }

  private flattenPayload(payload: Record<string, unknown>): Record<string, string> {
    // GA4 event params must be string/number, flatten nested objects
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      flat[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
    }
    return flat;
  }

  private chunk<T>(arr: T[], size: number): T[][] {
    const result: T[][] = [];
    for (let i = 0; i < arr.length; i += size) result.push(arr.slice(i, i + size));
    return result;
  }
}
