/**
 * Tells whose login an answer was asked for (EPIC #5413 S1). On a shared PC, an answer asked for by one teacher
 * may arrive after another one has logged in: it must not touch what the other teacher sees.
 */
import { useCallback, useEffect, useRef } from 'react';
import { teacherIdFromToken } from '../lib/classroom-class-label.js';

// A login renewed in the middle has a new token of the same teacher.
const isSameTeacher = (before, after) => {
    const id = teacherIdFromToken(before);
    return !!id && id === teacherIdFromToken(after);
};

/**
 * @param {?string} idToken - teacher ID token, or null while logged out
 * @returns {{login: number, isCurrentLogin: Function, isCurrentToken: Function}} `login`: the number of this login; it changes when the teacher
 *   logs out or another one logs in, not when the token is renewed. `isCurrentLogin(login)`: whether it still goes on.
 *   `isCurrentToken(idToken)`: whether the token was not renewed either
 */
const useTeacherLogin = (idToken) => {
    const currentRef = useRef({ idToken, login: 0 });
    const { idToken: before, login } = currentRef.current;
    if (before !== idToken) {
        currentRef.current = { idToken, login: isSameTeacher(before, idToken) ? login : login + 1 };
    }
    // The logout of the menu bar throws the whole teacher screen away.
    const goneRef = useRef(false);
    useEffect(() => {
        goneRef.current = false;
        return () => {
            goneRef.current = true;
        };
    }, []);
    const isCurrentLogin = useCallback((asked) => !goneRef.current && asked === currentRef.current.login, []);
    const isCurrentToken = useCallback((asked) => !goneRef.current && asked === currentRef.current.idToken, []);
    return { login: currentRef.current.login, isCurrentLogin, isCurrentToken };
};

export default useTeacherLogin;
