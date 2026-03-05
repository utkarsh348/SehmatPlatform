# Phase 5: Examples & End-to-End Verification

> **Context:** Read `IMPLEMENTATION_PLAN.md` for full code.
> **Depends on:** ALL previous phases (1-4 must be complete)
> **Estimated effort:** 1 hour

## Goal

Create working demo pages that prove the entire system works end-to-end: embed → handshake → tracking → ingestion → ClickHouse.

## Files to Create

### `examples/test-embed.html`

Simulates a customer's landing page. Contains:
- A `<div id="hero">` element
- A single `<script>` tag with `data-position="after:#hero"` that triggers auto-placement
- When opened in browser: should show an iframe injected after the hero section
- If experience fails to load: Ghost Mode should activate after 3 seconds (iframe disappears)

```html
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><title>Sehmat Embed Test</title></head>
<body>
  <h1>Customer Landing Page</h1>
  <div id="hero">Hero section content here</div>

  <script src="../packages/loader/dist/sehmat-loader.js"
          data-api="http://localhost:3100"
          data-customer="test-customer"
          data-key="test-key"
          data-cdn="../examples/sample-quiz"
          data-id="sample-quiz"
          data-position="after:#hero">
  </script>
</body>
</html>
```

### `examples/sample-quiz/index.html`

A minimal quiz HTML page loaded inside the iframe. Uses `@sehmat/exp-sdk`.

```html
<!DOCTYPE html>
<html><head><meta charset="UTF-8"><title>Sample Quiz</title></head>
<body>
  <h2>Quick Quiz</h2>
  <button id="start">Start Quiz</button>
  <script type="module" src="./main.js"></script>
</body></html>
```

### `examples/sample-quiz/main.js`

Demonstrates the extensible tracking API:

```javascript
import Sehmat from '@sehmat/exp-sdk';

const config = await Sehmat.init({ exp_id: 'sample-quiz' });
console.log('Config received:', config);

Sehmat.resize(400);
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'start' });

document.getElementById('start').onclick = () => {
  Sehmat.track('INTERACTION', 'clicked_start', {});
  Sehmat.track('CONVERSION', 'quiz_completed', { score: 85 });
};
```

## End-to-End Verification

### Step 1: Build Everything
```bash
cd c:\Users\utkar\Desktop\Sehmat\SehmatPlatform
pnpm install
pnpm build
```
**Check:** Loader build prints `✅ sehmat-loader.js: X.XX KB gzipped` and is under 10KB.

### Step 2: Start Backend
```bash
docker compose up -d
```
**Check:** `curl http://localhost:3100/health` returns `{"status":"ok"}`

### Step 3: Test API Directly
```bash
curl -X POST http://localhost:3100/v1/ingest \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer test-key" \
  -d '[{"exp_id":"sample-quiz","session_id":"test","user_id":"test-user","event_category":"INTERACTION","event_action":"clicked_start","payload":{},"timestamp":1740000000000}]'
```
**Check:** Returns `{"accepted":1}`

### Step 4: Verify ClickHouse (including user_id)
```bash
docker compose exec clickhouse clickhouse-client \
  --query "SELECT event_category, event_action, session_id, user_id FROM sehmat_events"
```
**Check:** Shows `INTERACTION clicked_start` and `user_id` column populated

### Step 5: Browser Test
Open `examples/test-embed.html` in a browser.
- **Check:** iframe appears after Hero section
- **Check:** Console shows "Config received: {…}"
- **Check:** Click "Start Quiz" → events fire
- **Ghost Mode test:** Change `data-cdn` to a broken URL → iframe should disappear after 3 seconds

## Done Criteria
- [ ] `examples/test-embed.html` loads with iframe visible
- [ ] Experience handshake completes (INIT → CONFIG → HEARTBEAT loop)
- [ ] `track()` calls send events through to ClickHouse
- [ ] Ghost Mode activates on broken experience URLs
- [ ] Loader is confirmed < 10KB gzipped
- [ ] All Docker services running and healthy
