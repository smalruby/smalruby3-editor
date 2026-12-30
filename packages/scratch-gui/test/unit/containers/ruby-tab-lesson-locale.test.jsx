// 答えを書く問題のあいだは、表示の言語によらず、日本語タブを使えるままにする（問題のプログラムを日本語タブに出すため）。
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../src/legacy-config';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import editorTabReducer, { JAPANESE_TAB_INDEX, RUBY_TAB_INDEX } from '../../../src/reducers/editor-tab';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';

jest.mock('@monaco-editor/react', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (C) => C);
jest.mock('../../../src/containers/genai-concierge.jsx', () => () => null);
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/containers/ruby-downloader.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/containers/ruby-tab/debug-globals', () => jest.fn());
jest.mock('../../../src/lib/smalruby-console-loaded', () => ({
    ...jest.requireActual('../../../src/lib/smalruby-console-loaded'),
    loadSmalrubyConsoleExtension: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/prism-parser', () => ({
    getPrism: jest.fn(),
    loadPrism: jest.fn(() => Promise.resolve()),
}));
jest.mock('../../../src/lib/monaco-i18n-helper', () => ({ loadMonacoLocale: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../src/lib/ruby-generator', () => ({
    __esModule: true,
    default: { targetToCode: jest.fn(() => ''), targetsToCode: jest.fn(() => '') },
}));

const SET_LOCALE = 'test/SET_LOCALE';

const LESSON = {
    blanks: null,
    canRun: false,
    finalSource: 'a = 1',
    firstProgram: 'a = 1',
    follow: null,
    id: 'lesson',
    isEditable: false,
    limits: { tabs: ['japanese'], commandList: false },
    markedLine: null,
    onWrite: () => {},
    program: 'a = 1',
    promises: [],
    runLocked: 'runLocked',
    values: {},
};

const setup = async (locale = 'ja') => {
    const target = { id: 'target-1', isStage: false };
    const vm = {
        runtime: {
            targets: [],
            getTargetById: () => target,
            getTargetForStage: () => null,
            on: jest.fn(),
            off: jest.fn(),
            removeListener: jest.fn(),
        },
        editingTarget: target,
        on: jest.fn(),
        off: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
    };
    const initial = {
        scratchGui: {
            config: legacyConfig,
            projectChanged: false,
            editorTab: { activeTabIndex: JAPANESE_TAB_INDEX },
            targets: { editingTarget: 'target-1' },
            rubyCode: { target, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            settings: { rubyVersion: '2', v1PromptDismissed: false },
            vm,
            projectTitle: 'Test Project',
            menus: {},
            alerts: { visible: true, alertsList: [] },
            tutorialOnboarding: { rubyTabUsed: true },
            koshienFile: { aiSaveStatus: null },
            dnclMode: { dnclMode: true, exitDnclModeExternallyRequested: false },
            lessonMode: lessonModeInitialState,
        },
        locales: { locale },
    };
    const store = createStore((state = initial, action) => ({
        ...state,
        scratchGui: { ...state.scratchGui, editorTab: editorTabReducer(state.scratchGui.editorTab, action) },
        locales: action.type === SET_LOCALE ? { locale: action.locale } : state.locales,
    }));
    render(
        <Provider store={store}>
            <IntlProvider locale="ja" onError={() => {}}>
                <ConnectedRubyTab isVisible />
            </IntlProvider>
        </Provider>,
    );
    const settle = (run) =>
        act(async () => {
            run();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    return {
        activeTab: () => store.getState().scratchGui.editorTab.activeTabIndex,
        publish: (program) => settle(() => publishLessonProgram(program)),
        setLocale: (locale) => settle(() => store.dispatch({ type: SET_LOCALE, locale })),
    };
};

afterEach(() => publishLessonProgram(null));

test('stays in the Japanese tab when the display becomes English in a lesson with answers, and leaves it at the end', async () => {
    const tab = await setup();
    await tab.publish(LESSON);
    await tab.setLocale('en');
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    await tab.publish(null);
    expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
});

test('leaves the Japanese tab when the display becomes English outside a lesson', async () => {
    const tab = await setup();
    await tab.setLocale('en');
    expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
});

// 表示の言語を替えると、画面の全部が描き直される（ConnectedIntlProvider の key）
test('shows the program of the lesson when the tab is made anew in English', async () => {
    publishLessonProgram(LESSON);
    const tab = await setup('en');
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    expect(screen.getByTestId('lesson-answer-program-area')).toBeTruthy();
});
