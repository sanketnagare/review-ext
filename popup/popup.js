// Popup script for PR Review Copier
// All utility functions inlined (no ES module imports in popup loaded via manifest)

(function () {
    'use strict';

    // ── Inlined Storage Helpers ───────────────────────────────────────────────

    const STORAGE_KEY_PREFIX = 'pr_review_copier_';

    async function savePRData(prUrl, data) {
        const key = STORAGE_KEY_PREFIX + prUrl;
        await chrome.storage.local.set({ [key]: data });
    }

    async function loadPRData(prUrl) {
        const key = STORAGE_KEY_PREFIX + prUrl;
        const result = await chrome.storage.local.get(key);
        return result[key] || null;
    }

    async function clearPRData(prUrl) {
        const key = STORAGE_KEY_PREFIX + prUrl;
        await chrome.storage.local.remove(key);
    }

    async function getAllSavedPRs() {
        const all = await chrome.storage.local.get(null);
        const prs = [];
        for (const [key, value] of Object.entries(all)) {
            if (key.startsWith(STORAGE_KEY_PREFIX)) {
                const prUrl = key.replace(STORAGE_KEY_PREFIX, '');
                prs.push({ prUrl, ...value });
            }
        }
        // Sort by savedAt descending (newest first)
        prs.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
        return prs;
    }

    function getBasePRUrl(fullUrl) {
        try {
            const url = new URL(fullUrl);
            const match = url.pathname.match(/^(\/[^/]+\/[^/]+\/pull\/\d+)/);
            return match ? `https://github.com${match[1]}` : null;
        } catch {
            return null;
        }
    }

    // ── Inlined Formatter ─────────────────────────────────────────────────────

    function buildReviewPrompt(descriptionData, filesData) {
        const lines = [];

        lines.push('════════════════════════════════════════════════════════');
        lines.push('                    PR REVIEW REQUEST                   ');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('');

        if (descriptionData) {
            lines.push(`📌 PR TITLE: ${descriptionData.title}`);
            lines.push('');
            lines.push('🔗 PR INFO:');
            lines.push(`   Repository : ${descriptionData.repo}`);
            lines.push(`   PR Number  : #${descriptionData.prNumber}`);
            lines.push(`   Author     : ${descriptionData.author}`);
            lines.push(`   Branch     : ${descriptionData.headBranch} → ${descriptionData.baseBranch}`);
            if (descriptionData.labels && descriptionData.labels.length > 0) {
                lines.push(`   Labels     : ${descriptionData.labels.join(', ')}`);
            }
            lines.push(`   URL        : ${descriptionData.url}`);
            lines.push('');

            lines.push('📝 PR DESCRIPTION:');
            lines.push('──────────────────────────────────────────────────────');
            lines.push(descriptionData.description || '(No description provided)');
            lines.push('──────────────────────────────────────────────────────');
            lines.push('');

            if (descriptionData.comments && descriptionData.comments.length > 0) {
                const MAX_COMMENTS = 10;
                const shownComments = descriptionData.comments.slice(0, MAX_COMMENTS);
                lines.push(`💬 PR DISCUSSION (${descriptionData.comments.length} comment${descriptionData.comments.length > 1 ? 's' : ''}):`);
                lines.push('──────────────────────────────────────────────────────');
                shownComments.forEach(c => {
                    lines.push(`[${c.author}]: ${c.body}`);
                    lines.push('');
                });
                if (descriptionData.comments.length > MAX_COMMENTS) {
                    lines.push(`... and ${descriptionData.comments.length - MAX_COMMENTS} more comments not shown.`);
                }
                lines.push('──────────────────────────────────────────────────────');
                lines.push('');
            }
        } else {
            lines.push('⚠️  PR DESCRIPTION: Not captured. (Visit PR main page and save description first.)');
            lines.push('');
        }

        lines.push('════════════════════════════════════════════════════════');
        lines.push('                     CODE CHANGES                       ');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('');

        if (filesData) {
            const { files, collapsedCount } = filesData;
            const visibleFiles = files.filter(f => f.status !== 'collapsed');

            lines.push(`Total Files Changed: ${files.length} | Visible: ${visibleFiles.length} | Collapsed (not captured): ${collapsedCount}`);
            lines.push('');

            visibleFiles.forEach((file, index) => {
                const statusIcon = {
                    added: '✅ NEW FILE',
                    deleted: '❌ DELETED',
                    renamed: '🔄 RENAMED',
                    modified: '✏️  MODIFIED',
                    binary: '📦 BINARY'
                }[file.status] || '✏️  MODIFIED';

                lines.push('────────────────────────────────────────────────────────');
                lines.push(`📄 FILE ${index + 1}/${visibleFiles.length}: ${file.filePath}`);
                lines.push(`   Status: ${statusIcon} | +${file.additions || 0} additions | -${file.deletions || 0} deletions`);
                lines.push('');

                if (file.diffLines) {
                    file.diffLines.forEach(line => {
                        if (line.type === 'add') {
                            lines.push(`+ ${line.text}`);
                        } else if (line.type === 'del') {
                            lines.push(`- ${line.text}`);
                        } else {
                            lines.push(`  ${line.text}`);
                        }
                    });
                }

                lines.push('');
            });

            if (collapsedCount > 0) {
                lines.push(`⚠️  NOTE: ${collapsedCount} file(s) had collapsed diffs and are NOT included above.`);
                lines.push('    Please expand them on the GitHub Files page and copy again for full coverage.');
                lines.push('');
            }
        } else {
            lines.push('⚠️  No file diffs captured.');
            lines.push('');
        }

        lines.push('════════════════════════════════════════════════════════');
        lines.push('                  REVIEW INSTRUCTIONS                   ');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('');
        lines.push('You are a senior software engineer performing a pull request code review.');
        lines.push('Based on the PR description, discussion, and code changes above, provide:');
        lines.push('');
        lines.push('1. 📋 SUMMARY       - What does this PR do in plain English?');
        lines.push('2. � CRITICAL BUGS - Focus intensely on edge cases, logical flaws, or critical bugs that could occur.');
        lines.push('3. 🔒 SECURITY      - Any vulnerabilities, injection risks, or unsafe patterns?');
        lines.push('4. ⚡ PERFORMANCE   - Any inefficiencies, N+1 queries, or unnecessary computations?');
        lines.push('5. 🧹 CODE QUALITY  - Naming clarity, DRY violations, readability, missing comments?');
        lines.push('6. 🏁 VERDICT       - Approve / Request Changes / Needs Discussion');
        lines.push('');
        lines.push('Be specific. Reference exact file names and code snippets when giving feedback.');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('                  TEAM GUIDELINES                       ');
        lines.push('════════════════════════════════════════════════════════');
        lines.push('Please rigorously evaluate the PR against these specific team patterns and rules:');
        lines.push('');
        lines.push('1. Code Patterns:');
        lines.push('   - Move things to constants, do not hardcode values, and use modular code.');
        lines.push('   - Do you really need the for loop? (Prefer modern syntax where possible).');
        lines.push('   - Is the code written with modern syntax?');
        lines.push('   - Are the variable names understandable by themselves?');
        lines.push('');
        lines.push('2. Architecture & Logic:');
        lines.push('   - Think how to make the code generic.');
        lines.push('   - Check if there are packages available to do the task at hand.');
        lines.push('   - Think about better ways to write the logic. Evaluate all options and suggest the most optimal logic.');
        lines.push('');
        lines.push('3. Branch Naming Standard:');
        lines.push('   - Verify that the branch name strictly follows one of these formats:');
        lines.push('     * feature/<jira-id>');
        lines.push('     * refactor/<jira-id>');
        lines.push('     * chore/<jira-id>');
        lines.push('════════════════════════════════════════════════════════');

        return lines.join('\n');
    }

    // ── UI Helpers ────────────────────────────────────────────────────────────

    let previousStateId = null; // Track which state to go back to

    function showState(stateId) {
        document.querySelectorAll('.state').forEach(el => el.classList.add('hidden'));
        document.getElementById(stateId)?.classList.remove('hidden');
    }

    function getCurrentTab() {
        return new Promise(resolve => {
            chrome.tabs.query({ active: true, currentWindow: true }, tabs => resolve(tabs[0]));
        });
    }

    function detectPageType(url) {
        if (!url || !url.includes('github.com')) return 'not-pr';
        if (url.match(/\/pull\/\d+\/files/)) return 'files';
        if (url.match(/\/pull\/\d+/)) return 'description';
        return 'not-pr';
    }

    // Reliable clipboard copy — works directly from popup context
    async function copyToClipboard(text) {
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            // Fallback: textarea + execCommand
            const textarea = document.createElement('textarea');
            textarea.value = text;
            textarea.style.position = 'fixed';
            textarea.style.opacity = '0';
            document.body.appendChild(textarea);
            textarea.select();
            document.execCommand('copy');
            document.body.removeChild(textarea);
        }
    }

    // Ensure content script is injected, inject programmatically if needed
    async function ensureContentScript(tab, pageType) {
        const scriptFile = pageType === 'files'
            ? 'content/files-page.js'
            : 'content/description-page.js';

        try {
            await chrome.tabs.sendMessage(tab.id, { action: 'PING' });
        } catch {
            console.log('PR Review Copier: Content script not found, injecting...');
            await chrome.scripting.executeScript({
                target: { tabId: tab.id },
                files: [scriptFile]
            });
            await new Promise(resolve => setTimeout(resolve, 200));
        }
    }

    // Send message to content script with auto-injection fallback
    async function sendMessageWithRetry(tab, pageType, message) {
        try {
            const response = await chrome.tabs.sendMessage(tab.id, message);
            return response;
        } catch {
            await ensureContentScript(tab, pageType);
            const response = await chrome.tabs.sendMessage(tab.id, message);
            return response;
        }
    }

    // ── Main Logic ────────────────────────────────────────────────────────────

    async function init() {
        showState('state-loading');

        const tab = await getCurrentTab();
        if (!tab || !tab.url) {
            showState('state-not-pr');
            previousStateId = 'state-not-pr';
            return;
        }

        const pageType = detectPageType(tab.url);
        const basePRUrl = getBasePRUrl(tab.url);

        if (pageType === 'not-pr' || !basePRUrl) {
            showState('state-not-pr');
            previousStateId = 'state-not-pr';
            return;
        }

        if (pageType === 'description') {
            showState('state-description-page');
            previousStateId = 'state-description-page';
            await initDescriptionPage(tab, basePRUrl, pageType);
        }

        if (pageType === 'files') {
            showState('state-files-page');
            previousStateId = 'state-files-page';
            await initFilesPage(tab, basePRUrl, pageType);
        }

        // Set up Saved PRs button
        initSavedPRs();
    }

    // ── Description Page ──────────────────────────────────────────────────────

    async function initDescriptionPage(tab, basePRUrl, pageType) {
        // Check if already saved
        const existing = await loadPRData(basePRUrl);
        if (existing) {
            document.getElementById('desc-saved-badge').classList.remove('hidden');
            document.getElementById('desc-pr-title').textContent = existing.title;
        }

        document.getElementById('btn-save-description').addEventListener('click', async () => {
            const btn = document.getElementById('btn-save-description');
            btn.disabled = true;
            btn.textContent = 'Saving...';

            try {
                const response = await sendMessageWithRetry(tab, pageType, { action: 'SCRAPE_DESCRIPTION' });

                if (response && response.success) {
                    await savePRData(basePRUrl, response.data);
                    document.getElementById('desc-pr-title').textContent = response.data.title;

                    // Update the saved badge
                    const badge = document.getElementById('desc-saved-badge');
                    badge.textContent = `✅ Saved: PR #${response.data.prNumber}`;
                    badge.classList.remove('hidden');

                    const status = document.getElementById('desc-status');
                    status.textContent = `✅ Saved! ${response.data.comments.length} comment(s) captured.`;
                    status.classList.remove('hidden');
                    btn.textContent = '💾 Re-save Description & Comments';
                    btn.disabled = false;
                } else {
                    throw new Error('Scrape failed');
                }
            } catch (err) {
                console.error('PR Review Copier: Save failed', err);
                const status = document.getElementById('desc-status');
                status.textContent = '❌ Failed to save. Refresh the page and try again.';
                status.classList.remove('hidden');
                btn.disabled = false;
                btn.textContent = '💾 Save Description & Comments';
            }
        });
    }

    // ── Files Page ────────────────────────────────────────────────────────────

    async function initFilesPage(tab, basePRUrl, pageType) {
        const descStatusEl = document.getElementById('files-desc-status');
        const copyBtn = document.getElementById('btn-copy-prompt');
        const summaryEl = document.getElementById('files-summary');

        const savedDesc = await loadPRData(basePRUrl);

        if (savedDesc) {
            descStatusEl.textContent = `✅ Description saved for PR #${savedDesc.prNumber}`;
            descStatusEl.classList.add('badge-success');
            descStatusEl.classList.remove('badge-warning');
        } else {
            descStatusEl.innerHTML = '⚠️ <strong>Mismatched / Missing PR:</strong> Go to <em>this</em> PR\'s Conversation tab to save its description first.';
            descStatusEl.classList.add('badge-warning');
            descStatusEl.classList.remove('badge-success');
        }
        descStatusEl.classList.remove('hidden');

        // Ask content script for file summary (with auto-injection fallback)
        try {
            const response = await sendMessageWithRetry(tab, pageType, { action: 'GET_FILES_SUMMARY' });
            if (response && response.success) {
                summaryEl.classList.remove('hidden');
                document.getElementById('files-count').textContent =
                    `📄 ${response.data.total} files | +${response.data.totalAdditions} -${response.data.totalDeletions}`;

                if (response.data.collapsedCount > 0) {
                    const warn = document.getElementById('files-collapsed-warning');
                    warn.textContent = `⚠️ ${response.data.collapsedCount} file(s) collapsed — expand for full capture`;
                    warn.classList.remove('hidden');
                }

                // ONLY enable if we have the description for THIS PR
                if (savedDesc) {
                    copyBtn.disabled = false;
                }
            }
        } catch (err) {
            console.error('PR Review Copier: Summary failed', err);
            document.getElementById('files-status').textContent = '❌ Could not detect files. Refresh and try again.';
            document.getElementById('files-status').classList.remove('hidden');
        }

        // Copy button click handler
        copyBtn.addEventListener('click', async () => {
            copyBtn.disabled = true;
            copyBtn.textContent = 'Copying...';

            try {
                const filesResponse = await sendMessageWithRetry(tab, pageType, { action: 'SCRAPE_FILES' });

                if (!filesResponse || !filesResponse.success) throw new Error('File scrape failed');

                const savedDescData = await loadPRData(basePRUrl);
                const prompt = buildReviewPrompt(savedDescData, filesResponse.data);

                await copyToClipboard(prompt);

                document.getElementById('copy-success').classList.remove('hidden');
                copyBtn.textContent = '✅ Copied!';

                setTimeout(() => {
                    document.getElementById('copy-success').classList.add('hidden');
                    copyBtn.textContent = '📋 Copy Full Review Prompt';
                    copyBtn.disabled = false;
                }, 3000);
            } catch (err) {
                console.error('PR Review Copier: Copy failed', err);
                document.getElementById('files-status').textContent = '❌ Copy failed. Try again.';
                document.getElementById('files-status').classList.remove('hidden');
                copyBtn.disabled = false;
                copyBtn.textContent = '📋 Copy Full Review Prompt';
            }
        });
    }

    // ── Saved PRs List ──────────────────────────────────────────────────────

    function initSavedPRs() {
        const showBtn = document.getElementById('btn-show-saved');
        const backBtn = document.getElementById('btn-back');

        showBtn.addEventListener('click', async () => {
            previousStateId = document.querySelector('.state:not(.hidden)')?.id || 'state-not-pr';
            showState('state-saved-prs');
            await renderSavedPRs();
        });

        backBtn.addEventListener('click', () => {
            showState(previousStateId || 'state-not-pr');
        });
    }

    async function renderSavedPRs() {
        const listEl = document.getElementById('saved-prs-list');
        const prs = await getAllSavedPRs();

        if (prs.length === 0) {
            listEl.innerHTML = '<p class="saved-prs-empty">No saved PRs yet. Go to a PR page and save the description.</p>';
            return;
        }

        listEl.innerHTML = '';

        prs.forEach(pr => {
            const item = document.createElement('div');
            item.className = 'saved-pr-item';

            const number = document.createElement('span');
            number.className = 'saved-pr-number';
            number.textContent = `#${pr.prNumber || '?'}`;

            const details = document.createElement('div');
            details.className = 'saved-pr-details';

            const title = document.createElement('a');
            title.className = 'saved-pr-title';
            title.textContent = pr.title || '(Untitled)';
            title.href = '#';
            title.title = 'Open PR in new tab';
            title.addEventListener('click', (e) => {
                e.preventDefault();
                chrome.tabs.create({ url: pr.url || pr.prUrl });
            });

            const repo = document.createElement('div');
            repo.className = 'saved-pr-repo';
            repo.textContent = pr.repo || '';

            details.appendChild(title);
            details.appendChild(repo);

            const actions = document.createElement('div');
            actions.className = 'saved-pr-actions';

            const copyBtn = document.createElement('button');
            copyBtn.className = 'saved-pr-action-btn copy-btn';
            copyBtn.textContent = '📋';
            copyBtn.title = 'Copy PR Description Only';
            copyBtn.addEventListener('click', async (e) => {
                e.stopPropagation();

                // Build prompt using ONLY description data, passing null for file data
                const prompt = buildReviewPrompt(pr, null);
                await copyToClipboard(prompt);

                const originalText = copyBtn.textContent;
                copyBtn.textContent = '✅';
                setTimeout(() => { copyBtn.textContent = originalText; }, 2000);
            });

            const deleteBtn = document.createElement('button');
            deleteBtn.className = 'saved-pr-action-btn delete-btn';
            deleteBtn.textContent = '✕';
            deleteBtn.title = 'Remove saved PR';
            deleteBtn.addEventListener('click', async (e) => {
                e.stopPropagation();
                await clearPRData(pr.prUrl);
                await renderSavedPRs(); // Re-render the list
            });

            actions.appendChild(copyBtn);
            actions.appendChild(deleteBtn);

            item.appendChild(number);
            item.appendChild(details);
            item.appendChild(actions);

            listEl.appendChild(item);
        });
    }

    // ── Init ──────────────────────────────────────────────────────────────────
    init();
})();
