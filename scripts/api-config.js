/**
 * Backend API URL — modern config.
 * Local → http://localhost:3000
 * Prod  → same-origin '' (nginx /api → Node)
 */
(() => {
    const host = window.location.hostname;
    const isLocal =
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host === '' ||
        window.location.protocol === 'file:';

    if (window.ZOOB_FORCE_LOCAL_AUTH) {
        window.API_BASE_URL = null;
        window.ZOOB_API_ENABLED = false;
        return;
    }

    window.API_BASE_URL = isLocal ? 'http://localhost:3000' : '';
    window.ZOOB_API_ENABLED = true;
})();

