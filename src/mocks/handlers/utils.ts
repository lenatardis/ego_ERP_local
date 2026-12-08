import { HttpResponse, delay, type HttpResponseResolver } from 'msw';
import { findDemoUserById, parseDemoToken, type DemoUser } from '../data/demoUsers';
import { delocalizeRequest, localizeResponse } from '../localize';

// Same paths the API layer uses (src/api/*Api.js API_BASE_URL); the token refresh endpoint
// lived outside /admin_panel in the original backend.
export const API = '/admin_panel/api/v1';
export const AUTH_API = '/api/v1';

// Small artificial latency so loaders / AbortController flows behave as with a real server.
const LATENCY_MS = 250;

/** What MSW hands a resolver: request, path params, cookies. */
type MswInfo = Parameters<HttpResponseResolver>[0];
/** Path params: every route of the demo has single-segment params (`:id`), so each is one string. */
export type Params = Record<string, string>;
export type ResolverInfo = Omit<MswInfo, 'params' | 'request'> & { params: Params; request: Request };
type Reply = Response | Promise<Response>;

// MSW types a param as `string | readonly string[]`; the array form only exists for repeated params (`:id+`)
const withParams = (info: MswInfo, request: Request): ResolverInfo => ({ ...info, request } as ResolverInfo);

/** The JSON body of a request, in the shape the frontend sends it (the mock trusts its own frontend). */
export const jsonBody = <T>(request: Request): Promise<T> => request.json();

/** The demo user behind the request's bearer token, or null. */
export const getRequestUser = (request: Request): DemoUser | null => {
    const header = request.headers.get('Authorization') || '';
    // an access token issued before the JWT-shaped format: rejected, so the client refreshes it
    if (/^Bearer demo-access-/.test(header)) return null;
    const id = header.startsWith('Bearer ') ? parseDemoToken(header.slice(7), 'access') : null;
    return id ? findDemoUserById(id) : null;
};

export const unauthorized = () =>
    HttpResponse.json({ detail: 'Given token not valid for any token type' }, { status: 401 });

export const notFound = () => HttpResponse.json({ detail: 'Not found.' }, { status: 404 });

/** Wraps a resolver: adds latency and rejects requests without a valid demo access token. */
export const withAuth = (resolver: (info: ResolverInfo) => Reply) => async (info: MswInfo): Promise<Response> => {
    await delay(LATENCY_MS);
    if (!getRequestUser(info.request)) return unauthorized();
    // demo build: answers in the visitor's language (src/mocks/localize.ts)
    return localizeResponse(await resolver(withParams(info, await delocalizeRequest(info.request))));
};

/** Adds latency only (for public endpoints such as login / token refresh). */
export const withLatency = (resolver: (info: ResolverInfo) => Reply) => async (info: MswInfo): Promise<Response> => {
    await delay(LATENCY_MS);
    return localizeResponse(await resolver(withParams(info, await delocalizeRequest(info.request))));
};

export const isSet = (v: unknown): boolean => v !== undefined && v !== null && String(v).trim() !== '';

/** Parses a numeric query param the way the API layer sends it ("1 000,5" -> 1000.5); null when absent. */
export const toNumberOrNull = (v: unknown): number | null => {
    if (!isSet(v)) return null;
    const n = Number(String(v).replace(/\s/g, '').replace(',', '.'));
    return Number.isNaN(n) ? null : n;
};

/** "true" / "false" query param -> boolean, anything else -> undefined. */
export const toBoolOrUndefined = (v: string | null): boolean | undefined => (v === 'true' ? true : v === 'false' ? false : undefined);

export const paginate = <T>(items: T[], page: unknown, pageSize: unknown) => {
    const size = Number(pageSize) || 25;
    const current = Number(page) || 1;
    const start = (current - 1) * size;
    return { slice: items.slice(start, start + size), totalPages: Math.ceil(items.length / size), current };
};

const MAX_IMAGE_SIDE = 400;

/**
 * An uploaded image File as a data URL the browser can display (there is no file storage in the demo).
 * Photos are scaled down to MAX_IMAGE_SIDE so they fit into the localStorage-backed demo db.
 */
export const imageFileToUrl = async (file: File): Promise<string> => {
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return canvas.toDataURL('image/jpeg', 0.85);
    } catch {
        // not decodable as a bitmap (e.g. SVG): keep the original bytes
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            // readAsDataURL: the result is a string
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = () => reject(reader.error);
            reader.readAsDataURL(file);
        });
    }
};
