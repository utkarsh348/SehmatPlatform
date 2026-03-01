# Phase 11b: WordPress Plugin

> **Context:** Read `plans/MASTER_PLAN.md` for full system context.
> **Depends on:** Phase 6 (security — API keys must exist)
> **Estimated effort:** 8–10 hours
> **Priority:** 🟡 P1 — WordPress powers 43% of all websites

## What This Plugin Does

Gives WordPress site owners a **native plugin** they install from the WP Plugin Directory (or upload as `.zip`). After activation, they:
1. Enter their Sehmat API key in **Settings → Sehmat**
2. Use `[sehmat id="acme-quiz-v2"]` shortcode in any post/page
3. Or drag a **"Sehmat Experience"** Gutenberg block into the editor

The plugin outputs the same `<script>` tag — it's a GUI wrapper around the vanilla JS embed.

### WordPress Plugin Architecture

```mermaid
flowchart TB
    A["WP Admin: Settings → Sehmat"] -->|"stores API key in wp_options"| DB["WP Database"]
    B["Page Editor: [sehmat id='quiz']"] -->|"shortcode renders HTML"| C["Front-end"]
    C --> D["&lt;script src='loader.js' data-key='...' data-id='...'&gt;"]
    D --> E["SehmatLoader (iframe)"]
```

## Directory Structure

```
plugins/wordpress/
├── sehmat.php                  # Plugin entry point (activation, hooks)
├── admin/
│   └── settings-page.php       # Settings → Sehmat admin page
├── includes/
│   ├── shortcode.php           # [sehmat] shortcode handler
│   └── gutenberg-block.php     # Gutenberg block registration
├── blocks/
│   └── sehmat-experience/
│       ├── block.json          # Block metadata
│       ├── index.js            # Block editor component
│       └── editor.css          # Editor-only styles
├── assets/
│   └── icon-128.png            # Plugin icon for WP directory
├── readme.txt                  # WP Plugin Directory listing
└── uninstall.php               # Cleanup on uninstall
```

## Files to Create

---

### Step 1: Plugin Entry Point

**File: `plugins/wordpress/sehmat.php` [NEW]**

```php
<?php
/**
 * Plugin Name: Sehmat Interactive Experiences
 * Plugin URI: https://sehmat.io
 * Description: Embed interactive games, quizzes, and simulations on your WordPress site with a simple shortcode or Gutenberg block.
 * Version: 1.0.0
 * Author: Sehmat
 * Author URI: https://sehmat.io
 * License: MIT
 * Text Domain: sehmat
 * Requires at least: 5.8
 * Requires PHP: 7.4
 */

// Prevent direct file access
if (!defined('ABSPATH')) {
    exit('Direct access not allowed.');
}

define('SEHMAT_VERSION', '1.0.0');
define('SEHMAT_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('SEHMAT_PLUGIN_URL', plugin_dir_url(__FILE__));
define('SEHMAT_CDN_DEFAULT', 'https://cdn.sehmat.io');

// Load components
require_once SEHMAT_PLUGIN_DIR . 'admin/settings-page.php';
require_once SEHMAT_PLUGIN_DIR . 'includes/shortcode.php';

// Activation: set default options
register_activation_hook(__FILE__, function () {
    add_option('sehmat_api_key', '');
    add_option('sehmat_cdn_url', SEHMAT_CDN_DEFAULT);
    add_option('sehmat_default_height', '400');
});

// Enqueue loader script on frontend (only on pages that have the shortcode/block)
add_action('wp_enqueue_scripts', function () {
    // Only enqueue if the current post uses Sehmat
    // The shortcode/block handler will call wp_enqueue_script() when needed
});

// Add settings link on Plugins page
add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
    $settings_link = '<a href="options-general.php?page=sehmat-settings">Settings</a>';
    array_unshift($links, $settings_link);
    return $links;
});
```

---

### Step 2: Admin Settings Page

**File: `plugins/wordpress/admin/settings-page.php` [NEW]**

