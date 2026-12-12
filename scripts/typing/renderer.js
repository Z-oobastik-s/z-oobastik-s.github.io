/**
 * High-performance typing text renderer.
 * - Incremental span patches (no full window walk on +1/-1)
 * - GPU transform scroll (no scrollIntoView / layout thrash)
 */
(function (global) {
    'use strict';

    const WINDOW_SIZE = 48;
    const TYPED_VISIBLE = 8;
    const NBSP = '\u00A0';

    const state = {
        display: null,
        track: null,
        startPos: -1,
        position: -1,
        textLen: -1,
        avgCharW: 0,
        scrollX: 0
    };

    function getDisplay(domGet) {
        if (state.display && document.contains(state.display)) return state.display;
        state.display = typeof domGet === 'function'
            ? domGet('textDisplay')
            : document.getElementById('textDisplay');
        state.track = null;
        return state.display;
    }

    function ensureTrack(display) {
        if (state.track && state.track.parentNode === display) return state.track;
        let track = display.querySelector('.text-track');
        if (!track) {
            track = document.createElement('div');
            track.className = 'text-track';
            track.setAttribute('aria-hidden', 'true');
            while (display.firstChild) track.appendChild(display.firstChild);
            display.appendChild(track);
        }
        // Overflow scroll replaced by transform — cheaper compositor path
        display.classList.add('text-display-perf');
        state.track = track;
        return track;
    }

    function ensureChildren(track, windowLen) {
        while (track.childElementCount > windowLen) {
            track.removeChild(track.lastChild);
        }
        if (track.childElementCount < windowLen) {
            const frag = document.createDocumentFragment();
            for (let i = track.childElementCount; i < windowLen; i++) {
                frag.appendChild(document.createElement('span'));
            }
            track.appendChild(frag);
        }
    }

    function paintSpan(span, char, charIdx, position) {
        let newClass;
        if (charIdx < position) {
            newClass = 'char-typed';
            const dist = position - charIdx;
            // Fixed opacity steps — fewer style writes than continuous floats
            const opacity = dist <= 2 ? '0.95' : dist <= 4 ? '0.7' : dist <= 6 ? '0.45' : '0.25';
            const css = 'opacity:' + opacity;
            if (span.style.cssText !== css) span.style.cssText = css;
        } else {
            if (span.style.cssText) span.style.cssText = '';
            newClass = charIdx === position ? 'char-current' : 'char-future';
        }
        if (span.className !== newClass) span.className = newClass;
        const content = char === ' ' ? NBSP : char;
        if (span.textContent !== content) span.textContent = content;
    }

    function applyScroll(position) {
        const track = state.track;
        if (!track) return;
        const w = state.avgCharW || 16;
        // Keep ~TYPED_VISIBLE chars to the left of cursor
        const nextX = Math.max(0, (position - TYPED_VISIBLE) * w);
        if (Math.abs(nextX - state.scrollX) < 0.5) return;
        state.scrollX = nextX;
        track.style.transform = 'translate3d(' + (-nextX) + 'px,0,0)';
    }

    function measureAvgWidth(track) {
        const sample = track.children[0];
        if (!sample) return;
        // One layout read per full paint only
        const w = sample.getBoundingClientRect().width;
        if (w > 4 && w < 80) state.avgCharW = w;
    }

    function fullPaint(display, text, position) {
        const track = ensureTrack(display);
        const startPos = Math.max(0, position - TYPED_VISIBLE);
        const endPos = Math.min(text.length, startPos + WINDOW_SIZE);
        const windowLen = endPos - startPos;
        if (windowLen === 0) {
            track.textContent = '';
            state.startPos = startPos;
            state.position = position;
            state.textLen = text.length;
            return;
        }
        ensureChildren(track, windowLen);
        const children = track.children;
        for (let i = 0; i < windowLen; i++) {
            const charIdx = startPos + i;
            paintSpan(children[i], text[charIdx], charIdx, position);
        }
        state.startPos = startPos;
        state.position = position;
        state.textLen = text.length;
        measureAvgWidth(track);
        applyScroll(position);
    }

    function patchStep(track, text, position, prevPosition) {
        const startPos = state.startPos;
        const children = track.children;
        const delta = position - prevPosition;

        if (delta === 1 || delta === -1) {
            const from = Math.min(prevPosition, position);
            const to = Math.max(prevPosition, position);
            // Only touch spans that changed role (prev + current + a couple typed)
            const typedStart = Math.max(startPos, position - TYPED_VISIBLE);
            for (let charIdx = typedStart; charIdx <= to && charIdx < text.length; charIdx++) {
                const i = charIdx - startPos;
                if (i >= 0 && i < children.length) {
                    paintSpan(children[i], text[charIdx], charIdx, position);
                }
            }
            // Clear style on the character that became "future" after backspace
            if (delta === -1 && prevPosition < text.length) {
                const i = prevPosition - startPos;
                if (i >= 0 && i < children.length) {
                    paintSpan(children[i], text[prevPosition], prevPosition, position);
                }
            }
            state.position = position;
            applyScroll(position);
            return true;
        }
        return false;
    }

    function render(session, domGet) {
        const display = getDisplay(domGet);
        if (!display) return;

        const text = session.currentText;
        if (typeof text !== 'string' || text.length === 0) return;

        const position = Math.max(0, Math.min(session.currentPosition || 0, text.length));
        const nextStart = Math.max(0, position - TYPED_VISIBLE);
        const track = ensureTrack(display);

        const canPatch =
            state.startPos === nextStart &&
            state.textLen === text.length &&
            track.childElementCount > 0 &&
            Math.abs(position - state.position) <= 1 &&
            state.position >= 0;

        if (canPatch && patchStep(track, text, position, state.position)) {
            return;
        }

        fullPaint(display, text, position);
    }

    function reset() {
        state.startPos = -1;
        state.position = -1;
        state.textLen = -1;
        state.scrollX = 0;
        if (state.track) state.track.style.transform = 'translate3d(0,0,0)';
    }

    function highlightNextKey(session) {
        if (!global.keyboardModule?.highlightStatic) return;
        const text = session.currentText;
        const pos = session.currentPosition;
        if (typeof text === 'string' && pos < text.length) {
            global.keyboardModule.highlightStatic(text[pos]);
        }
    }

    global.typingRenderer = {
        render,
        reset,
        highlightNextKey,
        WINDOW_SIZE,
        TYPED_VISIBLE
    };
})(typeof window !== 'undefined' ? window : globalThis);
