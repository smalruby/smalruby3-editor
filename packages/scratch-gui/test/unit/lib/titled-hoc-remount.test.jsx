import { act, render } from '@testing-library/react';
import React from 'react';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import LocalizationHOC from '../../../src/lib/localization-hoc.jsx';
import TitledHOC from '../../../src/lib/titled-hoc.jsx';
import localesReducer, { initLocale, localesInitialState, selectLocale } from '../../../src/reducers/locales';
import projectStateReducer, {
    onFetchedProjectData,
    onLoadedProject,
    requestNewProject,
    setProjectId,
} from '../../../src/reducers/project-state';
import projectTitleReducer, { setProjectTitle } from '../../../src/reducers/project-title';

// scratch-l10n/locales/editor-msgs is mocked in jest, so the messages are written here
const DEFAULT_TITLE_ID = 'gui.smalruby3.gui.defaultProjectTitle';
const messagesByLocale = {
    en: { [DEFAULT_TITLE_ID]: 'Smalruby Project' },
    ja: { [DEFAULT_TITLE_ID]: 'スモウルビーのプロジェクト' },
    // a locale without the Smalruby messages shows the default message in English
    fr: {},
};
const DEFAULT_JA = 'スモウルビーのプロジェクト';
const DEFAULT_EN = 'Smalruby Project';

const createEditor = () => {
    const store = createStore(
        combineReducers({
            locales: localesReducer,
            scratchGui: combineReducers({
                projectState: projectStateReducer,
                projectTitle: projectTitleReducer,
            }),
        }),
        { locales: initLocale({ ...localesInitialState, messagesByLocale }, 'ja') },
    );
    // The desktop GUI and the phone GUI are different elements, as in lib/responsive-gui.jsx
    const childProps = [];
    const Gui = LocalizationHOC(
        TitledHOC((props) => {
            childProps.push(props);
            return null;
        }),
    );
    const Desktop = (props) => <Gui {...props} />;
    const Mobile = (props) => (
        <div>
            <Gui {...props} />
        </div>
    );
    const screen = (isMobile, props) => (
        <Provider store={store}>{isMobile ? <Mobile {...props} /> : <Desktop {...props} />}</Provider>
    );
    const { rerender } = render(screen(false, {}));
    return {
        childProps,
        dispatch: (action) => act(() => store.dispatch(action)),
        loadingState: () => store.getState().scratchGui.projectState.loadingState,
        show: (isMobile, props = {}) => rerender(screen(isMobile, props)),
        title: () => store.getState().scratchGui.projectTitle,
    };
};

const finishLoadingDefault = (editor) => {
    editor.dispatch(onFetchedProjectData('{}', editor.loadingState()));
    editor.dispatch(onLoadedProject(editor.loadingState(), false, true));
};

const startEditor = () => {
    const editor = createEditor();
    editor.dispatch(setProjectId('0'));
    finishLoadingDefault(editor);
    return editor;
};

describe('TitledHOC when the GUI is made anew', () => {
    test('starts with the default title', () => {
        const editor = startEditor();
        expect(editor.loadingState()).toBe('SHOWING_WITHOUT_ID');
        expect(editor.title()).toBe(DEFAULT_JA);
    });

    test('keeps the title from the desktop GUI to the phone GUI and back', () => {
        const editor = startEditor();
        editor.dispatch(setProjectTitle('わたしの作品'));
        editor.show(true);
        expect(editor.title()).toBe('わたしの作品');
        editor.show(false);
        expect(editor.title()).toBe('わたしの作品');
    });

    test('keeps the default title of a project without a name', () => {
        const editor = startEditor();
        editor.show(true);
        expect(editor.title()).toBe(DEFAULT_JA);
    });

    test('shows the default title again when the title was emptied', () => {
        const editor = startEditor();
        editor.dispatch(setProjectTitle(''));
        editor.show(true);
        expect(editor.title()).toBe(DEFAULT_JA);
    });

    test('resets the title for a new project after the GUI was made anew', () => {
        const editor = startEditor();
        editor.dispatch(setProjectTitle('わたしの作品'));
        editor.show(true);
        editor.dispatch(requestNewProject(false));
        finishLoadingDefault(editor);
        expect(editor.title()).toBe(DEFAULT_JA);
    });

    test('a projectTitle given by the owner still wins', () => {
        const editor = startEditor();
        editor.dispatch(setProjectTitle('わたしの作品'));
        editor.show(true, { projectTitle: 'Given title' });
        expect(editor.title()).toBe('Given title');
    });

    test('changes the default title to the new language', () => {
        const editor = startEditor();
        editor.dispatch(selectLocale('en'));
        expect(editor.title()).toBe(DEFAULT_EN);
        editor.dispatch(selectLocale('ja'));
        expect(editor.title()).toBe(DEFAULT_JA);
    });

    test('changes the default title back from a language without the Smalruby messages', () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
        const editor = startEditor();
        editor.dispatch(selectLocale('fr'));
        expect(editor.title()).toBe(DEFAULT_EN);
        editor.dispatch(selectLocale('ja'));
        expect(editor.title()).toBe(DEFAULT_JA);
        consoleError.mockRestore();
    });

    test('keeps the title given by the user when the language changes', () => {
        const editor = startEditor();
        editor.dispatch(setProjectTitle('わたしの作品'));
        editor.dispatch(selectLocale('en'));
        expect(editor.title()).toBe('わたしの作品');
    });

    test('does not pass the messages to the children', () => {
        const editor = startEditor();
        expect(editor.childProps.length).toBeGreaterThan(0);
        editor.childProps.forEach((props) => expect(props).not.toHaveProperty('messagesByLocale'));
    });
});
