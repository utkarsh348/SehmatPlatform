# Webflow Configuration Guide

> Detailed Webflow-specific instructions for Sehmat integration.

## Webflow Code Injection Methods

Webflow supports custom code in two main ways:

### 1. Embed Element (Per-Page)

- **Location:** Drag from Components panel into the canvas
- **Scope:** Only the page(s) where you add it
- **Best for:** Inline experiences in specific page sections
- **Limitation:** Cannot use in global header/footer (use Custom Code instead)

### 2. Custom Code (Page or Site-Wide)

- **Location:** Page Settings (gear icon) → Custom Code
- **Options:**
  - **Head code** — runs before `</head>` (use for preload hints only; avoid scripts here)
  - **Before `</body>` tag** — recommended for Sehmat (loads after page content)
- **Scope:** Per-page or site-wide (depending on where you add it)
- **Best for:** Modal, widget, or global experiences

## Site-Wide vs Page-Specific

| Approach | How | When to Use |
|----------|-----|-------------|
| Site-wide | Project Settings → Custom Code | Modal/widget on every page |
| Page-specific | Page Settings → Custom Code | Experience only on landing page, pricing page, etc. |

## Designer vs Published

- **Designer:** Embed elements show a placeholder; the actual experience does not render in the Designer
- **Published:** The experience loads and displays on the live site
- **Preview:** Same as published — use Preview to test before going live

## Webflow-Specific Tips

1. **Element IDs:** Give your target section an ID in the Navigator (e.g., `hero-section`) for `after:#hero-section` placement
2. **Collections:** Embed elements work inside Collection List items — each item gets its own experience instance
3. **CMS:** You can use Collection field values for dynamic experience IDs (requires custom code)
4. **Interactions:** Sehmat experiences are iframes; Webflow interactions cannot target elements inside them

## CDN URL

Default: `https://cdn.sehmat.io/loader.js`

If self-hosting, replace the `src` URL in the script tag with your hosted loader URL.
