/* eslint-env jest */
// The right column while the console is shown (in every tab) and in the Japanese tab: the tall
// console, and the sprites and backdrops behind a strip
// (docs/design-system/code-tab.md「コンソールを出しているときの右の列」).
import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import {
    JapaneseRightColumn,
    mapJapaneseRightColumnDispatchToProps,
    mergeJapaneseRightColumnProps,
} from '../../../src/components/japanese-right-column/japanese-right-column.jsx';
import en from '../../../src/locales/en';

const renderColumn = (props) =>
    render(
        <IntlProvider locale="en" messages={en}>
            <JapaneseRightColumn active isStage={false} stageSize="large" targetName="Sprite1" {...props}>
                <div data-testid="targets">sprites</div>
            </JapaneseRightColumn>
        </IntlProvider>,
    );

// jsdom has no layout: says that every text is cut with "…"
const withCutText = (check) => {
    const original = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollWidth');
    Object.defineProperty(Element.prototype, 'scrollWidth', { configurable: true, get: () => 300 });
    try {
        check();
    } finally {
        Object.defineProperty(Element.prototype, 'scrollWidth', original);
    }
};

describe('JapaneseRightColumn', () => {
    test('shows the sprites and backdrops as they are outside the Japanese tab', () => {
        renderColumn({ active: false });
        expect(screen.getByTestId('targets')).toBeVisible();
        expect(screen.queryByTestId('japanese-right-column-strip')).toBeNull();
        expect(screen.queryByTestId('smalruby-console-slot')).toBeNull();
    });

    test('hides the sprites and backdrops behind a strip with the name of the edited sprite', () => {
        renderColumn();
        expect(screen.getByTestId('targets')).not.toBeVisible();
        expect(screen.getByTestId('japanese-right-column-strip')).toHaveTextContent('Program of Sprite1');
        // The column keeps the width of the stage with its borders while the console is shown in its
        // place, so the green flag and the strip do not move when it is shown or hidden (B22 of #1731)
        expect(screen.getByTestId('smalruby-console-slot').style.width).toBe('calc(480px + 0.125rem)');
    });

    test('opens the sprites and backdrops in place, and closes them again', () => {
        renderColumn();
        const link = screen.getByTestId('japanese-right-column-show-targets');
        expect(link).toHaveTextContent('See the sprites and backdrops');
        fireEvent.click(link);
        expect(screen.getByTestId('targets')).toBeVisible();
        expect(link).toHaveTextContent('Hide the sprites and backdrops');
        fireEvent.click(link);
        expect(screen.getByTestId('targets')).not.toBeVisible();
    });

    test('shows only the console, in place of the sprites, in the other tabs while it is shown', () => {
        renderColumn({ active: false, consoleVisible: true });
        expect(screen.getByTestId('targets')).not.toBeVisible();
        expect(screen.getByTestId('smalruby-console-slot')).toBeInTheDocument();
        expect(screen.getByTestId('japanese-right-column-strip')).toHaveTextContent('Program of Sprite1');
    });

    test('hides the console to show the sprites with the stage, never the two together', () => {
        const onHideConsole = jest.fn();
        const { rerender } = renderColumn({ consoleVisible: true, onHideConsole });
        const link = screen.getByTestId('japanese-right-column-show-targets');
        expect(link).toHaveTextContent('See the sprites and backdrops');
        fireEvent.click(link);
        expect(onHideConsole).toHaveBeenCalledTimes(1);
        // the console is hidden by the store: the sprites open with the stage
        rerender(
            <IntlProvider locale="en" messages={en}>
                <JapaneseRightColumn active consoleVisible={false} stageSize="large" targetName="Sprite1">
                    <div data-testid="targets">sprites</div>
                </JapaneseRightColumn>
            </IntlProvider>,
        );
        expect(screen.getByTestId('targets')).toBeVisible();
        // the console comes back (the `>_` button, or the program waits for an answer): only the console
        rerender(
            <IntlProvider locale="en" messages={en}>
                <JapaneseRightColumn active consoleVisible stageSize="large" targetName="Sprite1">
                    <div data-testid="targets">sprites</div>
                </JapaneseRightColumn>
            </IntlProvider>,
        );
        expect(screen.getByTestId('targets')).not.toBeVisible();
    });

    test('gives the other tabs the sprites as they are when the console is hidden from there', () => {
        const onHideConsole = jest.fn();
        renderColumn({ active: false, consoleVisible: true, onHideConsole });
        fireEvent.click(screen.getByTestId('japanese-right-column-show-targets'));
        expect(onHideConsole).toHaveBeenCalledTimes(1);
    });

    test('tells hiding the console whether the koshien practice game is the right column (#4041)', () => {
        const onHideConsole = jest.fn();
        const props = mergeJapaneseRightColumnProps(
            { consoleVisible: true, isStage: false, koshienGame: true, targetName: 'Sprite1' },
            { onHideConsole },
            { active: false, stageSize: 'large' },
        );
        expect(props).not.toHaveProperty('koshienGame');
        expect(props).toMatchObject({ active: false, consoleVisible: true, stageSize: 'large' });
        props.onHideConsole();
        expect(onHideConsole).toHaveBeenCalledWith(true);
        mergeJapaneseRightColumnProps(
            { consoleVisible: true, koshienGame: false },
            { onHideConsole },
            {},
        ).onHideConsole();
        expect(onHideConsole).toHaveBeenLastCalledWith(false);
    });

    test('the strip hides the console for the stage and the sprites (#4199)', () => {
        const dispatch = jest.fn();
        mapJapaneseRightColumnDispatchToProps(dispatch).onHideConsole(true);
        expect(dispatch).toHaveBeenCalledWith(
            expect.objectContaining({ visible: false, koshienGame: true, showStage: true }),
        );
    });

    // the line is cut with "…" when the name is long: a tap (and the mouse, #4117) shows all of it (#5119)
    test('a tap on the cut line in the strip shows the whole line', () => {
        const longName = 'とてもとてもとてもながいなまえのスプライトですよ';
        withCutText(() => {
            renderColumn({ targetName: longName });
            const strip = screen.getByTestId('japanese-right-column-strip');
            expect(strip.querySelector('[title]')).toBeNull();
            // on the line that is cut (it draws the "…"), not only on the name
            const line = screen.getByTestId('japanese-right-column-program');
            fireEvent.click(line);
            expect(screen.getByTestId('truncated-text-tooltip').textContent).toBe(line.textContent);
            expect(line).toHaveTextContent(longName);
        });
    });

    test('no title on the name of the stage', () => {
        renderColumn({ isStage: true, targetName: 'Stage' });
        expect(screen.getByTestId('japanese-right-column-strip').querySelector('[title]')).toBeNull();
    });

    test('names the stage when the stage is edited', () => {
        renderColumn({ isStage: true, targetName: 'Stage' });
        expect(screen.getByTestId('japanese-right-column-strip')).toHaveTextContent('Program of the stage');
    });

    // #4208: in the Japanese tab, the koshien practice game (or the stage its strip showed) is the column of the
    // koshien (koshien-right-column.jsx): the sprites are given to it as they are, without the console strip
    test('gives the column to the koshien practice game in the Japanese tab', () => {
        const { rerender } = renderColumn({ koshienColumn: true });
        expect(screen.getByTestId('targets')).toBeVisible();
        expect(screen.queryByTestId('japanese-right-column-strip')).toBeNull();
        expect(screen.queryByTestId('smalruby-console-slot')).toBeNull();
        // the console shown again (`>_`): the console alone, as before
        rerender(
            <IntlProvider locale="en" messages={en}>
                <JapaneseRightColumn active consoleVisible isStage={false} stageSize="large" targetName="Sprite1">
                    <div data-testid="targets">sprites</div>
                </JapaneseRightColumn>
            </IntlProvider>,
        );
        expect(screen.getByTestId('targets')).not.toBeVisible();
        expect(screen.getByTestId('smalruby-console-slot')).toBeInTheDocument();
        expect(screen.getByTestId('japanese-right-column-strip')).toBeInTheDocument();
    });
});
