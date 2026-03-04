# @sehmat/exp-sdk

The **Sehmat Experience SDK** is the developer library for building interactive experiences (games, quizzes, simulations) that run inside Sehmat's embed iframe. It provides `init()`, `track()`, `resize()`, and auto-tracking for session, time spent, and dropoff analytics.

## Installation

```bash
pnpm add @sehmat/exp-sdk
# or
npm install @sehmat/exp-sdk
```

## Quick Start

```javascript
import Sehmat from '@sehmat/exp-sdk';

// 1. Initialize (required first — handshakes with Loader)
const config = await Sehmat.init({ exp_id: 'my-quiz' });

// 2. Resize iframe to fit your content
Sehmat.resize(400);

// 3. Track events
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'intro' });
Sehmat.track('INTERACTION', 'clicked_start');
Sehmat.track('CONVERSION', 'form_submitted', { email_captured: true });
```

> **Note:** Your experience runs inside an iframe created by the Sehmat Loader. The Loader injects your experience URL via the embed script. You must call `Sehmat.init()` before any other SDK methods.

---

## API Reference

### `Sehmat.init(options?)`

**Required first.** Establishes the handshake with the Loader, receives config, and starts heartbeat + auto-tracking.

| Parameter | Type | Description |
|-----------|------|-------------|
| `options.exp_id` | `string` | Optional experience ID override. Usually inferred from Loader. |

**Returns:** `Promise<ISehmatConfig>`

```typescript
interface ISehmatConfig {
  exp_id: string;
  customer_id: string;
  api_endpoint: string;
  brand: { primary_color: string; logo_url: string; company_name: string };
  environment: 'production' | 'staging' | 'development';
}
```

**Example:**
```javascript
const config = await Sehmat.init({ exp_id: 'acme-quiz-v2' });
console.log(config.brand.company_name); // "Acme Inc"
```

---

### `Sehmat.track(category, action, payload?)`

Tracks a user interaction event. Events flow: Experience → Loader → Ingest API → ClickHouse.

| Parameter | Type | Description |
|-----------|------|-------------|
| `category` | `EventCategory \| string` | Funnel stage: `IMPRESSION`, `INTERACTION`, `CONVERSION`, `SYSTEM` |
| `action` | `string` | Free-form action name: `ad_click`, `level_complete`, `form_submitted`, etc. |
| `payload` | `Record<string, unknown>` | Optional extra data. Any JSON-serializable object. |

**Example:**
```javascript
Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'intro' });
Sehmat.track('INTERACTION', 'ad_click', { ad_id: 'banner-1', revenue: 0.5 });
Sehmat.track('CONVERSION', 'discount_redeemed', { code: 'SAVE20', value: 20 });
```

---

### `Sehmat.resize(height)`

Tells the Loader to resize the iframe to the given height (pixels). Use when your content height changes (e.g., after loading more content).

| Parameter | Type | Description |
|-----------|------|-------------|
| `height` | `number` | Desired iframe height in pixels. |

**Example:**
```javascript
Sehmat.resize(450);
```

---

### `Sehmat.setScreen(screen)`

Updates the current screen for dropoff tracking. Call when the user navigates to a new screen.

| Parameter | Type | Description |
|-----------|------|-------------|
| `screen` | `string` | Screen identifier: `intro`, `question-1`, `results`, etc. |

**Example:**
```javascript
Sehmat.setScreen('question-3');
```

---

### `Sehmat.setProgress(pct)`

Sets progress percentage (0–100) for dropoff tracking. Used to report completion progress.

| Parameter | Type | Description |
|-----------|------|-------------|
| `pct` | `number` | Progress 0–100. Clamped automatically. |

**Example:**
```javascript
Sehmat.setProgress(75); // 75% complete
```

---

### `Sehmat.destroy()`

Clean shutdown. Stops heartbeat, notifies Loader. Call when your experience is being torn down (e.g., SPA unmount).

**Example:**
```javascript
Sehmat.destroy();
```

---

## Event System

### Event Categories

