import { showPalette } from '../../../src/reducers/palette-visibility.js';
import reducer, {
    CLASSROOM_USED_KEY,
    HANDY_FEATURES_KEY,
    detectTextbookLayout,
    leaveMobileGuiActions,
    selectHandyFeaturesShown,
    setHandyFeatures,
    setMobileGui,
} from '../../../src/reducers/textbook-layout.js';

describe('textbook-layout reducer', () => {
    beforeEach(() => window.localStorage.clear());

    test('starts with the textbook screen on a new device', () => {
        expect(detectTextbookLayout()).toEqual({ handyFeatures: false, classroomUsed: false });
    });

    test('remembers the handy features switch on the device', () => {
        const on = reducer({ handyFeatures: false, classroomUsed: false }, setHandyFeatures(true));
        expect(on.handyFeatures).toBe(true);
        expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        const off = reducer(on, setHandyFeatures(false));
        expect(off.handyFeatures).toBe(false);
        expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBeNull();
    });

    test('marks the class as used when a student joins', () => {
        const state = reducer(
            { handyFeatures: false, classroomUsed: false },
            { type: 'scratch-gui/classroom/SET_SESSION' },
        );
        expect(state.classroomUsed).toBe(true);
        expect(window.localStorage.getItem(CLASSROOM_USED_KEY)).toBe('true');
    });

    test('marks the class as used when a teacher logs in, not when one logs out', () => {
        const base = { handyFeatures: false, classroomUsed: false };
        expect(reducer(base, { type: 'scratch-gui/classroom/SET_TEACHER_LOGGED_IN', loggedIn: false })).toBe(base);
        expect(
            reducer(base, { type: 'scratch-gui/classroom/SET_TEACHER_LOGGED_IN', loggedIn: true }).classroomUsed,
        ).toBe(true);
    });

    test('treats a device with an earlier class session as having used the class', () => {
        window.localStorage.setItem('smalruby:classroom', '{"role":"student"}');
        expect(detectTextbookLayout().classroomUsed).toBe(true);
    });

    test('notes the phone screen without keeping it on the device', () => {
        const state = reducer({ handyFeatures: false, classroomUsed: false, mobileGui: false }, setMobileGui(true));
        expect(state.mobileGui).toBe(true);
        expect(window.localStorage.length).toBe(0);
        expect(reducer(state, setMobileGui(false)).mobileGui).toBe(false);
    });
});

describe('selectHandyFeaturesShown', () => {
    const stateOf = (textbookLayout) => ({ scratchGui: { textbookLayout } });

    test('hides the handy features on the PC screen until they are turned on', () => {
        expect(selectHandyFeaturesShown(stateOf({ handyFeatures: false, mobileGui: false }))).toBe(false);
        expect(selectHandyFeaturesShown(stateOf({ handyFeatures: true, mobileGui: false }))).toBe(true);
    });

    test('always shows them on the phone screen, which is not in the textbook', () => {
        // The phone screen has no settings switch, and folding the palette is how it makes room for the code.
        expect(selectHandyFeaturesShown(stateOf({ handyFeatures: false, mobileGui: true }))).toBe(true);
    });

    test('hides them when the state is not there yet', () => {
        expect(selectHandyFeaturesShown({ scratchGui: {} })).toBe(false);
    });
});

describe('leaveMobileGuiActions', () => {
    test('opens the folded palette when the PC screen has no handle to open it', () => {
        // Folded on the phone screen, then the PC mode is chosen with the handy features off:
        // the PC screen hides the handle, so the palette would stay folded.
        expect(leaveMobileGuiActions(false)).toEqual([setMobileGui(false), showPalette()]);
    });

    test('leaves the palette as it is when the PC screen shows the handle', () => {
        expect(leaveMobileGuiActions(true)).toEqual([setMobileGui(false)]);
    });
});
