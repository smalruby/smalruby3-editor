/**
 * Teacher authentication hook.
 *
 * Manages ID token / auth provider state and provides login, logout,
 * silent re-authentication, and 401-handling callbacks.
 * Delegates to {@link ../lib/teacher-auth.js} for provider-specific logic.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
    clearTeacherSession,
    loadTeacherSession,
    loadTeacherToken,
    saveTeacherToken,
    teacherLoginsEnded,
} from '../lib/classroom-teacher-session.js';
import { clearClassroomAccessToken } from '../lib/google-classroom-auth.js';
import {
    cancelGoogleLogin,
    loginWithGoogle,
    requestMicrosoftIdToken,
    isMicrosoftAuthAvailable as checkMicrosoftAuth,
    attemptSilentReauth,
    clearAuthSession,
    cleanupOnReload,
} from '../lib/teacher-auth.js';
import { flushNotificationMarks } from '../lib/teacher-notifications-store.js';
import { getUrlParams } from '../lib/url-params.js';
import useTeacherLogin from './use-teacher-login.js';

// Persists teacher login across modal close/open within same page session
let _cachedTeacherIdToken = null;
let _cachedAuthProvider = null;

// Clear stale MSAL sessions on page reload — unless the teacher was logged in
// with Microsoft before the reload: the MSAL cache (sessionStorage) is exactly
// what the silent re-authentication that restores the login needs (#1199).
const _persistedTeacherSession = loadTeacherSession();
if (!_persistedTeacherSession || _persistedTeacherSession.provider !== 'microsoft') {
    cleanupOnReload();
}

/**
 * Return the cached teacher ID token (for initial phase calculation).
 * @returns {string|null} cached token
 */
export const getCachedTeacherIdToken = () => _cachedTeacherIdToken;

/**
 * Return the provider of the cached teacher login.
 * @returns {string|null} 'google' | 'microsoft' | null
 */
export const getCachedTeacherAuthProvider = () => _cachedAuthProvider;

/**
 * Set the cached teacher ID token from outside (e.g. dev auto-login).
 * @param {string|null} token - the token to cache
 */
export const setCachedTeacherIdToken = (token) => {
    _cachedTeacherIdToken = token;
};

/**
 * Bring back the teacher login after a page reload (#1199): the ID token kept
 * in this tab while it is still valid, otherwise the provider's silent
 * re-authentication. Never shows an error: on failure the persisted record is
 * dropped and the teacher simply stays logged out.
 * @param {string} provider - 'google' | 'microsoft'
 * @param {Function} [reauth] - silent re-auth implementation (injectable for tests)
 * @param {number} [now] - current time in ms epoch (injectable for tests)
 * @returns {Promise<string|null>} the teacher's ID token after the attempt (a
 *   login made while waiting wins), or null when no teacher is logged in
 */
export const restoreTeacherLogin = async (provider, reauth = attemptSilentReauth, now = Date.now()) => {
    let token = loadTeacherToken(provider, now);
    if (!token) {
        const ended = teacherLoginsEnded();
        try {
            token = await reauth(provider);
        } catch {
            token = null;
        }
        // The teacher logged in and out while we were waiting: do not log in again.
        if (ended !== teacherLoginsEnded()) return _cachedTeacherIdToken;
        // Nor keep the token of this teacher when another one logged in meanwhile.
        if (token && !_cachedTeacherIdToken) saveTeacherToken(provider, token);
    }
    if (!token) {
        // A manual login made while the silent attempt was pending (e.g. the
        // Google prompt timing out) keeps its own persisted record.
        if (!_cachedTeacherIdToken) clearTeacherSession();
        return _cachedTeacherIdToken;
    }
    // A login made while we were waiting wins over the restored one.
    if (!_cachedTeacherIdToken) {
        _cachedTeacherIdToken = token;
        _cachedAuthProvider = provider;
    }
    return _cachedTeacherIdToken;
};

/**
 * Log the teacher out from outside the teacher modal (menu bar, #1199):
 * forget the in-memory token, the provider session, the persisted login and the
 * permission of Google Classroom (the next teacher must not see these classes).
 */
export const logoutCachedTeacher = () => {
    // What was read or closed and could not be saved is sent once more; then it goes with the login.
    flushNotificationMarks(_cachedTeacherIdToken);
    clearAuthSession(_cachedAuthProvider);
    _cachedTeacherIdToken = null;
    _cachedAuthProvider = null;
    clearClassroomAccessToken();
    clearTeacherSession();
};

/**
 * @param {object} params - hook dependencies
 * @param {string} params.mode - 'student' | 'teacher'
 * @param {Function} params.clearError - clear error helper
 * @param {Function} params.setPhase - phase setter
 * @param {Function} params.showSessionExpiredError - session-expired error helper
 * @returns {object} auth state and handler functions
 */
