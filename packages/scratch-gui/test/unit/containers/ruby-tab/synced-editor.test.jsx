// 打っているあいだに、1 字前の文でエディタを入れかえない（カーソルが末尾へ飛び、打った字が消える）ことの確かめ
import { act, render } from '@testing-library/react';
import React from 'react';
import SyncedEditor from '../../../../src/containers/ruby-tab/synced-editor.jsx';

// 中身とカーソルだけを持つ、エディタの代わり。値の入れかえは @monaco-editor/react と同じ決まり
const mockModel = { text: '', listener: null, cursor: { lineNumber: 1, column: 1 }, readOnly: false };
const mockSetText = (text) => {
    mockModel.text = text;
    mockModel.listener(text, {});
};
// Monaco は、入れかえた文の終わりにカーソルを送る
const mockEnd = { lineNumber: 9, column: 9 };
const mockEditor = {
    getValue: () => mockModel.text,
    getOption: () => mockModel.readOnly,
    getModel: () => ({
        getValue: () => mockModel.text,
        getPositionAt: (offset) => ({ lineNumber: 1, column: offset + 1 }),
        setValue: mockSetText,
    }),
    getPosition: () => mockModel.cursor,
    setPosition: (position) => {
        mockModel.cursor = position;
    },
    onDidChangeCursorPosition: (listener) => {
        mockModel.moved = listener;
    },
    revealPositionInCenterIfOutsideViewport: jest.fn(),
    pushUndoStop: jest.fn(),
    // 1 行の文だけ
    executeEdits: jest.fn((source, [{ range, text }]) => {
        mockModel.cursor = mockEnd;
        mockSetText(
            mockModel.text.slice(0, range.startColumn - 1) + text + mockModel.text.slice(range.endColumn - 1),
        );
    }),
};
const mockMonaco = { editor: { EditorOption: { readOnly: 1 } } };

jest.mock('@monaco-editor/react', () => {
    const { useEffect } = jest.requireActual('react');
    return {
        __esModule: true,
        default: ({ defaultValue, value, onChange, onMount }) => {
            mockModel.listener = onChange;
            useEffect(() => {
                mockModel.text = value ?? defaultValue ?? '';
                onMount(mockEditor, mockMonaco);
            }, []);
            // value を渡すと、部品は中身とちがうときに全文を入れかえる
            useEffect(() => {
                if (value !== undefined && value !== mockModel.text) {
                    mockEditor.executeEdits('', [{ text: value }]);
                }
            }, [value]);
            return null;
        },
    };
});

const at = (column) => ({ lineNumber: 1, column });
// 人がカーソルを置く
const put = (column) => {
    mockModel.cursor = at(column);
    mockModel.moved({});
};
const type = (text) => {
    put(text.length + 1);
    mockSetText(text);
};

describe('SyncedEditor', () => {
    let onChange;
    let places;
    let remake;
    let show;
    beforeEach(() => {
        Object.assign(mockModel, { text: '', listener: null, cursor: at(1), readOnly: false });
        jest.clearAllMocks();
        onChange = jest.fn();
        places = new Map();
        const element = (value, place = 'ruby:a') => (
            <SyncedEditor onChange={onChange} onMount={() => {}} place={place} places={places} value={value} />
        );
        const view = render(element('temp = '));
        show = (...args) => act(() => view.rerender(element(...args)));
        remake = (value) => {
            view.unmount();
            mockModel.cursor = at(1);
            render(element(value));
        };
    });

    test('shows the first text', () => {
        expect(mockModel.text).toBe('temp = ');
    });

    test('keeps the letters typed before the text of the letter before them is drawn', () => {
        type('temp = Z');
        type('temp = Za');
        show('temp = Z');
        expect(mockModel.text).toBe('temp = Za');
        expect(mockModel.cursor).toEqual(at(10));
        show('temp = Za');
        expect(mockModel.text).toBe('temp = Za');
        expect(mockEditor.executeEdits).not.toHaveBeenCalled();
    });

    test('puts a text from outside, keeps the cursor and does not tell it as a change', () => {
        type('a = 1');
        show('a = 1');
        onChange.mockClear();
        put(2);
        show('b = 2');
        expect(mockModel.text).toBe('b = 2');
        expect(mockModel.cursor).toEqual(at(2));
        expect(onChange).not.toHaveBeenCalled();
    });

    test('puts a text typed once when it comes back from outside later', () => {
        type('a = 1');
        show('a = 1');
        type('a = 12');
        show('a = 12');
        show('a = 1');
        expect(mockModel.text).toBe('a = 1');
    });

    test('leaves the cursor at the end when nobody is writing', () => {
        show('b = 2');
        expect(mockModel.cursor).toEqual(at(6));
    });

    test('comes back to the cursor of each sprite', () => {
        type('a = 1');
        show('a = 1');
        put(3);
        show('b = 2', 'ruby:b');
        expect(mockModel.text).toBe('b = 2');
        show('a = 1', 'ruby:a');
        expect(mockModel.cursor).toEqual(at(3));
    });

    test('puts the text of another sprite even when it was just typed here', () => {
        type('a = 1');
        type('a = 12');
        show('a = 1', 'ruby:b');
        expect(mockModel.text).toBe('a = 1');
    });

    test('comes back to the cursor when the editor is made anew (the screen of a phone)', () => {
        type('a = 1');
        show('a = 1');
        put(3);
        remake('a = 1');
        expect(mockModel.cursor).toEqual(at(3));
    });

    test('puts a text in an editor which is only read', () => {
        mockModel.readOnly = true;
        show('b = 2');
        expect(mockModel.text).toBe('b = 2');
        expect(mockEditor.executeEdits).not.toHaveBeenCalled();
    });
});
