// Sample quiz experience using the built @sehmat/exp-sdk bundle.
// In production, experiences would import from a CDN-hosted bundle.
// For local testing, we reference the built dist file directly.
import Sehmat from '/packages/exp-sdk/dist/index.js';

const log = (msg) => {
    const el = document.getElementById('log');
    el.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
    console.log('[sample-quiz]', msg);
};

try {
    const config = await Sehmat.init({ exp_id: 'sample-quiz' });
    log('Config received: ' + JSON.stringify(config));

    // Resize iframe to fit content
    Sehmat.resize(400);

    // Track initial impression
    Sehmat.track('IMPRESSION', 'screen_viewed', { screen: 'start' });
    log('Tracked: IMPRESSION screen_viewed');

    document.getElementById('start').onclick = () => {
        Sehmat.track('INTERACTION', 'clicked_start', {});
        log('Tracked: INTERACTION clicked_start');

        // Simulate quiz completion
        setTimeout(() => {
            Sehmat.track('CONVERSION', 'quiz_completed', { score: 85 });
            log('Tracked: CONVERSION quiz_completed (score: 85)');

            const result = document.getElementById('result');
            result.textContent = '🎉 Quiz completed! Score: 85/100';
            result.classList.add('show');
        }, 500);
    };
} catch (err) {
    log('Error: ' + err.message);
}
