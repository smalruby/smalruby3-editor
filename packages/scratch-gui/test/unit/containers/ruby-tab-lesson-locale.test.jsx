// 日本語でない表示で、日本語タブを出し続ける時と、消える時（lib/lessons/japanese-tab-offered.js）。
import { act, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../src/legacy-config';
import { dropJapaneseDraft, keepJapaneseDraft } from '../../../src/lib/dncl/dncl-draft';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import dnclModeReducer from '../../../src/reducers/dncl-mode';
import editorTabReducer, {
    BLOCKS_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
} from '../../../src/reducers/editor-tab';
import lessonModeReducer, {
    closeLesson,
    lessonModeInitialState,
    openChallenge,
} from '../../../src/reducers/lesson-mode';

jest.mock('@monaco-editor/react', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/lib/ruby-to-blocks-converter-hoc.jsx', () => (C) => C);
jest.mock('../../../src/containers/genai-concierge.jsx', () => () => null);
const mockToolbar = jest.fn(() => null);
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => ({
    __esModule: true,
    default: (props) => mockToolbar(props),
}));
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
const LEAVE_CLASS = 'test/LEAVE_CLASS';
const ASSIGNMENT = {
    role: 'student',
    sessionToken: 'token',
    studentLesson: { courseId: 'trace-table', challengeIds: ['trace-table-l1-table'] },
};

const LESSON = {
    blanks: null,
    canRun: false,
    hasProgram: true,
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

const setup = async (
    locale = 'ja',
    { activeTabIndex = JAPANESE_TAB_INDEX, classroom = null, lessonMode = lessonModeInitialState } = {},
) => {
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
            editorTab: { activeTabIndex },
            classroom,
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
            lessonMode,
        },
        locales: { locale },
    };
    const store = createStore((state = initial, action) => ({
        ...state,
        scratchGui: {
            ...state.scratchGui,
            classroom: action.type === LEAVE_CLASS ? null : state.scratchGui.classroom,
            dnclMode: dnclModeReducer(state.scratchGui.dnclMode, action),
            editorTab: editorTabReducer(state.scratchGui.editorTab, action),
            lessonMode: lessonModeReducer(state.scratchGui.lessonMode, action),
        },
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
        dnclMode: () => store.getState().scratchGui.dnclMode,
        dispatch: (action) => settle(() => store.dispatch(action)),
        publish: (program) => settle(() => publishLessonProgram(program)),
        setLocale: (locale) => settle(() => store.dispatch({ type: SET_LOCALE, locale })),
    };
};

beforeEach(() => window.localStorage.setItem('smalruby:dnclMode', 'true'));
afterEach(() => {
    act(() => publishLessonProgram(null));
    dropJapaneseDraft();
    window.localStorage.clear();
});

test('stays in the Japanese tab when the display becomes English in a lesson with answers, also after the end', async () => {
    const tab = await setup();
    await tab.dispatch(openChallenge('trace-table-l1-table'));
    await tab.publish(LESSON);
    await tab.setLocale('en');
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    await tab.dispatch(closeLesson());
    await tab.publish(null);
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
});

test('leaves the Japanese tab when the display becomes English outside a lesson', async () => {
    const tab = await setup();
    await tab.setLocale('en');
    expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
});

// 表示の言語を替えると、画面の全部が描き直される（ConnectedIntlProvider の key）
test('shows the program of the lesson when the tab is made anew in English', async () => {
    publishLessonProgram(LESSON);
    const lessonMode = lessonModeReducer(lessonModeInitialState, openChallenge('trace-table-l1-table'));
    const tab = await setup('en', { lessonMode });
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    expect(screen.getByTestId('lesson-answer-program-area')).toBeTruthy();
});

// URL の `tab=ruby` で開いたページでも、日本語タブにいるときに作り直されたら、日本語で見せる（getInitialDnclMode は URL を先に見る）
test.each(['ja', 'en'])('%s: the Japanese tab made anew after a lesson is written in Japanese', async (locale) => {
    window.localStorage.setItem('smalruby:dnclMode', 'false');
    const opened = lessonModeReducer(lessonModeInitialState, openChallenge('trace-table-l1-table'));
    const tab = await setup(locale, { lessonMode: lessonModeReducer(opened, closeLesson()) });
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    expect(mockToolbar.mock.lastCall[0].dnclMode).toBe(true);
});

describe('an assignment with a Japanese course, in English', () => {
    test('the Japanese tab is used in it, and gives way to the Ruby tab when the student leaves the class', async () => {
        const tab = await setup('en', { classroom: ASSIGNMENT });
        expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
        expect(tab.dnclMode().dnclMode).toBe(true);
        await tab.dispatch({ type: LEAVE_CLASS });
        expect(tab.activeTab()).toBe(RUBY_TAB_INDEX);
    });

    test('leaving the class keeps the tab while a line in it cannot be read: the Ruby tab would lose it', async () => {
        keepJapaneseDraft({ targetId: 'target-1', ruby: '', text: 'a = @' });
        const tab = await setup('en', { classroom: ASSIGNMENT });
        expect(tab.dnclMode().japaneseEditError).toBe(true);
        await tab.dispatch({ type: LEAVE_CLASS });
        expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
        expect(tab.dnclMode().japaneseEditError).toBe(true);
    });

    test('leaving the class in the Code tab gives all the blocks back', async () => {
        const tab = await setup('en', { activeTabIndex: BLOCKS_TAB_INDEX, classroom: ASSIGNMENT });
        expect(tab.dnclMode().dnclMode).toBe(true);
        await tab.dispatch({ type: LEAVE_CLASS });
        expect(tab.activeTab()).toBe(BLOCKS_TAB_INDEX);
        expect(tab.dnclMode().dnclMode).toBe(false);
    });
});

// 日本語にできずにコードタブへ戻ったときや、URL の `tab=ruby` で開いたページでは、端末の記録と、いまの絞り込みがちがう
test('leaving the class in the Code tab gives all the blocks back, whatever the browser remembers', async () => {
    window.localStorage.setItem('smalruby:dnclMode', 'false');
    const tab = await setup('en', { activeTabIndex: BLOCKS_TAB_INDEX, classroom: ASSIGNMENT });
    expect(tab.dnclMode().dnclMode).toBe(true);
    await tab.dispatch({ type: LEAVE_CLASS });
    expect(tab.dnclMode().dnclMode).toBe(false);
});

// 表示の言語を替えると、タブは作り直される
test('the Japanese tab made anew in English stays while a line in it cannot be read', async () => {
    keepJapaneseDraft({ targetId: 'target-1', ruby: '', text: 'a = @' });
    const tab = await setup('en');
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    expect(tab.dnclMode().japaneseEditError).toBe(true);
    await tab.setLocale('ja');
    expect(tab.activeTab()).toBe(JAPANESE_TAB_INDEX);
    expect(tab.dnclMode().japaneseEditError).toBe(true);
});

test('a page opened without the Japanese tab does not keep the blocks of the Japanese of the last visit', async () => {
    const tab = await setup('en', { activeTabIndex: BLOCKS_TAB_INDEX });
    expect(tab.dnclMode().dnclMode).toBe(false);
});
