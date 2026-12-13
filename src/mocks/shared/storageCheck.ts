// Blocked browser storage – ONE FILE, KEPT IDENTICAL IN BOTH REPOS (ego_ERP_local and ego_CRM_local,
// src/mocks/shared/; `check:shared` compares them). No bundler globals.
//
// Why: with cookies / site data blocked, every access to localStorage throws a SecurityError. The demo keeps all its
// data there (and the browser then usually refuses the mock service worker too), so instead of a white screen or empty
// pages each app checks once before starting and, when storage is blocked, shows a notice in place of the app.

/** True when localStorage can be read (it throws a SecurityError when the browser blocks site data). */
export const isStorageAvailable = (): boolean => {
    try {
        window.localStorage.getItem('ego-demo:storageCheck');
        return true;
    } catch {
        return false;
    }
};

// Both languages: the chosen language is kept in the very storage that is blocked.
const NOTICE = [
    {
        lang: 'uk',
        title: 'Демо не може зберігати дані',
        text: 'Демо зберігає свої дані в сховищі браузера, а браузер його блокує (наприклад, заблоковані файли cookie). '
            + 'Дозвольте файли cookie та дані сайту для цієї сторінки й перезавантажте її.',
    },
    {
        lang: 'en',
        title: 'The demo cannot store its data',
        text: 'The demo keeps its data in browser storage, and the browser blocks it (for example, cookies are blocked). '
            + 'Allow cookies and site data for this page and reload it.',
    },
];

/** Shows the notice in place of the app (in `container`, the app's root element). */
export const showStorageNotice = (container: HTMLElement): void => {
    const card = document.createElement('div');
    card.setAttribute('role', 'alert');
    Object.assign(card.style, {
        boxSizing: 'border-box',
        width: 'calc(100% - 32px)',
        maxWidth: '560px',
        margin: '64px auto',
        padding: '24px',
        borderRadius: '12px',
        background: '#FFFFFF',
        color: '#2F2038',
        fontFamily: 'inherit',
        lineHeight: '1.5',
        boxShadow: '0 4px 16px rgba(0, 0, 0, 0.12)',
    });

    NOTICE.forEach(({ lang, title, text }, index) => {
        const block = document.createElement('div');
        block.lang = lang;
        if (index > 0) {
            block.style.marginTop = '20px';
            block.style.paddingTop = '20px';
            block.style.borderTop = '1px solid #E4DDEA';
        }
        const heading = document.createElement('h2');
        heading.textContent = title;
        Object.assign(heading.style, { margin: '0 0 8px', fontSize: '18px', color: '#2F2038' });
        const paragraph = document.createElement('p');
        paragraph.textContent = text;
        // set on the text itself: the ERP's global `p, span { color }` would override an inherited colour
        Object.assign(paragraph.style, { margin: '0', fontSize: '14px', color: '#2F2038' });
        block.append(heading, paragraph);
        card.append(block);
    });

    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Перезавантажити / Reload';
    Object.assign(button.style, {
        marginTop: '20px',
        padding: '10px 16px',
        border: 'none',
        borderRadius: '6px',
        background: '#2F2038',
        color: '#FFFFFF',
        fontSize: '14px',
        fontWeight: '600',
        cursor: 'pointer',
    });
    button.addEventListener('click', () => window.location.reload());
    card.append(button);

    container.replaceChildren(card);
};
