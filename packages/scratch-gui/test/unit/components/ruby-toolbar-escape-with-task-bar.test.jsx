/* eslint-env jest */
// 課題の帯の全文を開いたまま、ツールバーのメニュー（⋯・スプライトの候補）を開いたときの Escape（Issue #4872）:
// 1 回目はツールバーのメニューだけを閉じ、2 回目で帯の全文を閉じる。
import VM from '@smalruby/scratch-vm';
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import LessonTaskBar from '../../../src/components/lesson-task-bar/lesson-task-bar.jsx';
import RubyToolbar from '../../../src/components/ruby-toolbar/ruby-toolbar.jsx';
import { findChallenge } from '../../../src/lib/lessons/courses';
import ja from '../../../src/locales/ja';

const cat = { id: 'cat', isStage: false, getName: () => 'ネコ', getLayerOrder: () => 1 };
// 本物の VM は作らず、型（propTypes の instanceOf）だけ合わせる
const vm = Object.assign(Object.create(VM.prototype), {
    runtime: { targets: [{ id: 'stage', isStage: true }, cat] },
});

const renderBoth = (toolbarProps = {}) => {
    const { challenge, lesson } = findChallenge('blocks-l1-click-say');
    return render(
        <IntlProvider locale="ja" messages={ja}>
            <LessonTaskBar
                challenge={challenge}
                challengeCount={lesson.challenges.length}
                hintAvailable
                onHint={jest.fn()}
                onQuit={jest.fn()}
                onEnd={jest.fn()}
            />
            <RubyToolbar
                locale="ja"
                vm={vm}
                editingTarget={cat}
                editorRef={null}
                onSelectTarget={jest.fn()}
                onDismissBubble={jest.fn()}
                onToggleReadMode={jest.fn()}
                onDownload={jest.fn()}
                onDownloadJapanese={jest.fn()}
                onPreviewRubyScript={jest.fn()}
                onInsertClass={jest.fn()}
                {...toolbarProps}
            />
        </IntlProvider>,
    );
};

// キーボードの Enter のクリック（ポインタの種類が無い）で開くと、全文は開いたままになる
const pinFullText = ({ getByTestId }) => fireEvent.click(getByTestId('lesson-task-bar-task'));
const fullText = ({ queryByTestId }) => queryByTestId('lesson-task-bar-full-text');
const menu = ({ queryByRole }) => queryByRole('menu');
const pressEscape = () => fireEvent.keyDown(document.activeElement, { key: 'Escape' });
const openMenu = ({ getByTestId }) => {
    const button = getByTestId('ruby-toolbar-more-menu');
    button.focus();
    fireEvent.click(button);
    return button;
};

describe.each([
    ['the Ruby tab', {}],
    ['the Japanese tab', { dnclMode: true }],
])('Escape with the full text of the task and the ⋯ menu in %s', (_name, tabProps) => {
    test('closes only the menu first, and the full text next', () => {
        const utils = renderBoth(tabProps);
        pinFullText(utils);
        const button = openMenu(utils);
        utils.container.querySelector('[role="menu"] [tabindex="0"]').focus();

        pressEscape();
        expect(menu(utils)).toBeNull();
        expect(button).toHaveFocus();
        expect(fullText(utils)).toBeInTheDocument();

        pressEscape();
        expect(fullText(utils)).toBeNull();
    });

    test('closes the full text at once when the menu is closed', () => {
        const utils = renderBoth(tabProps);
        pinFullText(utils);
        utils.getByTestId('ruby-toolbar-more-menu').focus();
        pressEscape();
        expect(fullText(utils)).toBeNull();
    });
});

describe('Escape with the full text of the task and the sprite search', () => {
    test('closes only the list of sprites first, and the full text next', () => {
        const utils = renderBoth();
        pinFullText(utils);
        const input = utils.getByTestId('ruby-toolbar-sprite-search');
        input.focus();
        fireEvent.change(input, { target: { value: 'ネ' } });
        expect(utils.container.querySelector('[data-target-id="cat"]')).toBeInTheDocument();

        pressEscape();
        expect(utils.container.querySelector('[data-target-id="cat"]')).toBeNull();
        expect(fullText(utils)).toBeInTheDocument();

        pressEscape();
        expect(fullText(utils)).toBeNull();
    });

    test('closes the full text at once when the list is closed', () => {
        const utils = renderBoth();
        pinFullText(utils);
        utils.getByTestId('ruby-toolbar-sprite-search').focus();
        pressEscape();
        expect(fullText(utils)).toBeNull();
    });
});
