// Content script for PR Files page (runs on /pull/123/files*)
// All utility functions are inlined since content_scripts can't use ES module imports

(function () {
    'use strict';

    // ── Diff Scraping Functions ────────────────────────────────────────────────

    function scrapeFileDiffs() {
        // Try multiple selectors for file containers
        let fileEls = document.querySelectorAll('.file[id^="diff-"]');
        if (fileEls.length === 0) fileEls = document.querySelectorAll('.file');
        if (fileEls.length === 0) fileEls = document.querySelectorAll('[data-tagsearch-path]');
        if (fileEls.length === 0) fileEls = document.querySelectorAll('.js-file');

        const files = [];
        let collapsedCount = 0;
        let totalAdditions = 0;
        let totalDeletions = 0;

        fileEls.forEach(fileEl => {
            // Get file path - try multiple approaches
            const filePath = getFilePath(fileEl);

            // Check if collapsed (diff not loaded)
            const isCollapsed = !!fileEl.querySelector('.load-diff-button')
                || !!fileEl.querySelector('[data-hydro-click*="load_diff"]')
                || !!fileEl.querySelector('button[data-action*="load"]');

            if (isCollapsed) {
                collapsedCount++;
                files.push({ filePath, status: 'collapsed', diffLines: [], additions: 0, deletions: 0 });
                return;
            }

            // Check if binary file
            const isBinary = !!fileEl.querySelector('.binary-diff')
                || !!fileEl.querySelector('[data-file-type="binary"]')
                || (fileEl.textContent.includes('Binary file') && !fileEl.querySelector('table'));

            if (isBinary) {
                files.push({ filePath, status: 'binary', diffLines: [], additions: 0, deletions: 0 });
                return;
            }

            // Detect file status
            let status = detectFileStatus(fileEl);

            // Scrape diff lines using multiple strategies
            const { diffLines, additions, deletions } = scrapeDiffLines(fileEl);

            totalAdditions += additions;
            totalDeletions += deletions;

            files.push({ filePath, status, additions, deletions, diffLines });
        });

        return { files, collapsedCount, totalAdditions, totalDeletions };
    }

    function getFilePath(fileEl) {
        // Strategy 1: data-tagsearch-path attribute
        const tagsearch = fileEl.querySelector('[data-tagsearch-path]');
        if (tagsearch) return tagsearch.getAttribute('data-tagsearch-path');

        // Strategy 2: data-path attribute
        const dataPath = fileEl.querySelector('[data-path]');
        if (dataPath) return dataPath.getAttribute('data-path');

        // Strategy 3: File info link text
        const linkPrimary = fileEl.querySelector('.file-info .Link--primary, .file-info a, .file-header a[title]');
        if (linkPrimary) {
            const title = linkPrimary.getAttribute('title') || linkPrimary.textContent.trim();
            if (title) return title;
        }

        // Strategy 4: Clipboard copy button value
        const copyBtn = fileEl.querySelector('clipboard-copy[value], [data-clipboard-text]');
        if (copyBtn) {
            return copyBtn.getAttribute('value') || copyBtn.getAttribute('data-clipboard-text') || '(unknown file)';
        }

        // Strategy 5: Try any anchor that looks like a file path
        const anchors = fileEl.querySelectorAll('a');
        for (const a of anchors) {
            const text = a.textContent.trim();
            if (text.includes('/') || text.includes('.')) {
                return text;
            }
        }

        return '(unknown file)';
    }

    function detectFileStatus(fileEl) {
        // Check aria labels
        if (fileEl.querySelector('[aria-label*="added"], [aria-label*="new file"]')) return 'added';
        if (fileEl.querySelector('[aria-label*="deleted"]')) return 'deleted';
        if (fileEl.querySelector('[aria-label*="renamed"]')) return 'renamed';

        // Check badge/label text
        const badges = fileEl.querySelectorAll('.Label, .label, .file-badge, .diffstat, [class*="badge"], [class*="label"]');
        for (const badge of badges) {
            const text = badge.textContent.toLowerCase().trim();
            if (text.includes('added') || text.includes('new')) return 'added';
            if (text.includes('deleted') || text.includes('removed')) return 'deleted';
            if (text.includes('renamed')) return 'renamed';
        }

        // Check the file header text content
        const headerText = fileEl.querySelector('.file-header')?.textContent?.toLowerCase() || '';
        if (headerText.includes('added') || headerText.includes('new file')) return 'added';
        if (headerText.includes('deleted')) return 'deleted';
        if (headerText.includes('renamed') || headerText.includes('→')) return 'renamed';

        return 'modified';
    }

    function scrapeDiffLines(fileEl) {
        const diffLines = [];
        let additions = 0;
        let deletions = 0;

        // Strategy 1: Standard diff table with blob-code classes
        const rows = fileEl.querySelectorAll('table tr, .diff-table tr');

        if (rows.length > 0) {
            rows.forEach(row => {
                // Skip non-code rows
                if (row.classList.contains('inline-comments') ||
                    row.classList.contains('js-expandable-line') ||
                    row.querySelector('.blob-num-expandable')) {
                    return;
                }

                // Try to find code cells with standard classes
                const addCell = row.querySelector('.blob-code-addition .blob-code-inner, td.blob-code-addition');
                const delCell = row.querySelector('.blob-code-deletion .blob-code-inner, td.blob-code-deletion');
                const ctxCell = row.querySelector('.blob-code-context .blob-code-inner, td.blob-code-context');

                if (addCell) {
                    const text = extractCodeText(addCell);
                    diffLines.push({ type: 'add', text });
                    additions++;
                } else if (delCell) {
                    const text = extractCodeText(delCell);
                    diffLines.push({ type: 'del', text });
                    deletions++;
                } else if (ctxCell) {
                    const text = extractCodeText(ctxCell);
                    diffLines.push({ type: 'ctx', text });
                } else {
                    // Fallback: check for + / - prefixes or background colors
                    const codeCells = row.querySelectorAll('td.blob-code, td[class*="blob-code"]');
                    codeCells.forEach(cell => {
                        const className = cell.className || '';
                        const text = extractCodeText(cell);

                        if (!text && !cell.textContent.trim()) return;

                        if (className.includes('addition') || cell.style.backgroundColor?.includes('green')) {
                            diffLines.push({ type: 'add', text });
                            additions++;
                        } else if (className.includes('deletion') || cell.style.backgroundColor?.includes('red')) {
                            diffLines.push({ type: 'del', text });
                            deletions++;
                        } else if (text) {
                            diffLines.push({ type: 'ctx', text });
                        }
                    });
                }
            });
        }

        // Strategy 2: If no lines found, try raw text extraction from diff content
        if (diffLines.length === 0) {
            const diffContent = fileEl.querySelector('.js-file-content, .data, .diff-view');
            if (diffContent) {
                const allCodeLines = diffContent.querySelectorAll('[data-code-marker], .blob-code-inner');
                allCodeLines.forEach(el => {
                    const marker = el.getAttribute('data-code-marker') || '';
                    const text = el.textContent;

                    if (marker === '+') {
                        diffLines.push({ type: 'add', text });
                        additions++;
                    } else if (marker === '-') {
                        diffLines.push({ type: 'del', text });
                        deletions++;
                    } else {
                        diffLines.push({ type: 'ctx', text });
                    }
                });
            }
        }

        // Strategy 3: Last resort — get raw text and parse + / - prefixes
        if (diffLines.length === 0) {
            const pre = fileEl.querySelector('pre, code');
            if (pre) {
                const lines = pre.textContent.split('\n');
                lines.forEach(line => {
                    if (line.startsWith('+') && !line.startsWith('+++')) {
                        diffLines.push({ type: 'add', text: line.substring(1) });
                        additions++;
                    } else if (line.startsWith('-') && !line.startsWith('---')) {
                        diffLines.push({ type: 'del', text: line.substring(1) });
                        deletions++;
                    } else if (line.startsWith(' ')) {
                        diffLines.push({ type: 'ctx', text: line.substring(1) });
                    }
                });
            }
        }

        return { diffLines, additions, deletions };
    }

    function extractCodeText(cell) {
        // Prefer .blob-code-inner if it exists within the cell
        const inner = cell.querySelector('.blob-code-inner');
        if (inner) return inner.textContent;
        return cell.textContent;
    }

    // ── Summary (lightweight scan without full diff text) ──────────────────────

    function getFilesSummary() {
        let fileEls = document.querySelectorAll('.file[id^="diff-"]');
        if (fileEls.length === 0) fileEls = document.querySelectorAll('.file');
        if (fileEls.length === 0) fileEls = document.querySelectorAll('[data-tagsearch-path]');

        let total = fileEls.length;
        let collapsedCount = 0;
        let totalAdditions = 0;
        let totalDeletions = 0;

        fileEls.forEach(fileEl => {
            const isCollapsed = !!fileEl.querySelector('.load-diff-button')
                || !!fileEl.querySelector('button[data-action*="load"]');

            if (isCollapsed) {
                collapsedCount++;
                return;
            }

            // Try diffstat text first
            const diffstat = fileEl.querySelector('.diffstat');
            if (diffstat) {
                const text = diffstat.textContent;
                const addMatch = text.match(/(\d+)\s*addition/);
                const delMatch = text.match(/(\d+)\s*deletion/);
                if (addMatch) { totalAdditions += parseInt(addMatch[1], 10); return; }
                if (delMatch) { totalDeletions += parseInt(delMatch[1], 10); return; }
            }

            // Count DOM elements — try multiple selectors
            const adds = fileEl.querySelectorAll('.blob-code-addition, [data-code-marker="+"]').length;
            const dels = fileEl.querySelectorAll('.blob-code-deletion, [data-code-marker="-"]').length;
            totalAdditions += adds;
            totalDeletions += dels;
        });

        return { total, collapsedCount, totalAdditions, totalDeletions };
    }

    // ── Message Listener ──────────────────────────────────────────────────────

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'SCRAPE_FILES') {
            try {
                const data = scrapeFileDiffs();
                sendResponse({ success: true, data });
            } catch (err) {
                console.error('PR Review Copier: File scrape failed', err);
                sendResponse({ success: false, error: err.message });
            }
        }

        if (message.action === 'GET_FILES_SUMMARY') {
            try {
                const data = getFilesSummary();
                sendResponse({ success: true, data });
            } catch (err) {
                console.error('PR Review Copier: Summary failed', err);
                sendResponse({ success: false, error: err.message });
            }
        }

        return true; // Keep channel open for async
    });

    console.log('PR Review Copier: Files page content script loaded.');
})();
