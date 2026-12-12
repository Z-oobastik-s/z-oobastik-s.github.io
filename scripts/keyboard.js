/**
 * Keyboard Module
 * Virtual keyboard: render + O(1) highlight (hot path during typing)
 */

const keyboardLayouts = {
    ru: {
        rows: [
            ['ё', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace'],
            ['Tab', 'й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ъ', '\\'],
            ['Caps', 'ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'э', 'Enter'],
            ['Shift', 'я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', '.', 'Shift'],
            ['Ctrl', 'Win', 'Alt', 'Space', 'Alt', 'Ctrl']
        ]
    },
    en: {
        rows: [
            ['`', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace'],
            ['Tab', 'q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p', '[', ']', '\\'],
            ['Caps', 'a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';', '\'', 'Enter'],
            ['Shift', 'z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.', '/', 'Shift'],
            ['Ctrl', 'Win', 'Alt', 'Space', 'Alt', 'Ctrl']
        ]
    },
    ua: {
        rows: [
            ['₴', '1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '=', 'Backspace'],
            ['Tab', 'й', 'ц', 'у', 'к', 'е', 'н', 'г', 'ш', 'щ', 'з', 'х', 'ї', '\\'],
            ['Caps', 'ф', 'і', 'в', 'а', 'п', 'р', 'о', 'л', 'д', 'ж', 'є', 'Enter'],
            ['Shift', 'я', 'ч', 'с', 'м', 'и', 'т', 'ь', 'б', 'ю', '.', 'Shift'],
            ['Ctrl', 'Win', 'Alt', 'Space', 'Alt', 'Ctrl']
        ]
    }
};

const fingerColors = {
    leftPinky: 'bg-red-500/20',
    leftRing: 'bg-orange-500/20',
    leftMiddle: 'bg-yellow-500/20',
    leftIndex: 'bg-green-500/20',
    thumb: 'bg-blue-500/20',
    rightIndex: 'bg-green-500/20',
    rightMiddle: 'bg-yellow-500/20',
    rightRing: 'bg-orange-500/20',
    rightPinky: 'bg-red-500/20'
};

const keyFingerMap = {
    'ё': 'leftPinky', '1': 'leftPinky', 'й': 'leftPinky', 'ф': 'leftPinky', 'я': 'leftPinky',
    '2': 'leftRing', 'ц': 'leftRing', 'ы': 'leftRing', 'ч': 'leftRing',
    '3': 'leftMiddle', 'у': 'leftMiddle', 'в': 'leftMiddle', 'с': 'leftMiddle',
    '4': 'leftIndex', '5': 'leftIndex', 'к': 'leftIndex', 'е': 'leftIndex', 'а': 'leftIndex', 'п': 'leftIndex', 'м': 'leftIndex', 'и': 'leftIndex',
    '6': 'rightIndex', '7': 'rightIndex', 'н': 'rightIndex', 'г': 'rightIndex', 'р': 'rightIndex', 'о': 'rightIndex', 'т': 'rightIndex', 'ь': 'rightIndex',
    '8': 'rightMiddle', 'ш': 'rightMiddle', 'л': 'rightMiddle', 'б': 'rightMiddle',
    '9': 'rightRing', 'щ': 'rightRing', 'д': 'rightRing', 'ю': 'rightRing',
    '0': 'rightPinky', '-': 'rightPinky', '=': 'rightPinky', 'з': 'rightPinky', 'х': 'rightPinky', 'ъ': 'rightPinky', 'ж': 'rightPinky', 'э': 'rightPinky', '.': 'rightPinky',
    ' ': 'thumb',
    '₴': 'leftPinky', 'і': 'leftRing', 'ї': 'rightPinky', 'є': 'rightPinky',
    '`': 'leftPinky', 'q': 'leftPinky', 'a': 'leftPinky', 'z': 'leftPinky',
    'w': 'leftRing', 's': 'leftRing', 'x': 'leftRing',
    'e': 'leftMiddle', 'd': 'leftMiddle', 'c': 'leftMiddle',
    'r': 'leftIndex', 't': 'leftIndex', 'f': 'leftIndex', 'g': 'leftIndex', 'v': 'leftIndex', 'b': 'leftIndex',
    'y': 'rightIndex', 'u': 'rightIndex', 'h': 'rightIndex', 'j': 'rightIndex', 'n': 'rightIndex', 'm': 'rightIndex',
    'i': 'rightMiddle', 'k': 'rightMiddle', ',': 'rightMiddle',
    'o': 'rightRing', 'l': 'rightRing',
    'p': 'rightPinky', '[': 'rightPinky', ']': 'rightPinky', '\\': 'rightPinky', ';': 'rightPinky', '\'': 'rightPinky', '/': 'rightPinky'
};

const KEY_WIDTH = {
    Backspace: 'w-16',
    Tab: 'w-12',
    Caps: 'w-16',
    Enter: 'w-16',
    Shift: 'w-20',
    Space: 'w-80',
    Ctrl: 'w-12',
    Win: 'w-12',
    Alt: 'w-12'
};

/** Prebuilt HTML per layout — rebuild only when layout changes */
const _layoutHtmlCache = Object.create(null);
let _renderedLayout = null;
let _cachedContainer = null;

const _keyBtnCaches = new WeakMap();
const _highlightState = new WeakMap();

function _getContainer() {
    if (_cachedContainer && document.contains(_cachedContainer)) return _cachedContainer;
    _cachedContainer = document.getElementById('keyboardContainer');
    return _cachedContainer;
}

function _getState(container) {
    let state = _highlightState.get(container);
    if (!state) {
        state = { prevStatic: null, prevActive: null, prevActiveTimeout: null };
        _highlightState.set(container, state);
    }
    return state;
}

function _buildKeyCache(container) {
    const map = new Map();
    const nodes = container.querySelectorAll('[data-key]');
    for (let i = 0; i < nodes.length; i++) {
        const btn = nodes[i];
        map.set(btn.getAttribute('data-key'), btn);
    }
    _keyBtnCaches.set(container, map);
    return map;
}

function _getCache(container) {
    return _keyBtnCaches.get(container) || _buildKeyCache(container);
}

function escapeHtml(text) {
    if (window.zoobCore?.escapeHtml) return window.zoobCore.escapeHtml(text);
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function toKeyId(keyLabel) {
    if (keyLabel === 'Space' || keyLabel === ' ') return 'space';
    if (keyLabel === 'Enter' || keyLabel === '\n') return 'enter';
    return String(keyLabel).toLowerCase();
}

function charToKeyId(char) {
    if (char === ' ') return 'space';
    if (char === '\n') return 'enter';
    return String(char).toLowerCase();
}

function buildLayoutHtml(layout) {
    if (_layoutHtmlCache[layout]) return _layoutHtmlCache[layout];
    const keyboard = keyboardLayouts[layout];
    if (!keyboard) return '';

    let html = '<div class="space-y-2">';
    for (let r = 0; r < keyboard.rows.length; r++) {
        const row = keyboard.rows[r];
        html += '<div class="flex justify-center gap-1">';
        for (let k = 0; k < row.length; k++) {
            const key = row[k];
            const finger = keyFingerMap[key.toLowerCase()] || (key === 'Space' ? 'thumb' : null);
            const fingerColor = fingerColors[finger] || 'bg-gray-500/20';
            const keyWidth = KEY_WIDTH[key] || 'w-10';
            // No transition-all: cheaper during rapid highlight updates
            const keyClass = 'key-btn ' + fingerColor + ' ' + keyWidth +
                ' h-10 rounded-lg flex items-center justify-center font-mono font-semibold text-xs';
            html += '<button type="button" tabindex="-1" class="' + keyClass +
                '" data-key="' + toKeyId(key) + '">' + escapeHtml(key) + '</button>';
        }
        html += '</div>';
    }
    html += '</div>';
    _layoutHtmlCache[layout] = html;
    return html;
}

function renderKeyboard(layout) {
    layout = layout || 'ru';
    const container = _getContainer();
    if (!container) return;
    if (!keyboardLayouts[layout]) return;

    // Skip full DOM rebuild when layout unchanged
    if (_renderedLayout === layout && container.querySelector('[data-key]')) {
        return;
    }

    container.innerHTML = buildLayoutHtml(layout);
    _renderedLayout = layout;
    _buildKeyCache(container);
    _highlightState.set(container, { prevStatic: null, prevActive: null, prevActiveTimeout: null });
}

function highlightKey(char, container) {
    // Speed test: skip flash highlight — static target highlight is enough (less paint)
    if (typeof app !== 'undefined' && app.currentMode === 'speedtest') return;

    if (!container) container = _getContainer();
    if (!container) return;

    const key = charToKeyId(char);
    const cache = _getCache(container);
    const state = _getState(container);

    if (state.prevActiveTimeout) {
        clearTimeout(state.prevActiveTimeout);
        state.prevActiveTimeout = null;
    }

    if (state.prevActive && state.prevActive !== key) {
        const prev = cache.get(state.prevActive);
        if (prev) prev.classList.remove('key-active');
    }

    const btn = cache.get(key);
    if (btn) {
        btn.classList.add('key-active');
        state.prevActive = key;
        // CSS transition handles fade — short timeout, no scale/glow stacking
        state.prevActiveTimeout = setTimeout(function () {
            btn.classList.remove('key-active');
            state.prevActive = null;
            state.prevActiveTimeout = null;
        }, 90);
    }
}

function highlightKeyStatic(char, container) {
    if (!container) container = _getContainer();
    if (!container) return;

    const key = charToKeyId(char);
    const cache = _getCache(container);
    const state = _getState(container);

    if (state.prevStatic === key) return;

    if (state.prevStatic) {
        const prev = cache.get(state.prevStatic);
        if (prev) prev.classList.remove('key-static-highlight');
    }

    const btn = cache.get(key);
    if (btn) btn.classList.add('key-static-highlight');
    state.prevStatic = key;
}

window.keyboardModule = {
    render: renderKeyboard,
    highlight: highlightKey,
    highlightStatic: highlightKeyStatic,
    buildCache: _buildKeyCache
};

