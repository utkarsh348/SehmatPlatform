import {
    MessageType, ISehmatConfig, ITelemetryEvent, IPostMessage, IResizeData,
    MESSAGE_NAMESPACE,
} from '@sehmat/bridge';
import { Watchdog } from './watchdog.js';
import { Transport } from './transport.js';

// SehmatLoader is the heart of the embed SDK.
// When the customer adds our <script> tag, this class:
// 1. Reads data-* attributes for config and auto-placement
// 2. Creates an iframe for the experience (isolated, crash-safe)
// 3. Manages the postMessage handshake (INIT → CONFIG → HEARTBEAT)
// 4. Listens for RESIZE messages to auto-size the iframe
// 5. Proxies all telemetry events to the ingestion API
// 6. Monitors health via Watchdog, triggers Ghost Mode on failure

export interface LoaderConfig {
    api_endpoint: string;     // e.g., "https://api.sehmat.io"
    customer_id: string;
    customer_key: string;     // Auth token for ingestion API
    cdn_base: string;         // e.g., "https://cdn.sehmat.io/bundles"
    brand?: ISehmatConfig['brand'];
    environment?: ISehmatConfig['environment'];
}

export class SehmatLoader {
    private config: LoaderConfig;
    private watchdog: Watchdog;
    private transport: Transport;
    private iframes = new Map<string, HTMLIFrameElement>();

    constructor(config: LoaderConfig) {
        this.config = config;
        this.watchdog = new Watchdog();
        this.transport = new Transport(config.api_endpoint, config.customer_key);

        // When Watchdog fires, activate Ghost Mode
        this.watchdog.onTimeout((expId, container) => this.ghostMode(expId, container));

        // Listen for messages from experience iframes
        window.addEventListener('message', (e) => this.handleMessage(e));
    }

    // === AUTO-PLACEMENT ===
    // Reads data-position from script tag, injects iframe at that position.
    // Supported: after:#selector, before:#selector, replace:#selector, modal, bottom-right
    autoPlace(expId: string, position?: string): void {
        let container: HTMLElement | null = null;

        if (position === 'modal') {
            container = this.createModal();
        } else if (position === 'bottom-right') {
            container = this.createWidget();
        } else if (position?.startsWith('after:')) {
            const target = document.querySelector(position.replace('after:', ''));
            if (target) {
                container = document.createElement('div');
                target.parentNode?.insertBefore(container, target.nextSibling);
            }
        } else if (position?.startsWith('before:')) {
            const target = document.querySelector(position.replace('before:', ''));
            if (target) {
                container = document.createElement('div');
                target.parentNode?.insertBefore(container, target);
            }
        } else if (position?.startsWith('replace:')) {
            container = document.querySelector(position.replace('replace:', ''));
        }

        if (!container) {
            container = document.createElement('div');
            document.body.appendChild(container);
        }

        this.injectIframe(expId, container);
    }

    // Scan for <ins class="sehmat-unit"> tags (Method 2: explicit HTML placement)
    scan(): void {
        document.querySelectorAll<HTMLElement>('ins.sehmat-unit[data-id]').forEach((el) => {
            const expId = el.getAttribute('data-id');
            if (!expId || this.iframes.has(expId)) return;
            this.injectIframe(expId, el);
        });
    }

    // === IFRAME CREATION ===
    private injectIframe(expId: string, container: HTMLElement): void {
        const iframe = document.createElement('iframe');
        iframe.src = `${this.config.cdn_base}/${expId}/index.html`;
        iframe.style.cssText = 'width:100%;border:none;overflow:hidden;min-height:300px;';
        iframe.setAttribute('loading', 'lazy');        // Don't load offscreen iframes
        iframe.setAttribute('allow', 'autoplay');      // Allow media in experiences
        iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');  // Sandboxed but functional
        iframe.onerror = () => this.ghostMode(expId, container);

        container.appendChild(iframe);
        this.iframes.set(expId, iframe);
        this.watchdog.start(expId, container);         // Start 3s countdown
    }

    // === MESSAGE HANDLING ===
    private handleMessage(event: MessageEvent): void {
        const msg = event.data as IPostMessage;
        if (!msg || msg.namespace !== MESSAGE_NAMESPACE) return;

        switch (msg.type) {
            case MessageType.SEHMAT_INIT:
                this.handleInit(msg.data as { exp_id: string }, event.source);
                break;
            case MessageType.HEARTBEAT:
                this.watchdog.cancel(msg.data as string);
                break;
            case MessageType.RESIZE:
                this.handleResize(msg.data as IResizeData & { exp_id: string });
                break;
            case MessageType.TELEMETRY:
                this.handleTelemetry(msg.data as ITelemetryEvent);
                break;
        }
    }

    // Experience said "I'm ready" — send it the config
    private handleInit(data: { exp_id: string }, source: MessageEventSource | null): void {
        this.watchdog.cancel(data.exp_id);  // Cancel Watchdog — experience is alive

        const configMsg: IPostMessage<ISehmatConfig> = {
            namespace: MESSAGE_NAMESPACE,
            type: MessageType.SEHMAT_CONFIG,
            data: {
                exp_id: data.exp_id,
                customer_id: this.config.customer_id,
                api_endpoint: this.config.api_endpoint,
                brand: this.config.brand || { primary_color: '#000', logo_url: '', company_name: '' },
                environment: this.config.environment || 'production',
            },
            timestamp: Date.now(),
        };

        if (source && 'postMessage' in source) {
            (source as Window).postMessage(configMsg, '*');
        }
    }

    // Experience wants to resize its iframe
    private handleResize(data: IResizeData & { exp_id: string }): void {
        const iframe = this.iframes.get(data.exp_id);
        if (iframe) iframe.style.height = `${data.height}px`;
    }

    // Experience sent telemetry — enrich with host-page context and forward
    private handleTelemetry(event: ITelemetryEvent): void {
        this.transport.enqueue({
            ...event,
            perf_timing: Math.round(performance.now()),
            visibility_state: document.visibilityState,
        });
    }

    // === GHOST MODE ===
    // Failed experience → silently remove or show fallback. Customer's page stays clean.
    private ghostMode(expId: string, container: HTMLElement): void {
        const fallback = container.getAttribute('data-fallback-src');
        container.innerHTML = '';
        if (fallback) {
            const img = document.createElement('img');
            img.src = fallback;
            img.style.cssText = 'max-width:100%;height:auto;';
            img.alt = 'Interactive experience';
            container.appendChild(img);
        } else {
            container.style.display = 'none';  // Silent hide
        }
        this.iframes.delete(expId);
    }

    // === PLACEMENT HELPERS ===
    private createModal(): HTMLElement {
        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;z-index:99999;';
        const modal = document.createElement('div');
        modal.style.cssText = 'background:#fff;border-radius:12px;overflow:hidden;max-width:600px;width:90%;max-height:80vh;';
        overlay.appendChild(modal);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });
        document.body.appendChild(overlay);
        return modal;
    }

    private createWidget(): HTMLElement {
        const widget = document.createElement('div');
        widget.style.cssText = 'position:fixed;bottom:20px;right:20px;width:350px;z-index:99999;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.15);';
        document.body.appendChild(widget);
        return widget;
    }

    destroy(): void {
        this.watchdog.clearAll();
        this.transport.destroy();
    }
}
