# Sehmat Shopify App

Theme App Extension that adds a draggable "Sehmat Experience" block to the Shopify Theme Editor. Merchants can embed interactive games, quizzes, and simulations without writing code.

## Local Development

### Prerequisites

- Node.js 18+
- [Shopify CLI](https://shopify.dev/docs/api/shopify-cli): `npm install -g @shopify/cli`
- [Shopify Partners account](https://partners.shopify.com/) (free)
- A development store for testing

### Setup

1. Register an app at [partners.shopify.com](https://partners.shopify.com/)
2. Copy the client ID from your app settings to `shopify.app.toml` (replace `YOUR_CLIENT_ID`)
3. Run: `shopify app dev`
4. Follow the CLI prompts to install the app on your dev store
5. Open Theme Editor → Add "Sehmat Experience" block to any section

### Testing

1. In Theme Editor, add the Sehmat Experience block to any section
2. Enter a test API key and Experience ID in the block settings
3. Preview the storefront — verify the iframe appears
4. Check that the loader script has correct `data-key` and `data-id` attributes

### Publishing

1. Run: `shopify app deploy`
2. Submit for Shopify App Store review (typically 1–2 weeks)

## Verification

```bash
# 1. Init Shopify app (first time)
cd plugins/shopify
shopify app dev

# 2. Install on dev store
# Follow CLI prompts to install on your development store

# 3. Open Theme Editor
# Customize → Add block → "Sehmat Experience"
# Enter API key + Experience ID
# Preview storefront — verify iframe appears

# 4. Check rendered HTML
# View page source — should contain:
# <script src="https://cdn.sehmat.io/loader.js" data-key="..." data-id="..." ...>
```

## Block Settings

| Setting | Description |
|---------|-------------|
| API Key | Your Sehmat API key from dashboard.sehmat.io |
| Experience ID | The experience slug (e.g. `acme-quiz-v2`) |
| Minimum Height | Container height in pixels (100–1000px) |

## Output

The block renders the standard Sehmat loader script:

```html
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="replace:#sehmat-{block-id}"
  defer
></script>
```

This matches the same output as the GTM, WordPress, and Webflow plugins — all plugins are UI wrappers around the same underlying loader.
