# Sehmat × Webflow Integration Guide

## Quick Start (2 minutes)

### Option A: Embed Element (Inline)

Best for placing the experience in a specific location on a page.

1. Open your Webflow project in the **Designer**
2. In the Elements panel, find **Components → Embed** (or press `Ctrl+E`)
3. Drag the Embed element to where you want the experience
4. Double-click it to edit the code
5. Paste the following (replace values):

```html
<div id="sehmat-exp" style="min-height: 400px;"></div>
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="replace:#sehmat-exp"
  defer>
</script>
```

6. Click **Save** → **Publish**

### Option B: Global Script (Modal or Widget)

Best for experiences that appear on every page (popups, widgets).

1. Open **Page Settings** (gear icon on the page)
2. Scroll to **Custom Code → Before </body> tag**
3. Paste one of:

**Modal popup:**
```html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="modal" defer></script>
```

**Widget (bottom-right corner):**
```html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="bottom-right" defer></script>
```

4. Click **Save** → **Publish**

### Option C: Place After a Specific Section

1. In the Webflow Designer, give your target element an **ID** (e.g., "hero")
2. Add the script in Page Settings → Custom Code → Before </body>:

```html
<script src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY" data-id="YOUR_EXPERIENCE_ID"
  data-position="after:#hero" defer></script>
```

## Snippet Reference

| Snippet | Use Case | File |
|---------|----------|------|
| Inline | Place experience in a specific spot | `snippets/inline-embed.html` |
| Modal | Centered overlay popup | `snippets/modal-embed.html` |
| Widget | Fixed bottom-right corner | `snippets/widget-embed.html` |
| Custom Position | After/before/replace any element | `snippets/custom-position.html` |

## Position Options

| Value | Description |
|-------|-------------|
| `replace:#element-id` | Replace the element with the experience |
| `after:#element-id` | Inject after the element |
| `before:#element-id` | Inject before the element |
| `modal` | Centered overlay popup |
| `bottom-right` | Fixed widget in corner |

## Troubleshooting

| Issue | Solution |
|-------|----------|
| Experience doesn't appear | Check that you've published the site (not just saved) |
| Experience shows briefly then disappears | The experience took >3s to load — contact Sehmat support |
| Multiple experiences on one page | Use different `id` values in each `<div>` |
| Embed code warning in Designer | This is normal — Webflow shows this for all custom code |

## Where to Get Credentials

- **API Key:** From [dashboard.sehmat.io](https://dashboard.sehmat.io)
- **Experience ID:** The slug of your experience (e.g., `acme-quiz-v2`)
