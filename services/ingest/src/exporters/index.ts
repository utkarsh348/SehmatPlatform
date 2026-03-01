// Exporter interface — each integration implements this.
// Exports are best-effort: failures are logged but don't block the pipeline.
import { GA4Exporter } from './ga4.js';
import { MixpanelExporter } from './mixpanel.js';
import { SegmentExporter } from './segment.js';
import type { EnrichedEvent, Exporter, ExportConfig } from './types.js';

export type { EnrichedEvent, Exporter, ExportConfig };

// Registry of active exporters per customer
const customerExporters = new Map<string, Exporter[]>();

export function registerExporters(
  customerId: string,
  config: ExportConfig,
  exporterFactory: (cfg: ExportConfig) => Exporter[]
): void {
  customerExporters.set(customerId, exporterFactory(config));
}

// Default factory: creates GA4, Mixpanel, Segment exporters from config
export function createExportersFromConfig(config: ExportConfig): Exporter[] {
  const exporters: Exporter[] = [];
  if (config.ga4) {
    exporters.push(new GA4Exporter(config.ga4.measurement_id, config.ga4.api_secret));
  }
  if (config.mixpanel) {
    exporters.push(new MixpanelExporter(config.mixpanel.project_token, config.mixpanel.api_secret));
  }
  if (config.segment) {
    exporters.push(new SegmentExporter(config.segment.write_key));
  }
  return exporters;
}

export async function fanoutExport(customerId: string, events: EnrichedEvent[]): Promise<void> {
  const exporters = customerExporters.get(customerId);
  if (!exporters || exporters.length === 0) return;

  // Fire all exports in parallel, catch individual failures
  const results = await Promise.allSettled(
    exporters.map((exp) => exp.send(events))
  );

  for (let i = 0; i < results.length; i++) {
    if (results[i].status === 'rejected') {
      console.error(
        `[Export] ${exporters[i].name} failed for ${customerId}:`,
        (results[i] as PromiseRejectedResult).reason
      );
    }
  }
}
