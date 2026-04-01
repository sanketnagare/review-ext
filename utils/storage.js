// Storage helpers for PR Review Copier
// These functions are also inlined into popup.js since content_scripts can't use ES imports

const STORAGE_KEY_PREFIX = 'pr_review_copier_';

// Save PR description data, keyed by PR URL
async function savePRData(prUrl, data) {
    const key = STORAGE_KEY_PREFIX + prUrl;
    await chrome.storage.local.set({ [key]: data });
}

// Load PR description data for a given PR URL
async function loadPRData(prUrl) {
    const key = STORAGE_KEY_PREFIX + prUrl;
    const result = await chrome.storage.local.get(key);
    return result[key] || null;
}

// Clear data for a specific PR
async function clearPRData(prUrl) {
    const key = STORAGE_KEY_PREFIX + prUrl;
    await chrome.storage.local.remove(key);
}

// Get base PR URL from any PR subpage
// e.g. /org/repo/pull/123/files → /org/repo/pull/123
function getBasePRUrl(fullUrl) {
    try {
        const url = new URL(fullUrl);
        const match = url.pathname.match(/^(\/[^/]+\/[^/]+\/pull\/\d+)/);
        return match ? `https://github.com${match[1]}` : null;
    } catch {
        return null;
    }
}
