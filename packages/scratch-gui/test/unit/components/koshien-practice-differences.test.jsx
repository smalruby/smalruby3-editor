/* eslint-env jest */
// The list of the differences between the practice game and the real match of the Smalruby Koshien
// (components/koshien-practice-differences/, #3632): the link at the bottom of the practice game opens it in
// the shared modal, and its text is the same as the table of docs/extension-koshien/README.md.
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import KoshienPracticeDifferencesModal, {
    withCode,
} from '../../../src/components/koshien-practice-differences/koshien-practice-differences-modal.jsx';
import {
    DIFFERENCE_GROUPS,
    differenceMessageId,
    en,
    ja as jaDifferences,
    jaHira,
} from '../../../src/components/koshien-practice-differences/koshien-practice-differences.locale.js';
import KoshienPracticeGame from '../../../src/components/koshien-practice-game/koshien-practice-game.jsx';
import enLocale from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHiraLocale from '../../../src/locales/ja-Hira';

// Render the shared modal inline (no react-modal portal): the close button calls onRequestClose.
jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children, contentLabel, onRequestClose }) => (
        <div aria-label={contentLabel} data-testid="koshien-practice-differences-modal" role="dialog">
            <button data-testid="koshien-practice-differences-close" type="button" onClick={onRequestClose}>
                {'x'}
            </button>
            {children}
        </div>
    );
    return FakeModal;
});

const DOCS = path.resolve(__dirname, '../../../../../docs/extension-koshien/README.md');

/**
 * The rows of the table of the section「練習ゲームと本番の違い」of the docs.
 * @returns {Array<Array<string>>} The cells of each row (group, title, text).
 */
const docsRows = () => {
    const text = fs.readFileSync(DOCS, 'utf8');
    const section = text.split('\n## 練習ゲームと本番の違い\n')[1].split('\n## ')[0];
    return section
        .split('\n')
        .filter((line) => line.startsWith('| ') && !line.startsWith('| 分け |'))
        .map((line) =>
            line
                .slice(2, -2)
                .split(' | ')
                .map((cell) => cell.trim()),
        );
};

const renderJa = (node) =>
    render(
        <IntlProvider locale="ja" messages={ja}>
            {node}
        </IntlProvider>,
    );

describe('the link at the bottom of the practice game', () => {
    test('opens the list in the modal, and the modal closes', () => {
        renderJa(<KoshienPracticeGame snapshot={null} />);
        expect(screen.queryByTestId('koshien-practice-differences-modal')).not.toBeInTheDocument();

        const link = screen.getByTestId('koshien-practice-game-differences');
        expect(link).toHaveTextContent('練習ゲームと本番の違いを見る');
        fireEvent.click(link);

        const modal = screen.getByTestId('koshien-practice-differences-modal');
        expect(modal).toHaveAttribute('aria-label', '練習ゲームと本番の違い');
        expect(screen.getByText('片側が空の「つなぐ」')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('koshien-practice-differences-close'));
        expect(screen.queryByTestId('koshien-practice-differences-modal')).not.toBeInTheDocument();
    });
});

describe('KoshienPracticeDifferencesModal', () => {
    test('shows every group with its items', () => {
        renderJa(<KoshienPracticeDifferencesModal onRequestClose={jest.fn()} />);
        DIFFERENCE_GROUPS.forEach((group) => {
            const section = screen.getByTestId(`koshien-practice-differences-group-${group.key}`);
            expect(section).toHaveTextContent(jaDifferences[differenceMessageId(`group.${group.key}`)]);
            group.items.forEach((item) => {
                expect(section).toHaveTextContent(jaDifferences[differenceMessageId(`item.${item}.title`)]);
            });
        });
        expect(screen.getByText('（練習ゲームでは見分けられないもの）')).toBeInTheDocument();
    });

    test('shows the commands after the goal or the time is up as a different result (#4118)', () => {
        renderJa(<KoshienPracticeDifferencesModal onRequestClose={jest.fn()} />);
        const section = screen.getByTestId('koshien-practice-differences-group-differentResult');
        expect(section).toHaveTextContent('ゴール・時間切れのあとの命令');
        expect(section).toHaveTextContent('このラウンドではもう行動できません');
        expect(section).toHaveTextContent('ゲームは終わりました');
    });

    test('shows the parts between backquotes as code', () => {
        renderJa(<KoshienPracticeDifferencesModal onRequestClose={jest.fn()} />);
        const code = screen.getByText('NoMethodError');
        expect(code.tagName).toBe('CODE');
    });

    test('withCode splits the text by backquotes', () => {
        const parts = withCode('a `b` c');
        expect(parts).toHaveLength(3);
        expect(parts[0]).toBe('a ');
        expect(parts[1].type).toBe('code');
        expect(parts[2]).toBe(' c');
    });
});

