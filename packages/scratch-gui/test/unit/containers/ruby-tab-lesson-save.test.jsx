// 答えを書く問題のレッスンの途中で保存・提出したときに、作品に入るもの。ふだんの日本語タブと同じ道（rubyCode と変換の HOC）を通る。
import { act, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import { combineReducers, createStore } from 'redux';
import ConnectedRubyTab from '../../../src/containers/ruby-tab.jsx';
import { DnclRuntimeWarnings } from '../../../src/containers/ruby-tab/dncl-runtime-warnings';
import { legacyConfig } from '../../../src/legacy-config';
import {
    discardLessonProgram,
    publishLessonProgram,
    putLessonProgramInProject,
    runLessonProgram,
} from '../../../src/lib/lessons/answer-problems/lesson-program';
import { STOPPING_CHECKS } from '../../../src/lib/lessons/answer-problems/stopping-checks';
import { targetCodeToBlocks } from '../../../src/lib/ruby-to-blocks-converter';
import RubyToBlocksConverterHOC from '../../../src/lib/ruby-to-blocks-converter-hoc.jsx';
import dnclModeReducer from '../../../src/reducers/dncl-mode';
import editorTabReducer, { JAPANESE_TAB_INDEX } from '../../../src/reducers/editor-tab';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import projectChangedReducer from '../../../src/reducers/project-changed';
import rubyCodeReducer from '../../../src/reducers/ruby-code';

let mockEditorOptions = null;
jest.mock('@monaco-editor/react', () => ({
    __esModule: true,
    default: ({ options }) => {
        mockEditorOptions = options;
        return null;
    },
}));
jest.mock('../../../src/containers/genai-concierge.jsx', () => () => null);
let mockExecuteLine = null;
jest.mock('../../../src/components/ruby-toolbar/ruby-toolbar.jsx', () => ({
    __esModule: true,
    default: ({ onExecuteLine }) => {
        mockExecuteLine = onExecuteLine;
        return null;
    },
}));
jest.mock('../../../src/containers/ruby-downloader.jsx', () => ({ __esModule: true, default: () => null }));
jest.mock('../../../src/containers/ruby-tab/debug-globals', () => jest.fn());
jest.mock('../../../src/lib/module-sync', () => ({ syncModules: jest.fn(() => Promise.resolve()) }));
jest.mock('../../../src/lib/ruby-to-blocks-converter', () => ({
    ...jest.requireActual('../../../src/lib/ruby-to-blocks-converter'),
    targetCodeToBlocks: jest.fn(),
}));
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

const lessonOf = (finalSource, changes = {}) => ({
    blanks: null,
    canRun: false,
    hasProgram: true,
    finalSource,
    firstProgram: 'a = 1',
    follow: null,
    id: 'lesson',
    isEditable: true,
    limits: { tabs: ['japanese'], commandList: false },
    markedLine: null,
    onWrite: () => {},
    program: finalSource,
    promises: [],
    runLocked: 'runLocked',
    values: {},
    ...changes,
});

// 保存する所（sb3-downloader など）の代わり
let convert = null;
const Saver = RubyToBlocksConverterHOC(({ targetCodeToBlocks: toBlocks }) => {
    convert = toBlocks;
    return null;
});

// 作品に入った Ruby（変換して入れたもの）
let applied = [];
const constant = (value) => () => value;

const setup = async () => {
    const target = {
        id: 'target-1',
        isStage: false,
        variables: {},
        blocks: { getScripts: () => ['top'], getBlock: () => ({}), getOpcode: () => 'data_setvariableto' },
    };
    const vm = {
        runtime: {
            targets: [],
            // 前の作品のスプライトは、もう無い
            getTargetById: (id) => (vm.editingTarget.id === id ? vm.editingTarget : null),
            getTargetForStage: () => null,
            on: jest.fn(),
            off: jest.fn(),
            removeListener: jest.fn(),
            emit: jest.fn(),
            threads: [],
            toggleScript: jest.fn(),
            stopForTarget: jest.fn(),
        },
        editingTarget: target,
        on: jest.fn(),
        off: jest.fn(),
        addListener: jest.fn(),
        removeListener: jest.fn(),
        setEditingTarget: jest.fn(),
    };
    const store = createStore(
        combineReducers({
            scratchGui: combineReducers({
                config: constant(legacyConfig),
                projectChanged: projectChangedReducer,
                editorTab: editorTabReducer,
                targets: (state = { editingTarget: 'target-1' }, action) =>
                    action.type === 'test/TARGET' ? { editingTarget: action.id } : state,
                rubyCode: rubyCodeReducer,
                settings: constant({ rubyVersion: '2', v1PromptDismissed: false }),
                vm: constant(vm),
                projectTitle: constant('Test Project'),
                menus: constant({}),
                alerts: (state = { visible: true, alertsList: [] }, action) =>
                    action.type === 'scratch-gui/alerts/SHOW_ALERT'
                        ? { ...state, alertsList: [...state.alertsList, action.alertId] }
                        : state,
                tutorialOnboarding: constant({ rubyTabUsed: true }),
                koshienFile: constant({ aiSaveStatus: null }),
                dnclMode: dnclModeReducer,
                lessonMode: (state = lessonModeInitialState, action) =>
                    action.type === 'test/START' ? { ...state, pendingChallengeId: action.id } : state,
            }),
            locales: constant({ locale: 'ja' }),
        }),
        {
            scratchGui: {
                editorTab: { activeTabIndex: JAPANESE_TAB_INDEX },
                dnclMode: { dnclMode: true, exitDnclModeExternallyRequested: false, japaneseEditError: false },
                rubyCode: { target, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            },
        },
    );
    const settle = (run) =>
        act(async () => {
            const result = await run();
            await new Promise((resolve) => setTimeout(resolve, 0));
            return result;
        });
    window.localStorage.setItem('smalruby:dnclMode', 'true');
    publishLessonProgram(lessonOf('a = 1'));
    render(
        <Provider store={store}>
            <IntlProvider locale="ja" onError={() => {}}>
                <ConnectedRubyTab isVisible />
                <Saver />
            </IntlProvider>
        </Provider>,
    );
    await settle(() => {});
    const gui = () => store.getState().scratchGui;
    return {
        gui,
        vm,
        publish: (program) => settle(() => publishLessonProgram(program)),
        // 作品が新しくなった（編集するスプライトが変わる）
        replaceProject: (id) =>
            settle(() => {
                vm.editingTarget = { id, isStage: false };
                store.dispatch({ type: 'test/TARGET', id });
            }),
        // チャレンジを始めているところ（null で、始め終わった）
        start: (id) => store.dispatch({ type: 'test/START', id }),
        save: (options) =>
            settle(async () => {
                const converter = await convert({}, options);
                if (converter.result) await converter.apply();
            }),
        settle,
    };
};

beforeEach(() => {
    applied = [];
    targetCodeToBlocks.mockImplementation((_vm, target, code) =>
        Promise.resolve({
            result: true,
            errors: [],
            blocks: {},
            apply: () => {
                applied.push([target.id, code]);
                return Promise.resolve();
            },
        }),
    );
});
afterEach(() => act(async () => publishLessonProgram(null)));

test('saving right after the start puts the program of the problem in the project, not an empty one', async () => {
    const tab = await setup();
    await tab.save();
    expect(applied).toEqual([['target-1', expect.stringContaining('a = 1')]]);
});

test('opening a problem is not a change of the student, writing is one', async () => {
    const tab = await setup();
    expect(tab.gui().projectChanged).toBe(false);
    await tab.publish(lessonOf('a = 2'));
    expect(tab.gui().projectChanged).toBe(true);
});

test('saving puts what is written now, once', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 2'));
    await tab.save({ silent: true });
    await tab.save({ silent: true });
    expect(applied).toEqual([['target-1', expect.stringContaining('a = 2')]]);
    expect(tab.gui().rubyCode.modified).toBe(false);
});

test('a line which cannot be read stops the save and tells it, as usual; the next right line saves', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = @'));
    await tab.save();
    expect(applied).toEqual([]);
    expect(tab.gui().alerts.alertsList).toContain('convertJapaneseError');
    await tab.publish(lessonOf('a = 3'));
    await tab.save();
    expect(applied).toEqual([['target-1', expect.stringContaining('a = 3')]]);
});

