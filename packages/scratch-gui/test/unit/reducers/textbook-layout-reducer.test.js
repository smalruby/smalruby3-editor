import { showPalette } from '../../../src/reducers/palette-visibility.js';
import reducer, {
    CLASSROOM_USED_KEY,
    HANDY_FEATURES_KEY,
    detectTextbookLayout,
    leaveMobileGuiActions,
    selectHandyFeaturesLocked,
    selectHandyFeaturesShown,
    selectPaletteToggleShown,
    setBackpackHasContents,
    setHandyFeatures,
    setMobileGui,
    toggleHandyFeaturesActions,
} from '../../../src/reducers/textbook-layout.js';

describe('textbook-layout reducer', () => {
    beforeEach(() => {
        window.localStorage.clear();
        window.sessionStorage.clear();
        window.history.replaceState({}, '', '/');
    });

    test('starts with the textbook screen on a new device', () => {
        expect(detectTextbookLayout()).toEqual({ handyFeatures: false, classroomUsed: false });
        expect(window.localStorage.getItem(CLASSROOM_USED_KEY)).toBeNull();
        expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBeNull();
    });

    test('remembers the handy features switch on the device, off included', () => {
        const on = reducer({ handyFeatures: false, classroomUsed: false }, setHandyFeatures(true));
        expect(on.handyFeatures).toBe(true);
        expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        const off = reducer(on, setHandyFeatures(false));
        expect(off.handyFeatures).toBe(false);
        expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('false');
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

    describe('a device that has used the class keeps the class menu', () => {
        const localTraces = [
            ['the class was used before', 'smalruby:classroomUsed', 'true'],
            ['a student in a class', 'smalruby:classroom', '{"role":"student"}'],
            ['a student who left a class (seat ids)', 'smalruby:classroom:classSeatIds', '{"abc":"s1"}'],
            ['a student who left a class (last seats)', 'smalruby:classroom:lastSeats', '{"abc":3}'],
            ['a student with an assignment lesson', 'smalruby:lessonAssignmentConsent', '["a1"]'],
            ['a teacher who logged in', 'smalruby:classroomTeacher', '{"provider":"google"}'],
            ['a teacher who moved the panel', 'smalruby:classroomTeacherPanelPosition', '{"x":1,"y":2}'],
            ['a teacher with notices', 'smalruby:classroomNotifications', '{"date":"2026-12-19"}'],
            ['a teacher who shared an assignment', 'smalruby:sharedAuthorProfile', '{"name":"t"}'],
            ['a teacher who chose a school type', 'smalruby:classroom:standardSchool', 'jhs'],
            ['a teacher who put off a recommendation', 'smalruby:classroom:sharedRecommendLater', '["p1"]'],
            ['a teacher with overall grade settings', 'smalruby:classroomOverallGrade:g1', '{}'],
        ];
        test.each(localTraces)('%s (localStorage %s)', (_name, key, value) => {
            window.localStorage.setItem(key, value);
            expect(detectTextbookLayout().classroomUsed).toBe(true);
            expect(window.localStorage.getItem(CLASSROOM_USED_KEY)).toBe('true');
        });

        test('a teacher with only the token in sessionStorage', () => {
            window.sessionStorage.setItem('smalruby:classroomTeacherToken', 'id-token');
            expect(detectTextbookLayout().classroomUsed).toBe(true);
            expect(window.localStorage.getItem(CLASSROOM_USED_KEY)).toBe('true');
        });

        test('a student whose session is still in the old sessionStorage place', () => {
            window.sessionStorage.setItem('smalruby:classroom', '{"role":"student"}');
            expect(detectTextbookLayout().classroomUsed).toBe(true);
        });

        test('a student opening an invite link', () => {
            window.history.replaceState({}, '', '/?classcode=abc123');
            expect(detectTextbookLayout().classroomUsed).toBe(true);
        });

        test('keeps the record after the student leaves the class', () => {
            window.localStorage.setItem('smalruby:classroom', '{"role":"student"}');
            detectTextbookLayout();
            window.localStorage.removeItem('smalruby:classroom');
            expect(detectTextbookLayout().classroomUsed).toBe(true);
        });

        test('does not count other settings as using the class', () => {
            window.localStorage.setItem('smalruby:rubyVersion', '2');
            window.localStorage.setItem('smalruby:classroomUsedNot', 'x');
            window.history.replaceState({}, '', '/?tab=ruby');
            expect(detectTextbookLayout().classroomUsed).toBe(false);
        });
    });

    describe('a device that already uses the handy features keeps them', () => {
        test('turns them on when the backpack has something in it, and remembers it', () => {
            window.localStorage.setItem('smalrubyBackpack', '[{"id":"x","type":"script"}]');
            expect(detectTextbookLayout().handyFeatures).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        });

        test('keeps them off when the backpack is empty or broken', () => {
            window.localStorage.setItem('smalrubyBackpack', '[]');
            expect(detectTextbookLayout().handyFeatures).toBe(false);
            window.localStorage.setItem('smalrubyBackpack', '{not json');
            expect(detectTextbookLayout().handyFeatures).toBe(false);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBeNull();
        });

        test('keeps them off once the person turned them off, while the backpack is empty', () => {
            reducer({ handyFeatures: true, classroomUsed: false }, setHandyFeatures(false));
            expect(detectTextbookLayout().handyFeatures).toBe(false);
        });

        test('turns them on with a backpack even after they were turned off, and remembers it', () => {
            window.localStorage.setItem(HANDY_FEATURES_KEY, 'false');
            window.localStorage.setItem('smalrubyBackpack', '[{"id":"x","type":"script"}]');
            expect(detectTextbookLayout().handyFeatures).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        });
    });

    describe('the handy features stay on while the backpack has something in it', () => {
        const base = { handyFeatures: true, classroomUsed: false, mobileGui: false, backpackHasContents: true };

        test('does not turn them off, and keeps the remembered value', () => {
            window.localStorage.setItem(HANDY_FEATURES_KEY, 'true');
            const state = reducer(base, setHandyFeatures(false));
            expect(state).toBe(base);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        });

        test('turns them on when something goes into the backpack, and remembers it', () => {
            const state = reducer(
                { ...base, handyFeatures: false, backpackHasContents: false },
                setBackpackHasContents(true),
            );
            expect(state.handyFeatures).toBe(true);
            expect(state.backpackHasContents).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('true');
        });

        test('lets them be turned off again once the backpack is empty', () => {
            const empty = reducer(base, setBackpackHasContents(false));
            expect(empty.handyFeatures).toBe(true);
            expect(empty.backpackHasContents).toBe(false);
            expect(reducer(empty, setHandyFeatures(false)).handyFeatures).toBe(false);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('false');
        });

        test('keeps the same state when nothing changes', () => {
            expect(reducer(base, setBackpackHasContents(true))).toBe(base);
        });
    });
    describe('the URL turns the handy features on for this screen only', () => {
        test('turns them on with ?features=handy without remembering it on the device', () => {
            window.history.replaceState({}, '', '/?features=handy');
            expect(detectTextbookLayout().handyFeatures).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBeNull();
        });

        test('wins over the remembered off, and keeps the remembered value', () => {
            window.localStorage.setItem(HANDY_FEATURES_KEY, 'false');
            window.history.replaceState({}, '', '/?features=handy');
            expect(detectTextbookLayout().handyFeatures).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBe('false');
        });

        test('does not remember the backpack trace while the URL turns them on', () => {
            window.localStorage.setItem('smalrubyBackpack', '[{"id":"x","type":"script"}]');
            window.history.replaceState({}, '', '/?features=handy');
            expect(detectTextbookLayout().handyFeatures).toBe(true);
            expect(window.localStorage.getItem(HANDY_FEATURES_KEY)).toBeNull();
        });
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

    test('follows the switch on the phone screen too (the camera and the backpack)', () => {
        // The phone screen has the switch in its drawer, and the flag is the same as on the PC screen.
        expect(selectHandyFeaturesShown(stateOf({ handyFeatures: false, mobileGui: true }))).toBe(false);
        expect(selectHandyFeaturesShown(stateOf({ handyFeatures: true, mobileGui: true }))).toBe(true);
    });

    test('hides them when the state is not there yet', () => {
        expect(selectHandyFeaturesShown({ scratchGui: {} })).toBe(false);
    });
});

describe('selectPaletteToggleShown', () => {
    const stateOf = (textbookLayout) => ({ scratchGui: { textbookLayout } });

    test('shows the handle to fold the palette on the PC screen only with the handy features on', () => {
        expect(selectPaletteToggleShown(stateOf({ handyFeatures: false, mobileGui: false }))).toBe(false);
        expect(selectPaletteToggleShown(stateOf({ handyFeatures: true, mobileGui: false }))).toBe(true);
    });

    test('always shows it on the phone screen, which folds the palette to make room for the code', () => {
        expect(selectPaletteToggleShown(stateOf({ handyFeatures: false, mobileGui: true }))).toBe(true);
        expect(selectPaletteToggleShown(stateOf({ handyFeatures: true, mobileGui: true }))).toBe(true);
    });

    test('hides it when the state is not there yet', () => {
        expect(selectPaletteToggleShown({ scratchGui: {} })).toBe(false);
    });
});

describe('toggleHandyFeaturesActions', () => {
    // The PC settings menu and the phone drawer turn the switch with the same actions.
    test('only turns them on', () => {
        expect(toggleHandyFeaturesActions(true)).toEqual([setHandyFeatures(true)]);
    });

    test('opens the folded palette when they are turned off, as the PC screen then has no handle', () => {
        expect(toggleHandyFeaturesActions(false)).toEqual([setHandyFeatures(false), showPalette()]);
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

describe('selectHandyFeaturesLocked', () => {
    const stateOf = (textbookLayout) => ({ scratchGui: { textbookLayout } });

    test('locks the handy features only while the backpack has something in it', () => {
        expect(selectHandyFeaturesLocked(stateOf({ handyFeatures: true, backpackHasContents: true }))).toBe(true);
        expect(selectHandyFeaturesLocked(stateOf({ handyFeatures: true, backpackHasContents: false }))).toBe(false);
        expect(selectHandyFeaturesLocked(stateOf({ handyFeatures: true }))).toBe(false);
    });
});
