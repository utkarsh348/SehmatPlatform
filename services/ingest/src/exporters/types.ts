// Shared types for exporters — avoids circular imports

export interface EnrichedEvent {
  event_id: string;
  exp_id: string;
  customer_id: string;
  session_id: string;
  user_id: string;
  event_category: string;
  event_action: string;
  payload: Record<string, unknown>;
  timestamp: number;
  country_code: string;
  device_type: string;
  browser: string;
  os: string;
}

export interface Exporter {
  name: string;
  send(events: EnrichedEvent[]): Promise<void>;
}

export interface ExportConfig {
  ga4?: { measurement_id: string; api_secret: string };
  mixpanel?: { project_token: string; api_secret: string };
  segment?: { write_key: string };
  csv?: { enabled: boolean };
}
