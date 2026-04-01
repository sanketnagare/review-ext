// Background service worker for PR Review Copier
// Handles clipboard writing via chrome.scripting.executeScript (MV3 pattern)

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'COPY_TO_CLIPBOARD') {
        chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
            const tab = tabs[0];
            if (!tab) {
                sendResponse({ success: false, error: 'No active tab found' });
                return;
            }

            try {
                await chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    func: (text) => {
                        navigator.clipboard.writeText(text)
                            .then(() => console.log('PR Review Copier: Copied to clipboard'))
                            .catch(err => console.error('PR Review Copier: Clipboard write failed:', err));
                    },
                    args: [message.text]
                });
                sendResponse({ success: true });
            } catch (err) {
                console.error('PR Review Copier: Script injection failed:', err);
                sendResponse({ success: false, error: err.message });
            }
        });
        return true; // Keep channel open for async response
    }
});

console.log('PR Review Copier: Service worker loaded.');
