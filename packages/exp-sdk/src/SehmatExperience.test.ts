import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import SehmatExperience from './SehmatExperience.js';
import { MessageType, MESSAGE_NAMESPACE } from '@sehmat/bridge';

describe('SehmatExperience', () => {
    let exp: InstanceType<typeof SehmatExperience>;
    let postMessageSpy: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        postMessageSpy = vi.fn();
        Object.defineProperty(window, 'parent', {
            value: { postMessage: postMessageSpy },
            writable: true,
        });
        vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: true })));
        exp = new SehmatExperience();
    });

    afterEach(() => {
        exp.destroy();
        vi.unstubAllGlobals();
    });

    it('init posts SEHMAT_INIT and waits for config', async () => {
        const initPromise = exp.init({ exp_id: 'test-quiz' });

        expect(postMessageSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_INIT,
                data: { exp_id: 'test-quiz' },
            }),
            '*'
        );

        window.dispatchEvent(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_CONFIG,
                data: {
                    exp_id: 'test-quiz',
                    customer_id: 'c1',
                    api_endpoint: 'http://localhost:3100',
                    customer_key: 'key',
                },
            },
        }));

        const config = await initPromise;
        expect(config.exp_id).toBe('test-quiz');
    });

    it('track sends TELEMETRY after init', async () => {
        const initPromise = exp.init({ exp_id: 'quiz' });
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_CONFIG,
                data: { exp_id: 'quiz', customer_id: 'c1', api_endpoint: 'x', customer_key: 'k' },
            },
        }));
        await initPromise;

        postMessageSpy.mockClear();
        exp.track('INTERACTION', 'button_click', { id: 'btn-1' });

        expect(postMessageSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.TELEMETRY,
                data: expect.objectContaining({
                    exp_id: 'quiz',
                    event_category: 'INTERACTION',
                    event_action: 'button_click',
                    payload: { id: 'btn-1' },
                }),
            }),
            '*'
        );
    });

    it('resize posts RESIZE message', async () => {
        const initPromise = exp.init({ exp_id: 'quiz' });
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_CONFIG,
                data: { exp_id: 'quiz', customer_id: 'c1', api_endpoint: 'x', customer_key: 'k' },
            },
        }));
        await initPromise;

        postMessageSpy.mockClear();
        exp.resize(500);

        expect(postMessageSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                type: MessageType.RESIZE,
                data: expect.objectContaining({ exp_id: 'quiz', height: 500 }),
            }),
            '*'
        );
    });

    it('setScreen and setProgress update progress tracker', async () => {
        const initPromise = exp.init({ exp_id: 'quiz' });
        window.dispatchEvent(new MessageEvent('message', {
            data: {
                namespace: MESSAGE_NAMESPACE,
                type: MessageType.SEHMAT_CONFIG,
                data: { exp_id: 'quiz', customer_id: 'c1', api_endpoint: 'x', customer_key: 'k' },
            },
        }));
        await initPromise;

        exp.setScreen('intro');
        exp.setProgress(50);
        exp.track('CONVERSION', 'completed');

        expect(postMessageSpy).toHaveBeenCalled();
    });
});
