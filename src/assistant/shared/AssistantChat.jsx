// Demo build: the AI assistant's chat panel, shared by the ERP and the CRM (identical in both repos).
// Plain React hooks only (React 18 in the CRM, 19 in the ERP); no bundler globals. Each app's wrapper passes in
// the assistant URL, its lookups, `t`, how to open a link and its accent colour.
//
// A round button in the bottom-right corner opens the panel; the chat is kept for the tab (sessionStorage) and
// survives moving between pages. Answers are plain text; links under them are the app's own routes.

import React, { useEffect, useId, useRef, useState } from 'react';
import { askAssistant, AssistantError, MAX_QUESTION } from './assistantClient';
import styles from './AssistantChat.module.scss';

const MAX_KEPT = 30;

const readChat = (key) => {
    try {
        const list = JSON.parse(sessionStorage.getItem(key) || '[]');
        return Array.isArray(list) ? list.filter((m) => m && typeof m.text === 'string') : [];
    } catch {
        return [];
    }
};

const BotIcon = () => (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 5.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-9l-4.5 3.5v-3.5H4A1.5 1.5 0 0 1 2.5 16V7A1.5 1.5 0 0 1 4 5.5z" />
        <path d="M12 8.5l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z" fill="currentColor" stroke="none" />
    </svg>
);
const CloseIcon = () => (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
    </svg>
);
const SendIcon = () => (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 12l16-8-6 16-2.5-6.5z" />
    </svg>
);
const ClearIcon = () => (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13" />
    </svg>
);

/**
 * Props: url (the function), app ('crm' | 'erp'), lang, role, t, runTool(name, args) → {result, links},
 * resolveLink(link) → route or null, navigate(route), suggestions [text], subtitle, storageKey,
 * style – CSS custom properties: --assistant-accent, --assistant-z, --assistant-phone-bottom.
 */