test('the errors of the last conversion go away when the lines written next cannot be read', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 1 + 2'));
    targetCodeToBlocks.mockImplementation(() =>
        Promise.resolve({
            result: false,
            errors: [{ row: 0, column: 0, source: 'a', text: 'wrong', type: 'error' }],
        }),
    );
    await tab.save();
    expect(tab.gui().rubyCode.errors).toHaveLength(1);
    await tab.publish(lessonOf('a = @'));
    expect(tab.gui().rubyCode.errors).toEqual([]);
});

test('the next challenge: the program of the last one does not go to a project, nor is its error told', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 2'));
    await tab.publish(lessonOf('a = @'));
    await tab.replaceProject('target-2');
    expect(applied).toEqual([]);
    expect(tab.gui().alerts.alertsList).not.toContain('convertJapaneseError');
    await tab.publish(lessonOf('b = 1', { id: 'next' }));
    await tab.save();
    expect(applied).toEqual([['target-2', expect.stringContaining('b = 1')]]);
});

test('another project opened during the lesson does not get the program of the lesson', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = @'));
    await tab.settle(() => {
        discardLessonProgram();
        publishLessonProgram(null);
    });
    await tab.replaceProject('target-2');
    await tab.save();
    expect(applied).toEqual([]);
    expect(tab.gui().dnclMode.japaneseEditError).toBe(false);
});

