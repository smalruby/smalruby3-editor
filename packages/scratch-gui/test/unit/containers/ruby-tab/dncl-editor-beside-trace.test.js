/* eslint-env jest */
// The letters and the left margin of the editor while the trace is beside it on a phone held
// sideways (Issue #4806; docs/design-system/code-tab.md の「スマホ（横向き）」).
import { FONT_SIZES } from '../../../../src/containers/ruby-tab/constants';
import {
    BESIDE_TRACE_FONT_SIZE,
    editorFontSize,
    editorShowFoldingControls,
    zoomedFontSize,
} from '../../../../src/containers/ruby-tab/dncl-editor-beside-trace';

describe('dncl-editor-beside-trace: the font size', () => {
    test('is smaller beside the trace when the user did not choose a size', () => {
        expect(editorFontSize({ besideTrace: true, fontSize: 16 })).toBe(BESIDE_TRACE_FONT_SIZE);
        expect(BESIDE_TRACE_FONT_SIZE).toBeLessThan(16);
    });

    test('is a size of the zoom buttons, so they go on from it', () => {
        expect(FONT_SIZES).toContain(BESIDE_TRACE_FONT_SIZE);
    });

    test('is the default size when the trace is not beside the editor', () => {
        expect(editorFontSize({ besideTrace: false, fontSize: 16 })).toBe(16);
        expect(editorFontSize({ besideTrace: false, fontSize: null })).toBe(16);
    });

    test.each([8, 14, 24])('keeps the size %d the user chose with the zoom buttons', (fontSize) => {
        expect(editorFontSize({ besideTrace: true, fontSize })).toBe(fontSize);
        expect(editorFontSize({ besideTrace: false, fontSize })).toBe(fontSize);
    });

    test('keeps the default size too when the user zoomed to it beside the trace', () => {
        expect(editorFontSize({ besideTrace: true, fontSize: 16, defaultSizeChosen: true })).toBe(16);
    });
});

describe('dncl-editor-beside-trace: the zoom buttons', () => {
    test('go to the next size from the size shown', () => {
        expect(zoomedFontSize(12, 1)).toBe(14);
        expect(zoomedFontSize(12, -1)).toBe(10);
        expect(zoomedFontSize(16, 1)).toBe(18);
    });

    test('go to the nearest size from a size that is not in the list', () => {
        expect(zoomedFontSize(13, 1)).toBe(14);
        expect(zoomedFontSize(13, -1)).toBe(12);
    });

    test('stop at the ends', () => {
        expect(zoomedFontSize(48, 1)).toBeNull();
        expect(zoomedFontSize(8, -1)).toBeNull();
    });
});

describe('dncl-editor-beside-trace: the left margin', () => {
    test('has no room for the folding marks beside the trace only', () => {
        expect(editorShowFoldingControls(true)).toBe('never');
        expect(editorShowFoldingControls(false)).toBe('mouseover');
    });
});
