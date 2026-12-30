/* eslint-env jest */
/**
 * 共用の PC で先生が入れかわったことを見分ける（EPIC #5413 の S1）。
 */
import { renderHook } from '@testing-library/react';
import useTeacherLogin from '../../../src/containers/use-teacher-login.js';

const token = (sub, iat = 1) => `h.${btoa(JSON.stringify({ sub, iat }))}.s`;
const renderLogin = (idToken) => renderHook((props) => useTeacherLogin(props.idToken), { initialProps: { idToken } });

describe('useTeacherLogin', () => {
    test('a renewed token of the same teacher is the same login', () => {
        const { result, rerender } = renderLogin(token('a'));
        const { login } = result.current;
        rerender({ idToken: token('a', 2) });
        expect(result.current.login).toBe(login);
        expect(result.current.isCurrentLogin(login)).toBe(true);
    });

    test('another teacher, or a logout, ends the login', () => {
        const { result, rerender } = renderLogin(token('a'));
        const first = result.current.login;
        rerender({ idToken: token('b') });
        expect(result.current.isCurrentLogin(first)).toBe(false);
        const second = result.current.login;
        rerender({ idToken: null });
        expect(result.current.isCurrentLogin(second)).toBe(false);
        // The same teacher again after the logout is a new login too.
        rerender({ idToken: token('b') });
        expect(result.current.isCurrentLogin(second)).toBe(false);
    });

    test('ends when the screen is thrown away (the logout of the menu bar)', () => {
        const { result, unmount } = renderLogin(token('a'));
        const { login, isCurrentLogin } = result.current;
        unmount();
        expect(isCurrentLogin(login)).toBe(false);
    });

    test('tokens without an account id are never taken for the same teacher', () => {
        const { result, rerender } = renderLogin('tok-a');
        const { login } = result.current;
        rerender({ idToken: 'tok-b' });
        expect(result.current.isCurrentLogin(login)).toBe(false);
    });
});
