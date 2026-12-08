// Types of ./index.js for the TypeScript mock layer (src/mocks/), which translates its messages with `t`.
// The app itself is JavaScript and doesn't read this file.
import type { i18n as I18n } from 'i18next';

export type Language = 'uk' | 'en';

export declare const LANGUAGES: Language[];
export declare const LANG_STORAGE_KEY: string;
export declare const setLanguage: (lang: string) => void;
/** i18next's `t` outside React: the key is the Ukrainian text; values fill `{{name}}` placeholders. */
export declare const t: (key: string, options?: Record<string, unknown>) => string;

declare const i18n: I18n;
export default i18n;
