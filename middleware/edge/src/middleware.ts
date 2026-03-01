// Edge Function for multi-tenant asset routing.
// Rewrites: /sehmat/acme-quiz-v2/index.js → cdn.sehmat.io/bundles/acme-quiz-v2/index.js
// Adds immutable caching + CORS. Works on Vercel Edge or Cloudflare Workers.

const CDN_ORIGIN = 'https://cdn.sehmat.io';

export default {
    async fetch(request: Request): Promise<Response> {
        const url = new URL(request.url);
        if (!url.pathname.startsWith('/sehmat/')) return fetch(request);

        const assetPath = url.pathname.replace('/sehmat/', '/bundles/');
        const cdnResponse = await fetch(`${CDN_ORIGIN}${assetPath}`, {
            headers: { 'Accept-Encoding': request.headers.get('Accept-Encoding') || 'br, gzip' },
        });

        // Build response headers from CDN response + caching/security overrides
        const responseHeaders: Record<string, string> = {};
        cdnResponse.headers.forEach((value, key) => {
            responseHeaders[key] = value;
        });
        responseHeaders['Cache-Control'] = 'public, max-age=31536000, immutable';  // 1 year — assets use hash versioning
        responseHeaders['Access-Control-Allow-Origin'] = url.origin;
        responseHeaders['X-Content-Type-Options'] = 'nosniff';

        return new Response(cdnResponse.body, {
            status: cdnResponse.status,
            headers: responseHeaders,
        });
    },
};
