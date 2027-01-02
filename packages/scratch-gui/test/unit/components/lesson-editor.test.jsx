/* eslint-env jest */
// 答えを書く問題のあいだ、日本語タブのエディタに足すもの。Monaco は、使う関数だけの代わりを渡す。
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonEditor, { blankSize, findBlankPlaces } from '../../../src/components/lesson-answer/lesson-editor.jsx';
import { lines } from '../../../src/lib/lessons/answer-problems/lines';
import { runProgram } from '../../../src/lib/lessons/answer-problems/run-program';
import { ja } from '../../../src/lib/lessons/lessons.locale';
import '../../helpers/performance-marks';

const FONT = {
    fontFamily: 'monospace',
    fontSize: 16,
    lineHeight: 24,
    typicalFullwidthCharacterWidth: 16,
    typicalHalfwidthCharacterWidth: 10,
};
const GUTTER = 3;

const makeEditor = () => {
    const node = document.createElement('div');
    const input = document.createElement('textarea');
    node.appendChild(input);
    document.body.appendChild(node);
    const state = { decorations: [], mouse: null, node, input };
    const disposable = { dispose: () => {} };
    state.editor = {
        addContentWidget: (widget) => node.appendChild(widget.getDomNode()),
        removeContentWidget: (widget) => widget.getDomNode().remove(),
        createDecorationsCollection: (decorations) => {
            state.decorations = decorations;
            return { clear: () => {} };
        },
        getDomNode: () => node,
        getOption: () => FONT,
        onDidChangeConfiguration: () => disposable,
        onDidLayoutChange: () => disposable,
        onMouseDown: (listener) => {
            state.mouse = listener;
            return disposable;
        },
        revealLineInCenterIfOutsideViewport: jest.fn(),
    };
    return state;
};
const monaco = {
    Range: function (startLine, startColumn, endLine, endColumn) {
        Object.assign(this, { startLine, startColumn, endLine, endColumn });
    },
    editor: { EditorOption: { fontInfo: 1 }, MouseTargetType: { GUTTER_LINE_NUMBERS: GUTTER } },
};

const open = (lesson) => {
    const state = makeEditor();
    const onOpen = jest.fn();
    const draw = (more = {}) => (
        <IntlProvider locale="ja" messages={ja} onError={() => {}}>
            <LessonEditor
                editor={state.editor}
                lesson={{
                    blanks: null,
                    follow: null,
                    id: 'x',
                    isEditable: false,
                    onBlank: () => {},
                    onMove: () => {},
                    values: {},
                    ...lesson,
                    ...more,
                }}
                monaco={monaco}
                onHeightChange={() => {}}
                onOpen={onOpen}
            />
        </IntlProvider>
    );
    const { rerender } = render(draw());
    return { ...state, state, onOpen, update: (more) => rerender(draw(more)) };
};
const lineOf = (state, name) => {
    const found = state.decorations.find(({ options }) => options.className === name);
    return found ? found.range.startLine : null;
};

const RULE = '# すべての配列の添字は 1 から始まる。';

test('the places of the blanks, and room for the longest choice', () => {
    expect(findBlankPlaces('a = 1\n【ア】 = 【イ】 + 【ア】', { ア: ['x'], イ: ['y'] })).toEqual([
        { column: 1, line: 2, name: 'ア', options: ['x'] },
        { column: 7, line: 2, name: 'イ', options: ['y'] },
        { column: 13, line: 2, name: 'ア', options: ['x'] },
    ]);
    // 半角 10 文字 = 100px を 0.875 倍したものと、矢印と枠
    const { gap, width } = blankSize(['0123456789', 'ア'], { full: 16, half: 10 });
    expect(width).toBe(114);
    expect(3 * 16 + gap * 10).toBeGreaterThanOrEqual(width);
});

