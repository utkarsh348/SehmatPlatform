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
        'sanitize_callback' => function ($value) {
            return (string) absint($value);
        },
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
                            <a href="https://dashboard.sehmat.io" target="_blank" rel="noopener noreferrer">dashboard.sehmat.io</a>.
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
