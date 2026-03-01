import { SehmatLoader, LoaderConfig } from './SehmatLoader.js';

// Self-initializing IIFE entry point.
// When the customer's page loads our script, this runs automatically.
// Reads config from: (1) script tag data-* attributes (vanilla embed), or (2) __sehmat_gtm_config (GTM template).
(function () {
    const script = document.currentScript as HTMLScriptElement | null;

    let config: LoaderConfig;
    let expId: string | null = null;
    let position: string | undefined;

    if (script && script.getAttribute('data-key')) {
        // Standard embed: config from script tag
        config = {
            api_endpoint: script.getAttribute('data-api') || 'https://api.sehmat.io',
            customer_id: script.getAttribute('data-customer') || '',
            customer_key: script.getAttribute('data-key') || '',
            cdn_base: script.getAttribute('data-cdn') || 'https://cdn.sehmat.io/bundles',
        };
        expId = script.getAttribute('data-id');
        position = script.getAttribute('data-position') || undefined;
    } else if ((window as any).__sehmat_gtm_config) {
        // GTM embed: config from global set by GTM template
        const gtm = (window as any).__sehmat_gtm_config;
        config = {
            api_endpoint: 'https://api.sehmat.io',
            customer_id: '',
            customer_key: gtm.key || '',
            cdn_base: 'https://cdn.sehmat.io/bundles',
        };
        expId = gtm.id || null;
        position = gtm.position || undefined;
        // Clean up global
        delete (window as any).__sehmat_gtm_config;
    } else {
        return; // No config found
    }

    const loader = new SehmatLoader(config);

    // Method 1: Auto-placement from script tag data-id + data-position (or GTM config)
    if (expId) {
        const init = () => loader.autoPlace(expId!, position);
        document.readyState === 'loading'
            ? document.addEventListener('DOMContentLoaded', init)
            : init();
    }

    // Method 2: Also scan for <ins class="sehmat-unit"> tags
    const scanInit = () => loader.scan();
    document.readyState === 'loading'
        ? document.addEventListener('DOMContentLoaded', scanInit)
        : scanInit();

    // Expose for programmatic access
    (window as any).__sehmat_loader = loader;
})();