// 本物の VM では、作品が先に替わり、レッスンのおわりはあとから届く
test('nor does it when the project comes before the lesson ends', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 2'));
    await tab.replaceProject('target-2');
    expect(tab.gui().rubyCode).toMatchObject({ code: '', modified: false });
    await tab.save();
    await tab.settle(() => {
        discardLessonProgram();
        publishLessonProgram(null);
    });
    await tab.save();
    expect(applied).toEqual([]);
    expect(tab.gui().rubyCode).toMatchObject({ code: '', modified: false });
});

test('the same challenge started again puts its program in the new project', async () => {
    const tab = await setup();
    await tab.settle(() => tab.start('trace-table-l1-edit'));
    await tab.replaceProject('target-2');
    await tab.settle(() => tab.start(null));
    await tab.save();
    expect(applied).toEqual([['target-2', expect.stringContaining('a = 1')]]);
});

// ふだんは変換しないで保存する所（不具合の報告・先生のひな形）
test('the places which save without converting can ask for the program of the lesson', async () => {
    const tab = await setup();
    let isReady = null;
    await tab.settle(async () => {
        isReady = await putLessonProgramInProject();
    });
    expect(isReady).toBe(true);
    expect(applied).toEqual([['target-1', expect.stringContaining('a = 1')]]);
    await tab.publish(lessonOf('a = @'));
    await tab.settle(async () => {
        isReady = await putLessonProgramInProject();
    });
    expect(isReady).toBe(false);
    expect(tab.gui().alerts.alertsList).toEqual([]);
});

test('outside a lesson they save as they are', async () => {
    publishLessonProgram(null);
    expect(await putLessonProgramInProject()).toBe(true);
    expect(applied).toEqual([]);
});

// おえたとき（途中でやめたときも）に残った空欄には、正しい答えが入る。そのことを知らせる（A27）
describe('the end of the lesson', () => {
    test('tells that the right answers went into the blanks which were left', async () => {
        const tab = await setup();
        await tab.publish(lessonOf('a = 2', { fillsBlanks: true }));
        expect(tab.gui().alerts.alertsList).toEqual([]);
        await tab.publish(null);
        expect(tab.gui().alerts.alertsList).toEqual(['lessonBlanksFilled']);
    });

    test('tells nothing when no blank was left, or when another project was opened', async () => {
        const tab = await setup();
        await tab.publish(null);
        await tab.publish(lessonOf('a = 2', { fillsBlanks: true }));
        await tab.settle(() => {
            discardLessonProgram();
            publishLessonProgram(null);
        });
        expect(tab.gui().alerts.alertsList).toEqual([]);
    });
});