describe('the text of the list', () => {
    test('is the same as the table of docs/extension-koshien/README.md', () => {
        const expected = DIFFERENCE_GROUPS.flatMap((group) =>
            group.items.map((item) => [
                jaDifferences[differenceMessageId(`group.${group.key}`)],
                jaDifferences[differenceMessageId(`item.${item}.title`)],
                jaDifferences[differenceMessageId(`item.${item}.text`)],
            ]),
        );
        expect(docsRows()).toEqual(expected);
    });

    test('has the same keys in en, ja and ja-Hira, and they are in the locale files', () => {
        expect(Object.keys(jaDifferences).sort()).toEqual(Object.keys(en).sort());
        expect(Object.keys(jaHira).sort()).toEqual(Object.keys(en).sort());
        Object.keys(en).forEach((id) => {
            expect(enLocale[id]).toBe(en[id]);
            expect(ja[id]).toBe(jaDifferences[id]);
            expect(jaHiraLocale[id]).toBe(jaHira[id]);
        });
    });

    test('has a message for every group, note and item', () => {
        DIFFERENCE_GROUPS.forEach((group) => {
            const names = [`group.${group.key}`, ...(group.note ? [`group.${group.key}.note`] : [])];
            group.items.forEach((item) => names.push(`item.${item}.title`, `item.${item}.text`));
            names.forEach((name) => {
                expect(en[differenceMessageId(name)]).toEqual(expect.any(String));
            });
        });
    });

    test('quotes the log line in the language of the list and the error of the real match as it is shown', () => {
        // The log of the practice game follows the language setting (#4209), so each list quotes the
        // line of its own language. The error of the real match stays in kanji even when the language
        // is hiragana, so the hiragana list quotes it in kanji and adds the reading (#4127).
        const vmKoshien = path.resolve(__dirname, '../../../../scratch-vm/src/extensions/koshien');
        const vmTranslations = JSON.parse(fs.readFileSync(path.join(vmKoshien, 'translations.json'), 'utf8'));
        const logs = { en: 'The game is over', ja: 'ゲームは終わりました', jaHira: 'ゲームはおわりました' };
        const error = 'このラウンドではもう行動できません';
        expect(fs.readFileSync(path.join(vmKoshien, 'index.js'), 'utf8')).toContain(`gameOver: '${logs.en} (`);
        expect(vmTranslations.ja['koshien.journal.gameOver'].startsWith(`${logs.ja}（`)).toBe(true);
        expect(vmTranslations['ja-Hira']['koshien.journal.gameOver'].startsWith(`${logs.jaHira}（`)).toBe(true);
        expect(fs.readFileSync(path.join(vmKoshien, 'mock-game.js'), 'utf8')).toContain(`'${error}'`);
        const id = differenceMessageId('item.commandAfterEnd.text');
        expect(en[id]).toContain(`"${logs.en}"`);
        expect(jaDifferences[id]).toContain(`「${logs.ja}」`);
        expect(jaHira[id]).toContain(`「${logs.jaHira}」`);
        [en, jaDifferences, jaHira].forEach((messages) => {
            expect(messages[id]).toContain(error);
        });
        expect(jaHira[id]).toContain(`「${error}」（このラウンドではもうこうどうできません）`);
    });

    test('has an even number of backquotes in every text (each code is closed)', () => {
        [en, jaDifferences, jaHira].forEach((messages) => {
            Object.values(messages).forEach((value) => {
                expect((value.match(/`/g) || []).length % 2).toBe(0);
            });
        });
    });
});
