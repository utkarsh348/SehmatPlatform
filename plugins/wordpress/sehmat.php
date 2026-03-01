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

// Add settings link on Plugins page
add_filter('plugin_action_links_' . plugin_basename(__FILE__), function ($links) {
    $settings_link = '<a href="options-general.php?page=sehmat-settings">Settings</a>';
    array_unshift($links, $settings_link);
    return $links;
});