const AssistantChat = ({ url, app, lang, role, t, runTool, resolveLink, navigate, suggestions = [], subtitle, storageKey, style }) => {
    const uid = useId();
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState(() => readChat(storageKey));
    const [input, setInput] = useState('');
    const [pending, setPending] = useState(false);
    const inputRef = useRef(null);
    const endRef = useRef(null);
    const buttonRef = useRef(null);

    useEffect(() => {
        try {
            sessionStorage.setItem(storageKey, JSON.stringify(messages.slice(-MAX_KEPT)));
        } catch { /* storage full or blocked: the chat just isn't kept */ }
    }, [messages, storageKey]);

    // Keep the newest message in view.
    useEffect(() => {
        if (open) endRef.current?.scrollIntoView({ block: 'end' });
    }, [messages, pending, open]);

    useEffect(() => {
        if (open) requestAnimationFrame(() => inputRef.current?.focus());
    }, [open]);

    const close = () => {
        setOpen(false);
        buttonRef.current?.focus();
    };

    const errorText = (kind) => ({
        limit: t('Забагато питань за годину – спробуйте трохи згодом.'),
        daily: t('На сьогодні питання до помічника закінчились – спробуйте завтра.'),
        busy: t('Помічник зараз перевантажений – спробуйте ще раз за хвилину.'),
        expired: t('Відповідь забрала забагато часу – спробуйте ще раз.'),
        network: t('Немає зв’язку з помічником – перевірте інтернет.'),
    }[kind] || t('Помічник зараз недоступний – спробуйте пізніше.'));

    const ask = async (question) => {
        const text = question.trim().slice(0, MAX_QUESTION);
        if (!text || pending) return;
        const next = [...messages, { role: 'user', text }];
        setMessages(next);
        setInput('');
        setPending(true);
        try {
            const history = next.filter((m) => !m.error).map(({ role: who, text: body }) => ({ role: who, text: body }));
            const answer = await askAssistant({ url, app, lang, role, messages: history, runTool });
            const seen = new Set();
            const links = answer.links
                .map((link) => ({ label: String(link?.label ?? '').slice(0, 80), path: resolveLink(link) }))
                .filter((link) => link.label && typeof link.path === 'string' && link.path.startsWith('/') && !link.path.startsWith('//'))
                .filter((link) => !seen.has(link.path) && seen.add(link.path))
                .slice(0, 4);
            setMessages((list) => [...list, { role: 'assistant', text: answer.text, links }]);
        } catch (error) {
            const kind = error instanceof AssistantError ? error.kind : 'unavailable';
            setMessages((list) => [...list, { role: 'assistant', text: errorText(kind), error: true }]);
        } finally {
            setPending(false);
            requestAnimationFrame(() => inputRef.current?.focus());
        }
    };

    const openLink = (path) => {
        navigate(path);
        // on a phone the panel covers the page
        if (window.matchMedia('(max-width: 1023px)').matches) setOpen(false);
    };

    return (
        <div className={styles.assistant} style={style}>
            {open && (
                <section
                    id={`${uid}-panel`}
                    className={styles.panel}
                    role="dialog"
                    aria-labelledby={`${uid}-title`}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') close();
                    }}
                >
                    <header className={styles.header}>
                        <span className={styles.headerIcon}><BotIcon /></span>
                        <div className={styles.headerText}>
                            <h2 id={`${uid}-title`}>{t('Помічник')}</h2>
                            {subtitle && <p>{subtitle}</p>}
                        </div>
                        {messages.length > 0 && (
                            <button type="button" className={styles.iconButton} onClick={() => setMessages([])}
                                aria-label={t('Очистити розмову')} title={t('Очистити розмову')} disabled={pending}>
                                <ClearIcon />
                            </button>
                        )}
                        <button type="button" className={styles.iconButton} onClick={close} aria-label={t('Закрити')} title={t('Закрити')}>
                            <CloseIcon />
                        </button>
                    </header>

                    <div className={styles.messages} aria-live="polite">
                        {messages.length === 0 && (
                            <div className={styles.intro}>
                                <p>{t('Привіт! Я відповідаю за даними цього демо і довідкою. Спробуйте:')}</p>
                                <div className={styles.suggestions}>
                                    {suggestions.map((s) => (
                                        <button key={s} type="button" onClick={() => ask(s)}>{s}</button>
                                    ))}
                                </div>
                            </div>
                        )}
                        {messages.map((m, i) => (
                            <div key={i} className={`${styles.row} ${m.role === 'user' ? styles.mine : ''}`}>
                                <div className={`${styles.bubble} ${m.role === 'user' ? styles.user : ''} ${m.error ? styles.error : ''}`}>
                                    <p>{m.text}</p>
                                    {m.links?.length > 0 && (
                                        <div className={styles.links}>
                                            {m.links.map((l) => (
                                                <button key={l.path} type="button" onClick={() => openLink(l.path)}>{l.label}</button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                        {pending && (
                            <p className={styles.thinking}>
                                <span className={styles.dots} aria-hidden="true"><i /><i /><i /></span>
                                {t('Шукаю відповідь…')}
                            </p>
                        )}
                        <div ref={endRef} />
                    </div>

                    <form
                        className={styles.form}
                        onSubmit={(e) => {
                            e.preventDefault();
                            ask(input);
                        }}
                    >
                        <div className={styles.inputRow}>
                            <textarea
                                ref={inputRef}
                                value={input}
                                onChange={(e) => setInput(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        ask(input);
                                    }
                                }}
                                rows={2}
                                maxLength={MAX_QUESTION}
                                aria-label={t('Ваше питання')}
                                placeholder={t('Ваше питання…')}
                            />
                            <button type="submit" className={styles.send} disabled={pending || !input.trim()} aria-label={t('Надіслати')} title={t('Надіслати')}>
                                <SendIcon />
                            </button>
                        </div>
                        <p className={styles.notice}>{t('Відповідає безкоштовна модель Google Gemini. Усі дані в демо вигадані.')}</p>
                    </form>
                </section>
            )}

            <button
                ref={buttonRef}
                type="button"
                className={`${styles.toggle} ${open ? styles.toggleOpen : ''}`}
                onClick={() => (open ? close() : setOpen(true))}
                aria-expanded={open}
                aria-controls={open ? `${uid}-panel` : undefined}
                aria-label={open ? t('Закрити помічника') : t('Запитати помічника')}
                title={open ? t('Закрити помічника') : t('Запитати помічника')}
            >
                {open ? <CloseIcon /> : <BotIcon />}
            </button>
        </div>
    );
};

export default AssistantChat;
