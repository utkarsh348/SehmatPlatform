import { createClient } from '@clickhouse/client';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { config } from '../config.js';

// CSV export — scheduled (daily/weekly) or on-demand
// Queries ClickHouse directly and outputs CSV

const clickhouse = createClient({
  url: config.clickhouse.url,
  database: config.clickhouse.database,
});

export async function exportCSV(
  customerId: string,
  from: string, // ISO date: "2026-01-01"
  to: string // ISO date: "2026-02-01"
): Promise<string> {
  const query = `
    SELECT
      event_id, exp_id, customer_id, session_id, user_id,
      event_category, event_action, payload,
      timestamp, country_code, device_type, browser, os
    FROM sehmat_events
    WHERE customer_id = {customer_id:String}
      AND timestamp >= {from:String}
      AND timestamp < {to:String}
    ORDER BY timestamp
    FORMAT CSVWithNames
  `;

  const result = await clickhouse.query({
    query,
    query_params: { customer_id: customerId, from, to },
    format: 'CSVWithNames',
  });

  const csv = await result.text();
  const filename = join(tmpdir(), `export_${customerId}_${from}_${to}.csv`);
  writeFileSync(filename, csv);
  const rowCount = csv.split('\n').length - 1;
  console.log(`📁 CSV exported: ${filename} (${rowCount} rows)`);
  return filename;
}
