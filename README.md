# PR Review Copier — Chrome Extension

A Chrome Extension (Manifest V3) that copies GitHub Pull Request context — description, comments, and code diffs — into a single, AI-optimized prompt for code review.

## How It Works

1. Open a GitHub PR page (`/pull/123`)
2. Click extension popup → **"Save Description & Comments"**
3. Navigate to the PR Files tab (`/pull/123/files`)
4. Click extension popup → **"Copy Full Review Prompt"**
5. Paste into any AI tool (Claude, ChatGPT, Gemini) for a thorough code review

## Installation

1. Clone or download this repository
2. Open Chrome and go to `chrome://extensions`
3. Enable **Developer mode** (toggle in top right)
4. Click **Load unpacked** and select the `review-ext` folder
5. The extension icon will appear in your toolbar

## What Gets Captured

### From PR Description Page
- PR title, number, author
- Source → target branch info
- Labels
- PR description body
- Discussion comments (up to 10 shown in prompt)

### From PR Files Page
- All visible file diffs (additions, deletions, context)
- File status (added, modified, deleted, renamed)
- Collapsed file detection with warnings
- Binary file detection

## Output Format

The generated prompt includes:
- **PR Metadata** — title, repo, author, branches, labels
- **PR Description** — full description text
- **Discussion** — recent comments from reviewers
- **Code Changes** — formatted diffs for every visible file
- **Review Instructions** — structured template asking for bugs, security issues, performance, code quality, missing tests, and final verdict

## Project Structure

```
review-ext/
├── manifest.json                 # Chrome MV3 manifest
├── popup/
│   ├── popup.html                # Extension popup UI
│   ├── popup.css                 # Dark-themed styling
│   └── popup.js                  # Popup logic (page detection, save/copy flows)
├── content/
│   ├── description-page.js       # Scrapes PR description page
│   └── files-page.js             # Scrapes PR files/diffs page
├── background/
│   └── service-worker.js         # Handles clipboard via scripting API
├── utils/
│   ├── storage.js                # Chrome storage helpers
│   ├── formatter.js              # Builds the AI-ready prompt string
│   └── constants.js              # Shared constants
├── icons/                        # Extension icons (16/32/48/128px)
└── README.md
```

## Permissions

- **activeTab** — Access the current tab to scrape PR content
- **scripting** — Inject clipboard write script into page
- **storage** — Save PR description data between page navigations
- **clipboardWrite** — Write the formatted prompt to clipboard
- **host_permissions** — `https://github.com/*` for content script injection