// 判定の記録と同じく、番号の外れと 0 での割り算では、その行で止める。ふだんの日本語タブは、知らせて続ける
test('only the program of a lesson stops at the mistakes which stop the record', async () => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    await tab.settle(() => runLessonProgram());
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun.mock.calls[0][0].stopOn).toEqual(STOPPING_CHECKS);
    await tab.publish(null);
    // 動いているあいだの ▶ は、止めるボタン
    await tab.settle(() => mockExecuteLine(1));
    await tab.settle(() => mockExecuteLine(1));
    expect(startRun).toHaveBeenCalledTimes(2);
    expect(startRun.mock.calls[1][0].stopOn).toBeUndefined();
    startRun.mockRestore();
});

// 判定の記録は、毎回新しい VM で動かす。画面でも、動かすたびに変数を 0、配列を空から始める（#5815）
test('only the program of a lesson starts with the variables cleared, each time it runs', async () => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    const { editingTarget, runtime } = tab.vm;
    const count = { name: 'goukei', type: '', value: 150 };
    const list = { name: 'Kazu', type: 'list', value: [1, 2] };
    editingTarget.variables = { count, list };
    const started = [];
    runtime.toggleScript.mockImplementation(() => started.push([count.value, list.value]));
    await tab.settle(() => runLessonProgram());
    count.value = 150;
    list.value = [1, 2];
    await tab.settle(() => runLessonProgram());
    expect(started).toEqual([
        [0, []],
        [0, []],
    ]);
    count.value = 150;
    list.value = [1, 2];
    // おえても、値は残る。おえたあとは、ふだんの日本語タブと同じく、残った値から続ける
    await tab.publish(null);
    expect(count.value).toBe(150);
    await tab.settle(() => mockExecuteLine(1));
    await tab.settle(() => mockExecuteLine(1));
    expect(started).toHaveLength(3);
    expect(started[2]).toEqual([150, [1, 2]]);
    startRun.mockRestore();
});

// ブロックに変換しているあいだに、ほかの作品が開いた・レッスンがおわったときは、利用者の作品の値なので消さない（#5815）
test.each([
    // 本物の VM では、作品が先に替わり、レッスンのおわりはあとから届く
    ['another project is opened', (vm, opened) => Object.assign(vm, { editingTarget: opened })],
    ['the lesson ends', () => publishLessonProgram(null)],
])('the values stay when %s while the program is made into blocks', async (_name, happen) => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    const { editingTarget } = tab.vm;
    editingTarget.variables = { count: { name: 'goukei', type: '', value: 150 } };
    const opened = { ...editingTarget, id: 'target-2', variables: { score: { name: 'score', type: '', value: 7 } } };
    targetCodeToBlocks.mockImplementation(() =>
        Promise.resolve({
            result: true,
            errors: [],
            blocks: {},
            apply: () => {
                happen(tab.vm, opened);
                return Promise.resolve();
            },
        }),
    );
    await tab.settle(() => runLessonProgram());
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(editingTarget.variables.count.value).toBe(150);
    expect(opened.variables.score.value).toBe(7);
    startRun.mockRestore();
});

// おえたあとにコードタブで押したブロックは startRun を通らないので、おえたときに、止める指定を消す
test.each([
    ['ends', () => publishLessonProgram(null)],
    [
        'ends with another project',
        () => {
            discardLessonProgram();
            publishLessonProgram(null);
        },
    ],
])('the program no longer stops at the mistakes once the lesson %s', async (_name, end) => {
    const tab = await setup();
    const goOn = jest.spyOn(DnclRuntimeWarnings.prototype, 'goOn');
    await tab.publish(lessonOf('a = 2'));
    expect(goOn).not.toHaveBeenCalled();
    await tab.settle(end);
    expect(goOn).toHaveBeenCalledTimes(1);
    goOn.mockRestore();
});

