# Phase 11: Platform Plugins

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security — need proper API keys before distributing plugins)
> **Estimated effort:** 5–7 hours total
> **Can parallel with:** Phases 8, 9, 10

## Goal

Create platform-specific plugins for **GTM**, **WordPress**, **Shopify**, and **Webflow** so customers can embed Sehmat experiences without writing code. Every plugin outputs the same `<script>` tag — they're UI wrappers, not new integrations.

```mermaid
flowchart TB
    A["WordPress"] & B["Shopify"] & C["Webflow"] & D["GTM"]
    --> S["Same <script> tag output"]
    --> L["@sehmat/loader"]
```

## Priority & Effort

| Plugin | Effort | Priority | Why |
|---|---|---|---|
| GTM Template | 2 hrs | 🔴 P0 | Massive reach, nearly zero code |
| WordPress Plugin | 8–10 hrs | 🟡 P1 | 43% of all websites |
| Shopify App | 10–12 hrs | 🟡 P1 | Direct commerce/revenue tie-in |
| Webflow Embed | 2 hrs | 🟢 P2 | Design-forward, Embed Code is enough |

## Directory Structure

```
plugins/
├── gtm/
│   └── sehmat-template.tpl
├── wordpress/
│   ├── sehmat.php
│   ├── admin/
│   │   └── settings-page.php
│   ├── includes/
│   │   └── shortcode.php
│   ├── blocks/
│   │   └── sehmat-block/
│   │       ├── block.json
│   │       ├── index.js
│   │       └── editor.css
│   └── readme.txt
├── shopify/
│   ├── shopify.app.toml
│   ├── extensions/
│   │   └── sehmat-block/
│   │       ├── blocks/
│   │       │   └── experience.liquid
│   │       └── locales/
│   │           └── en.default.json
│   └── app/
│       └── routes/
│           └── app.settings.tsx
└── webflow/
    └── embed-snippet.html
```

---

## Part A: GTM Custom Template (~2 hrs)

### Step 1: Create GTM Template

**File: `plugins/gtm/sehmat-template.tpl` [NEW]**

```html
___INFO___
{
  "type": "TAG",
  "id": "sehmat_experience",
  "version": 1,
  "securityGroups": [],
  "displayName": "Sehmat Interactive Experience",
  "brand": {
    "id": "sehmat",
    "displayName": "Sehmat"
  },
  "description": "Embed an interactive Sehmat experience (game, quiz, simulation) on your page.",
  "containerContexts": ["WEB"]
}

___TEMPLATE_PARAMETERS___
[
  {
    "type": "TEXT",
    "name": "apiKey",
    "displayName": "API Key",
    "simpleValueType": true,
    "help": "Your Sehmat API key (from dashboard.sehmat.io)",
    "valueValidators": [{ "type": "NON_EMPTY" }]
  },
  {
    "type": "TEXT",
    "name": "experienceId",
    "displayName": "Experience ID",
    "simpleValueType": true,
    "help": "The experience slug, e.g. \"acme-quiz-v2\"",
    "valueValidators": [{ "type": "NON_EMPTY" }]
  },
  {
    "type": "SELECT",
    "name": "position",
    "displayName": "Position",
    "macrosInSelect": false,
    "selectItems": [
      { "value": "", "displayValue": "Append to body" },
      { "value": "after:#hero", "displayValue": "After #hero" },
      { "value": "modal", "displayValue": "Modal popup" },
      { "value": "bottom-right", "displayValue": "Widget (bottom-right)" }
    ],
    "simpleValueType": true
  },
  {
    "type": "TEXT",
    "name": "customSelector",
    "displayName": "Custom CSS Selector (optional)",
    "simpleValueType": true,
    "help": "e.g. \"after:#pricing\" or \"replace:.quiz-placeholder\""
  }
]

___SANDBOXED_JS_FOR_WEB_TEMPLATE___
const injectScript = require('injectScript');
const setInWindow = require('setInWindow');
const log = require('logToConsole');

const url = 'https://cdn.sehmat.io/loader.js';
const position = data.customSelector || data.position || '';

injectScript(url, function() {
  log('[Sehmat] Loader injected via GTM');
}, function() {
  log('[Sehmat] Failed to load loader.js');
}, url);

// Set data attributes that the loader reads
setInWindow('__sehmat_gtm_config', {
  key: data.apiKey,
  id: data.experienceId,
  position: position,
});

data.gtmOnSuccess();
```

### Verification
- Import template into a GTM container
- Add tag with test credentials
- Preview → verify iframe appears on page

---

## Part B: WordPress Plugin (~8-10 hrs)

### Step 1: Plugin Entry Point

**File: `plugins/wordpress/sehmat.php` [NEW]**

