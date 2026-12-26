/* eslint-env jest */
import { renderHook } from '@testing-library/react';
import useIsMobileGui from '../../../src/lib/use-is-mobile-gui.js';

const mockUseIsNarrowScreen = jest.fn();
jest.mock('../../../src/lib/use-is-narrow-screen.js', () => ({
    __esModule: true,
    default: () => mockUseIsNarrowScreen(),
}));

const mockUseDisplayMode = jest.fn();
jest.mock('../../../src/lib/use-display-mode.js', () => ({
    __esModule: true,
    default: () => mockUseDisplayMode(),
}));

beforeEach(() => {
    mockUseIsNarrowScreen.mockReset();
    mockUseDisplayMode.mockReset();
});

describe('useIsMobileGui (#4387)', () => {
    test('follows the viewport in auto mode', () => {
        mockUseDisplayMode.mockReturnValue('auto');
        mockUseIsNarrowScreen.mockReturnValue(true);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(true);
        mockUseIsNarrowScreen.mockReturnValue(false);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(false);
    });

    test('the PC mode is never the small screen', () => {
        mockUseDisplayMode.mockReturnValue('desktop');
        mockUseIsNarrowScreen.mockReturnValue(true);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(false);
    });

    test('the smartphone mode is always the small screen', () => {
        mockUseDisplayMode.mockReturnValue('mobile');
        mockUseIsNarrowScreen.mockReturnValue(false);
        expect(renderHook(() => useIsMobileGui()).result.current).toBe(true);
    });
});
