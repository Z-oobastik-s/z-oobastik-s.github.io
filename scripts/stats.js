/**
 * Statistics Module
 * localStorage stats — capped history, incremental averages, cached DOM
 */

const STORAGE_KEY = 'typeMasterStats';
const MAX_SESSIONS = 100;

class Statistics {
    constructor() {
        this.data = this.load();
        this._dom = null;
        this._totalLessonsCache = null;
        this._saveTimer = null;
        this._uniqueLessons = this.data.lessonStats
            ? Object.keys(this.data.lessonStats).length
            : 0;
        // Running sum for O(1) average updates
        if (typeof this.data._accuracySum !== 'number') {
            this.data._accuracySum = (this.data.sessions || []).reduce(
                (sum, s) => sum + (Number(s.accuracy) || 0),
                0
            );
        }
    }

    load() {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (stored) {
                const data = JSON.parse(stored);
                if (!Array.isArray(data.sessions)) data.sessions = [];
                // Cap legacy bloated histories
                if (data.sessions.length > MAX_SESSIONS) {
                    data.sessions = data.sessions.slice(-MAX_SESSIONS);
                }
                return data;
            }
        } catch (e) {
            console.error('Failed to load statistics:', e);
        }

        return {
            sessions: [],
            totalTime: 0,
            completedLessons: 0,
            bestSpeed: 0,
            averageAccuracy: 0,
            totalSessions: 0,
            totalCharsTyped: 0,
            lessonStats: {},
            _accuracySum: 0
        };
    }

    save() {
        // Coalesce rapid saves (multiple sessions / UI refresh)
        if (this._saveTimer) clearTimeout(this._saveTimer);
        const self = this;
        this._saveTimer = setTimeout(function () {
            self._saveTimer = null;
            try {
                localStorage.setItem(STORAGE_KEY, JSON.stringify(self.data));
            } catch (e) {
                console.error('Failed to save statistics:', e);
            }
            try {
                if (window.progressSync && typeof window.progressSync.markDirty === 'function') {
                    window.progressSync.markDirty();
                }
            } catch (e) {}
        }, 80);
    }

    /** Flush pending save immediately (e.g. before unload) */
    flushSave() {
        if (this._saveTimer) {
            clearTimeout(this._saveTimer);
            this._saveTimer = null;
        }
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
        } catch (e) {
            console.error('Failed to save statistics:', e);
        }
        try {
            if (window.progressSync && typeof window.progressSync.markDirty === 'function') {
                window.progressSync.markDirty();
            }
        } catch (e) {}
    }

    /** Reload in-memory data after progress-sync applies server state */
    reloadFromStorage() {
        this.data = this.load();
        this._uniqueLessons = this.data.lessonStats
            ? Object.keys(this.data.lessonStats).length
            : 0;
        if (typeof this.data._accuracySum !== 'number') {
            this.data._accuracySum = (this.data.sessions || []).reduce(
                (sum, s) => sum + (Number(s.accuracy) || 0),
                0
            );
        }
        try { this.updateDisplay(); } catch (e) {}
    }

    addSession(sessionData) {
        const session = {
            timestamp: Date.now(),
            speed: sessionData.speed || 0,
            accuracy: sessionData.accuracy || 0,
            time: sessionData.time || 0,
            errors: sessionData.errors || 0,
            mode: sessionData.mode || 'unknown',
            layout: sessionData.layout || 'ru',
            lessonKey: sessionData.lessonKey || null
        };

        this.data.sessions.push(session);
        if (this.data.sessions.length > MAX_SESSIONS) {
            const removed = this.data.sessions.shift();
            this.data._accuracySum -= Number(removed && removed.accuracy) || 0;
        }

        this.data.totalSessions++;
        this.data.totalTime += session.time;
        const charsThisSession = Math.round((session.speed || 0) * (session.time || 0) / 60);
        this.data.totalCharsTyped = (this.data.totalCharsTyped || 0) + charsThisSession;

        this.data._accuracySum = (this.data._accuracySum || 0) + (session.accuracy || 0);
        const n = this.data.sessions.length;
        this.data.averageAccuracy = n > 0 ? Math.round(this.data._accuracySum / n) : 0;

        if (session.mode === 'lesson') {
            this.data.completedLessons++;
            if (session.lessonKey) {
                this.updateLessonStats(session.lessonKey, session);
            }
        }

        if (session.speed > this.data.bestSpeed) {
            this.data.bestSpeed = session.speed;
        }

        this.save();
        this.updateDisplay();
    }

    updateLessonStats(lessonKey, session) {
        if (!this.data.lessonStats) {
            this.data.lessonStats = {};
        }

        const prev = this.data.lessonStats[lessonKey];
        if (!prev || session.accuracy > prev.accuracy) {
            const wasNew = !prev;
            this.data.lessonStats[lessonKey] = {
                completed: true,
                accuracy: session.accuracy,
                speed: session.speed,
                bestTime: session.time,
                timestamp: session.timestamp
            };
            if (wasNew) this._uniqueLessons++;
        }
    }

    getLessonStats(lessonKey) {
        if (!this.data.lessonStats) return null;
        return this.data.lessonStats[lessonKey] || null;
    }

    getTotalLessonsCount() {
        if (typeof LESSONS_DATA === 'undefined') {
            this._totalLessonsCache = null;
            return 0;
        }
        if (this._totalLessonsCache != null) return this._totalLessonsCache;
        let sum = 0;
        const levels = ['beginner', 'medium', 'advanced'];
        for (let i = 0; i < levels.length; i++) {
            const lvl = LESSONS_DATA[levels[i]];
            if (lvl && lvl.lessons) sum += lvl.lessons.length;
        }
        this._totalLessonsCache = sum;
        return sum;
    }

    /** Call after LESSONS_DATA lazy-loads */
    invalidateLessonsCache() {
        this._totalLessonsCache = null;
    }

    _getDom() {
        if (this._dom && this._dom.bestSpeed && document.contains(this._dom.bestSpeed)) {
            return this._dom;
        }
        this._dom = {
            bestSpeed: document.getElementById('bestSpeed'),
            avgAccuracy: document.getElementById('avgAccuracy'),
            completedLessons: document.getElementById('completedLessons'),
            totalLessonsCount: document.getElementById('totalLessonsCount'),
            totalTime: document.getElementById('totalTime'),
            totalSessions: document.getElementById('totalSessions'),
            progressLessonsBar: document.getElementById('progressLessonsBar')
        };
        return this._dom;
    }

    updateDisplay() {
        const d = this._getDom();

        if (d.bestSpeed && d.bestSpeed.textContent !== String(this.data.bestSpeed)) {
            d.bestSpeed.textContent = this.data.bestSpeed;
        }

        const accuracyText = this.data.averageAccuracy + '%';
        if (d.avgAccuracy && d.avgAccuracy.textContent !== accuracyText) {
            d.avgAccuracy.textContent = accuracyText;
        }

        const uniqueLessons = this._uniqueLessons;
        if (d.completedLessons && d.completedLessons.textContent !== String(uniqueLessons)) {
            d.completedLessons.textContent = uniqueLessons;
        }

        const totalLessons = this.getTotalLessonsCount();
        if (d.totalLessonsCount && d.totalLessonsCount.textContent !== String(totalLessons)) {
            d.totalLessonsCount.textContent = totalLessons;
        }

        if (d.progressLessonsBar) {
            const pct = totalLessons > 0
                ? Math.min(100, Math.round((uniqueLessons / totalLessons) * 100))
                : 0;
            const pctStr = pct + '%';
            if (d.progressLessonsBar.style.width !== pctStr) {
                d.progressLessonsBar.style.width = pctStr;
            }
        }

        if (d.totalTime) {
            const minutes = Math.floor(this.data.totalTime / 60);
            const hours = Math.floor(minutes / 60);
            const timeText = hours > 0 ? hours + 'ч' : minutes + 'м';
            if (d.totalTime.textContent !== timeText) {
                d.totalTime.textContent = timeText;
            }
        }

        if (d.totalSessions && d.totalSessions.textContent !== String(this.data.totalSessions)) {
            d.totalSessions.textContent = this.data.totalSessions;
        }
    }

    getRecentSessions(count) {
        count = count || 10;
        return this.data.sessions.slice(-count).reverse();
    }

    getBestSession() {
        if (this.data.sessions.length === 0) return null;
        let best = null;
        for (let i = 0; i < this.data.sessions.length; i++) {
            const session = this.data.sessions[i];
            if (!best || session.speed > best.speed) best = session;
        }
        return best;
    }

    getUniqueLessonsCount() {
        return this._uniqueLessons;
    }

    getTotalWords() {
        return Math.floor((this.data.totalCharsTyped || 0) / 5);
    }

    reset() {
        if (confirm('Вы уверены, что хотите сбросить всю статистику?')) {
            this.data = {
                sessions: [],
                totalTime: 0,
                completedLessons: 0,
                bestSpeed: 0,
                averageAccuracy: 0,
                totalSessions: 0,
                totalCharsTyped: 0,
                lessonStats: {},
                _accuracySum: 0
            };
            this._uniqueLessons = 0;
            this.flushSave();
            this.updateDisplay();
        }
    }
}

const stats = new Statistics();

try {
    window.addEventListener('beforeunload', function () {
        stats.flushSave();
    });
} catch (_e) {}

window.statsModule = stats;

