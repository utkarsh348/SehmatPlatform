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
            return '<p style="color:red;">[Sehmat] Error: API key not configured. Go to <a href="' . esc_url(admin_url('options-general.php?page=sehmat-settings')) . '">Settings → Sehmat</a>.</p>';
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
        '<script src="%s/loader.js" data-key="%s" data-id="%s" data-position="%s" defer></script>',
        esc_url($cdn_url),
        esc_attr($api_key),
        esc_attr($atts['id']),
        $data_position
    );

    return $output;
});
