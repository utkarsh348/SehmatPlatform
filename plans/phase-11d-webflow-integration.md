# Phase 11d: Webflow Integration

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security — API keys must exist)
> **Estimated effort:** 2–3 hours
> **Priority:** 🟢 P2 — design-forward customers, Embed Code is simple

## What This Does

Provides **copy-paste embed snippets** and documentation for Webflow users. Webflow supports custom code injection in two ways:
1. **Embed Element** — drag into the Designer, paste code (per-page)
2. **Page Settings → Custom Code** — inject in head/body (global)

Unlike WordPress/Shopify, Webflow doesn't have a traditional "plugin" system. The integration is documentation + embed snippets + (optionally) a Webflow Designer App.

### Webflow vs Other Platforms

| Feature | WordPress | Shopify | Webflow |
|---|---|---|---|
| Plugin/App system | ✅ WP Plugin Dir | ✅ App Store | ⚠️ Limited (Webflow Apps beta) |
| Theme editor blocks | ✅ Gutenberg | ✅ Theme App Ext | ❌ No block system |
| Custom code embed | ✅ Shortcodes | ✅ Liquid Sections | ✅ **Embed Element** |
| Best approach | Plugin | App | **Embed Code + docs** |

## Directory Structure

```
plugins/webflow/
├── snippets/
│   ├── inline-embed.html        # Inline placement snippet
│   ├── modal-embed.html         # Modal popup snippet
│   ├── widget-embed.html        # Fixed widget snippet
│   └── custom-position.html     # CSS selector-based placement
├── README.md                    # Setup guide for customers
└── webflow-config-guide.md      # Detailed Webflow-specific instructions
```

## Files to Create

---

### Step 1: Inline Embed Snippet

**File: `plugins/webflow/snippets/inline-embed.html` [NEW]**

```html
<!--
  Sehmat Experience — Inline Embed for Webflow
  
  Setup:
  1. In Webflow Designer, drag an "Embed" element where you want the experience
  2. Double-click the Embed element to edit code
  3. Paste this snippet
  4. Replace YOUR_API_KEY with your Sehmat API key
  5. Replace YOUR_EXPERIENCE_ID with the experience slug (e.g., "acme-quiz-v2")
  6. Publish your Webflow site
-->

<!-- Sehmat Experience Container -->
<div id="sehmat-experience" style="min-height: 400px;"></div>

<!-- Sehmat Loader (loads the experience into the container above) -->
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="replace:#sehmat-experience"
  defer>
</script>
```

---

### Step 2: Modal Embed Snippet

**File: `plugins/webflow/snippets/modal-embed.html` [NEW]**

```html
<!--
  Sehmat Experience — Modal Popup for Webflow
  
  This creates a centered overlay popup containing the experience.
  The user can click outside to close it.
  
  Setup:
  1. Go to Page Settings → Custom Code → Before </body> tag
  2. Paste this snippet
  3. Replace YOUR_API_KEY and YOUR_EXPERIENCE_ID
  4. Publish
  
  The modal appears automatically when the page loads.
  For trigger-based modals (e.g., on button click), contact the Sehmat team.
-->

<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="modal"
  defer>
</script>
```

---

### Step 3: Widget Embed Snippet

**File: `plugins/webflow/snippets/widget-embed.html` [NEW]**

```html
<!--
  Sehmat Experience — Fixed Widget for Webflow
  
  This creates a fixed widget in the bottom-right corner (like a chat bubble).
  
  Setup:
  1. Go to Page Settings → Custom Code → Before </body> tag
  2. Paste this snippet
  3. Replace YOUR_API_KEY and YOUR_EXPERIENCE_ID
  4. Publish
-->

<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="bottom-right"
  defer>
</script>
```

---

### Step 4: Custom Position Snippet

**File: `plugins/webflow/snippets/custom-position.html` [NEW]**

```html
<!--
  Sehmat Experience — Custom Position for Webflow
  
  Place the experience relative to any element on your Webflow page
  using a CSS selector.
  
  Options:
    data-position="after:#hero"       — inject AFTER the element with id="hero"
    data-position="before:.pricing"   — inject BEFORE elements with class="pricing"
    data-position="replace:#quiz-area" — REPLACE the element with id="quiz-area"
  
  Setup:
  1. Give the target element an ID in Webflow Designer (e.g., "hero-section")
  2. Go to Page Settings → Custom Code → Before </body> tag
  3. Paste this snippet with the correct selector
  4. Publish
-->

<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="after:#hero-section"
  defer>
</script>
```

---

### Step 5: Customer Setup Guide

**File: `plugins/webflow/README.md` [NEW]**

```markdown
# Sehmat × Webflow Integration Guide

## Quick Start (2 minutes)

### Option A: Embed Element (Inline)

Best for placing the experience in a specific location on a page.

1. Open your Webflow project in the **Designer**
2. In the Elements panel, find **Components → Embed** (or press `Ctrl+E`)
3. Drag the Embed element to where you want the experience
4. Double-click it to edit the code
5. Paste the following (replace values):

\`\`\`html
<div id="sehmat-exp" style="min-height: 400px;"></div>
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="replace:#sehmat-exp"
  defer>
</script>
\`\`\`

6. Click **Save** → **Publish**

### Option B: Global Script (Modal or Widget)

Best for experiences that appear on every page (popups, widgets).

1. Open **Page Settings** (gear icon on the page)
2. Scroll to **Custom Code → Before </body> tag**
3. Paste one of:

**Modal popup:**
\`\`\`html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="modal" defer></script>
\`\`\`

**Widget (bottom-right corner):**
\`\`\`html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="bottom-right" defer></script>
\`\`\`

4. Click **Save** → **Publish**

### Option C: Place After a Specific Section

1. In the Webflow Designer, give your target element an **ID** (e.g., "hero")
2. Add the script in Page Settings → Custom Code → Before </body>:

\`\`\`html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="after:#hero" defer></script>
\`\`\`

## Troubleshooting

| Issue | Solution |
|---|---|
| Experience doesn't appear | Check that you've published the site (not just saved) |
| Experience shows briefly then disappears | The experience took >3s to load — contact Sehmat support |
| Multiple experiences on one page | Use different `id` values in each `<div>` |
| Embed code warning in Designer | This is normal — Webflow shows this for all custom code |
```

---

## Future: Webflow Designer App (Optional)

When Webflow's Apps platform matures, build a Designer Extension:
- Appears in the Webflow Apps panel
- Drag "Sehmat Experience" like a native element
- Configure in the element settings panel

This is ~1 week of work and requires Webflow Apps access (currently requires approval). For now, the Embed Code approach works perfectly and customers are familiar with it.

---

## Verification

1. Create a test site on [Webflow](https://webflow.com)
2. Add an Embed element with the inline snippet
3. Preview in Designer — should show the embed code block
4. Publish → view published site → verify iframe appears
5. Test modal and widget modes via Page Settings custom code

## Done Criteria

- [ ] `plugins/webflow/snippets/inline-embed.html` — copy-paste snippet
- [ ] `plugins/webflow/snippets/modal-embed.html` — modal snippet
- [ ] `plugins/webflow/snippets/widget-embed.html` — widget snippet
- [ ] `plugins/webflow/snippets/custom-position.html` — CSS selector snippet
- [ ] `plugins/webflow/README.md` — complete customer guide with screenshots
- [ ] All snippets render correctly on a published Webflow site
- [ ] Guide covers all 3 embed methods (Embed element, Page custom code, after-element)
