// Content script for PR Description page (runs on /pull/123, excludes /files)
// All utility functions are inlined since content_scripts can't use ES module imports

(function () {
    'use strict';

    // ── DOM Scraping Functions ─────────────────────────────────────────────────

    function scrapePRTitle() {
        const el = document.querySelector('.js-issue-title');
        if (el) return el.textContent.trim();

        const titleEl = document.querySelector('[data-target="issue-header.title"]');
        if (titleEl) return titleEl.textContent.trim();

        // Fallback: h1 with bolder class
        const h1 = document.querySelector('h1.gh-header-title .js-issue-title');
        if (h1) return h1.textContent.trim();

        // Final fallback
        const anyTitle = document.querySelector('bdi.js-issue-title, .gh-header-title span');
        return anyTitle ? anyTitle.textContent.trim() : '(Unknown Title)';
    }

    function scrapePRDescription() {
        // The first .comment-body is always the PR description
        const descBody = document.querySelector('.comment-body');
        if (descBody) return descBody.textContent.trim();

        // Fallback
        const mdBody = document.querySelector('[data-target="issue-body.markdown"]');
        if (mdBody) return mdBody.textContent.trim();

        return '(No description provided)';
    }

    function scrapePRAuthor() {
        // Author is in the first timeline comment
        const authorEl = document.querySelector('.timeline-comment .author');
        if (authorEl) return authorEl.textContent.trim();

        // Fallback: look for author link in header area
        const headerAuthor = document.querySelector('.gh-header-meta .author');
        if (headerAuthor) return headerAuthor.textContent.trim();

        return '(Unknown)';
    }

    function scrapeBranches() {
        const baseRef = document.querySelector('.base-ref');
        const headRef = document.querySelector('.head-ref');

        return {
            baseBranch: baseRef ? baseRef.textContent.trim() : '(unknown)',
            headBranch: headRef ? headRef.textContent.trim() : '(unknown)'
        };
    }

    function scrapeLabels() {
        const labelEls = document.querySelectorAll('.IssueLabel');
        const labels = [];
        labelEls.forEach(el => {
            const text = el.textContent.trim();
            if (text) labels.push(text);
        });
        return labels;
    }

    function scrapePRNumber() {
        // Extract from URL: /org/repo/pull/123
        const match = window.location.pathname.match(/\/pull\/(\d+)/);
        return match ? match[1] : '(unknown)';
    }

    function scrapeRepo() {
        // Extract from URL: /org/repo/pull/...
        const match = window.location.pathname.match(/^\/([^/]+\/[^/]+)\/pull/);
        return match ? match[1] : '(unknown)';
    }

    function scrapeComments() {
        const comments = [];
        const commentEls = document.querySelectorAll('.timeline-comment');

        // Skip the first one — it's the PR description itself
        commentEls.forEach((el, index) => {
            if (index === 0) return; // Skip PR description

            const authorEl = el.querySelector('.author');
            const bodyEl = el.querySelector('.comment-body');

            if (authorEl && bodyEl) {
                const author = authorEl.textContent.trim();
                const body = bodyEl.textContent.trim();
                if (body) {
                    comments.push({ author, body });
                }
            }
        });

        return comments;
    }

    // ── Main Scrape Function ──────────────────────────────────────────────────

    function scrapeDescriptionPage() {
        const branches = scrapeBranches();

        return {
            prNumber: scrapePRNumber(),
            title: scrapePRTitle(),
            repo: scrapeRepo(),
            author: scrapePRAuthor(),
            baseBranch: branches.baseBranch,
            headBranch: branches.headBranch,
            labels: scrapeLabels(),
            description: scrapePRDescription(),
            comments: scrapeComments(),
            url: window.location.href.split('?')[0], // Strip query params
            savedAt: new Date().toISOString()
        };
    }

    // ── Message Listener ──────────────────────────────────────────────────────

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'SCRAPE_DESCRIPTION') {
            try {
                const data = scrapeDescriptionPage();
                sendResponse({ success: true, data });
            } catch (err) {
                console.error('PR Review Copier: Scrape failed', err);
                sendResponse({ success: false, error: err.message });
            }
        }
        return true; // Keep channel open for async
    });

    console.log('PR Review Copier: Description page content script loaded.');
})();
