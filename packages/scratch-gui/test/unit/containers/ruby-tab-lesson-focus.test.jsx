/* eslint-env jest */
// 次の問題を始めると、新しい作品のコードタブをいちど通って、日本語タブに戻る。そのとき、フォーカスをエディタへ移すか。
// 通し練習（点の付く問題）では、右の列がフォーカスを持つ（components/lesson-answer/answer-parts.jsx の AnswerPanel）。
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { legacyConfig } from '../../../src/legacy-config';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';

const mockFocus = jest.fn();
// 何を呼んでも自分を返すエディタ（Monaco は jsdom で動かない）。見るのは focus だけ
const mockAnything = () => {
    const stub = new Proxy(() => {}, {
        apply: () => stub,
        construct: () => stub,
        get: (_target, name) => {
            if (name === 'focus') return mockFocus;
            // 誤りの窓を閉じる（MarkerController の close(focusEditor)）。true なら、エディタへフォーカスを移す
            if (name === 'close') return (focusEditor) => focusEditor && mockFocus();
            if (name === 'getValue') return () => '';
            if (name === Symbol.iterator) return () => [][Symbol.iterator]();
            if (name === Symbol.toPrimitive) return () => 0;
            return name === 'then' ? null : stub;
        },
    });
    return stub;
};
jest.mock('@monaco-editor/react', () => ({
    __esModule: true,
    default: ({ onMount }) => {
        const { useEffect } = jest.requireActual('react');
        // eslint-disable-next-line react-hooks/exhaustive-deps
        useEffect(() => onMount(mockAnything(), mockAnything()), []);
        return null;
    },
}));
jest.mock('../../../src/components/lesson-answer/lesson-editor.jsx', () => ({
    __esModule: true,
    default: () => null,
}));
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
jest.mock('../../../src/lib/dncl/ruby-to-dncl', () => ({
    __esModule: true,
    ...jest.requireActual('../../../src/lib/dncl/ruby-to-dncl'),
    rubyToDncl: () => ({ dncl: '', errors: [] }),
}));
jest.mock('../../../src/lib/monaco-i18n-helper', () => ({ loadMonacoLocale: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../src/lib/ruby-generator', () => ({
    __esModule: true,
    default: { targetToCode: jest.fn(() => ''), targetsToCode: jest.fn(() => '') },
}));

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

// 日本語タブを、隠してから、もう一度見せる
const showAgain = async (lesson) => {
    const target = { id: 'target-1', isStage: false, variables: {} };
    const listeners = { on: jest.fn(), off: jest.fn(), addListener: jest.fn(), removeListener: jest.fn() };
    const vm = {
        ...listeners,
        runtime: { ...listeners, targets: [], getTargetById: () => target, getTargetForStage: () => null },
        editingTarget: target,
    };
    const state = {
        scratchGui: {
            config: legacyConfig,
            projectChanged: false,
            editorTab: { activeTabIndex: JAPANESE_TAB_INDEX },
            classroom: null,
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
        locales: { locale: 'ja' },
    };
    const store = createStore((now = state, { next }) => next || now);
    const screenOf = (isVisible) => (
        <Provider store={store}>
            <IntlProvider locale="ja" onError={() => {}}>
                <ConnectedRubyTab isVisible={isVisible} />
            </IntlProvider>
        </Provider>
    );
    const settle = (run) =>
        act(async () => {
            run();
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    publishLessonProgram(lesson);
    let view = null;
    await settle(() => {
        view = render(screenOf(true));
    });
    await settle(() => view.rerender(screenOf(false)));
    mockFocus.mockClear();
    await settle(() => view.rerender(screenOf(true)));
    return { settle, state, store };
};

// 新しい作品のプログラムに替わる。コードタブを通るあいだなので、日本語モードはまだ入っていない
const startNext = async ({ settle, state, store }) => {
    const { scratchGui } = state;
    const next = (changes) => ({ next: { ...state, scratchGui: { ...scratchGui, ...changes } }, type: 'next' });
    const dnclMode = { ...scratchGui.dnclMode, dnclMode: false };
    await settle(() => store.dispatch(next({ dnclMode })));
    mockFocus.mockClear();
    await settle(() => store.dispatch(next({ dnclMode, rubyCode: { ...scratchGui.rubyCode, code: 'b = 2' } })));
};

beforeAll(() => {
    // jsdom に無い
    global.ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
});
afterAll(() => {
    delete global.ResizeObserver;
});
beforeEach(() => window.localStorage.setItem('smalruby:dnclMode', 'true'));
afterEach(() => {
    act(() => publishLessonProgram(null));
    window.localStorage.clear();
});

test('the editor takes the focus outside a lesson, and in the problems without points, as before', async () => {
    await showAgain(null);
    expect(mockFocus).toHaveBeenCalled();
    await showAgain(LESSON);
    expect(mockFocus).toHaveBeenCalled();
});

test('the editor leaves the focus to the answers when the problem asks for it', async () => {
    await showAgain({ ...LESSON, keepsFocus: true });
    expect(mockFocus).not.toHaveBeenCalled();
});

test('the editor takes the focus with the program of the next project, as before', async () => {
    await startNext(await showAgain(LESSON));
    expect(mockFocus).toHaveBeenCalled();
});

test('the editor leaves the focus to the answers with the program of the next project', async () => {
    await startNext(await showAgain({ ...LESSON, keepsFocus: true }));
    expect(mockFocus).not.toHaveBeenCalled();
});
