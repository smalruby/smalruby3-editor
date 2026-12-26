/* eslint-env jest */
// The words a teacher says out loud must be found on every screen of the practice game (#4735): the names of
// the rival AIs, and the name of the connect block. The journal is translated in scratch-vm and the rest in
// scratch-gui, so the two sides are compared here.
import KoshienBlocks from '@smalruby/scratch-vm/src/extensions/koshien/index.js';
import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import FormatMessage from 'format-message';
import fs from 'fs';
import path from 'path';
import React from 'react';
import { IntlProvider } from 'react-intl';
import KoshienPracticeGame from '../../../src/components/koshien-practice-game/koshien-practice-game.jsx';
import KoshienSettingsModal from '../../../src/components/koshien-settings-modal/koshien-settings-modal.jsx';
import { RIVAL_STRATEGIES } from '../../../src/lib/koshien-mock-config.js';
import * as koshienRubyTexts from '../../../src/lib/lessons/koshien-ruby.locale';
import * as koshienTexts from '../../../src/lib/lessons/koshien.locale';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

// Avoid react-modal portal/store complexity: render the modal body inline.
jest.mock('../../../src/containers/modal.jsx', () => {
    const FakeModal = ({ children }) => <div>{children}</div>;
    return FakeModal;
});

const createBlocks = (locale, rival) => {
    const formatMessage = FormatMessage.namespace();
    formatMessage.setup({ locale, translations: { [locale]: {} }, missingTranslation: 'ignore' });
    const blocks = new KoshienBlocks({
        on: () => {},
        emit: () => {},
        getEditingTarget: () => ({ getAllVariableNamesInScopeByType: () => [] }),
        getKoshienMockConfig: () => ({ rival }),
        formatMessage,
    });
    return { blocks, info: blocks.getInfo() };
};

const renderWithIntl = (node, locale, messages) =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            {node}
        </IntlProvider>,
    );

describe.each([
    ['en', en, 'connect game server'],
    ['ja', ja, 'ゲームサーバへ接続'],
    ['ja-Hira', jaHira, 'ゲームサーバへせつぞく'],
])('the words of the practice game (%s)', (locale, messages, connect) => {
    test.each(RIVAL_STRATEGIES)(
        'the rival AI "%s" has one name in the settings, the journal and the game',
        (rival) => {
            const modal = renderWithIntl(<KoshienSettingsModal onRequestClose={jest.fn()} />, locale, messages);
            const name = screen
                .getByTestId('koshien-settings-rival')
                .querySelector(`option[value="${rival}"]`).textContent;
            modal.unmount();

            const { blocks } = createBlocks(locale, rival);
            blocks.connectGame({ NAME: 'p1' });
            const snapshot = blocks.runtime.koshienMockState;
            expect(snapshot.strategy).toBe(rival);
            expect(snapshot.journal[0].text.endsWith(`: ${name}`)).toBe(true);

            renderWithIntl(<KoshienPracticeGame snapshot={snapshot} />, locale, messages);
            expect(screen.getByTestId('koshien-practice-game-rival')).toHaveTextContent(`player2 (${name})`);
        },
    );

    test('the rival AI is called the same in the heading of the settings and the first line of the journal', () => {
        const modal = renderWithIntl(<KoshienSettingsModal onRequestClose={jest.fn()} />, locale, messages);
        const heading = messages['gui.koshienSettingsModal.rival'];
        expect(screen.getByText(heading)).toBeInTheDocument();
        modal.unmount();

        const { blocks } = createBlocks(locale, 'stop');
        blocks.connectGame({ NAME: 'p1' });
        const called = blocks.runtime.koshienMockState.journal[0].text.split(' / ').pop().split(': ')[0];
        // The English journal names it in the middle of a line: only the case may differ.
        expect(called.toLowerCase()).toBe(heading.toLowerCase());
    });

    test('the connect block is called by its name in the settings, the first words and the journal', () => {
        const { blocks, info } = createBlocks(locale, 'stop');
        expect(info.blocks.find((block) => block.opcode === 'connectGame').text).toContain(connect);
        expect(messages['gui.koshienSettingsModal.hint']).toContain(connect);
        expect(messages['gui.koshienPracticeGame.howToStart']).toContain(connect);
        blocks.connectGame({ NAME: 'p1' });
        blocks._handleProjectStop();
        expect(blocks.runtime.koshienMockState.journal.pop().text).toContain(connect);
    });
});

// The hints of the two courses send the students to "Test AI" and "Save AI" in the menu (#5014): a name that is
// not in the menu makes them look for a button that is not there.
describe('the menu names in the hints of the Koshien courses', () => {
    const menuBar = fs.readFileSync(path.resolve(__dirname, '../../../src/components/menu-bar/menu-bar.jsx'), 'utf8');
    // English shows the default message of the menu when the catalog has no text for it.
    const defaultName = (id) =>
        menuBar.match(new RegExp(`defaultMessage="([^"]*)"\\s+description="[^"]*"\\s+id="${id}"`))[1];

    // "My AI" is a view of the practice game, not of the menu.
    test.each([
        ['en', en, 'en', /"((?!My )[A-Z][a-z]+ AI)"/g],
        ['ja', ja, 'ja', /「(AIを[^」]*)」/g],
        ['ja-Hira', jaHira, 'jaHira', /「(AIを[^」]*)」/g],
    ])('%s', (_locale, messages, key, quoted) => {
        const names = ['gui.menuBar.testAI', 'gui.menuBar.saveAI'].map((id) => messages[id] || defaultName(id));
        [koshienTexts, koshienRubyTexts].forEach((texts) => {
            const called = Object.values(texts[key]).flatMap((text) =>
                [...text.matchAll(quoted)].map((match) => match[1]),
            );
            expect([...new Set(called)].sort()).toEqual([...names].sort());
        });
    });
});
