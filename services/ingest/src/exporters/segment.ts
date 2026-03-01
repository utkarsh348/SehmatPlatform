import type { Exporter, EnrichedEvent } from './types.js';

// Segment HTTP Tracking API (server-side)
// Docs: https://segment.com/docs/connections/sources/catalog/libraries/server/http-api/

export class SegmentExporter implements Exporter {
  name = 'segment';

  constructor(private writeKey: string) {}

  async send(events: EnrichedEvent[]): Promise<void> {
    const batch = events.map((e) => ({
      type: 'track' as const,
      anonymousId: e.session_id,
      event: e.event_action,
      properties: {
        category: e.event_category,
        exp_id: e.exp_id,
        customer_id: e.customer_id,
        ...e.payload,
      },
      context: {
        device: { type: e.device_type },
        os: { name: e.os },
        locale: e.country_code,
        userAgent: e.browser,
      },
      timestamp: new Date(e.timestamp).toISOString(),
    }));

    const auth = Buffer.from(this.writeKey + ':').toString('base64');
    const res = await fetch('https://api.segment.io/v1/batch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({ batch }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Segment returned ${res.status}: ${text}`);
    }
  }
}
