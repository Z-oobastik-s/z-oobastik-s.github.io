/**
 * Pure typing session state machine (modern ES).
 * UI / sounds / DOM stay in main.js — this only mutates session fields.
 */
(function (global) {
    'use strict';

    const VALID_MODES = new Set([
        'practice', 'speedtest', 'lesson', 'free', 'adaptive', 'replay-errors'
    ]);

    /**
     * @param {object} session - typically `app`; must have currentText, currentPosition, etc.
     */
    function createTypingEngine(session) {
        const s = session;

        function expected() {
            return s.currentText[s.currentPosition];
        }

        function recordErrorAnalytics(ch) {
            if (typeof ch === 'string' && ch.length === 1) {
                if (typeof global._keyErrorsCache === 'object' && global._keyErrorsCache) {
                    global._keyErrorsCache[ch] = (global._keyErrorsCache[ch] || 0) + 1;
                }
                if (!s._sessionKeyErrors) s._sessionKeyErrors = {};
                s._sessionKeyErrors[ch] = (s._sessionKeyErrors[ch] || 0) + 1;
            }
            const p = s.currentPosition;
            const t = s.currentText;
            if (p > 0 && t[p - 1] === ' ') {
                s._errorsAfterSpaceCount = (s._errorsAfterSpaceCount || 0) + 1;
            }
            if (p > 0 && t.length) {
                const pair = t[p - 1] + (t[p] || '');
                if (pair.length >= 2) {
                    s._errorPairCounts = s._errorPairCounts || {};
                    s._errorPairCounts[pair] = (s._errorPairCounts[pair] || 0) + 1;
                }
            }
            const sn = t.slice(Math.max(0, p - 4), Math.min(t.length, p + 7)).replace(/\s+/g, ' ').trim();
            if (sn.length >= 2) {
                s._errorSnippetList = s._errorSnippetList || [];
                s._errorSnippetList.push(sn);
            }
        }

        /**
         * @param {string} key - KeyboardEvent.key
         * @returns {{ type: string, expected?: string, finished?: boolean }}
         */
        function onKey(key) {
            const expectedChar = expected();

            if (key.length > 1 && key !== 'Backspace' && !(key === 'Enter' && expectedChar === '\n')) {
                return { type: 'ignored' };
            }

            if (key === 'Backspace') {
                if (s.currentPosition <= 0) return { type: 'ignored' };
                s.currentPosition--;
                if (s.typedText) s.typedText = s.typedText.slice(0, -1);
                return { type: 'backspace', position: s.currentPosition };
            }

            const inputChar = key === 'Enter' ? '\n' : key;
            if (inputChar !== expectedChar) {
                s.errors++;
                recordErrorAnalytics(expectedChar);
                return { type: 'error', expected: expectedChar, position: s.currentPosition };
            }

            if (!s.typedText) s.typedText = '';
            s.typedText += inputChar;
            s.currentPosition++;

            const finished = s.currentPosition >= s.currentText.length;
            return {
                type: 'correct',
                char: inputChar,
                position: s.currentPosition,
                finished
            };
        }

        return {
            onKey,
            expected,
            validModes: VALID_MODES,
            isValidMode(mode) {
                return VALID_MODES.has(mode);
            }
        };
    }

    global.typingEngineFactory = createTypingEngine;
    global.createTypingEngine = createTypingEngine;
})(typeof window !== 'undefined' ? window : globalThis);
