
const ACCESS_KEY = 'accessToken';
const REFRESH_KEY = 'refreshToken';
const USER_ID_KEY = 'userId';

// Demo build: localStorage throws when the browser blocks site data – a failed read counts as "not logged in",
// a failed write is skipped (src/mocks/shared/storageCheck.ts shows a notice in that case anyway)
const read = (key) => {
    try {
        return localStorage.getItem(key);
    } catch {
        return null;
    }
};
const write = (key, value) => {
    try {
        localStorage.setItem(key, value);
    } catch { /* storage blocked */ }
};
const remove = (key) => {
    try {
        localStorage.removeItem(key);
    } catch { /* storage blocked */ }
};

export const getAccessToken = () => read(ACCESS_KEY);
export const getRefreshToken = () => read(REFRESH_KEY);
export const getUserId = () => read(USER_ID_KEY);

export const setTokens = (access, refresh) => {
    write(ACCESS_KEY, access);
    write(REFRESH_KEY, refresh);
};

export const setUserId = (id) => {
    write(USER_ID_KEY, id);
};

export const removeTokens = () => {
    remove(ACCESS_KEY);
    remove(REFRESH_KEY);
    remove(USER_ID_KEY);
};
