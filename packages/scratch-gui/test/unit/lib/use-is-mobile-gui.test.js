/* eslint-env jest */
import { act, renderHook } from '@testing-library/react';
import { persistDisplayMode } from '../../../src/lib/settings/display-mode/persistence.js';
import useIsMobileGui, { isMobileGuiNow, isMobileGuiShown } from '../../../src/lib/use-is-mobile-gui.js';

const mockMatchMedia = (matches) => {
    window.matchMedia = jest.fn().mockImplementation((query) => ({
        matches,
        media: query,
        addEventListener: jest.fn(),
        removeEventListener: jest.fn(),
    }));
};

describe('isMobileGuiShown (#4630)', () => {
    test.each([
        ['auto', true, true],
        ['auto', false, false],
        ['desktop', true, false],
        ['desktop', false, false],
        ['mobile', true, true],
        ['mobile', false, true],
    ])('display mode %s, narrow %s → %s', (mode, narrow, expected) => {
        expect(isMobileGuiShown(mode, narrow)).toBe(expected);
    });
});

describe('isMobileGuiNow (#4630)', () => {
    const originalMatchMedia = window.matchMedia;
    afterEach(() => {
        window.localStorage.clear();
        window.matchMedia = originalMatchMedia;
    });

    test('automatic: the phone screen on a narrow screen', () => {
        mockMatchMedia(true);
        expect(isMobileGuiNow()).toBe(true);
        mockMatchMedia(false);
        expect(isMobileGuiNow()).toBe(false);
    });

    test('PC mode: the PC screen even on a narrow screen', () => {
        persistDisplayMode('desktop');
        mockMatchMedia(true);
        expect(isMobileGuiNow()).toBe(false);
    });

    test('smartphone mode: the phone screen even on a wide screen', () => {
        persistDisplayMode('mobile');
        mockMatchMedia(false);
        expect(isMobileGuiNow()).toBe(true);
    });

    test('no matchMedia: the PC screen unless the smartphone mode is chosen', () => {
        window.matchMedia = undefined;
        expect(isMobileGuiNow()).toBe(false);
        persistDisplayMode('mobile');
        expect(isMobileGuiNow()).toBe(true);
    });
});

describe('useIsMobileGui (#4387, #4630)', () => {
    const originalMatchMedia = window.matchMedia;
    afterEach(() => {
        window.localStorage.clear();
        window.matchMedia = originalMatchMedia;
    });

    test('follows the viewport in auto mode', () => {
        mockMatchMedia(true);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(true);
        mockMatchMedia(false);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(false);
    });

    test('the PC mode is never the small screen', () => {
        persistDisplayMode('desktop');
        mockMatchMedia(true);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(false);
    });

    test('the smartphone mode is always the small screen', () => {
        persistDisplayMode('mobile');
        mockMatchMedia(false);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(true);
    });

    test('follows the display mode like ResponsiveGui', () => {
        mockMatchMedia(true);
        const { result } = renderHook(() => useIsMobileGui());
        expect(result.current).toBe(true);
        act(() => persistDisplayMode('desktop'));
        expect(result.current).toBe(false);
    });
});
