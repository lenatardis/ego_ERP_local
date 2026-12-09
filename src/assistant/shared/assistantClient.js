// Demo build: the AI assistant's question loop, shared by the ERP and the CRM (identical in both repos).
// No bundler globals here (no import.meta.env / process.env): each app's wrapper passes in what differs.
//
// A question goes to the assistant function (ego_assistant, POST /api/chat). It answers with text, or with tool
// calls: those run here, in the browser, against the app's own mock API (`runTool`), and their results go back
// with the state and round token the function issued – until it answers (at most a few rounds).

const MAX_STEPS = 6;
const TIMEOUT_MS = 60_000;
/** The function's caps: a result ≤ 4000 characters, 12 messages, a question ≤ 500. */
const MAX_RESULT = 3800;
const HISTORY = 10;
export const MAX_QUESTION = 500;

const VISITOR_KEY = 'ego-demo:assistantVisitor';

export class AssistantError extends Error {
    constructor(kind) {
        super(kind);
        // limit | daily | busy | expired | unavailable | network
        this.kind = kind;
    }
}

/** A random id for the per-visitor limit, kept in localStorage (shared by both apps). */
export const visitorId = () => {
    try {
        const stored = localStorage.getItem(VISITOR_KEY);
        if (stored && /^[A-Za-z0-9_-]{16,64}$/.test(stored)) return stored;
    } catch { /* storage blocked: a new id each time */ }
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(24));
    const id = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
    try {
        localStorage.setItem(VISITOR_KEY, id);
    } catch { /* ignore */ }
    return id;
};

/** A tool result within the function's size cap: lines are dropped from the end. */
const fit = (result) => {
    let value = result ?? null;
    if (JSON.stringify(value).length <= MAX_RESULT) return value;
    if (Array.isArray(value?.lines)) {
        const lines = [...value.lines];
        while (lines.length > 1 && JSON.stringify({ ...value, lines }).length > MAX_RESULT) lines.pop();
        value = { ...value, lines };
        if (JSON.stringify(value).length <= MAX_RESULT) return value;
    }
    return { error: 'Result too large' };
};

const post = async (url, body, signal) => {
    let response;
    try {
        response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal,
        });
    } catch {
        throw new AssistantError(signal?.aborted ? 'expired' : 'network');
    }
    const data = await response.json().catch(() => null);
    if (response.ok && data) return data;
    if (response.status === 429) throw new AssistantError(data?.reason === 'daily' ? 'daily' : 'limit');
    if (response.status === 503) throw new AssistantError('busy');
    if (response.status === 409) throw new AssistantError('expired');
    throw new AssistantError('unavailable');
};

/**
 * Ask one question. `messages`: the chat so far ({role: 'user' | 'assistant', text}), the question last.
 * `runTool(name, args)` → `{result, links}`. Returns `{text, links}`: links are `{path, label}` from the tools
 * and `{page, label}` from the help (the app turns a page key into a route). Throws AssistantError.
 */
export const askAssistant = async ({ url, app, lang, role, messages, runTool }) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const base = { app, lang, role, visitor: visitorId() };
    const toolLinks = [];
    try {
        let body = {
            ...base,
            messages: messages.slice(-HISTORY).map(({ role: who, text }) => ({ role: who, text: text.slice(0, 2000) })),
        };
        for (let step = 0; step < MAX_STEPS; step++) {
            const data = await post(url, body, controller.signal);
            if (data.type === 'answer' && typeof data.text === 'string') {
                const helpLinks = Array.isArray(data.links) ? data.links : [];
                return { text: data.text, links: [...toolLinks, ...helpLinks] };
            }
            if (data.type !== 'tools' || !Array.isArray(data.calls)) throw new AssistantError('unavailable');
            const results = [];
            for (const call of data.calls.slice(0, 4)) {
                const { result, links } = await runTool(String(call.name), call.args);
                results.push({ key: String(call.key), result: fit(result) });
                if (Array.isArray(links)) toolLinks.push(...links);
            }
            body = { ...base, token: data.token, state: data.state, results };
        }
        throw new AssistantError('unavailable');
    } catch (error) {
        if (error instanceof AssistantError) throw error;
        throw new AssistantError(controller.signal.aborted ? 'expired' : 'unavailable');
    } finally {
        clearTimeout(timer);
    }
};
