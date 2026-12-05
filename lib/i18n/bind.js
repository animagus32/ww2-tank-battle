// Shared by the ES module exhibits and reference sheets opened directly from disk.
function annotatedEnglish(value, node, attribute) {
    if (!/\p{Script=Han}/u.test(value)) return value;
    const element = attribute ? node : node.parentElement;
    const translation = element.getAttribute(attribute ? 'data-en-' + attribute : 'data-en');
    return translation == null ? value : value.replace(value.trim(), () => translation);
}

window.installFleetLanguage = function (english = annotatedEnglish) {
    const root = document.documentElement;
    const toggle = document.querySelector('[data-language-switch]');
    const storageKey = 'ww2-fleet.language';
    const offline = location.protocol === 'file:';
    const attributes = ['alt', 'title', 'aria-label', 'aria-description', 'aria-valuetext', 'placeholder', 'label'];
    const excluded = 'script, style, noscript, svg, [translate="no"], [data-language-switch]';
    const originals = new WeakMap();
    let language;

    function preferredLanguage() {
        if (offline) {
            const linked = new URL(location.href).searchParams.get('lang');
            if (linked === 'en' || linked === 'zh-CN') return linked;
        }
        try { return localStorage.getItem(storageKey) === 'en' ? 'en' : 'zh-CN'; }
        catch { return 'zh-CN'; }
    }

    function localize(node, key, value) {
        const fields = originals.get(node);
        const last = fields?.get(key);
        const source = last?.shown === value ? last.source : value;
        const shown = language === 'en' ? english(source, node, key) : source;
        if (shown !== value) {
            if (key) node.setAttribute(key, shown);
            else node.data = shown;
        }
        if (source !== shown) {
            if (!fields) originals.set(node, new Map());
            originals.get(node).set(key, {source, shown});
        } else {
            fields?.delete(key);
        }
    }

    // Browsers can give each file its own storage area. Carry the selection through
    // local exhibit links as well, preserving the model query and camera fragment.
    function localLink(link) {
        const href = link.getAttribute('href');
        if (!href || href.startsWith('#')) return;
        const target = new URL(href, location.href);
        if (target.protocol !== 'file:' || !target.pathname.endsWith('.html')) return;
        if (target.searchParams.get('lang') === language) return;
        target.searchParams.set('lang', language);
        link.setAttribute('href', href.split(/[?#]/)[0] + target.search + target.hash);
    }

    function visit(node) {
        if (node.nodeType === Node.TEXT_NODE) {
            localize(node, '', node.data);
            return;
        }
        if (node.nodeType !== Node.ELEMENT_NODE || node.matches(excluded)) return;
        for (const key of attributes) {
            if (node.hasAttribute(key)) localize(node, key, node.getAttribute(key));
        }
        if (offline && node.matches('a[href]')) localLink(node);
        for (const child of node.childNodes) visit(child);
    }

    const observer = new MutationObserver(records => {
        for (const {type, target, addedNodes, attributeName} of records) {
            const parent = target.nodeType === Node.TEXT_NODE ? target.parentElement : target;
            if (!parent?.isConnected || parent.closest(excluded)) continue;
            if (type === 'childList') {
                for (const child of addedNodes) if (child.isConnected) visit(child);
            } else if (type === 'characterData') {
                visit(target);
            } else if (attributeName === 'href') {
                if (target.matches('a')) localLink(target);
            } else if (target.hasAttribute(attributeName)) {
                localize(target, attributeName, target.getAttribute(attributeName));
            }
        }
    });

    function setLanguage(next) {
        if (next === language) return;
        const previous = language;
        observer.disconnect();
        language = next;
        root.lang = next;
        toggle.lang = next === 'en' ? 'zh-CN' : 'en';
        toggle.textContent = next === 'en' ? '中文' : 'English';
        toggle.setAttribute('aria-label', next === 'en' ? '切换至中文' : 'Switch to English');
        toggle.hidden = false;
        if (next === 'en' || previous === 'en') visit(root);
        else if (offline) document.querySelectorAll('a[href]').forEach(localLink);
        // Chinese is the native copy. Only file links need observing in that mode.
        if (next === 'en' || offline) {
            observer.observe(root, {
                subtree: true, childList: true, characterData: next === 'en',
                attributeFilter: [...(next === 'en' ? attributes : []), ...(offline ? ['href'] : [])],
            });
        }
        document.dispatchEvent(new Event('fleetlanguagechange'));
    }

    toggle.addEventListener('click', () => {
        const next = language === 'en' ? 'zh-CN' : 'en';
        try { localStorage.setItem(storageKey, next); } catch { /* Storage may be disabled. */ }
        if (offline) {
            const url = new URL(location.href);
            url.searchParams.set('lang', next);
            try { history.replaceState(history.state, '', url); } catch { /* File URL restrictions vary. */ }
        }
        setLanguage(next);
    });
    window.addEventListener('pageshow', event => {
        if (event.persisted) setLanguage(preferredLanguage());
    });
    window.addEventListener('storage', event => {
        if (!offline && (event.key === storageKey || event.key === null)) setLanguage(preferredLanguage());
    });
    setLanguage(preferredLanguage());
};

if (document.currentScript?.hasAttribute('data-language-page')) window.installFleetLanguage();
