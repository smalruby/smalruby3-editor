import reducer, {
    CLASSROOM_USED_KEY,
    HANDY_FEATURES_KEY,
    detectTextbookLayout,
    setHandyFeatures,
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
});
