import { MAX_BATCH_SIZE, MAX_PAYLOAD_BYTES, CanonicalAction } from '@sehmat/bridge';

const VALID_CATEGORIES = new Set(['IMPRESSION', 'INTERACTION', 'CONVERSION', 'SYSTEM']);
const CANONICAL_ACTIONS = new Set<string>(Object.values(CanonicalAction));

// Payload shape requirements for canonical actions
const REQUIRED_PAYLOAD_FIELDS: Record<string, string[]> = {
    [CanonicalAction.SESSION_START]: ['referrer', 'page_url'],
    [CanonicalAction.TIME_SPENT]: ['total_ms', 'active_ms'],
    [CanonicalAction.DROPOFF_STAGE]: ['last_screen', 'progress_pct'],
    [CanonicalAction.CTA_CLICK]: ['cta_id', 'cta_text'],
    [CanonicalAction.SHARE_EVENT]: ['platform'],
    [CanonicalAction.SCREEN_VIEWED]: ['screen'],
    [CanonicalAction.INTERACTION_START]: ['screen'],
    [CanonicalAction.INTERACTION_COMPLETE]: ['screen', 'duration_ms'],
    [CanonicalAction.AD_CLICK]: ['ad_id'],
    [CanonicalAction.FORM_SUBMITTED]: ['fields_captured'],
};

export interface ValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
}

export function validateBatch(events: unknown): ValidationResult {
    if (!Array.isArray(events)) {
        return { valid: false, errors: ['Body must be an array'], warnings: [] };
    }
    if (events.length === 0) {
        return { valid: false, errors: ['Array must not be empty'], warnings: [] };
    }
    if (events.length > MAX_BATCH_SIZE) {
        return { valid: false, errors: [`Max ${MAX_BATCH_SIZE} events per batch`], warnings: [] };
    }
    return { valid: true, errors: [], warnings: [] };
}

export function validateEvent(event: Record<string, unknown>): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!event.exp_id || typeof event.exp_id !== 'string')
        errors.push('Missing or invalid exp_id');
    if (!event.session_id || typeof event.session_id !== 'string')
        errors.push('Missing or invalid session_id');
    if (!event.user_id || typeof event.user_id !== 'string')
        errors.push('Missing or invalid user_id');
    if (!event.event_category || !VALID_CATEGORIES.has(event.event_category as string))
        errors.push(`Invalid category: ${event.event_category}. Must be one of: ${[...VALID_CATEGORIES].join(', ')}`);
    if (!event.event_action || typeof event.event_action !== 'string')
        errors.push('Missing or invalid event_action');
    if (typeof event.timestamp !== 'number')
        errors.push('Missing or invalid timestamp (must be number)');

    // Canonical action payload validation
    const action = event.event_action as string;
    if (CANONICAL_ACTIONS.has(action)) {
        const required = REQUIRED_PAYLOAD_FIELDS[action];
        if (required) {
            const payload = (event.payload || {}) as Record<string, unknown>;
            for (const field of required) {
                if (payload[field] === undefined || payload[field] === null) {
                    warnings.push(`Canonical action '${action}' missing recommended payload field: ${field}`);
                }
            }
        }
    } else {
        warnings.push(`Custom action: ${action}`);
    }

    // Payload size check — truncate if too large instead of rejecting
    if (event.payload) {
        const payloadStr = JSON.stringify(event.payload);
        if (payloadStr.length > MAX_PAYLOAD_BYTES) {
            (event as Record<string, unknown>).payload = { _truncated: true, _original_size: payloadStr.length };
            warnings.push('Payload truncated (exceeded 10KB)');
        }
    }

    return { valid: errors.length === 0, errors, warnings };
}
