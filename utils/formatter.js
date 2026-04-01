// Prompt formatter for PR Review Copier
// This function is also inlined into popup.js since content_scripts can't use ES imports

function buildReviewPrompt(descriptionData, filesData) {
    const lines = [];

    // ── HEADER ──────────────────────────────────────────────────────────
    lines.push('════════════════════════════════════════════════════════');
    lines.push('                    PR REVIEW REQUEST                   ');
    lines.push('════════════════════════════════════════════════════════');
    lines.push('');

    // ── PR METADATA ─────────────────────────────────────────────────────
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

        // ── DESCRIPTION ───────────────────────────────────────────────────
        lines.push('📝 PR DESCRIPTION:');
        lines.push('──────────────────────────────────────────────────────');
        lines.push(descriptionData.description || '(No description provided)');
        lines.push('──────────────────────────────────────────────────────');
        lines.push('');

        // ── COMMENTS ──────────────────────────────────────────────────────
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

    // ── CODE CHANGES ────────────────────────────────────────────────────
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

            // Format diff lines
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

    // ── REVIEW INSTRUCTIONS ─────────────────────────────────────────────
    lines.push('════════════════════════════════════════════════════════');
    lines.push('                  REVIEW INSTRUCTIONS                   ');
    lines.push('════════════════════════════════════════════════════════');
    lines.push('');
    lines.push('You are a senior software engineer performing a pull request code review.');
    lines.push('Based on the PR description, discussion, and code changes above, provide:');
    lines.push('');
    lines.push('1. 📋 SUMMARY       - What does this PR do in plain English?');
    lines.push('2. 🐛 BUGS          - Any logical errors, broken edge cases, or incorrect assumptions?');
    lines.push('3. 🔒 SECURITY      - Any vulnerabilities, injection risks, or unsafe patterns?');
    lines.push('4. ⚡ PERFORMANCE   - Any inefficiencies, N+1 queries, or unnecessary computations?');
    lines.push('5. 🧹 CODE QUALITY  - Naming clarity, DRY violations, readability, missing comments?');
    lines.push('6. ✅ MISSING TESTS - Are there untested edge cases or missing test coverage?');
    lines.push('7. 🏁 VERDICT       - Approve / Request Changes / Needs Discussion');
    lines.push('');
    lines.push('Be specific. Reference exact file names and code snippets when giving feedback.');
    lines.push('════════════════════════════════════════════════════════');

    return lines.join('\n');
}
