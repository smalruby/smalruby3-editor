// 打っているあいだに、1 字前の文でエディタを入れかえない（カーソルが末尾へ飛び、打った字が消える）ことの確かめ
import { act, render } from '@testing-library/react';
import React from 'react';
import SyncedEditor from '../../../../src/containers/ruby-tab/synced-editor.jsx';

// 中身とカーソルだけを持つ、エディタの代わり。値の入れかえは @monaco-editor/react と同じ決まり
const mockModel = { text: '', listener: null, cursor: 'here', focused: true, readOnly: false };
const mockEditor = {
    getValue: () => mockModel.text,
    getOption: () => mockModel.readOnly,
    getModel: () => ({ getFullModelRange: () => 'all', validatePosition: (position) => position }),
    getPosition: () => mockModel.cursor,
    setPosition: (position) => {
        mockModel.cursor = position;
    },
    hasTextFocus: () => mockModel.focused,
    pushUndoStop: jest.fn(),
    executeEdits: jest.fn((source, [{ text }]) => {
        mockModel.text = text;
        mockModel.cursor = 'end';
        mockModel.listener(text, {});
    }),
    setValue: jest.fn((text) => {
        mockModel.text = text;
        mockModel.listener(text, {});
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

const type = (text) => {
    mockModel.text = text;
    mockModel.cursor = `after ${text}`;
    mockModel.listener(text, {});
};

describe('SyncedEditor', () => {
    let onChange;
    let show;
    beforeEach(() => {
        Object.assign(mockModel, { text: '', listener: null, cursor: 'here', focused: true, readOnly: false });
        jest.clearAllMocks();
        onChange = jest.fn();
        const element = (value) => <SyncedEditor onChange={onChange} onMount={() => {}} value={value} />;
        const { rerender } = render(element('temp = '));
        show = (value) => act(() => rerender(element(value)));
    });

    test('shows the first text', () => {
        expect(mockModel.text).toBe('temp = ');
    });

    test('keeps the letters typed before the text of the letter before them is drawn', () => {
        type('temp = Z');
        type('temp = Za');
        show('temp = Z');
        expect(mockModel.text).toBe('temp = Za');
        expect(mockModel.cursor).toBe('after temp = Za');
        show('temp = Za');
        expect(mockModel.text).toBe('temp = Za');
        expect(mockEditor.executeEdits).not.toHaveBeenCalled();
    });

    test('puts a text from outside, keeps the cursor and does not tell it as a change', () => {
        type('a = 1');
        show('a = 1');
        onChange.mockClear();
        mockModel.cursor = 'line 1';
        show('b = 2');
        expect(mockModel.text).toBe('b = 2');
        expect(mockModel.cursor).toBe('line 1');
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
        mockModel.focused = false;
        show('b = 2');
        expect(mockModel.cursor).toBe('end');
    });

    test('puts a text in an editor which is only read', () => {
        mockModel.readOnly = true;
        show('b = 2');
        expect(mockEditor.setValue).toHaveBeenCalledWith('b = 2');
        expect(mockModel.text).toBe('b = 2');
    });
});
