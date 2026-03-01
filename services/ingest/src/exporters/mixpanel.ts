import type { Exporter, EnrichedEvent } from './types.js';

// Mixpanel Import API (server-side, no rate limit for import)
// Docs: https://developer.mixpanel.com/reference/import-events

export class MixpanelExporter implements Exporter {
  name = 'mixpanel';

  constructor(private projectToken: string, private apiSecret: string) {}

  async send(events: EnrichedEvent[]): Promise<void> {
    const batch = events.map((e) => ({
      event: e.event_action,
      properties: {
        token: this.projectToken,
        distinct_id: e.session_id,
        time: Math.floor(e.timestamp / 1000),
        $insert_id: e.event_id,
        $browser: e.browser,
        $os: e.os,
        $device: e.device_type,
        $country_code: e.country_code,
        category: e.event_category,
        exp_id: e.exp_id,
        customer_id: e.customer_id,
        ...e.payload,
      },
    }));

    const auth = Buffer.from(this.apiSecret + ':').toString('base64');
    const res = await fetch(
      'https://api.mixpanel.com/import?project_id=' + this.projectToken,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${auth}`,
        },
        body: JSON.stringify(batch),
      }
    );

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Mixpanel returned ${res.status}: ${text}`);
    }
  }
}
