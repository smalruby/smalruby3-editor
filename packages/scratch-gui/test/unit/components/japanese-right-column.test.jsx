/* eslint-env jest */
// The right column while the console is shown (in every tab) and in the Japanese tab: the tall
// console, and the sprites and backdrops behind a strip
// (docs/design-system/code-tab.md「コンソールを出しているときの右の列」).
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import PropTypes from 'prop-types';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import {
    JapaneseRightColumn,
    mapJapaneseRightColumnDispatchToProps,
    mergeJapaneseRightColumnProps,
} from '../../../src/components/japanese-right-column/japanese-right-column.jsx';
import { SmalrubyConsoleButton } from '../../../src/components/smalruby-console/smalruby-console-button.jsx';
import { publishLessonProgram } from '../../../src/lib/lessons/answer-problems/lesson-program';
import { releaseButtonFocus } from '../../../src/lib/release-button-focus.js';
import en from '../../../src/locales/en';
import { withCutText } from '../../helpers/cut-text';

const renderColumn = (props) =>
    render(
        <IntlProvider locale="en" messages={en}>
            <JapaneseRightColumn active isStage={false} stageSize="large" targetName="Sprite1" {...props}>
                <div data-testid="targets">sprites</div>
            </JapaneseRightColumn>
        </IntlProvider>,
    );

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

    test('gives the place of the console to the answers of a lesson, and takes it back', () => {
        renderColumn({ consoleVisible: true });
        act(() => publishLessonProgram({ id: 'x' }));
        expect(screen.queryByTestId('smalruby-console-slot')).toBeNull();
        expect(screen.queryByTestId('japanese-right-column-strip')).toBeNull();
        act(() => publishLessonProgram(null));
        expect(screen.getByTestId('smalruby-console-slot')).toBeInTheDocument();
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

    // the link pressed goes away with the strip (docs/adr/0012-let-space-switch-checkboxes.ja.md, #5017)
    describe('the focus after the link of the strip is pressed', () => {
        const Column = ({ active = false, koshien = false }) => {
            const [consoleVisible, setConsoleVisible] = useState(true);
            return (
                <IntlProvider locale="en" messages={en}>
                    <aside onClick={releaseButtonFocus}>
                        <SmalrubyConsoleButton
                            alwaysShown
                            isOpen={consoleVisible}
                            unread={0}
                            onToggle={() => setConsoleVisible((visible) => !visible)}
                        />
                        <JapaneseRightColumn
                            active={active}
                            consoleVisible={consoleVisible}
                            koshienColumn={koshien && !consoleVisible}
                            stageSize="large"
                            targetName="Sprite1"
                            onHideConsole={() => setConsoleVisible(false)}
                        />
                    </aside>
                </IntlProvider>
            );
        };
        Column.propTypes = { active: PropTypes.bool, koshien: PropTypes.bool };
        // `detail` is the count of the clicks: 0 when the click comes from a key
        const press = (detail) => {
            const link = screen.getByTestId('japanese-right-column-show-targets');
            link.focus();
            fireEvent.click(link, { detail });
        };

        test.each([
            ['outside the Japanese tab', { active: false, koshien: false }],
            ['in the Japanese tab with the koshien practice game', { active: true, koshien: true }],
        ])('goes to `>_` when it is pressed by the keyboard %s', (_, props) => {
            render(<Column {...props} />);
            press(0);
            expect(screen.queryByTestId('japanese-right-column-strip')).toBeNull();
            expect(screen.getByTestId('smalruby-console-button')).toHaveFocus();
        });

        test('stays on the link in the Japanese tab, where the strip stays', () => {
            const { rerender } = render(<Column active />);
            press(0);
            expect(screen.getByTestId('japanese-right-column-show-targets')).toHaveFocus();
            // the strip goes away later for another reason (the Code tab): the press of before moves nothing
            rerender(<Column active={false} />);
            expect(screen.queryByTestId('japanese-right-column-strip')).toBeNull();
            expect(screen.getByTestId('smalruby-console-button')).not.toHaveFocus();
        });

        test.each([
            ['outside the Japanese tab', { active: false, koshien: false }],
            ['in the Japanese tab', { active: true, koshien: false }],
            ['in the Japanese tab with the koshien practice game', { active: true, koshien: true }],
        ])('goes nowhere when it is pressed by the mouse %s, so that Space goes to the project', (_, props) => {
            render(<Column {...props} />);
            press(1);
            expect(document.body).toHaveFocus();
        });
    });
});