```php
<?php
/**
 * Plugin Name: Sehmat Interactive Experiences
 * Plugin URI: https://sehmat.io
 * Description: Embed interactive games, quizzes, and simulations with one click.
 * Version: 1.0.0
 * Author: Sehmat
 * License: MIT
 * Text Domain: sehmat
 */

if (!defined('ABSPATH')) exit;

define('SEHMAT_VERSION', '1.0.0');
define('SEHMAT_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('SEHMAT_CDN_URL', 'https://cdn.sehmat.io');

// Load components
require_once SEHMAT_PLUGIN_DIR . 'admin/settings-page.php';
require_once SEHMAT_PLUGIN_DIR . 'includes/shortcode.php';

// Register activation hook
register_activation_hook(__FILE__, function() {
    add_option('sehmat_api_key', '');
    add_option('sehmat_cdn_url', SEHMAT_CDN_URL);
});

// Register deactivation hook
register_deactivation_hook(__FILE__, function() {
    // Keep options on deactivation (only clean on uninstall)
});

// Enqueue the loader script globally (only if API key is set)
add_action('wp_enqueue_scripts', function() {
    $api_key = get_option('sehmat_api_key');
    if (empty($api_key)) return;

    wp_enqueue_script(
        'sehmat-loader',
        SEHMAT_CDN_URL . '/loader.js',
        [],
        SEHMAT_VERSION,
        ['strategy' => 'defer', 'in_footer' => true]
    );
});
```

### Step 2: Admin Settings Page

**File: `plugins/wordpress/admin/settings-page.php` [NEW]**

```php
<?php
if (!defined('ABSPATH')) exit;

add_action('admin_menu', function() {
    add_options_page(
        'Sehmat Settings',
        'Sehmat',
        'manage_options',
        'sehmat-settings',
        'sehmat_settings_page'
    );
});

add_action('admin_init', function() {
    register_setting('sehmat_options', 'sehmat_api_key', [
        'sanitize_callback' => 'sanitize_text_field',
    ]);
    register_setting('sehmat_options', 'sehmat_cdn_url', [
        'sanitize_callback' => 'esc_url_raw',
    ]);
});

function sehmat_settings_page() {
    ?>
    <div class="wrap">
        <h1>Sehmat Settings</h1>
        <form method="post" action="options.php">
            <?php settings_fields('sehmat_options'); ?>
            <table class="form-table">
                <tr>
                    <th scope="row"><label for="sehmat_api_key">API Key</label></th>
                    <td>
                        <input type="text" id="sehmat_api_key" name="sehmat_api_key"
                               value="<?php echo esc_attr(get_option('sehmat_api_key')); ?>"
                               class="regular-text" placeholder="key_xxxx" />
                        <p class="description">Your Sehmat API key from the dashboard.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row"><label for="sehmat_cdn_url">CDN URL</label></th>
                    <td>
                        <input type="url" id="sehmat_cdn_url" name="sehmat_cdn_url"
                               value="<?php echo esc_attr(get_option('sehmat_cdn_url', SEHMAT_CDN_URL)); ?>"
                               class="regular-text" />
                        <p class="description">Leave default unless self-hosting.</p>
                    </td>
                </tr>
            </table>
            <?php submit_button(); ?>
        </form>

        <hr />
        <h2>Usage</h2>
        <p>Use the <code>[sehmat]</code> shortcode to embed experiences:</p>
        <pre>[sehmat id="acme-quiz-v2"]</pre>
        <pre>[sehmat id="acme-quiz-v2" position="after:#hero"]</pre>
        <pre>[sehmat id="acme-quiz-v2" position="modal"]</pre>
    </div>
    <?php
}
```

### Step 3: Shortcode

**File: `plugins/wordpress/includes/shortcode.php` [NEW]**

```php
<?php
if (!defined('ABSPATH')) exit;

// [sehmat id="experience-slug" position="after:#hero"]
add_shortcode('sehmat', function($atts) {
    $atts = shortcode_atts([
        'id'       => '',
        'position' => '',
        'height'   => '400',
    ], $atts, 'sehmat');

    $api_key = get_option('sehmat_api_key');
    if (empty($atts['id']) || empty($api_key)) return '';

    $cdn_url = get_option('sehmat_cdn_url', SEHMAT_CDN_URL);

    // Generate unique container ID
    $container_id = 'sehmat-' . wp_unique_id();

    $output = sprintf(
        '<div id="%s" style="min-height:%spx;"></div>' .
        '<script src="%s/loader.js" data-key="%s" data-id="%s" data-position="replace:#%s"></script>',
        esc_attr($container_id),
        esc_attr($atts['height']),
        esc_url($cdn_url),
        esc_attr($api_key),
        esc_attr($atts['id']),
        esc_attr($container_id)
    );

    return $output;
});
```

### Step 4: Plugin Readme

**File: `plugins/wordpress/readme.txt` [NEW]**

```
=== Sehmat Interactive Experiences ===
Contributors: sehmat
Tags: interactive, quiz, game, gamification, engagement
Requires at least: 5.0
Tested up to: 6.5
Stable tag: 1.0.0
License: MIT

Embed interactive games, quizzes, and simulations on your WordPress site.

== Description ==

Sehmat lets you embed interactive experiences on your website to boost engagement and conversions. This plugin provides a simple shortcode and settings page.

== Installation ==

1. Upload the `sehmat` folder to `/wp-content/plugins/`
2. Activate the plugin
3. Go to Settings → Sehmat and enter your API key
4. Use `[sehmat id="your-experience-id"]` in any post or page

== Frequently Asked Questions ==

= Where do I get an API key? =
Contact the Sehmat team or visit dashboard.sehmat.io.

= Can I customize the position? =
Yes: `[sehmat id="quiz" position="after:#hero"]`, `[sehmat id="quiz" position="modal"]`
```

