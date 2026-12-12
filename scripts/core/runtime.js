/**
 * Zoobastiks modern runtime — shared primitives for modules.
 * ESM-friendly; also attaches window.zoobCore for classic scripts.
 */
(function (global) {
    'use strict';

    const storage = {
        get(key, fallback = null) {
            try {
                const v = localStorage.getItem(key);
                return v == null ? fallback : v;
            } catch {
                return fallback;
            }
        },
        set(key, value) {
            try {
                if (value == null) localStorage.removeItem(key);
                else localStorage.setItem(key, String(value));
                return true;
            } catch {
                return false;
            }
        },
        getJSON(key, fallback = null) {
            try {
                const raw = localStorage.getItem(key);
                if (raw == null) return fallback;
                return JSON.parse(raw);
            } catch {
                return fallback;
            }
        },
        setJSON(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
                return true;
            } catch {
                return false;
            }
        }
    };

    function throttle(fn, ms) {
        let last = 0;
        let timer = null;
        let savedArgs = null;
        let savedThis = null;
        return function throttled(...args) {
            const now = Date.now();
            const remain = ms - (now - last);
            savedArgs = args;
            savedThis = this;
            if (remain <= 0) {
                if (timer) {
                    clearTimeout(timer);
                    timer = null;
                }
                last = now;
                fn.apply(savedThis, savedArgs);
            } else if (!timer) {
                timer = setTimeout(() => {
                    last = Date.now();
                    timer = null;
                    fn.apply(savedThis, savedArgs);
                }, remain);
            }
        };
    }

    function debounce(fn, ms) {
        let timer = null;
        return function debounced(...args) {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                fn.apply(this, args);
            }, ms);
        };
    }

    /** Coalesce work to one callback per animation frame */
    function rafSchedule(fn) {
        let scheduled = false;
        let latestArgs = null;
        let latestThis = null;
        return function scheduledFn(...args) {
            latestArgs = args;
            latestThis = this;
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                fn.apply(latestThis, latestArgs);
            });
        };
    }

    class DomCache {
        constructor() {
            this.map = new Map();
        }
        get(id) {
            let el = this.map.get(id);
            if (el && document.contains(el)) return el;
            el = document.getElementById(id);
            if (el) this.map.set(id, el);
            else this.map.delete(id);
            return el;
        }
        clear() {
            this.map.clear();
        }
    }

    const bus = {
        _subs: Object.create(null),
        on(event, fn) {
            if (!this._subs[event]) this._subs[event] = new Set();
            this._subs[event].add(fn);
            return () => this.off(event, fn);
        },
        off(event, fn) {
            this._subs[event]?.delete(fn);
        },
        emit(event, payload) {
            const set = this._subs[event];
            if (!set) return;
            for (const fn of set) {
                try { fn(payload); } catch (e) { console.error('[zoobCore.bus]', event, e); }
            }
        }
    };

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    const zoobCore = {
        storage,
        throttle,
        debounce,
        rafSchedule,
        DomCache,
        bus,
        escapeHtml
    };

    global.zoobCore = zoobCore;
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = zoobCore;
    }
})(typeof window !== 'undefined' ? window : globalThis);
