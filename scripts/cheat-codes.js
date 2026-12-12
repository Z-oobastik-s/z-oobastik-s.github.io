/**
 * Dev-only последовательности на главной (англ. раскладка, без фокуса в полях ввода).
 * Не документируется в UI. Доступно только аккаунту username === zzz.
 */
(function () {
    'use strict';

    var BUFFER_IDLE_MS = 2000;
    var MAX_BUF = 32;
    var buf = '';
    var lastTs = 0;
    var lastMode = null;
    var godBusy = false;

    var CHEATS = [
        { kind: 'coins', code: 'cheatcoin20000', amount: 20000 },
        { kind: 'coins', code: 'cheatcoin1000', amount: 1000 },
        { kind: 'level', code: 'cheatlevelup' },
        { kind: 'god', code: 'zoobastiks', coins: 5000000 }
    ];

    function cheatsAllowed() {
        var auth = window.authModule;
        if (!auth || typeof auth.getCurrentUser !== 'function') return false;
        var u = auth.getCurrentUser();
        if (!u) return false;
        var name = String(u.username || '').trim().toLowerCase();
        return name === 'zzz';
    }

    function resetBuffer() {
        buf = '';
        lastTs = 0;
    }

    function onHome() {
        try {
            return window.app && window.app.currentMode === 'home';
        } catch (_e) {
            return false;
        }
    }

    function typingInField() {
        var el = document.activeElement;
        if (!el || el === document.body) return false;
        var tag = (el.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        return !!el.isContentEditable;
    }

    function syncModeAndMaybeReset() {
        try {
            var m = window.app ? window.app.currentMode : null;
            if (m !== lastMode) {
                resetBuffer();
                lastMode = m;
            }
        } catch (_e) {
            resetBuffer();
        }
    }

    function toast(msg, type, title) {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type || 'success', title || 'Zoobastiks');
        } else if (typeof showToast === 'function') {
            showToast(msg, type || 'success', title || 'Zoobastiks');
        }
    }

    function grantCoins(n) {
        if (!cheatsAllowed()) return;
        var auth = window.authModule;
        var u = auth && auth.getCurrentUser && auth.getCurrentUser();
        if (u && auth.addCoins) {
            auth.addCoins(u.uid, n).then(function (res) {
                if (res.success && typeof window.updateUserUI === 'function') {
                    var cu = auth.getCurrentUser();
                    if (cu) window.updateUserUI(cu, cu);
                }
            }).catch(function () {});
        }
    }

    function doLevelUp() {
        if (!cheatsAllowed()) return;
        var L = window.levelModule;
        if (!L || typeof window.applySessionXpAndLevelReward !== 'function') return;
        var curXP = L.getPlayerXP();
        var lv = L.getLevelInfo(curXP).level;
        var need = L.getXPThreshold(lv + 1) - curXP;
        if (need < 1) need = 1;
        window.applySessionXpAndLevelReward(need);
        if (window.app && window.app.pendingLevelUp) {
            var up = window.app.pendingLevelUp;
            window.app.pendingLevelUp = null;
            if (typeof window.showLevelUpSequence === 'function') window.showLevelUpSequence(up);
        }
        if (typeof window.renderLevelBlock === 'function') window.renderLevelBlock();
    }

    function unlockAllLessonsLocal() {
        var stats = window.statsModule;
        if (stats && typeof stats.unlockAllLessonsCheat === 'function') {
            return stats.unlockAllLessonsCheat();
        }
        return 0;
    }

    function refreshAfterGod() {
        var auth = window.authModule;
        var cu = auth && auth.getCurrentUser && auth.getCurrentUser();
        if (cu && typeof window.updateUserUI === 'function') window.updateUserUI(cu, cu);
        if (window.statsModule && typeof window.statsModule.updateDisplay === 'function') {
            window.statsModule.updateDisplay();
        }
    }

    function doGodMode(coins) {
        if (!cheatsAllowed() || godBusy) return;
        godBusy = true;
        var auth = window.authModule;
        var u = auth && auth.getCurrentUser && auth.getCurrentUser();
        if (!u || !u.uid) {
            godBusy = false;
            return;
        }

        unlockAllLessonsLocal();

        var run = auth.applyDevGodUnlock
            ? auth.applyDevGodUnlock(u.uid, coins)
            : Promise.resolve({ success: false, error: 'no_unlock' });

        Promise.resolve(run).then(function (res) {
            if (!res || !res.success) {
                // Fallback: только монеты + локальные уроки
                return auth.addCoins(u.uid, coins).then(function (coinRes) {
                    refreshAfterGod();
                    if (coinRes && coinRes.success) {
                        toast('+5 000 000 монет, уроки открыты (карты - войди с API)', 'success');
                    } else {
                        toast('Чит частично сработал. Проверь вход в аккаунт.', 'info');
                    }
                });
            }
            refreshAfterGod();
            toast('Все уроки и карты открыты, +5 000 000 монет', 'success');
        }).catch(function () {
            toast('Не удалось применить чит', 'error');
        }).then(function () {
            godBusy = false;
        });
    }

    function tryMatch() {
        if (!cheatsAllowed()) return false;
        var i, c;
        for (i = 0; i < CHEATS.length; i++) {
            c = CHEATS[i];
            if (buf.length >= c.code.length && buf.slice(-c.code.length) === c.code) {
                if (c.kind === 'coins') grantCoins(c.amount);
                else if (c.kind === 'level') doLevelUp();
                else if (c.kind === 'god') doGodMode(c.coins || 5000000);
                resetBuffer();
                return true;
            }
        }
        return false;
    }

    document.addEventListener('keydown', function (e) {
        syncModeAndMaybeReset();
        if (!onHome()) return;
        if (!cheatsAllowed()) return;
        if (typingInField()) {
            resetBuffer();
            return;
        }
        if (e.ctrlKey || e.metaKey || e.altKey) {
            resetBuffer();
            return;
        }
        var now = Date.now();
        if (lastTs > 0 && now - lastTs > BUFFER_IDLE_MS) resetBuffer();
        lastTs = now;

        var k = e.key;
        if (k.length !== 1) return;
        var ch = k.toLowerCase();
        if (!/[a-z0-9]/.test(ch)) {
            resetBuffer();
            return;
        }
        buf = (buf + ch).slice(-MAX_BUF);
        tryMatch();
    }, false);

    window.addEventListener('blur', resetBuffer);

    setInterval(syncModeAndMaybeReset, 500);
})();

