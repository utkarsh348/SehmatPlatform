import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SehmatLoader } from './SehmatLoader.js';
import { MessageType, MESSAGE_NAMESPACE } from '@sehmat/bridge';

describe('SehmatLoader', () => {
    const baseConfig = {
        api_endpoint: 'http://localhost:3100',
        customer_id: 'test-customer',
        customer_key: 'test-key',
        cdn_base: 'https://cdn.example.com/bundles',
    };

    let loader: SehmatLoader;
    let messageHandler: (e: MessageEvent) => void;

    beforeEach(() => {
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true })));
        const addSpy = vi.spyOn(window, 'addEventListener');
        loader = new SehmatLoader(baseConfig);
        messageHandler = addSpy.mock.calls.find(([ev]) => ev === 'message')?.[1] as (e: MessageEvent) => void;
    });

    afterEach(() => {
        loader.destroy();
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('autoPlace with no position appends container to body', () => {
        document.body.innerHTML = '';
        loader.autoPlace('exp-1');
        const container = document.body.querySelector('div');
        expect(container).not.toBeNull();
        const iframe = container?.querySelector('iframe');
        expect(iframe?.src).toContain('exp-1/index.html');
    });

    it('autoPlace with modal creates overlay structure', () => {
        document.body.innerHTML = '';
        loader.autoPlace('exp-1', 'modal');
        const iframe = document.body.querySelector('iframe');
        expect(iframe).not.toBeNull();
        expect(iframe?.src).toContain('exp-1/index.html');
        expect(document.body.querySelector('div')).not.toBeNull();
    });

    it('autoPlace with after:selector inserts after target', () => {
        document.body.innerHTML = '<div id="hero">Hero</div>';
        loader.autoPlace('exp-1', 'after:#hero');
        const hero = document.getElementById('hero');
        expect(hero?.nextElementSibling).not.toBeNull();
        expect(hero?.nextElementSibling?.querySelector('iframe')).not.toBeNull();
    });

    it('handleMessage ignores non-sehmat messages', () => {
        document.body.innerHTML = '<div id="c"></div>';
        loader.autoPlace('exp-1');
        const iframe = document.querySelector('iframe');
        expect(iframe).not.toBeNull();
        messageHandler(new MessageEvent('message', { data: { namespace: 'other' } }));
        messageHandler(new MessageEvent('message', { data: null }));
        expect(document.querySelector('iframe')).not.toBeNull();
    });

    it('handleInit sends SEHMAT_CONFIG to source', () => {
        const postMessage = vi.fn();
        const mockSource = { postMessage };
        messageHandler(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_INIT,
                data: { exp_id: 'exp-1' },
            },
            source: mockSource,
        }));
        expect(postMessage).toHaveBeenCalledWith(
            expect.objectContaining({
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_CONFIG,
                data: expect.objectContaining({
                    exp_id: 'exp-1',
                    customer_id: 'test-customer',
                    api_endpoint: baseConfig.api_endpoint,
                }),
            }),
            '*'
        );
    });

    it('handleResize updates iframe height', () => {
        document.body.innerHTML = '<div id="c"></div>';
        loader.autoPlace('exp-1');
        const iframe = document.querySelector('iframe');
        messageHandler(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.RESIZE,
                data: { exp_id: 'exp-1', height: 450 },
            },
        }));
        expect(iframe?.style.height).toBe('450px');
    });
});
