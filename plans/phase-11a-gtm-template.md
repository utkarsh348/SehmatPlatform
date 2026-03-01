# Phase 11a: GTM (Google Tag Manager) Template

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security — API keys must exist)
> **Estimated effort:** 2–3 hours
> **Priority:** 🔴 P0 — highest impact/effort ratio of all plugins

## What is GTM?

**Google Tag Manager** is a tool used by ~30% of all websites that lets marketing teams manage scripts without developer involvement. Instead of editing HTML, they add "tags" through a web GUI.

### Why This Matters for Sehmat

Many target customers already use GTM. Without a template, they'd need to use a "Custom HTML" tag and manually paste your script. With a **Sehmat GTM Template**, they see "Sehmat Interactive Experience" as a named tag type, fill in 3 form fields, and publish — **zero code, zero developer involvement**.

### Current (Vanilla JS) vs GTM Template

```mermaid
flowchart LR
    subgraph "Current: Vanilla JS"
        A["Developer"] -->|"Pastes &lt;script&gt; tag\ninto HTML source"| B["Code Deploy"]
        B --> C["Live on Site"]
    end

    subgraph "GTM Template"
        D["Marketing Person"] -->|"Fills 3 fields\nin GTM dashboard"| E["Click Publish"]
        E --> F["Live on Site"]
    end
```

| Dimension | Vanilla JS | GTM Template |
|---|---|---|
| **Who does it** | Developer | Marketing team |
| **How** | Edit HTML source code | Fill form fields in GTM GUI |
| **Deploy method** | Code release / CI/CD | GTM Publish (instant, no deploy) |
| **Error risk** | Typo breaks embed | Form fields prevent syntax errors |
| **Time to live** | Hours–days (code review + deploy) | Minutes |
| **Output** | `<script>` tag in HTML | Same `<script>` tag, injected by GTM |

**The end result is identical** — both output the same `<script data-key="..." data-id="..." data-position="...">` tag. The GTM template is a no-code GUI wrapper.

## How GTM Templates Work (Internals)

A GTM template is a `.tpl` file containing:
1. **Template metadata** — name, description, icon
2. **Parameters** — form fields the user fills in (text inputs, dropdowns, checkboxes)
3. **Sandboxed JavaScript** — runs in GTM's sandbox to inject the script onto the page

GTM templates use a **sandboxed JS API** (not regular browser JS). Instead of `document.createElement('script')`, you use GTM's `injectScript()` API. This is a security requirement — GTM sandboxes all templates.

```
GTM Dashboard
  └── Workspace → Tags → New Tag
        └── Tag Type: "Sehmat Interactive Experience"   ← our template
              ├── API Key: [_____________]               ← form field
              ├── Experience ID: [_____________]         ← form field
              ├── Position: [Append to page ▼]           ← dropdown
              └── Trigger: [All Pages ▼]                 ← when to fire
```

## Files to Create

### Step 1: Create GTM Template File

**File: `plugins/gtm/sehmat-experience.tpl` [NEW]**

