# Phase 11c: Shopify Theme App Extension

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security — API keys must exist)
> **Estimated effort:** 10–12 hours
> **Priority:** 🟡 P1 — direct commerce tie-in, revenue attribution potential

## What This Plugin Does

Creates a **Shopify App** with a **Theme App Extension** that appears as a draggable block in the Shopify Theme Editor. Merchants can:
1. Install the Sehmat app from the Shopify App Store
2. Open their Theme Editor → Add "Sehmat Experience" block
3. Configure API key, experience ID, and display mode in the editor sidebar
4. No code needed — the block renders the `<script>` tag in the storefront

### How Shopify Apps Work

```mermaid
flowchart TB
    subgraph "Shopify App Store"
        A["Merchant installs 'Sehmat' app"]
    end

    subgraph "Shopify Admin"
        B["App Settings page"] -->|"stores API key"| C["App Metafields"]
        D["Theme Editor"] -->|"drag block"| E["'Sehmat Experience' block"]
        E -->|"fills settings"| F["Experience ID, Height, Mode"]
    end

    subgraph "Storefront"
        G["Liquid template renders"] --> H["&lt;script src='loader.js'&gt;"]
        H --> I["SehmatLoader (iframe)"]
    end
```

### Shopify Concepts

| Term | What It Is |
|---|---|
| **Shopify App** | A full application registered at partners.shopify.com |
| **Theme App Extension** | A feature of the app that adds blocks to the Theme Editor |
| **App Block** | A Liquid template rendered in the storefront, configurable in the editor |
| **App Metafields** | Key-value storage on the app (used to persist the API key) |
| **Liquid** | Shopify's templating language (like PHP/Jinja but Shopify-specific) |

## Prerequisites

