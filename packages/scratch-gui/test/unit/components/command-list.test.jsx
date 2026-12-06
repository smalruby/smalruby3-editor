/* eslint-env jest */
// The command list beside the editor (#2777): the commands by category, the box
// that narrows them as one types, and a click that puts a command in.
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import CommandList from '../../../src/components/command-list/command-list.jsx';
import { narrowCommandLanguage } from '../../../src/lib/command-list/command-list';
import { JA_COMMAND_LANGUAGE } from '../../../src/lib/command-list/ja-commands';
import { RUBY_COMMAND_LANGUAGE } from '../../../src/lib/command-list/ruby-commands';
import ja from '../../../src/locales/ja';

const renderList = (overrides = {}) => {
    const props = { language: JA_COMMAND_LANGUAGE, onInsert: jest.fn(), onClose: jest.fn(), ...overrides };
    const utils = render(
        <IntlProvider locale="ja" messages={ja}>
            <CommandList {...props} />
        </IntlProvider>,
    );
    return { ...utils, props };
};

const byTestId = (container, id) => container.querySelector(`[data-testid="${id}"]`);
const categories = (container) =>
    Array.from(container.querySelectorAll('[data-testid^="command-list-category-"]')).map((el) =>
        el.getAttribute('data-testid').replace('command-list-category-', ''),
    );
const search = (container, value) =>
    fireEvent.change(byTestId(container, 'command-list-search'), { target: { value } });

describe('CommandList', () => {
    test('shows every category in the order of the block palette, with its name', () => {
        const { container } = renderList();
        expect(categories(container)).toEqual(['control', 'operators', 'variables', 'lists', 'functions', 'console']);
        expect(byTestId(container, 'command-list-category-control')).toHaveTextContent('制御');
        expect(byTestId(container, 'command-list-category-console')).toHaveTextContent('表示と入力');
    });

    test('colors a category with the color of the block palette', () => {
        const { container } = renderList();
        expect(
            byTestId(container, 'command-list-category-control').style.getPropertyValue(
                '--command-list-category-color',
            ),
        ).toBe('#FFAB19');
    });

    test('shows a command as it is written, without the lines only a blank, and whether it is a statement or a value', () => {
        const { container } = renderList();
        const ifCommand = byTestId(container, 'command-list-command-if');
        expect(ifCommand).toHaveTextContent('もし □ ならば:');
        expect(ifCommand).not.toHaveTextContent('    □');
        expect(byTestId(container, 'command-list-command-if-else')).toHaveTextContent(
            'もし □ ならば: そうでなければ:',
        );
        expect(ifCommand).toHaveTextContent('文');
        expect(byTestId(container, 'command-list-command-sqrt')).toHaveTextContent('値');
    });

    test('narrows the list as one types, also by the reading in hiragana', () => {
        const { container } = renderList();
        search(container, 'へいほうこん');
        expect(categories(container)).toEqual(['operators']);
        expect(byTestId(container, 'command-list-command-sqrt')).not.toBeNull();
        expect(byTestId(container, 'command-list-command-add')).toBeNull();
    });

    test('does not search the name of a category', () => {
        const { container } = renderList();
        search(container, '制御');
        expect(byTestId(container, 'command-list-command-if')).toBeNull();
    });

    test('says so when no command matches', () => {
        const { container } = renderList();
        expect(byTestId(container, 'command-list-empty')).toBeNull();
        search(container, 'zzzz');
        expect(byTestId(container, 'command-list-empty')).toHaveTextContent('合う命令がありません');
    });

    test('puts the command in when it is clicked, keeping the focus in the editor', () => {
        const { container, props } = renderList();
        const ifCommand = byTestId(container, 'command-list-command-if');
        expect(fireEvent.mouseDown(ifCommand)).toBe(false);
        fireEvent.click(ifCommand);
        expect(props.onInsert).toHaveBeenCalledWith(JA_COMMAND_LANGUAGE.commands.find((c) => c.id === 'if'));
    });

    test('has a close button only as a drawer', () => {
        expect(byTestId(renderList().container, 'command-list-close')).toBeNull();
        const { container, props } = renderList({ overlay: true });
        fireEvent.click(byTestId(container, 'command-list-close'));
        expect(props.onClose).toHaveBeenCalled();
    });
});

describe('CommandList of the Ruby tab in a lesson (#3041)', () => {
    const lessonLanguage = narrowCommandLanguage(RUBY_COMMAND_LANGUAGE, [
        'event_whenthisspriteclicked',
        'looks_sayforsecs',
        'looks_nextcostume',
    ]);

    test('shows only the commands of the challenge, in the categories of the block palette', () => {
        const { container } = renderList({ language: lessonLanguage });
        expect(categories(container)).toEqual(['looks', 'events']);
        expect(byTestId(container, 'command-list-category-looks')).toHaveTextContent('見た目');
        expect(byTestId(container, 'command-list-command-when-clicked')).toHaveTextContent('when_clicked do');
        expect(byTestId(container, 'command-list-command-move')).toBeNull();
    });

    test('shows the note under the commands when it is given', () => {
        const { container } = renderList({
            language: lessonLanguage,
            note: 'このチャレンジで使う命令だけを出しています。',
        });
        expect(byTestId(container, 'command-list-note')).toHaveTextContent(
            'このチャレンジで使う命令だけを出しています。',
        );
        expect(byTestId(renderList().container, 'command-list-note')).toBeNull();
    });

    test('shows the name of each command above it in the furigana mode', () => {
        const { container } = renderList({ language: lessonLanguage, showNames: true });
        expect(byTestId(container, 'command-list-command-next-costume')).toHaveTextContent('次のコスチュームにする');
        const plain = renderList({ language: lessonLanguage }).container;
        expect(plain.querySelector('[data-testid="command-list-command-name"]')).toBeNull();
    });
});