const useTeacherAuth = ({ mode, clearError, setPhase, showSessionExpiredError }) => {
    const [idToken, setIdToken] = useState(_cachedTeacherIdToken);
    const [authProvider, setAuthProvider] = useState(_cachedAuthProvider);
    const { login, isCurrentLogin } = useTeacherLogin(idToken);

    // Sync to module-level cache
    useEffect(() => {
        _cachedTeacherIdToken = idToken;
    }, [idToken]);
    useEffect(() => {
        _cachedAuthProvider = authProvider;
    }, [authProvider]);
    // Keep the current token (also one renewed after a 401) for the next
    // reload of this tab (#1199).
    useEffect(() => {
        if (idToken) saveTeacherToken(authProvider, idToken);
    }, [idToken, authProvider]);

    // Host node for the GIS sign-in button. Keeping it inside the modal means
    // the button disappears with the modal instead of sticking to the screen
    // as a body-level overlay (#1149).
    const googleSignInRef = useRef(null);

    // Abandoning the login (closing the modal, choosing Microsoft, unmounting)
    // must tear the GIS UI down and settle the pending promise.
    useEffect(() => () => cancelGoogleLogin(), []);

    // Whether Google's own button is on screen in place of ours. Ours stays
    // only while Google's script has not loaded (or failed to), so pressing it
    // tries again.
    const [googleButtonShown, setGoogleButtonShown] = useState(false);

    const handleGoogleLogin = useCallback(async () => {
        clearError();
        try {
            const token = await loginWithGoogle({
                container: googleSignInRef.current,
                onButtonVisible: () => setGoogleButtonShown(true),
            });
            setIdToken(token);
            setAuthProvider('google');
            setPhase('teacher-class-list');
        } catch {
            clearError();
        } finally {
            setGoogleButtonShown(false);
        }
    }, [clearError, setPhase]);

    const handleMicrosoftLogin = useCallback(async () => {
        clearError();
        // Google's button stays up: if the Microsoft sign-in is abandoned the
        // user can still choose Google. Leaving the login phase unmounts the
        // slot, which cancels the Google login (#1149).
        try {
            const token = await requestMicrosoftIdToken();
            setIdToken(token);
            setAuthProvider('microsoft');
            setPhase('teacher-class-list');
        } catch {
            clearError();
        }
    }, [clearError, setPhase]);

    /** Clear auth state only (caller should also reset other state). */
    const logoutAuth = useCallback(() => {
        flushNotificationMarks(idToken);
        clearAuthSession(authProvider);
        _cachedTeacherIdToken = null;
        _cachedAuthProvider = null;
        // Not left to an effect of the screen: the screen may be thrown away together with the logout.
        clearTeacherSession();
        setIdToken(null);
        setAuthProvider(null);
    }, [authProvider, idToken]);

    const handleSilentReauth = useCallback(async () => {
        if (mode !== 'teacher') return null;
        // getUrlParams() keeps the value after it has been removed from the URL
        if (getUrlParams().devlogin) return null;
        return attemptSilentReauth(authProvider);
    }, [mode, authProvider]);

    /**
     * Handle a 401 from a teacher API call.
     * Tries silent re-auth once; falls back to session expired alert.
     * Uses a ref guard (the login being renewed) to prevent infinite reauth loops.
     * A 401 of a teacher who is not logged in any more is left alone: it must not
     * renew or end the login of the next one (EPIC #5413 S1).
     */
    const reauthInProgressRef = useRef(null);
    // The silent re-auth that goes on now: `{login, answer}`, `answer` as attemptSilentReauth.
    const renewalRef = useRef(null);
    const handleTeacher401 = useCallback(async () => {
        if (!isCurrentLogin(login) || reauthInProgressRef.current === login) return null;
        reauthInProgressRef.current = login;
        const renewal = { login, answer: handleSilentReauth() };
        renewalRef.current = renewal;
        try {
            const newToken = await renewal.answer;
            if (!isCurrentLogin(login)) return null;
            if (newToken) {
                setIdToken(newToken);
                return newToken;
            }
        } finally {
            if (renewalRef.current === renewal) renewalRef.current = null;
            setTimeout(() => {
                if (reauthInProgressRef.current === login) reauthInProgressRef.current = null;
            }, 5000);
        }
        setIdToken(null);
        _cachedTeacherIdToken = null;
        // Nobody is logged in: as with a logout, nothing of this teacher stays on a shared PC (#5461).
        clearAuthSession(authProvider);
        clearTeacherSession();
        showSessionExpiredError();
        return null;
    }, [authProvider, handleSilentReauth, isCurrentLogin, login, showSessionExpiredError]);

    /**
     * Wait for the renewal of this login that goes on now, whichever call got the 401 (#5483).
     * @returns {Promise<?string>} the token it brought, or null (right away when no renewal goes on)
     */
    const waitForRenewal = useCallback(() => {
        const renewal = renewalRef.current;
        if (!renewal || renewal.login !== login) return Promise.resolve(null);
        return renewal.answer.catch(() => null);
    }, [login]);

    // Debug: expose forceTeacher401 for manual testing
    useEffect(() => {
        if (typeof window !== 'undefined' && idToken) {
            window.smalruby = window.smalruby || {};
            window.smalruby.forceTeacher401 = () => {
                _cachedTeacherIdToken = 'expired.token.stub';
                setIdToken('expired.token.stub');
            };
        }
        return () => {
            if (typeof window !== 'undefined' && window.smalruby) {
                delete window.smalruby.forceTeacher401;
            }
        };
    }, [idToken]);

    return {
        idToken,
        setIdToken,
        authProvider,
        setAuthProvider,
        isMicrosoftAuthAvailable: checkMicrosoftAuth(),
        googleSignInRef,
        googleButtonShown,
        handleGoogleLogin,
        handleMicrosoftLogin,
        logoutAuth,
        handleTeacher401,
        waitForRenewal,
    };
};

export default useTeacherAuth;