```
___INFO___

{
  "type": "TAG",
  "id": "sehmat_interactive_experience",
  "version": 1,
  "securityGroups": [],
  "displayName": "Sehmat Interactive Experience",
  "brand": {
    "id": "sehmat",
    "displayName": "Sehmat",
    "thumbnail": ""
  },
  "description": "Embed an interactive Sehmat experience (game, quiz, simulation) on your page. Requires a Sehmat API key.",
  "containerContexts": [
    "WEB"
  ]
}


___TEMPLATE_PARAMETERS___

[
  {
    "type": "TEXT",
    "name": "apiKey",
    "displayName": "API Key",
    "simpleValueType": true,
    "valueValidators": [
      {
        "type": "NON_EMPTY"
      }
    ],
    "help": "Your Sehmat API key. Get this from your Sehmat dashboard or account manager."
  },
  {
    "type": "TEXT",
    "name": "experienceId",
    "displayName": "Experience ID",
    "simpleValueType": true,
    "valueValidators": [
      {
        "type": "NON_EMPTY"
      }
    ],
    "help": "The unique slug for this experience, e.g. \"acme-quiz-v2\". Your account manager will provide this."
  },
  {
    "type": "SELECT",
    "name": "position",
    "displayName": "Display Position",
    "macrosInSelect": false,
    "selectItems": [
      {
        "value": "",
        "displayValue": "Append to page (default)"
      },
      {
        "value": "modal",
        "displayValue": "Modal popup (centered overlay)"
      },
      {
        "value": "bottom-right",
        "displayValue": "Widget (fixed bottom-right corner)"
      }
    ],
    "simpleValueType": true,
    "help": "Where the experience appears on the page. For custom placement, use the CSS Selector field below."
  },
  {
    "type": "TEXT",
    "name": "customPosition",
    "displayName": "Custom CSS Selector (optional)",
    "simpleValueType": true,
    "help": "Advanced: Place the experience relative to a specific element. Examples: \"after:#hero\", \"before:.pricing\", \"replace:#quiz-container\". Overrides the Display Position above if set."
  },
  {
    "type": "TEXT",
    "name": "cdnUrl",
    "displayName": "CDN URL (optional)",
    "simpleValueType": true,
    "defaultValue": "https://cdn.sehmat.io",
    "help": "Only change this if you are self-hosting the Sehmat CDN."
  }
]


___SANDBOXED_JS_FOR_WEB_TEMPLATE___

// GTM Sandboxed JS — uses GTM-specific APIs, not regular browser APIs
const injectScript = require('injectScript');
const log = require('logToConsole');
const encodeUriComponent = require('encodeUriComponent');
const createQueue = require('createQueue');
const setInWindow = require('setInWindow');

// Determine position: custom selector takes priority over dropdown
const position = data.customPosition || data.position || '';

// Store config for the loader to pick up (the loader reads data-* attributes,
// but when injected via GTM we need to pass config through a global)
setInWindow('__sehmat_gtm_config', {
  key: data.apiKey,
  id: data.experienceId,
  position: position
}, true);

// Build the loader URL
const cdnBase = data.cdnUrl || 'https://cdn.sehmat.io';
const loaderUrl = cdnBase + '/loader.js';

// Inject the Sehmat loader script
injectScript(
  loaderUrl,
  function() {
    log('[Sehmat GTM] Loader script loaded successfully');
    data.gtmOnSuccess();
  },
  function() {
    log('[Sehmat GTM] Failed to load loader script from: ' + loaderUrl);
    data.gtmOnFailure();
  },
  loaderUrl  // cache key — prevents duplicate injection
);


___WEB_PERMISSIONS___

[
  {
    "instance": {
      "key": {
        "publicId": "inject_script",
        "vpiId": "1"
      },
      "param": [
        {
          "key": "urls",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 1,
                "string": "https://cdn.sehmat.io/*"
              }
            ]
          }
        }
      ]
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "access_globals",
        "vpiId": "2"
      },
      "param": [
        {
          "key": "keys",
          "value": {
            "type": 2,
            "listItem": [
              {
                "type": 3,
                "mapKey": [
                  { "type": 1, "string": "key" },
                  { "type": 1, "string": "read" },
                  { "type": 1, "string": "write" },
                  { "type": 1, "string": "execute" }
                ],
                "mapValue": [
                  { "type": 1, "string": "__sehmat_gtm_config" },
                  { "type": 8, "boolean": true },
                  { "type": 8, "boolean": true },
                  { "type": 8, "boolean": false }
                ]
              }
            ]
          }
        }
      ]
    },
    "isRequired": true
  },
  {
    "instance": {
      "key": {
        "publicId": "logging",
        "vpiId": "3"
      },
      "param": [
        {
          "key": "environments",
          "value": {
            "type": 1,
            "string": "all"
          }
        }
      ]
    },
    "isRequired": true
  }
]
```

---

### Step 2: Modify Loader to Support GTM Config

The Loader currently reads config from `<script>` tag `data-*` attributes. When loaded via GTM, `document.currentScript` won't have data attributes. We need a fallback that reads from `window.__sehmat_gtm_config`.

**File: `packages/loader/src/index.ts` [MODIFY]**

Add GTM config fallback after the existing `document.currentScript` logic:

```typescript
import { SehmatLoader, LoaderConfig } from './SehmatLoader.js';

(function () {
  const script = document.currentScript as HTMLScriptElement | null;

  // Try data-* attributes first (vanilla JS embed)
  let config: LoaderConfig;
  let expId: string | null = null;
  let position: string | undefined;

  if (script && script.getAttribute('data-key')) {
    // Standard embed: config from script tag
    config = {
      api_endpoint: script.getAttribute('data-api') || 'https://api.sehmat.io',
      customer_id: script.getAttribute('data-customer') || '',
      customer_key: script.getAttribute('data-key') || '',
      cdn_base: script.getAttribute('data-cdn') || 'https://cdn.sehmat.io/bundles',
    };
    expId = script.getAttribute('data-id');
    position = script.getAttribute('data-position') || undefined;

  } else if ((window as any).__sehmat_gtm_config) {
    // GTM embed: config from global set by GTM template
    const gtm = (window as any).__sehmat_gtm_config;
    config = {
      api_endpoint: 'https://api.sehmat.io',
      customer_id: '',
      customer_key: gtm.key || '',
      cdn_base: 'https://cdn.sehmat.io/bundles',
    };
    expId = gtm.id || null;
    position = gtm.position || undefined;
    // Clean up global
    delete (window as any).__sehmat_gtm_config;

  } else {
    return; // No config found
  }

  const loader = new SehmatLoader(config);

  if (expId) {
    const init = () => loader.autoPlace(expId!, position);
    document.readyState === 'loading'
      ? document.addEventListener('DOMContentLoaded', init)
      : init();
  }

  const scanInit = () => loader.scan();
  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', scanInit)
    : scanInit();

  (window as any).__sehmat_loader = loader;
})();
```

---

### Step 3: Create GTM Setup Documentation

**File: `plugins/gtm/README.md` [NEW]**

```markdown
# Sehmat GTM Template — Setup Guide

## For Sehmat Team: Importing the Template

1. Open your GTM container
2. Go to **Templates** → **Tag Templates** → **New**
3. Click the **⋮** menu → **Import**
4. Select `sehmat-experience.tpl`
5. Save the template

## For Customers: Using the Template

### Step 1: Add the Tag
1. In GTM, go to **Tags** → **New**
2. Click **Tag Configuration** → **Sehmat Interactive Experience**
3. Fill in:
   - **API Key**: Your Sehmat API key (provided by us)
   - **Experience ID**: The experience slug (e.g., "acme-quiz-v2")
   - **Display Position**: Where it appears (page bottom, modal, or widget)

### Step 2: Set a Trigger
1. Click **Triggering** → **All Pages** (or a specific page trigger)
2. Save the tag

### Step 3: Publish
1. Click **Submit** → **Publish**
2. The experience is now live on your site
```

---

## Verification

1. **Import test**: Import `sehmat-experience.tpl` into a GTM container — should show "Sehmat Interactive Experience" as a tag type
2. **Field validation**: Create a tag — API Key and Experience ID should be required (red error if empty)
3. **Preview mode**: Use GTM Preview → verify the loader script is injected and the iframe appears
4. **Console logs**: Should see `[Sehmat GTM] Loader script loaded successfully`

### Testing Steps
```bash
# 1. Build the loader with GTM support
pnpm --filter @sehmat/loader build

# 2. Start a test page with GTM container
# - Add GTM snippet to a test HTML page
# - Import the Sehmat template
# - Create a tag with test-key + sample-quiz
# - Enable GTM Preview mode
# - Open the page → verify iframe appears after hero section
```

## Done Criteria

- [ ] `plugins/gtm/sehmat-experience.tpl` — valid GTM template file
- [ ] Template has 5 form fields: API Key, Experience ID, Position, Custom Selector, CDN URL
- [ ] `packages/loader/src/index.ts` — reads `__sehmat_gtm_config` as fallback
- [ ] `plugins/gtm/README.md` — setup guide for team + customers
- [ ] Template imports into GTM without errors
- [ ] Tag fires and loads the experience correctly in GTM Preview mode
- [ ] API Key and Experience ID fields are required (validation)
