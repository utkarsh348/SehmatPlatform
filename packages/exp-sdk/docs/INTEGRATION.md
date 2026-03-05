# Integration Guide

How to integrate `@sehmat/exp-sdk` into your experience (game, quiz, simulation).

## Prerequisites

- Your experience runs inside a Sehmat embed iframe (created by the Loader)
- The Loader is embedded on the customer's page via `<script src="...loader.js" data-key="..." data-id="...">`

## Bundling

### With esbuild / Vite / Rollup

```javascript
import Sehmat from '@sehmat/exp-sdk';

// Your code
await Sehmat.init();
Sehmat.track('INTERACTION', 'started');
```

The SDK is ESM-only. Ensure your bundler treats it as external or bundles it:

- **Bundle:** Include the SDK in your bundle (small footprint, ~10KB gzipped)
- **External:** If you load the SDK from a CDN, mark it external in your build config

### CDN

For quick prototyping or non-bundled setups:

```html
<script type="module">
  import Sehmat from 'https://cdn.sehmat.io/sdk/exp-sdk/latest/index.js';
  await Sehmat.init({ exp_id: 'my-quiz' });
  Sehmat.track('IMPRESSION', 'loaded');
</script>
```

> Replace `latest` with a specific version (e.g. `0.1.0`) for production.

## Single-Page Applications (SPAs)

If your experience is an SPA (React, Vue, etc.):

1. **Call `init()` once** at app bootstrap (e.g. in `main.tsx` or root component)
2. **Call `destroy()` on unmount** when the user navigates away or the embed is removed

```typescript
// React example
useEffect(() => {
  Sehmat.init().then((config) => console.log('Config:', config));
  return () => Sehmat.destroy();
}, []);
```

## Multi-Screen Experiences

For quizzes, wizards, or flows with multiple screens:

1. Call `Sehmat.setScreen(name)` when the user navigates
2. Call `Sehmat.setProgress(pct)` when progress changes (e.g. after each question)
3. Track conversions with `Sehmat.track(EventCategory.CONVERSION, ...)` — this prevents `dropoff_stage` from firing for converters

```javascript
// Example: 5-question quiz
const screens = ['intro', 'q1', 'q2', 'q3', 'q4', 'q5', 'results'];
let current = 0;

function goToScreen(index) {
  current = index;
  Sehmat.setScreen(screens[index]);
  Sehmat.setProgress((index / (screens.length - 1)) * 100);
  Sehmat.track('IMPRESSION', 'screen_viewed', { screen: screens[index] });
}
```

## Resize Behavior

Call `Sehmat.resize(height)` when your content height changes:

- After loading dynamic content
- After expanding/collapsing sections
- On window resize (if your layout is responsive)

```javascript
// Resize after content loads
const container = document.getElementById('content');
await loadContent();
Sehmat.resize(container.scrollHeight);
```

## Custom Actions

You can use any string for `action` — not just `CanonicalAction` values:

```javascript
Sehmat.track('INTERACTION', 'level_complete', { level: 3, score: 1200 });
Sehmat.track('CONVERSION', 'discount_redeemed', { code: 'SAVE20', value: 20 });
```

The schema is extensible: new actions don't require schema migrations.

## Error Handling

If `init()` is called before the Loader is ready, it will hang until the config is received (or timeout). Ensure your experience is loaded by the Loader's iframe.

```javascript
try {
  const config = await Sehmat.init({ exp_id: 'my-quiz' });
  // ...
} catch (err) {
  console.error('Sehmat init failed:', err);
} 
```

## TypeScript

```typescript
import Sehmat, { EventCategory, CanonicalAction } from '@sehmat/exp-sdk';
import type { ISehmatConfig } from '@sehmat/bridge';

const config: ISehmatConfig = await Sehmat.init();
```