test('nor does it when the lesson ends while its program is being made into blocks', async () => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    await tab.settle(() => {
        runLessonProgram();
        publishLessonProgram(null);
    });
    expect(startRun).toHaveBeenCalledTimes(1);
    expect(startRun.mock.calls[0][0].stopOn).toBeUndefined();
    startRun.mockRestore();
});

// 空欄の問題では、エディタの本文（空欄のまま）と動かす本文（選んだものが入る）がちがう。行番号は、見せている本文のもの（#5808）
test('the warnings of the lesson know the text the editor shows', async () => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    await tab.publish(lessonOf('a = 2', { program: 'a = 【ア】' }));
    await tab.settle(() => runLessonProgram());
    expect(startRun.mock.calls[0][0]).toMatchObject({ japanese: 'a = 2', shown: 'a = 【ア】' });
    startRun.mockRestore();
});

// 書きかえで、冒頭に約束の行を貼っても、コンソールの番号は、エディタの余白の番号（約束の次の行が (01)）と同じ
test('the warnings of the lesson do not count the rules written over the program', async () => {
    const startRun = jest.spyOn(DnclRuntimeWarnings.prototype, 'startRun').mockImplementation(() => {});
    const tab = await setup();
    await tab.publish(lessonOf('# すべての配列の添字は 1 から始まる。\na = 2'));
    await tab.settle(() => runLessonProgram());
    const { contexts } = startRun.mock;
    expect(contexts[0].getUnnumberedLineCount()).toBe(1);
    await tab.publish(null);
    expect(contexts[0].getUnnumberedLineCount()).toBe(0);
    startRun.mockRestore();
});

// Monaco は、既定（editable）では、読むだけのエディタに波線を描かない
test('the wavy lines are drawn in the problems which can only be read', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 2', { program: 'a = 【ア】', isEditable: false }));
    expect(mockEditorOptions).toMatchObject({ readOnly: true, renderValidationDecorations: 'on' });
    await tab.publish(null);
    expect(mockEditorOptions).toMatchObject({ readOnly: false, renderValidationDecorations: 'editable' });
});

// 空欄を選んでも、エディタの本文は変わらない
test('the wavy lines go away when a blank is chosen again or another problem opens, not when a line is followed', async () => {
    const tab = await setup();
    const program = 'a = 【ア】';
    const chosen = lessonOf('a = 2', { program, values: { ア: '2' } });
    await tab.publish(chosen);
    const clear = jest.spyOn(DnclRuntimeWarnings.prototype, 'clearMarkers');
    await tab.publish({ ...chosen, canRun: true, follow: { position: 1 } });
    expect(clear).not.toHaveBeenCalled();
    await tab.publish(lessonOf('a = 3', { program, values: { ア: '3' } }));
    expect(clear).toHaveBeenCalledTimes(1);
    await tab.publish(lessonOf('b = 1', { id: 'next' }));
    expect(clear).toHaveBeenCalledTimes(2);
    clear.mockRestore();
});

// 通し練習で時間を計っているあいだ・結果を見ているあいだは、どの道からも動かさない
test('nothing runs from the run button, a line nor a shortcut while the lesson stops running', async () => {
    const tab = await setup();
    await tab.publish(lessonOf('a = 2', { stopsRunning: true }));
    targetCodeToBlocks.mockClear();
    await tab.settle(() => runLessonProgram());
    await tab.settle(() => mockExecuteLine(1));
    await tab.settle(() => mockExecuteLine(1, { greenFlag: true }));
    expect(targetCodeToBlocks).not.toHaveBeenCalled();
    await tab.publish(lessonOf('a = 2'));
    await tab.settle(() => runLessonProgram());
    expect(targetCodeToBlocks).toHaveBeenCalled();
});
