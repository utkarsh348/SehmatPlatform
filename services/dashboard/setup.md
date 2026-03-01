# Metabase Dashboard Setup

## 1. Start Metabase

```bash
docker compose up -d dashboard
```

## 2. Initial Setup

1. Open http://localhost:3000
2. Create admin account
3. Add Database → ClickHouse
   - Host: `clickhouse` (Docker network name)
   - Port: `8123`
   - Database: `default`
   - No auth needed for local dev

## 3. Create Saved Questions

For each `.sql` file in `queries/`:

1. Click "New" → "SQL Query"
2. Paste the SQL
3. Metabase will auto-detect `{{customer_id}}` and `{{exp_id}}` as filter variables — configure them (default values, required, etc.)
4. Save with descriptive name

## 4. Create Dashboard

1. Click "New" → "Dashboard"
2. Add all 5 saved questions (plus overview)
3. Add date range filter (linked to all questions)
4. Add `customer_id` filter
5. Add `exp_id` filter
6. Save as "Sehmat Analytics"

## 5. Share with Customer

- Metabase supports public sharing links (no login needed)
- Or: create read-only accounts per customer