test('a blank is chosen in the editor; its keys do not go to the editor', () => {
    const onBlank = jest.fn();
    const { node } = open({ blanks: { ア: ['i', 's'] }, onBlank, program: 'a = 【ア】' });
    const select = screen.getByTestId('lesson-answer-blank-ア');
    expect(node).toContainElement(select);
    fireEvent.change(select, { target: { value: 's' } });
    expect(onBlank).toHaveBeenCalledWith('ア', 's');
    const heard = jest.fn();
    node.addEventListener('keydown', heard);
    fireEvent.keyDown(select, { key: 'ArrowDown' });
    expect(heard).not.toHaveBeenCalled();
});

test('a chosen blank shows its mark only when asked to, and has room for it', () => {
    const lesson = { blanks: { ア: ['i + 1', 's'] }, program: 'a = 【ア】', values: { ア: 's' } };
    const { update } = open(lesson);
    const select = screen.getByTestId('lesson-answer-blank-ア');
    const widthOf = () => parseInt(select.parentElement.style.width, 10);
    expect(select.selectedOptions[0].textContent).toBe('s');
    const before = widthOf();
    update({ showsNames: true });
    expect([...select.options].map(({ textContent }) => textContent)).toEqual(['ア を選ぶ', 'ア i + 1', 'ア s']);
    expect(select).toHaveValue('s');
    expect(widthOf()).toBeGreaterThan(before);
});

test('the marked line and the next line are counted after the rules of the problem', async () => {
    const program = lines(RULE, 'a = 1', 'b = 2', '表示する(a)');
    const record = await runProgram(program);
    const onMove = jest.fn();
    const { onOpen, state, update } = open({ markedLine: 2, onMove, program });
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledWith(program);
    expect(lineOf(state, 'lesson-marked-line')).toBe(3);
    expect(lineOf(state, 'lesson-current-line')).toBeNull();
    update({ follow: { position: 0, record } });
    expect(lineOf(state, 'lesson-current-line')).toBe(2);
    expect(screen.getByTestId('lesson-answer-follow')).toBeInTheDocument();
    // 行番号を押すと、次にその行が動く所まで進む。約束の行と、本文を押しても動かない
    const press = (type, lineNumber) => act(() => state.mouse({ target: { type, position: { lineNumber } } }));
    press(GUTTER, 1);
    press(GUTTER + 1, 4);
    expect(onMove).not.toHaveBeenCalled();
    press(GUTTER, 4);
    expect(onMove).toHaveBeenCalledWith(2);
    expect(onOpen).toHaveBeenCalledTimes(1);
});

test('the same as pressing a line number can be done with the keyboard: choose a line and go', async () => {
    const program = lines(RULE, 'a = 1', 'b = 2', '表示する(a)');
    const record = await runProgram(program);
    const onMove = jest.fn();
    open({ follow: { position: 0, record }, onMove, program });
    const select = screen.getByTestId('lesson-answer-follow-line');
    expect([...select.options].map(({ textContent }) => textContent)).toEqual(['(01)', '(02)', '(03)']);
    fireEvent.change(select, { target: { value: '3' } });
    expect(onMove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('lesson-answer-follow-go'));
    expect(onMove).toHaveBeenCalledWith(2);
    fireEvent.change(select, { target: { value: '1' } });
    fireEvent.click(screen.getByTestId('lesson-answer-follow-go'));
    expect(screen.getByTestId('lesson-answer-follow-note')).toHaveTextContent('(01) が動くのは、ここが最後です');
});

test('writing: after Esc, Tab is not given to the editor, and the screen says so', () => {
    const { input } = open({ isEditable: true, program: 'a = 1' });
    expect(screen.getByText(/Esc のあと Tab/)).toBeInTheDocument();
    const heard = [];
    input.addEventListener('keydown', ({ key }) => heard.push(key));
    const type = (key, more) => fireEvent.keyDown(input, { key, ...more });
    type('Tab');
    type('Escape');
    type('Shift', { shiftKey: true });
    type('Tab', { shiftKey: true });
    type('a');
    type('Tab');
    expect(heard).toEqual(['Tab', 'Escape', 'Shift', 'a', 'Tab']);
});