1. [Shopify Partners account](https://partners.shopify.com/) (free)
2. [Shopify CLI](https://shopify.dev/docs/api/shopify-cli) installed: `npm install -g @shopify/cli`
3. A development store for testing

## Directory Structure

```
plugins/shopify/
├── shopify.app.toml              # App configuration
├── extensions/
│   └── sehmat-block/
│       ├── blocks/
│       │   └── experience.liquid # The block that renders in storefront
│       ├── locales/
│       │   └── en.default.json   # Labels and translations
│       └── shopify.extension.toml # Extension config
├── app/
│   └── routes/
│       └── app.settings.tsx      # Admin settings page (API key config)
└── README.md
```

## Files to Create

---

### Step 1: App Configuration

**File: `plugins/shopify/shopify.app.toml` [NEW]**

```toml
name = "Sehmat Interactive Experiences"
client_id = "YOUR_CLIENT_ID"

[access_scopes]
scopes = "read_themes"

[auth]
redirect_urls = [
  "https://app.sehmat.io/auth/callback",
  "http://localhost:3000/auth/callback"
]

[webhooks]
api_version = "2024-10"
```

> **Note:** Replace `YOUR_CLIENT_ID` with the actual client ID from your Shopify Partner app. For local dev, use Shopify CLI which handles auth automatically.

---

### Step 2: Extension Configuration

**File: `plugins/shopify/extensions/sehmat-block/shopify.extension.toml` [NEW]**

```toml
name = "Sehmat Experience Block"
type = "theme"
handle = "sehmat-experience-block"

[[targeting]]
target = "section.header.block"

[[targeting]]
target = "section.footer.block"

[[targeting]]
target = "section.body.block"
```

---

### Step 3: Experience Block (Liquid Template)

This is the core — the Liquid template that renders in the merchant's storefront.

**File: `plugins/shopify/extensions/sehmat-block/blocks/experience.liquid` [NEW]**

```liquid
{% comment %}
  Sehmat Experience Block
  Renders the Sehmat loader script tag with merchant-configured settings.
  This block appears in the Shopify Theme Editor as a draggable element.
{% endcomment %}

{% if block.settings.experience_id != blank and block.settings.api_key != blank %}
  <div
    id="sehmat-{{ block.id }}"
    style="min-height: {{ block.settings.min_height }}px;"
    {{ block.shopify_attributes }}
  >
    {% comment %} Loader script with all configuration as data attributes {% endcomment %}
    <script
      src="https://cdn.sehmat.io/loader.js"
      data-key="{{ block.settings.api_key }}"
      data-id="{{ block.settings.experience_id }}"
      data-position="replace:#sehmat-{{ block.id }}"
      defer
    ></script>
  </div>
{% elsif request.design_mode %}
  {% comment %} Show placeholder in Theme Editor when not configured {% endcomment %}
  <div
    style="
      min-height: 200px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 2px dashed #ccc;
      border-radius: 8px;
      background: #f9f9f9;
      color: #666;
      font-family: -apple-system, sans-serif;
      padding: 24px;
      text-align: center;
    "
    {{ block.shopify_attributes }}
  >
    <div>
      <p style="font-size: 16px; font-weight: 600; margin: 0 0 8px;">Sehmat Experience</p>
      <p style="font-size: 13px; margin: 0;">
        {% if block.settings.api_key == blank %}
          Enter your API key in the block settings →
        {% else %}
          Enter an Experience ID in the block settings →
        {% endif %}
      </p>
    </div>
  </div>
{% endif %}

{% schema %}
{
  "name": "Sehmat Experience",
  "target": "section",
  "enabled_on": {
    "templates": ["*"],
    "groups": ["*"]
  },
  "settings": [
    {
      "type": "header",
      "content": "Sehmat Configuration"
    },
    {
      "type": "text",
      "id": "api_key",
      "label": "API Key",
      "info": "Your Sehmat API key (from dashboard.sehmat.io)"
    },
    {
      "type": "text",
      "id": "experience_id",
      "label": "Experience ID",
      "info": "The experience slug, e.g. 'acme-quiz-v2'"
    },
    {
      "type": "header",
      "content": "Display Settings"
    },
    {
      "type": "range",
      "id": "min_height",
      "label": "Minimum Height",
      "min": 100,
      "max": 1000,
      "step": 50,
      "default": 400,
      "unit": "px",
      "info": "The experience will auto-resize once loaded"
    }
  ]
}
{% endschema %}
```

---

### Step 4: Locales

**File: `plugins/shopify/extensions/sehmat-block/locales/en.default.json` [NEW]**

```json
{
  "name": "Sehmat Experience",
  "settings": {
    "api_key": {
      "label": "API Key",
      "info": "Your Sehmat API key (from dashboard.sehmat.io)"
    },
    "experience_id": {
      "label": "Experience ID",
      "info": "The experience slug, e.g. 'acme-quiz-v2'"
    },
    "min_height": {
      "label": "Minimum Height",
      "info": "The experience will auto-resize once loaded"
    }
  }
}
```

---

### Step 5: README

**File: `plugins/shopify/README.md` [NEW]**

```markdown
# Sehmat Shopify App

## Local Development

### Prerequisites
- Node.js 18+
- Shopify CLI: `npm install -g @shopify/cli`
- Shopify Partners account + development store

### Setup
1. Register app at partners.shopify.com
2. Copy client ID to `shopify.app.toml`
3. Run: `shopify app dev`
4. Install on your dev store
5. Open Theme Editor → Add "Sehmat Experience" block

### Testing
1. In Theme Editor, add the Sehmat Experience block to any section
2. Enter a test API key and Experience ID in the block settings
3. Preview the storefront — verify the iframe appears
4. Check that the loader script has correct data-key and data-id

### Publishing
1. Run: `shopify app deploy`
2. Submit for Shopify App Store review (1–2 weeks)
```

---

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

## Done Criteria

- [ ] `shopify.app.toml` — app config with correct scopes
- [ ] `shopify.extension.toml` — extension targeting all sections
- [ ] `experience.liquid` — block with API key, experience ID, height settings
- [ ] Block shows placeholder in Theme Editor when unconfigured
- [ ] Block renders Sehmat loader script in storefront
- [ ] `en.default.json` — English labels
- [ ] `README.md` — dev setup and publish instructions
- [ ] Block appears in Theme Editor and can be dragged into sections
- [ ] Experience loads correctly on development store
