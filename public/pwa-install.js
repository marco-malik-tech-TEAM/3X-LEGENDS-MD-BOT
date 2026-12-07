'use strict';
(() => {
    const installButton = document.getElementById('installAppBtn');
    const installHelp = document.getElementById('installHelp');
    let deferredPrompt = null;

    const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const setHelp = (text) => {
        if (!installHelp) return;
        installHelp.textContent = text;
        installHelp.hidden = false;
    };

    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        window.addEventListener('load', () => {
            navigator.serviceWorker.register('/service-worker.js', { scope: '/' })
                .catch((error) => console.warn('[PWA] Service worker registration failed:', error));
        });
    }

    if (isStandalone()) {
        if (installButton) installButton.hidden = true;
        return;
    }

    if (isIOS()) {
        if (installButton) {
            installButton.hidden = false;
            installButton.textContent = 'How to add to Home Screen';
        }
        setHelp('In Safari, tap Share, then “Add to Home Screen”. This is a web app shortcut, not an IPA.');
    }

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        deferredPrompt = event;
        if (installButton) {
            installButton.hidden = false;
            installButton.textContent = 'Install app';
        }
        setHelp('Install this dashboard from your browser. The server must be online for bot controls to work.');
    });

    window.addEventListener('appinstalled', () => {
        deferredPrompt = null;
        if (installButton) installButton.hidden = true;
        if (installHelp) installHelp.hidden = true;
    });

    if (installButton) {
        installButton.addEventListener('click', async () => {
            if (deferredPrompt) {
                deferredPrompt.prompt();
                await deferredPrompt.userChoice;
                deferredPrompt = null;
                installButton.hidden = true;
                return;
            }
            if (isIOS()) {
                setHelp('Open this page in Safari → Share → Add to Home Screen. iOS installs the web app shortcut; it does not install an APK.');
            } else {
                setHelp('Open your browser menu and choose “Install app” or “Add to Home screen”. Use HTTPS; bot controls need an internet connection.');
            }
        });
    }
})();