| Category | Purpose |
|----------|---------|
| `IMPRESSION` | User saw something (screen load, widget appear) |
| `INTERACTION` | User did something (click, swipe, answer) |
| `CONVERSION` | User completed a goal (form submit, purchase) |
| `SYSTEM` | Internal events (session, time spent, errors) |

### Canonical Actions

The SDK provides standard action names. You can use these or invent your own:

| Action | Category | Description |
|--------|----------|-------------|
| `session_start` | SYSTEM | Auto-tracked when `init()` completes |
| `time_spent` | SYSTEM | Auto-tracked on visibility change / unload |
| `dropoff_stage` | SYSTEM | Auto-tracked on unload if no conversion |
| `screen_viewed` | IMPRESSION | Manual — use when user sees a screen |
| `interaction_start` | INTERACTION | Manual — user started interacting |
| `interaction_complete` | INTERACTION | Manual — user finished interaction |
| `cta_click` | INTERACTION | Manual — CTA button clicked |
| `share_event` | INTERACTION | Manual — user shared |
| `form_submitted` | CONVERSION | Manual — form submitted |
| `ad_click` | INTERACTION | Manual — ad clicked |

**Import enums:**
```javascript
import Sehmat, { EventCategory, CanonicalAction } from '@sehmat/exp-sdk';

Sehmat.track(EventCategory.IMPRESSION, CanonicalAction.SCREEN_VIEWED, { screen: 'intro' });
```

---

## Auto-Tracking

The SDK automatically tracks these events after `init()`:

| Event | When |
|-------|------|
| `session_start` | Immediately after config received. Payload: `referrer`, `page_url`, `screen_width`, `screen_height` |
| `time_spent` | On `visibilitychange` (tab hidden) and `beforeunload`. Payload: `total_ms`, `active_ms` (only counts visible time) |
| `dropoff_stage` | On `beforeunload` only if no conversion occurred. Payload: `last_screen`, `progress_pct` |

**Tip:** Call `Sehmat.setScreen()` and `Sehmat.setProgress()` as the user progresses so dropoff data is meaningful. Mark conversions with `Sehmat.track(EventCategory.CONVERSION, ...)` — the SDK uses this to skip `dropoff_stage` for converters.

---

## TypeScript

The package includes type definitions. Import types from `@sehmat/exp-sdk` or `@sehmat/bridge`:

```typescript
import Sehmat, { EventCategory, CanonicalAction } from '@sehmat/exp-sdk';
import type { ISehmatConfig } from '@sehmat/bridge';

const config: ISehmatConfig = await Sehmat.init();
```

---

## Examples

### Minimal Quiz

```javascript
import Sehmat from '@sehmat/exp-sdk';

await Sehmat.init({ exp_id: 'sample-quiz' });
Sehmat.resize(400);

Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'start' });

document.getElementById('start').onclick = () => {
  Sehmat.track('INTERACTION', 'clicked_start');
  Sehmat.setScreen('question-1');

  // ... show questions, collect answers ...

  Sehmat.track('CONVERSION', 'quiz_completed', { score: 85 });
  Sehmat.setProgress(100);
};
```

### Multi-Screen Flow

```javascript
import Sehmat, { EventCategory, CanonicalAction } from '@sehmat/exp-sdk';

await Sehmat.init();
Sehmat.resize(300);

function showScreen(name) {
  Sehmat.setScreen(name);
  Sehmat.track(EventCategory.IMPRESSION, CanonicalAction.SCREEN_VIEWED, { screen: name });
  // ... render screen ...
}

showScreen('intro');
// User clicks "Start" → showScreen('question-1');
// ... progress ...
Sehmat.setProgress(50);
// ... finish ...
Sehmat.track(EventCategory.CONVERSION, 'form_submitted', { email_captured: true });
```

---

## Integration Guide

For bundling, CDN usage, SPA integration, and multi-screen flows, see [docs/INTEGRATION.md](./docs/INTEGRATION.md).

---

## Build

```bash
pnpm build
# Output: packages/exp-sdk/dist/index.js
```

---

## License

See root `package.json` for project license.
