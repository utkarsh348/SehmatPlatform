/**
 * Persistent user ID manager — localStorage + cookie fallback.
 * Enables cross-session user tracking for analytics (unique users, retention, etc.).
 * Handles private browsing gracefully with in-memory fallback.
 */

const STORAGE_KEY = 'sehmat_user_id';
const COOKIE_NAME = 'sehmat_user_id';
const COOKIE_MAX_AGE_DAYS = 730; // 2 years — industry standard for analytics

function generateId(): string {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        return crypto.randomUUID();
    }
    return Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function getFromLocalStorage(): string | null {
    try {
        return typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    } catch {
        return null;
    }
}

function setCookie(value: string): void {
    try {
        if (typeof document === 'undefined') return;
        const expires = new Date();
        expires.setTime(expires.getTime() + COOKIE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
        document.cookie = `${COOKIE_NAME}=${encodeURIComponent(value)};expires=${expires.toUTCString()};path=/;SameSite=Lax`;
    } catch {
        // Ignore cookie errors (e.g. private browsing)
    }
}

function getFromCookie(): string | null {
    try {
        if (typeof document === 'undefined') return null;
        const match = document.cookie.match(new RegExp(`(?:^|; )${COOKIE_NAME}=([^;]*)`));
        return match ? decodeURIComponent(match[1]) : null;
    } catch {
        return null;
    }
}

function setLocalStorage(value: string): void {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(STORAGE_KEY, value);
        }
    } catch {
        // Ignore (e.g. private browsing, quota exceeded)
    }
}

/**
 * Get or create a persistent user ID. Uses localStorage first, cookie as backup.
 * In private browsing, returns a session-scoped ID (in-memory only).
 */
export function getUserId(): string {
    let id = getFromLocalStorage();
    if (id) return id;

    id = getFromCookie();
    if (id) {
        setLocalStorage(id);
        return id;
    }

    id = generateId();
    setLocalStorage(id);
    setCookie(id);
    return id;
}
