/**
 * Sync XP / streak / achievements / backgrounds / key heatmap / client stats
 * between localStorage and /api/users/:uid/progress
 */
(function () {
    var PUSH_MS = 600;
    var pushTimer = null;
    var pushing = false;
    var pendingForce = false;
    var applying = false;
    var lastSyncedUid = null;

    var KEYS = {
        xp: 'zoobastiks_player_xp',
        streak: 'zoobastiks_streak',
        achievements: 'typeMasterAchievements',
        achievementsSelected: 'typeMasterAchievementsSelected',
        bgUnlocked: 'zoobastiks_unlocked_backgrounds',
        bgDark: 'zoobastiks_selected_bg_dark',
        bgLight: 'zoobastiks_selected_bg_light',
        keyErrors: 'zoob_key_errors',
        stats: 'typeMasterStats'
    };

    function useApi() {
        if (typeof window === 'undefined') return false;
        if (window.API_BASE_URL === null || window.ZOOB_FORCE_LOCAL_AUTH) return false;
        if (window.ZOOB_API_ENABLED === true) return true;
        return !!(window.API_BASE_URL && String(window.API_BASE_URL).trim() !== '');
    }

    function getToken() {
        try { return localStorage.getItem('zwebsitesimulator_token'); } catch (e) { return null; }
    }

    function getUid() {
        try {
            var u = window.authModule && window.authModule.getCurrentUser
                ? window.authModule.getCurrentUser()
                : null;
            if (!u) {
                var raw = localStorage.getItem('zwebsitesimulator_current_user');
                u = raw ? JSON.parse(raw) : null;
            }
            return u && u.uid ? u.uid : null;
        } catch (e) {
            return null;
        }
    }

    function lsGet(key, fallback) {
        try {
            var v = localStorage.getItem(key);
            return v == null ? fallback : v;
        } catch (e) {
            return fallback;
        }
    }

    function lsSet(key, value) {
        try {
            if (value == null) localStorage.removeItem(key);
            else localStorage.setItem(key, value);
        } catch (e) {}
    }

    function collectLocal() {
        var streak = { lastDate: '', count: 0 };
        try {
            var raw = lsGet(KEYS.streak, null);
            if (raw) streak = JSON.parse(raw);
        } catch (e) {}

        var unlocked = [];
        try {
            unlocked = JSON.parse(lsGet(KEYS.achievements, '[]') || '[]');
            if (!Array.isArray(unlocked)) unlocked = [];
        } catch (e) { unlocked = []; }

        var bgUnlocked = [];
        try {
            bgUnlocked = JSON.parse(lsGet(KEYS.bgUnlocked, '[]') || '[]');
            if (!Array.isArray(bgUnlocked)) bgUnlocked = [];
        } catch (e) { bgUnlocked = []; }

        var keyErrors = {};
        try {
            keyErrors = JSON.parse(lsGet(KEYS.keyErrors, '{}') || '{}');
            if (!keyErrors || typeof keyErrors !== 'object') keyErrors = {};
        } catch (e) { keyErrors = {}; }

        var clientStats = null;
        try {
            var sraw = lsGet(KEYS.stats, null);
            if (sraw) clientStats = JSON.parse(sraw);
        } catch (e) { clientStats = null; }

        return {
            playerXp: Math.max(0, parseInt(lsGet(KEYS.xp, '0'), 10) || 0),
            streak: {
                lastDate: streak.lastDate || '',
                count: Math.max(0, parseInt(streak.count, 10) || 0),
                freezeWeekUsed: streak.freezeWeekUsed || undefined
            },
            achievements: {
                unlocked: unlocked,
                selected: lsGet(KEYS.achievementsSelected, null) || null
            },
            backgrounds: {
                unlocked: bgUnlocked,
                selectedDark: lsGet(KEYS.bgDark, '') || '',
                selectedLight: lsGet(KEYS.bgLight, '') || ''
            },
            keyErrors: keyErrors,
            clientStats: clientStats
        };
    }

    function fromUser(user) {
        if (!user) return null;
        return {
            playerXp: Math.max(0, Number(user.playerXp) || 0),
            streak: user.streak && typeof user.streak === 'object'
                ? user.streak
                : { lastDate: '', count: 0 },
            achievements: user.achievements && typeof user.achievements === 'object'
                ? {
                    unlocked: Array.isArray(user.achievements.unlocked) ? user.achievements.unlocked : [],
                    selected: user.achievements.selected || null
                }
                : { unlocked: [], selected: null },
            backgrounds: user.backgrounds && typeof user.backgrounds === 'object'
                ? {
                    unlocked: Array.isArray(user.backgrounds.unlocked) ? user.backgrounds.unlocked : [],
                    selectedDark: user.backgrounds.selectedDark || '',
                    selectedLight: user.backgrounds.selectedLight || ''
                }
                : { unlocked: [], selectedDark: '', selectedLight: '' },
            keyErrors: user.keyErrors && typeof user.keyErrors === 'object' ? user.keyErrors : {},
            clientStats: user.clientStats && typeof user.clientStats === 'object' ? user.clientStats : null
        };
    }

    function unionIds(a, b) {
        var seen = Object.create(null);
        var out = [];
        (a || []).concat(b || []).forEach(function (id) {
            id = String(id);
            if (!id || seen[id]) return;
            seen[id] = 1;
            out.push(id);
        });
        return out;
    }

    function mergeKeyErrors(a, b) {
        var out = {};
        var keys = Object.keys(a || {}).concat(Object.keys(b || {}));
        for (var i = 0; i < keys.length; i++) {
            var k = keys[i];
            out[k] = Math.max(Number((a && a[k]) || 0), Number((b && b[k]) || 0));
        }
        return out;
    }

    function mergeClientStats(local, server) {
        if (!local) return server;
        if (!server) return local;
        var sessions = [];
        var seen = Object.create(null);
        function addSessions(arr) {
            (arr || []).forEach(function (s) {
                var key = (s.timestamp || 0) + ':' + (s.speed || 0) + ':' + (s.mode || '');
                if (seen[key]) return;
                seen[key] = 1;
                sessions.push(s);
            });
        }
        addSessions(server.sessions);
        addSessions(local.sessions);
        sessions.sort(function (x, y) { return (x.timestamp || 0) - (y.timestamp || 0); });
        if (sessions.length > 100) sessions = sessions.slice(-100);

        var lessonStats = Object.assign({}, server.lessonStats || {}, local.lessonStats || {});
        // Prefer better per-lesson bests
        Object.keys(lessonStats).forEach(function (k) {
            var L = (local.lessonStats && local.lessonStats[k]) || {};
            var S = (server.lessonStats && server.lessonStats[k]) || {};
            lessonStats[k] = {
                bestSpeed: Math.max(Number(L.bestSpeed) || 0, Number(S.bestSpeed) || 0),
                bestAccuracy: Math.max(Number(L.bestAccuracy) || 0, Number(S.bestAccuracy) || 0),
                attempts: Math.max(Number(L.attempts) || 0, Number(S.attempts) || 0)
            };
        });

        return {
            sessions: sessions,
            totalTime: Math.max(Number(local.totalTime) || 0, Number(server.totalTime) || 0),
            completedLessons: Math.max(Number(local.completedLessons) || 0, Number(server.completedLessons) || 0),
            bestSpeed: Math.max(Number(local.bestSpeed) || 0, Number(server.bestSpeed) || 0),
            averageAccuracy: Math.max(Number(local.averageAccuracy) || 0, Number(server.averageAccuracy) || 0),
            totalSessions: Math.max(Number(local.totalSessions) || 0, Number(server.totalSessions) || 0),
            totalCharsTyped: Math.max(Number(local.totalCharsTyped) || 0, Number(server.totalCharsTyped) || 0),
            lessonStats: lessonStats
        };
    }

    function mergeProgress(local, server) {
        if (!server) return local;
        if (!local) return server;
        var streakLocal = local.streak || {};
        var streakServer = server.streak || {};
        var streak;
        if ((streakLocal.count || 0) === (streakServer.count || 0)) {
            streak = (streakLocal.lastDate || '') >= (streakServer.lastDate || '') ? streakLocal : streakServer;
        } else {
            streak = (streakLocal.count || 0) > (streakServer.count || 0) ? streakLocal : streakServer;
        }
        return {
            playerXp: Math.max(local.playerXp || 0, server.playerXp || 0),
            streak: streak,
            achievements: {
                unlocked: unionIds(local.achievements && local.achievements.unlocked, server.achievements && server.achievements.unlocked),
                selected: (local.achievements && local.achievements.selected)
                    || (server.achievements && server.achievements.selected)
                    || null
            },
            backgrounds: {
                unlocked: unionIds(local.backgrounds && local.backgrounds.unlocked, server.backgrounds && server.backgrounds.unlocked),
                selectedDark: (server.backgrounds && server.backgrounds.selectedDark)
                    || (local.backgrounds && local.backgrounds.selectedDark)
                    || '',
                selectedLight: (server.backgrounds && server.backgrounds.selectedLight)
                    || (local.backgrounds && local.backgrounds.selectedLight)
                    || ''
            },
            keyErrors: mergeKeyErrors(local.keyErrors, server.keyErrors),
            clientStats: mergeClientStats(local.clientStats, server.clientStats)
        };
    }

    function applyLocal(progress) {
        if (!progress) return;
        applying = true;
        try {
            lsSet(KEYS.xp, String(Math.max(0, Math.floor(progress.playerXp || 0))));
            lsSet(KEYS.streak, JSON.stringify(progress.streak || { lastDate: '', count: 0 }));
            lsSet(KEYS.achievements, JSON.stringify((progress.achievements && progress.achievements.unlocked) || []));
            lsSet(KEYS.achievementsSelected, (progress.achievements && progress.achievements.selected) || null);
            lsSet(KEYS.bgUnlocked, JSON.stringify((progress.backgrounds && progress.backgrounds.unlocked) || []));
            lsSet(KEYS.bgDark, (progress.backgrounds && progress.backgrounds.selectedDark) || '');
            lsSet(KEYS.bgLight, (progress.backgrounds && progress.backgrounds.selectedLight) || '');
            lsSet(KEYS.keyErrors, JSON.stringify(progress.keyErrors || {}));
            if (progress.clientStats) {
                lsSet(KEYS.stats, JSON.stringify(progress.clientStats));
                if (window.statsModule && typeof window.statsModule.reloadFromStorage === 'function') {
                    window.statsModule.reloadFromStorage();
                } else if (window.statsModule) {
                    try {
                        window.statsModule.data = progress.clientStats;
                    } catch (e) {}
                }
            }
        } finally {
            applying = false;
        }
    }

    async function apiFetch(path, options) {
        if (window.authModule && typeof window.authModule.apiFetch === 'function') {
            return window.authModule.apiFetch(path, options);
        }
        var base = (window.API_BASE_URL || '').replace(/\/$/, '');
        var headers = Object.assign({ 'Content-Type': 'application/json' }, (options && options.headers) || {});
        var token = getToken();
        if (token) headers.Authorization = 'Bearer ' + token;
        var res = await fetch(base + path, Object.assign({}, options || {}, { headers: headers }));
        var data = {};
        try { data = await res.json(); } catch (e) {}
        if (!res.ok) {
            var err = new Error((data && data.error) || res.statusText);
            err.status = res.status;
            err.data = data;
            throw err;
        }
        return data;
    }

    async function pushNow() {
        if (!useApi() || applying) return;
        var uid = getUid();
        var token = getToken();
        if (!uid || !token) return;
        if (pushing) {
            pendingForce = true;
            return;
        }
        pushing = true;
        try {
            var payload = collectLocal();
            var data = await apiFetch('/api/users/' + encodeURIComponent(uid) + '/progress', {
                method: 'PUT',
                body: JSON.stringify(payload)
            });
            if (data && data.user) {
                lastSyncedUid = uid;
                // Keep local auth cache in sync with progress fields
                try {
                    var cur = localStorage.getItem('zwebsitesimulator_current_user');
                    if (cur) {
                        var u = JSON.parse(cur);
                        u.playerXp = data.user.playerXp;
                        u.streak = data.user.streak;
                        u.achievements = data.user.achievements;
                        u.backgrounds = data.user.backgrounds;
                        u.keyErrors = data.user.keyErrors;
                        u.clientStats = data.user.clientStats;
                        localStorage.setItem('zwebsitesimulator_current_user', JSON.stringify(u));
                    }
                } catch (e) {}
            }
        } catch (e) {
            // ignore transient errors; next dirty will retry
        } finally {
            pushing = false;
            if (pendingForce) {
                pendingForce = false;
                schedulePush(true);
            }
        }
    }

    function schedulePush(force) {
        if (!useApi() || applying) return;
        if (!getUid() || !getToken()) return;
        if (force) {
            if (pushTimer) {
                clearTimeout(pushTimer);
                pushTimer = null;
            }
            pushNow();
            return;
        }
        if (pushTimer) return;
        pushTimer = setTimeout(function () {
            pushTimer = null;
            pushNow();
        }, PUSH_MS);
    }

    function markDirty() {
        schedulePush(false);
    }

    async function onAuthUser(user) {
        if (!useApi()) return;
        if (!user || !user.uid) {
            lastSyncedUid = null;
            return;
        }
        var local = collectLocal();
        var server = fromUser(user);
        var hasServerProgress =
            (server.playerXp || 0) > 0 ||
            (server.streak && server.streak.count > 0) ||
            (server.achievements && server.achievements.unlocked && server.achievements.unlocked.length) ||
            (server.backgrounds && server.backgrounds.unlocked && server.backgrounds.unlocked.length) ||
            (server.clientStats && server.clientStats.totalSessions > 0);

        var merged = mergeProgress(local, server);
        applyLocal(merged);

        // Always push merged so guest local progress lands in DB on first login
        await pushNow();
        lastSyncedUid = user.uid;

        // Refresh UI bits that depend on storage
        try {
            if (window.achievementsModule && typeof window.achievementsModule.render === 'function') {
                window.achievementsModule.render('achievementsBlock');
            }
            if (typeof window.applyBackgroundToPage === 'function') {
                window.applyBackgroundToPage();
            }
            if (typeof window.updateStreakBadge === 'function') {
                window.updateStreakBadge();
            } else if (typeof window.updateHeaderStats === 'function') {
                window.updateHeaderStats();
            }
        } catch (e) {}
    }

    // Hook auth when available
    function bindAuth() {
        if (!window.authModule || typeof window.authModule.onAuthStateChange !== 'function') return false;
        window.authModule.onAuthStateChange(function (user) {
            onAuthUser(user);
        });
        return true;
    }

    if (!bindAuth()) {
        var tries = 0;
        var t = setInterval(function () {
            tries++;
            if (bindAuth() || tries > 40) clearInterval(t);
        }, 100);
    }

    window.addEventListener('beforeunload', function () {
        if (pushTimer) {
            clearTimeout(pushTimer);
            pushTimer = null;
        }
        // best-effort sync via keepalive
        if (!useApi() || applying) return;
        var uid = getUid();
        var token = getToken();
        if (!uid || !token) return;
        try {
            var payload = JSON.stringify(collectLocal());
            var base = (window.API_BASE_URL || '').replace(/\/$/, '');
            if (navigator.sendBeacon) {
                var blob = new Blob([payload], { type: 'application/json' });
                // sendBeacon can't set Authorization — fall through to sync XHR
            }
            var xhr = new XMLHttpRequest();
            xhr.open('PUT', base + '/api/users/' + encodeURIComponent(uid) + '/progress', false);
            xhr.setRequestHeader('Content-Type', 'application/json');
            xhr.setRequestHeader('Authorization', 'Bearer ' + token);
            xhr.send(payload);
        } catch (e) {}
    });

    window.progressSync = {
        markDirty: markDirty,
        schedulePush: schedulePush,
        pushNow: pushNow,
        collectLocal: collectLocal,
        applyLocal: applyLocal,
        onAuthUser: onAuthUser
    };
})();
