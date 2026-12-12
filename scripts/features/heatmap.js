/**
 * Keyboard heatmap — cheap CSS-variable intensity (no per-key box-shadow writes during practice).
 * Heavy paint only on demand (results / profile).
 */
(function (global) {
    'use strict';

    let lastPaintSig = '';

    function resolveEl(container) {
        return typeof container === 'string' ? document.getElementById(container) : container;
    }

    function clearKey(btn) {
        btn.style.removeProperty('--heat');
        btn.classList.remove('key-heat');
        btn.removeAttribute('data-heat');
        // legacy cleanup
        btn.style.removeProperty('box-shadow');
        btn.style.removeProperty('outline');
    }

    function renderHeatmap(container, errorMap, options) {
        const el = resolveEl(container);
        if (!el || !errorMap) return;

        // During active typing, skip expensive paint — caller should not invoke this.
        if (options && options.skipIfPracticing && global.app && !global.app.isPaused) {
            const mode = global.app.currentMode;
            if (mode === 'speedtest' || mode === 'lesson' || mode === 'free' || mode === 'practice') {
                return;
            }
        }

        const keys = el.querySelectorAll('[data-key]');
        if (!keys.length) return;

        let maxErr = 0;
        const entries = Object.keys(errorMap);
        for (let i = 0; i < entries.length; i++) {
            const v = Number(errorMap[entries[i]]) || 0;
            if (v > maxErr) maxErr = v;
        }

        const sig = maxErr + ':' + entries.length;
        if (sig === lastPaintSig && el.dataset.heatSig === sig) return;
        lastPaintSig = sig;
        el.dataset.heatSig = sig;

        if (maxErr <= 0) {
            keys.forEach(clearKey);
            return;
        }

        for (let i = 0; i < keys.length; i++) {
            const btn = keys[i];
            const key = btn.getAttribute('data-key');
            let count = 0;
            if (key === 'space') {
                count = Number(errorMap[' '] || errorMap.space) || 0;
            } else if (key) {
                count = Number(errorMap[key] || errorMap[key.toLowerCase()]) || 0;
            }

            if (count > 0) {
                const intensity = Math.min(1, count / maxErr);
                btn.style.setProperty('--heat', intensity.toFixed(3));
                btn.classList.add('key-heat');
                btn.setAttribute('data-heat', intensity.toFixed(2));
            } else {
                clearKey(btn);
            }
        }
    }

    function getErrorMap() {
        let base = {};
        if (global.zoobCore?.storage) {
            base = global.zoobCore.storage.getJSON('zoob_key_errors', {}) || {};
        } else {
            try {
                const stored = localStorage.getItem('zoob_key_errors');
                base = stored ? JSON.parse(stored) : {};
            } catch {
                base = {};
            }
        }

        const cache = global._keyErrorsCache;
        if (cache && typeof cache === 'object') {
            for (const k of Object.keys(cache)) {
                base[k] = (base[k] || 0) + cache[k];
            }
        }
        return base;
    }

    function clearHeatmap(container) {
        const el = resolveEl(container);
        if (!el) return;
        lastPaintSig = '';
        delete el.dataset.heatSig;
        el.querySelectorAll('[data-key]').forEach(clearKey);
    }

    function getTopErrors(errorMap, n = 5) {
        return Object.keys(errorMap || {})
            .filter((k) => errorMap[k] > 0)
            .map((k) => ({ key: k, count: errorMap[k] }))
            .sort((a, b) => b.count - a.count)
            .slice(0, n);
    }

    global.heatmapModule = {
        renderHeatmap,
        clearHeatmap,
        getErrorMap,
        getTopErrors
    };
})(typeof window !== 'undefined' ? window : globalThis);

