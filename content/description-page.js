// Content script for PR Description page (runs on /pull/123, excludes /files)
// All utility functions are inlined since content_scripts can't use ES module imports

(function () {
    'use strict';

    // ── DOM Scraping Functions ─────────────────────────────────────────────────

    function scrapePRTitle() {
        // GitHub 2025/2026 selectors — try multiple approaches
        // Strategy 1: bdi element inside issue title
        const bdi = document.querySelector('bdi.js-issue-title');
        if (bdi) return bdi.textContent.trim();

        // Strategy 2: markdown-title class (newer GitHub)
        const mdTitle = document.querySelector('.markdown-title');
        if (mdTitle) return mdTitle.textContent.trim();

        // Strategy 3: gh-header-title span
        const ghTitle = document.querySelector('.gh-header-title span');
        if (ghTitle) return ghTitle.textContent.trim();

        // Strategy 4: js-issue-title class anywhere
        const jsTitle = document.querySelector('.js-issue-title');
        if (jsTitle) return jsTitle.textContent.trim();

        // Strategy 5: data-testid
        const testId = document.querySelector('[data-testid="issue-title"]');
        if (testId) return testId.textContent.trim();

        // Strategy 6: The big h1 on the page
        const h1 = document.querySelector('h1');
        if (h1) {
            // Extract just the title text, not the PR number
            const clone = h1.cloneNode(true);
            // Remove the PR number span if present
            const numSpan = clone.querySelector('.gh-header-number, .f1-light');
            if (numSpan) numSpan.remove();
            const text = clone.textContent.trim();
            if (text) return text;
        }

        // Strategy 7: document.title fallback (format: "Title · Pull Request #123 · org/repo")
        const docTitle = document.title;
        const titleMatch = docTitle.match(/^(.+?)\s*[·|]\s*Pull Request/);
        if (titleMatch) return titleMatch[1].trim();

        return '(Unknown Title)';
    }

    function scrapePRDescription() {
        // The first .comment-body is typically the PR description
        const commentBodies = document.querySelectorAll('.comment-body');

        // Find the PR description — it's within the first timeline-comment or issue-body
        const issueBody = document.querySelector('.js-comment-body');
        if (issueBody) return issueBody.textContent.trim();

        if (commentBodies.length > 0) return commentBodies[0].textContent.trim();

        // Fallback: data-target
        const mdBody = document.querySelector('[data-target="issue-body.markdown"]');
        if (mdBody) return mdBody.textContent.trim();

        return '(No description provided)';
    }

    function scrapePRAuthor() {
        // Author link near the PR header
        const headerAuthor = document.querySelector('.gh-header-meta .author, .gh-header-meta a.Link--secondary');
        if (headerAuthor) return headerAuthor.textContent.trim();

        // Author in timeline
        const timelineAuthor = document.querySelector('.timeline-comment .author');
        if (timelineAuthor) return timelineAuthor.textContent.trim();

        // Any author class
        const anyAuthor = document.querySelector('.author');
        if (anyAuthor) return anyAuthor.textContent.trim();

        return '(Unknown)';
    }

    function scrapeBranches() {
        // Strategy 1: commit-ref spans (GitHub 2025)
        const commitRefs = document.querySelectorAll('.commit-ref');
        if (commitRefs.length >= 2) {
            return {
                baseBranch: commitRefs[0].textContent.trim(),
                headBranch: commitRefs[1].textContent.trim()
            };
        }

        // Strategy 2: base-ref and head-ref
        const baseRef = document.querySelector('.base-ref');
        const headRef = document.querySelector('.head-ref');
        if (baseRef || headRef) {
            return {
                baseBranch: baseRef ? baseRef.textContent.trim() : '(unknown)',
                headBranch: headRef ? headRef.textContent.trim() : '(unknown)'
            };
        }

        // Strategy 3: Look for "into X from Y" text pattern
        const headerMeta = document.querySelector('.gh-header-meta');
        if (headerMeta) {
            const metaText = headerMeta.textContent;
            const intoFrom = metaText.match(/into\s+(\S+)\s+from\s+(\S+)/);
            if (intoFrom) {
                return { baseBranch: intoFrom[1], headBranch: intoFrom[2] };
            }
        }

        // Strategy 4: CSS selector with span containing branch info
        const branchSpans = document.querySelectorAll('.css-truncate-target[class*="branch"]');
        if (branchSpans.length >= 2) {
            return {
                baseBranch: branchSpans[0].textContent.trim(),
                headBranch: branchSpans[1].textContent.trim()
            };
        }

        return { baseBranch: '(unknown)', headBranch: '(unknown)' };
    }

    function scrapeLabels() {
        const labels = new Set(); // Use Set to avoid duplicates

        // Strategy 1: IssueLabel class
        document.querySelectorAll('.IssueLabel').forEach(el => {
            const text = el.textContent.trim();
            if (text) labels.add(text);
        });

        // Strategy 2: Label elements in sidebar
        document.querySelectorAll('.sidebar-labels .label, [data-testid="label"]').forEach(el => {
            const text = el.textContent.trim();
            if (text) labels.add(text);
        });

        // Strategy 3: Labels in the label section
        document.querySelectorAll('.js-issue-labels .IssueLabel, .labels .IssueLabel').forEach(el => {
            const text = el.textContent.trim();
            if (text) labels.add(text);
        });

        return [...labels];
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

        // Find all timeline comment blocks
        const commentEls = document.querySelectorAll('.timeline-comment');

        // Skip the first one — it's the PR description itself
        commentEls.forEach((el, index) => {
            if (index === 0) return;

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
            url: window.location.href.split('?')[0],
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