```php
<?php
if (!defined('ABSPATH')) exit;

// Register settings page under Settings menu
add_action('admin_menu', function () {
    add_options_page(
        'Sehmat Settings',           // Page title
        'Sehmat',                     // Menu title
        'manage_options',             // Capability required
        'sehmat-settings',            // Menu slug
        'sehmat_render_settings_page' // Render callback
    );
});

// Register settings
add_action('admin_init', function () {
    register_setting('sehmat_options_group', 'sehmat_api_key', [
        'type' => 'string',
        'sanitize_callback' => 'sanitize_text_field',
        'default' => '',
    ]);
    register_setting('sehmat_options_group', 'sehmat_cdn_url', [
        'type' => 'string',
        'sanitize_callback' => 'esc_url_raw',
        'default' => SEHMAT_CDN_DEFAULT,
    ]);
    register_setting('sehmat_options_group', 'sehmat_default_height', [
        'type' => 'string',
        'sanitize_callback' => 'absint',
        'default' => '400',
    ]);
});

function sehmat_render_settings_page() {
    if (!current_user_can('manage_options')) return;
    ?>
    <div class="wrap">
        <h1><?php echo esc_html(get_admin_page_title()); ?></h1>

        <?php if (empty(get_option('sehmat_api_key'))): ?>
            <div class="notice notice-warning">
                <p><strong>Sehmat is not configured.</strong> Enter your API key below to start embedding experiences.</p>
            </div>
        <?php endif; ?>

        <form method="post" action="options.php">
            <?php
            settings_fields('sehmat_options_group');
            ?>
            <table class="form-table" role="presentation">
                <tr>
                    <th scope="row">
                        <label for="sehmat_api_key">API Key</label>
                    </th>
                    <td>
                        <input type="text" id="sehmat_api_key" name="sehmat_api_key"
                               value="<?php echo esc_attr(get_option('sehmat_api_key')); ?>"
                               class="regular-text" placeholder="key_xxxx_xxxx" />
                        <p class="description">
                            Your Sehmat API key. Get this from your Sehmat account manager or
                            <a href="https://dashboard.sehmat.io" target="_blank">dashboard.sehmat.io</a>.
                        </p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">
                        <label for="sehmat_cdn_url">CDN URL</label>
                    </th>
                    <td>
                        <input type="url" id="sehmat_cdn_url" name="sehmat_cdn_url"
                               value="<?php echo esc_attr(get_option('sehmat_cdn_url', SEHMAT_CDN_DEFAULT)); ?>"
                               class="regular-text" />
                        <p class="description">Leave as default unless you are self-hosting the Sehmat CDN.</p>
                    </td>
                </tr>
                <tr>
                    <th scope="row">
                        <label for="sehmat_default_height">Default Height (px)</label>
                    </th>
                    <td>
                        <input type="number" id="sehmat_default_height" name="sehmat_default_height"
                               value="<?php echo esc_attr(get_option('sehmat_default_height', '400')); ?>"
                               min="100" max="2000" step="50" />
                        <p class="description">Default minimum height for embedded experiences.</p>
                    </td>
                </tr>
            </table>
            <?php submit_button('Save Settings'); ?>
        </form>

        <hr />
        <h2>Usage</h2>
        <h3>Shortcode</h3>
        <p>Add this shortcode to any post, page, or widget:</p>
        <pre><code>[sehmat id="your-experience-id"]</code></pre>
        <p>With options:</p>
        <pre><code>[sehmat id="acme-quiz-v2" position="after:#hero" height="500"]</code></pre>

        <h3>Available Positions</h3>
        <ul>
            <li><code>after:#selector</code> — inject after a specific element</li>
            <li><code>before:.selector</code> — inject before an element</li>
            <li><code>replace:#selector</code> — replace an element</li>
            <li><code>modal</code> — centered overlay popup</li>
            <li><code>bottom-right</code> — fixed widget in bottom-right corner</li>
            <li><em>(omitted)</em> — embeds inline where the shortcode is</li>
        </ul>
    </div>
    <?php
}
```

---

### Step 3: Shortcode Handler

**File: `plugins/wordpress/includes/shortcode.php` [NEW]**

```php
<?php
if (!defined('ABSPATH')) exit;

/**
 * [sehmat] shortcode
 *
 * Usage:
 *   [sehmat id="acme-quiz-v2"]
 *   [sehmat id="acme-quiz-v2" position="after:#hero"]
 *   [sehmat id="acme-quiz-v2" position="modal" height="600"]
 */
add_shortcode('sehmat', function ($atts) {
    $atts = shortcode_atts([
        'id'       => '',
        'position' => '',
        'height'   => get_option('sehmat_default_height', '400'),
    ], $atts, 'sehmat');

    $api_key = get_option('sehmat_api_key');

    // Validate required fields
    if (empty($atts['id'])) {
        if (current_user_can('manage_options')) {
            return '<p style="color:red;">[Sehmat] Error: Missing <code>id</code> attribute. Usage: <code>[sehmat id="your-experience-id"]</code></p>';
        }
        return '';  // Silent fail for visitors
    }

    if (empty($api_key)) {
        if (current_user_can('manage_options')) {
            return '<p style="color:red;">[Sehmat] Error: API key not configured. Go to <a href="' . admin_url('options-general.php?page=sehmat-settings') . '">Settings → Sehmat</a>.</p>';
        }
        return '';
    }

    $cdn_url = get_option('sehmat_cdn_url', SEHMAT_CDN_DEFAULT);
    $container_id = 'sehmat-' . wp_unique_id();

    // For inline placement: replace the container div
    // For modal/widget: use position directly (no container needed)
    $use_container = !in_array($atts['position'], ['modal', 'bottom-right'], true);
    $data_position = $use_container
        ? 'replace:#' . $container_id
        : esc_attr($atts['position']);

    $output = '';

    if ($use_container) {
        $output .= sprintf(
            '<div id="%s" style="min-height:%spx;"></div>',
            esc_attr($container_id),
            esc_attr($atts['height'])
        );
    }

    $output .= sprintf(
        '<script src="%s/loader.js" data-key="%s" data-id="%s" data-position="%s"></script>',
        esc_url($cdn_url),
        esc_attr($api_key),
        esc_attr($atts['id']),
        $data_position
    );

    return $output;
});
```

