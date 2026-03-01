<?php
// Only run if called by WordPress uninstall
if (!defined('WP_UNINSTALL_PLUGIN')) exit;

// Remove all Sehmat options from the database
delete_option('sehmat_api_key');
delete_option('sehmat_cdn_url');
delete_option('sehmat_default_height');