---

## Part C: Shopify Theme App Extension (~10-12 hrs)

### Step 1: App Config

**File: `plugins/shopify/shopify.app.toml` [NEW]**

```toml
name = "Sehmat"
client_id = "YOUR_CLIENT_ID"

[access_scopes]
scopes = "read_themes,write_themes"

[auth]
redirect_urls = ["https://app.sehmat.io/auth/callback"]

[webhooks]
api_version = "2024-01"

[app_proxy]
url = "https://app.sehmat.io/proxy"
subpath = "sehmat"
prefix = "apps"
```

### Step 2: Theme App Extension Block

**File: `plugins/shopify/extensions/sehmat-block/blocks/experience.liquid` [NEW]**

```liquid
{% comment %}
  Sehmat Experience Block — appears in Theme Editor as draggable block
{% endcomment %}

<div id="sehmat-{{ block.id }}" style="min-height: {{ block.settings.height }}px;">
  <script
    src="https://cdn.sehmat.io/loader.js"
    data-key="{{ block.settings.api_key }}"
    data-id="{{ block.settings.experience_id }}"
    data-position="replace:#sehmat-{{ block.id }}">
  </script>
</div>

{% schema %}
{
  "name": "Sehmat Experience",
  "target": "section",
  "stylesheet": "sehmat.css",
  "settings": [
    {
      "type": "text",
      "id": "api_key",
      "label": "API Key",
      "info": "Your Sehmat API key"
    },
    {
      "type": "text",
      "id": "experience_id",
      "label": "Experience ID",
      "info": "e.g., acme-quiz-v2"
    },
    {
      "type": "range",
      "id": "height",
      "label": "Minimum Height",
      "min": 200,
      "max": 800,
      "step": 50,
      "default": 400,
      "unit": "px"
    },
    {
      "type": "select",
      "id": "display_mode",
      "label": "Display Mode",
      "options": [
        { "value": "inline", "label": "Inline" },
        { "value": "modal", "label": "Modal Popup" },
        { "value": "bottom-right", "label": "Widget" }
      ],
      "default": "inline"
    }
  ]
}
{% endschema %}
```

### Step 3: Locales

**File: `plugins/shopify/extensions/sehmat-block/locales/en.default.json` [NEW]**

```json
{
  "name": "Sehmat Interactive Experience",
  "settings": {
    "api_key": { "label": "API Key" },
    "experience_id": { "label": "Experience ID" },
    "height": { "label": "Minimum Height" },
    "display_mode": { "label": "Display Mode" }
  }
}
```

---

## Part D: Webflow Embed Snippet (~2 hrs)

### Step 1: Create Embed Code Template

**File: `plugins/webflow/embed-snippet.html` [NEW]**

```html
<!--
  Sehmat Experience — Webflow Embed Code
  
  Instructions:
  1. In Webflow Designer, add an "Embed" element where you want the experience
  2. Paste this code
  3. Replace YOUR_API_KEY and YOUR_EXPERIENCE_ID
  4. Publish
-->
<div id="sehmat-experience" style="min-height: 400px;"></div>
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="replace:#sehmat-experience">
</script>
```

### Step 2: For Modal/Widget Mode

```html
<!-- Modal: Shows as overlay -->
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="modal">
</script>

<!-- Widget: Fixed bottom-right corner -->
<script
  src="https://cdn.sehmat.io/loader.js"
  data-key="YOUR_API_KEY"
  data-id="YOUR_EXPERIENCE_ID"
  data-position="bottom-right">
</script>
```

---

## Verification

### GTM
1. Import template into GTM container
2. Create tag with test API key + experience ID
3. GTM Preview mode → verify loader injects and iframe appears

### WordPress
1. Install plugin on local WordPress (e.g., using Local by Flywheel)
2. Set API key in Settings → Sehmat
3. Add `[sehmat id="sample-quiz"]` to a page
4. View page → verify iframe appears

### Shopify
1. Create development store on Shopify Partners
2. Install app with `shopify app dev`
3. Add "Sehmat Experience" block in Theme Editor
4. Preview → verify iframe appears

### Webflow
1. Create test site on Webflow
2. Add Embed element with snippet code
3. Preview → verify iframe appears

## Done Criteria

- [ ] `plugins/gtm/sehmat-template.tpl` — importable GTM template
- [ ] `plugins/wordpress/sehmat.php` + admin page + shortcode — installable WP plugin
- [ ] `plugins/wordpress/readme.txt` — WP Plugin Directory listing
- [ ] `plugins/shopify/extensions/sehmat-block/` — Theme App Extension with schema
- [ ] `plugins/webflow/embed-snippet.html` — copy-paste embed code
- [ ] All plugins output the standard `<script>` tag with data attributes
- [ ] At least one plugin verified end-to-end (GTM recommended — fastest)