---

### Step 4: Plugin Readme (for WP Directory)

**File: `plugins/wordpress/readme.txt` [NEW]**

```
=== Sehmat Interactive Experiences ===
Contributors: sehmat
Tags: interactive, quiz, game, gamification, engagement, conversion
Requires at least: 5.8
Tested up to: 6.7
Stable tag: 1.0.0
Requires PHP: 7.4
License: MIT
License URI: https://opensource.org/licenses/MIT

Embed interactive games, quizzes, and simulations on your WordPress site to boost engagement and conversions.

== Description ==

Sehmat lets you embed interactive experiences on your website with a single shortcode. Experiences run in a secure iframe and automatically track engagement, completion, and conversions.

**Features:**
* Simple `[sehmat]` shortcode
* Multiple display modes: inline, modal, widget, or custom position
* Automatic engagement analytics
* Secure iframe isolation (your site is never affected)
* Lightweight — the loader is under 10KB

== Installation ==

1. Upload the `sehmat` folder to `/wp-content/plugins/`
2. Activate the plugin through the Plugins menu
3. Go to **Settings → Sehmat** and enter your API key
4. Use `[sehmat id="your-experience-id"]` in any post or page

== Frequently Asked Questions ==

= Where do I get an API key? =
Contact the Sehmat team at hello@sehmat.io or visit dashboard.sehmat.io.

= Is this secure? =
Yes. Experiences run in sandboxed iframes — they cannot affect your website's functionality, styles, or performance. If an experience fails to load, it silently hides itself.

= What display modes are available? =
* **Inline** (default): Embeds where the shortcode is placed
* **Modal**: `[sehmat id="quiz" position="modal"]` — centered popup overlay
* **Widget**: `[sehmat id="quiz" position="bottom-right"]` — fixed corner widget
* **Custom**: `[sehmat id="quiz" position="after:#hero"]` — relative to any CSS selector

== Changelog ==

= 1.0.0 =
* Initial release
* Shortcode support
* Admin settings page
```

---

### Step 5: Uninstall Cleanup

**File: `plugins/wordpress/uninstall.php` [NEW]**

```php
<?php
// Only run if called by WordPress uninstall
if (!defined('WP_UNINSTALL_PLUGIN')) exit;

// Remove all Sehmat options from the database
delete_option('sehmat_api_key');
delete_option('sehmat_cdn_url');
delete_option('sehmat_default_height');
```

---

## Verification

### Local Testing

```bash
# 1. Install WordPress locally (use Local by Flywheel, MAMP, or Docker)
# Docker example:
docker run -d -p 8080:80 --name wp-test wordpress:latest

# 2. Copy plugin to wp-content/plugins/
cp -r plugins/wordpress/ /path/to/wp-content/plugins/sehmat/

# 3. Activate plugin in WP Admin → Plugins
# 4. Configure API key in Settings → Sehmat
# 5. Create a test page with: [sehmat id="sample-quiz"]
# 6. View the page — verify iframe appears
```

### Test Cases

| Test | Expected |
|---|---|
| No API key configured + admin viewing | Red error message with settings link |
| No API key configured + visitor viewing | Nothing renders (silent) |
| `[sehmat id="quiz"]` (inline) | Container div + script tag, iframe appears |
| `[sehmat id="quiz" position="modal"]` | Modal overlay with iframe |
| `[sehmat id="quiz" position="bottom-right"]` | Fixed widget in corner |
| `[sehmat id="quiz" position="after:#content"]` | iframe after the element |
| Uninstall plugin | All sehmat_* options removed from DB |

## Done Criteria

- [ ] `plugins/wordpress/sehmat.php` — plugin entry, hooks, activation
- [ ] `plugins/wordpress/admin/settings-page.php` — admin UI with API key + CDN + height
- [ ] `plugins/wordpress/includes/shortcode.php` — `[sehmat]` shortcode with all position modes
- [ ] `plugins/wordpress/readme.txt` — WP Plugin Directory listing
- [ ] `plugins/wordpress/uninstall.php` — clean option removal on uninstall
- [ ] Settings link appears on Plugins page
- [ ] Error messages show for admins, silent fail for visitors
- [ ] All position modes work: inline, modal, widget, custom selector
