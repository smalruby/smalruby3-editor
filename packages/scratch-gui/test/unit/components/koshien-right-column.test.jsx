/* eslint-env jest */
// The right column with the Smalruby Koshien extension (components/koshien-right-column/, #3640), the
// practice game in it (components/koshien-practice-game/) and the button next to `>_`
// (components/koshien-practice-game-button/). The VM is a fake EventEmitter.
import KoshienBlocks from '@smalruby/scratch-vm/src/extensions/koshien/index.js';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import EventEmitter from 'events';
import FormatMessage from 'format-message';
import React, { useState } from 'react';
import { IntlProvider } from 'react-intl';
import { KoshienPracticeGameButton } from '../../../src/components/koshien-practice-game-button/koshien-practice-game-button.jsx';
import KoshienPracticeGame, {
    boardTileSize,
    gameStateOf,
    lastTurnOf,
    shownTurnOf,
} from '../../../src/components/koshien-practice-game/koshien-practice-game.jsx';
import { KoshienRightColumn } from '../../../src/components/koshien-right-column/koshien-right-column.jsx';
import { releaseButtonFocus } from '../../../src/lib/release-button-focus.js';
import en from '../../../src/locales/en';
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';
import { withCutText } from '../../helpers/cut-text';

const MOCK_STATE_EVENT = 'KOSHIEN_MOCK_STATE';

const pawn = (overrides) => ({
    side: 1,
    isUser: true,
    name: 'p1',
    x: 1,
    y: 1,
    score: 30,
    status: 'playing',
    dynamiteLeft: 2,
    bombLeft: 1,
    actionsUsed: 1,
    actionsLimit: 2,
    canMove: true,
    inWater: false,
    ...overrides,
});

const fakeSnapshot = (gameOverrides = {}) => ({
    connected: true,
    strategy: 'goal',
    myMap: Array.from({ length: 3 }, () => [-1, -1, -1]),
    game: {
        turn: 3,
        over: false,
        goal: [1, 1],
        rows: ['222', '203', '211'],
        pawns: [pawn({}), pawn({ side: 2, isUser: false, name: 'rival', score: 10 })],
        fiend: { x: 1, y: 1, state: 'normal' },
        ...gameOverrides,
    },
    journal: [
        { turn: 1, kind: 'action', text: 'マップ取得 (1:1)' },
        { turn: 1, kind: 'error', text: '移動: このターンではもう行動できません' },
    ],
});

const renderWithIntl = (node, messages = {}, locale = 'en') =>
    render(
        <IntlProvider locale={locale} messages={messages}>
            {node}
        </IntlProvider>,
    );

describe('KoshienRightColumn', () => {
    test('the game fills the column, the sprites wait behind the strip', () => {
        renderWithIntl(
            <KoshienRightColumn gameInColumn stageSize="middle" targetName="Cat">
                <div data-testid="sprites">sprites</div>
            </KoshienRightColumn>,
        );
        expect(screen.getByTestId('koshien-right-column-game')).toBeInTheDocument();
        expect(screen.getByTestId('koshien-practice-game')).toBeInTheDocument();
        expect(screen.getByTestId('koshien-right-column-targets')).not.toBeVisible();
        expect(screen.getByTestId('koshien-right-column-strip')).toHaveTextContent('Cat and the stage are hidden.');
        // at least as wide as the stage (360 + its borders)
        expect(screen.getByTestId('koshien-right-column-game').style.minWidth).toBe('calc(360px + 0.125rem)');
    });

    test('the game does not widen the column: the buttons next to the flag do not move (#4040)', () => {
        renderWithIntl(
            <KoshienRightColumn gameInColumn stageSize="small" targetName="Cat">
                <div>sprites</div>
            </KoshienRightColumn>,
        );
        const game = screen.getByTestId('koshien-right-column-game');
        // its own width (the board, the scores, the texts) is not counted for the width of the column
        expect(game.style.contain).toBe('inline-size');
        expect(game.style.minWidth).toBe('calc(240px + 0.125rem)');
    });

    // #4038: the words and the name are in one box that wraps (right-column-strip.css), and the link
    // stays out of it, on its right
    test('the words of the strip are in their own box, apart from the link', () => {
        renderWithIntl(
            <KoshienRightColumn gameInColumn stageSize="small" targetName="スプライト1">
                <div>sprites</div>
            </KoshienRightColumn>,
            ja,
            'ja',
        );
        const program = screen.getByTestId('koshien-right-column-program');
        expect(program).toHaveTextContent('スプライト1・ステージは隠れています。');
        expect(program.querySelector('b')).toHaveTextContent('スプライト1');
        expect(program).not.toContainElement(screen.getByTestId('koshien-right-column-show-targets'));
        expect(screen.getByTestId('koshien-right-column-strip')).toContainElement(program);
    });

    // a long name is cut with "…" in the strip: a tap (and the mouse, #4117) shows all of it (#5119)
    test('a tap on the cut name in the strip shows the whole name', () => {
        const longName = 'とてもとてもとてもながいなまえのスプライトですよ';
        withCutText(() => {
            renderWithIntl(
                <KoshienRightColumn gameInColumn stageSize="small" targetName={longName}>
                    <div>sprites</div>
                </KoshienRightColumn>,
            );
            const name = screen.getByTestId('koshien-right-column-program').querySelector('b');
            expect(name).toHaveTextContent(longName);
            // the title of the browser would be shown on top of it
            expect(name).not.toHaveAttribute('title');
            fireEvent.click(name);
            expect(screen.getByTestId('truncated-text-tooltip')).toHaveTextContent(longName);
        });
    });

    test('no title on the strip while the stage is edited', () => {
        renderWithIntl(
            <KoshienRightColumn gameInColumn isStage stageSize="small" targetName="Stage">
                <div>sprites</div>
            </KoshienRightColumn>,
        );
        expect(screen.getByTestId('koshien-right-column-program').querySelector('[title]')).toBeNull();
    });

    test('the strip link shows the stage and the sprites', () => {
        const onShowStage = jest.fn();
        renderWithIntl(
            <KoshienRightColumn gameInColumn stageSize="small" onShowStage={onShowStage}>
                <div>sprites</div>
            </KoshienRightColumn>,
        );
        fireEvent.click(screen.getByTestId('koshien-right-column-show-targets'));
        expect(onShowStage).toHaveBeenCalledTimes(1);
    });

    // the link pressed goes away with the strip (docs/adr/0012-let-space-switch-checkboxes.ja.md, #5017)
    describe('the focus after the link of the strip is pressed', () => {
        const Column = () => {
            const [gameInColumn, setGameInColumn] = useState(true);
            return (
                <IntlProvider locale="en">
                    <aside onClick={releaseButtonFocus}>
                        <KoshienPracticeGameButton
                            loaded
                            isShown={gameInColumn}
                            onShow={() => setGameInColumn(true)}
                        />
                        <KoshienRightColumn
                            gameInColumn={gameInColumn}
                            stageSize="small"
                            onShowStage={() => setGameInColumn(false)}
                        />
                    </aside>
                </IntlProvider>
            );
        };
        // `detail` is the count of the clicks: 0 when the click comes from a key
        const press = (detail) => {
            const link = screen.getByTestId('koshien-right-column-show-targets');
            link.focus();
            fireEvent.click(link, { detail });
            expect(screen.queryByTestId('koshien-right-column-strip')).toBeNull();
        };

        test('goes to the button that brings the game back when it is pressed by the keyboard', () => {
            render(<Column />);
            press(0);
            expect(screen.getByTestId('koshien-practice-game-button')).toHaveFocus();
        });

        test('goes nowhere when it is pressed by the mouse, so that Space goes to the project', () => {
            render(<Column />);
            press(1);
            expect(document.body).toHaveFocus();
        });
    });

    test('says the stage is hidden while the stage is edited (Japanese)', () => {
        renderWithIntl(
            <KoshienRightColumn gameInColumn isStage stageSize="middle">
                <div>sprites</div>
            </KoshienRightColumn>,
            ja,
            'ja',
        );
        expect(screen.getByTestId('koshien-right-column-strip')).toHaveTextContent('ステージは隠れています。');
        expect(screen.getByTestId('koshien-right-column-show-targets')).toHaveTextContent('スプライトと背景を見る');
    });

    test('without the game, the sprites are shown as they are and there is no strip', () => {
        renderWithIntl(
            <KoshienRightColumn stageSize="middle">
                <div data-testid="sprites">sprites</div>
            </KoshienRightColumn>,
        );
        expect(screen.queryByTestId('koshien-right-column-game')).toBeNull();
        expect(screen.queryByTestId('koshien-right-column-strip')).toBeNull();
        expect(screen.getByTestId('sprites')).toBeVisible();
    });

    test('follows the state the extension sends', () => {
        const runtime = new EventEmitter();
        renderWithIntl(
            <KoshienRightColumn gameInColumn stageSize="middle" vm={{ runtime }}>
                <div>sprites</div>
            </KoshienRightColumn>,
        );
        expect(screen.getByTestId('koshien-practice-game-not-started')).toBeInTheDocument();
        act(() => {
            runtime.emit(MOCK_STATE_EVENT, fakeSnapshot());
        });
        expect(screen.getByTestId('koshien-practice-game-canvas')).toBeInTheDocument();
        expect(screen.getByTestId('koshien-practice-game-state')).toHaveTextContent('Playing');
    });
});

describe('KoshienPracticeGame', () => {
    test('before the game: how to start, in place of the board', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={null} />, ja, 'ja');
        expect(screen.getByTestId('koshien-practice-game-not-started')).toHaveTextContent('緑の旗を押すと');
        expect(screen.getByTestId('koshien-practice-game-state')).toHaveTextContent('まだ始めていません');
    });

    test('from the top: the board, the scores and the journal', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />);
        const panel = screen.getByTestId('koshien-practice-game');
        const order = [
            'koshien-practice-game-canvas',
            'koshien-practice-game-turn',
            'koshien-practice-game-me',
            'koshien-practice-game-rival',
            'koshien-practice-game-journal',
        ].map((id) => screen.getByTestId(id));
        order.reduce((prev, el) => {
            // eslint-disable-next-line no-bitwise
            expect(prev.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
            return el;
        });
        expect(panel).toHaveTextContent('Turn 3 / 50');
        expect(screen.getByTestId('koshien-practice-game-journal').children).toHaveLength(2);
    });

    test.each([
        ['en', en, 'Dynamite 2 · Bombs 1'],
        ['ja', ja, 'ダイナマイト 2 ・ ばくだん 1'],
        ['ja-Hira', jaHira, 'ダイナマイト 2 ・ ばくだん 1'],
    ])('the separator of what the player has left (%s, #5194)', (locale, messages, expected) => {
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />, messages, locale === 'en' ? 'en' : 'ja');
        const me = screen.getByTestId('koshien-practice-game-me');
        expect(me).toHaveTextContent(expected);
        if (locale === 'en') expect(me).not.toHaveTextContent('・');
    });

    test('the board is square and fits the width', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />);
        const canvas = screen.getByTestId('koshien-practice-game-canvas');
        expect(canvas.width).toBe(canvas.height);
        expect(canvas.width).toBeLessThanOrEqual(360);
    });

    test('the all / mine switch', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />);
        const mine = screen.getByTestId('koshien-practice-game-view-mine');
        fireEvent.click(mine);
        expect(mine).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByTestId('koshien-practice-game-view-all')).toHaveAttribute('aria-pressed', 'false');
    });

    // the switch 「広いログ」 next to 「すべて / じぶん」: ON hides the pawns and lets the journal take their
    // height (plan A of the mockup agreed on 2026-12-18, #4210)
    test('the wide log switch hides the pawns and gives their height to the journal', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />, ja, 'ja');
        const wide = screen.getByTestId('koshien-practice-game-wide-journal');
        expect(wide).toHaveAttribute('role', 'switch');
        expect(wide).toHaveAttribute('aria-checked', 'false');
        expect(wide).toHaveTextContent('広いログ');
        expect(wide).toHaveAttribute('title', 'ON にすると、ログの欄を縦に広げます');
        // in the row of the scores, after 「すべて / じぶん」
        const mine = screen.getByTestId('koshien-practice-game-view-mine');
        // eslint-disable-next-line no-bitwise
        expect(mine.compareDocumentPosition(wide) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(mine.parentElement.parentElement).toBe(wide.parentElement.parentElement);

        fireEvent.click(wide);
        expect(wide).toHaveAttribute('aria-checked', 'true');
        // out of the layout and not read aloud, but still there to be measured (#4221)
        const pawns = screen.getByTestId('koshien-practice-game-pawns');
        expect(pawns).toHaveAttribute('aria-hidden', 'true');
        expect(pawns).toContainElement(screen.getByTestId('koshien-practice-game-me'));
        expect(pawns).toContainElement(screen.getByTestId('koshien-practice-game-rival'));
        expect(screen.getByTestId('koshien-practice-game-journal').children).toHaveLength(2);

        fireEvent.click(wide);
        expect(wide).toHaveAttribute('aria-checked', 'false');
        expect(pawns).not.toHaveAttribute('aria-hidden');
    });

    // the switch, the board and the row of the scores must not move when the switch is turned (#4210): the
    // height of the hidden pawns stays in the height under the board, so the board keeps its size
    describe('the size of the board and the wide log switch', () => {
        const proto = window.HTMLElement.prototype;
        // jsdom has no layout: a body of 362×460, and 40 for each part under the board. 「水の中」 makes the
        // pawns one line (16) higher, as when it wraps
        const sizes = {
            clientWidth: () => 362,
            clientHeight: () => 460,
            offsetHeight: (el) => (el.textContent.includes('In water') ? 56 : 40),
        };
        const boardWidth = (rest) => 3 * boardTileSize({ width: 362, height: 460, rest }, 3);
        const canvasWidth = () => screen.getByTestId('koshien-practice-game-canvas').width;
        const turnSwitch = () => fireEvent.click(screen.getByTestId('koshien-practice-game-wide-journal'));
        let saved;

        beforeEach(() => {
            saved = Object.keys(sizes).map((key) => [key, Object.getOwnPropertyDescriptor(proto, key)]);
            Object.entries(sizes).forEach(([key, size]) => {
                Object.defineProperty(proto, key, {
                    configurable: true,
                    get() {
                        return size(this);
                    },
                });
            });
        });

        afterEach(() => {
            saved.forEach(([key, desc]) => {
                if (desc) Object.defineProperty(proto, key, desc);
                else delete proto[key];
            });
        });

        test('the board keeps its size when the log is widened', () => {
            renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />);
            // the scores, the pawns and the journal title (40 each) are under the board
            expect(canvasWidth()).toBe(boardWidth(120));
            turnSwitch();
            expect(canvasWidth()).toBe(boardWidth(120));
            turnSwitch();
            expect(canvasWidth()).toBe(boardWidth(120));
        });

        // the hidden pawns are measured too: the board follows their height at once, as it does while they are
        // shown, and nothing is left to move when the switch is turned off (#4221)
        test('the board does not move at OFF when the pawns changed their height while the log was wide', () => {
            const inWater = { pawns: [pawn({ inWater: true }), pawn({ side: 2, isUser: false, name: 'rival' })] };
            const game = (snapshot) => (
                <IntlProvider locale="en" messages={{}}>
                    <KoshienPracticeGame snapshot={snapshot} />
                </IntlProvider>
            );
            expect(boardWidth(136)).not.toBe(boardWidth(120));
            const { rerender } = render(game(fakeSnapshot()));
            turnSwitch();
            // into the water
            rerender(game(fakeSnapshot(inWater)));
            expect(canvasWidth()).toBe(boardWidth(136));
            turnSwitch();
            expect(canvasWidth()).toBe(boardWidth(136));
            // and out of the water
            turnSwitch();
            rerender(game(fakeSnapshot()));
            expect(canvasWidth()).toBe(boardWidth(120));
            turnSwitch();
            expect(canvasWidth()).toBe(boardWidth(120));
        });
    });

    test('the state in the heading', () => {
        expect(gameStateOf(null)).toBe('notStarted');
        expect(gameStateOf(fakeSnapshot().game)).toBe('playing');
        expect(gameStateOf(fakeSnapshot({ over: true, pawns: [pawn({ status: 'completed' })] }).game)).toBe('goal');
        expect(gameStateOf(fakeSnapshot({ over: true, pawns: [pawn({ status: 'timeup' })] }).game)).toBe('stopped');
        // the stop button (or an error) stopped the AI before the end of the game (#4042)
        expect(gameStateOf(fakeSnapshot().game, true)).toBe('stopped');
        expect(gameStateOf(fakeSnapshot({ over: true, pawns: [pawn({ status: 'completed' })] }).game, true)).toBe(
            'goal',
        );
    });

    // the rival may stay on the board (the "stop" rival) after the AI reached the goal: the game is not over (#5020)
    describe('the state in the heading while the rival is still on the board (#5020)', () => {
        const rival = (status) => pawn({ side: 2, isUser: false, name: 'rival', status });
        const goalGame = { over: false, pawns: [pawn({ status: 'completed' }), rival('playing')] };

        test.each([
            ['en', en, 'Goal!'],
            ['ja', ja, 'ゴール！'],
            ['ja-Hira', jaHira, 'ゴール！'],
        ])('says the goal when the AI reached it (%s)', (locale, localeMessages, label) => {
            const snapshot = fakeSnapshot(goalGame);
            renderWithIntl(<KoshienPracticeGame snapshot={snapshot} />, localeMessages, locale);
            expect(screen.getByTestId('koshien-practice-game-state')).toHaveTextContent(label);
        });

        test('still says the goal after the stop button', () => {
            const snapshot = { ...fakeSnapshot(goalGame), stopped: true };
            renderWithIntl(<KoshienPracticeGame snapshot={snapshot} />, ja, 'ja');
            expect(screen.getByTestId('koshien-practice-game-state')).toHaveTextContent('ゴール！');
        });

        test('says playing when only the rival reached the goal', () => {
            const { game } = fakeSnapshot({ over: false, pawns: [pawn({}), rival('completed')] });
            expect(gameStateOf(game)).toBe('playing');
            expect(gameStateOf(game, true)).toBe('stopped');
        });
    });

    test('shows the player as stopped by an error after the AI was halted', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={{ ...fakeSnapshot(), stopped: true, halted: true }} />);
        expect(screen.getByTestId('koshien-practice-game-me')).toHaveTextContent('stopped by an error');
        expect(screen.getByTestId('koshien-practice-game-me')).not.toHaveTextContent('playing');
        // Only the user's AI was stopped; the rival keeps its own status.
        expect(screen.getByTestId('koshien-practice-game-rival')).toHaveTextContent('playing');
    });

    test('a halted AI that already reached the goal keeps its status', () => {
        const snapshot = fakeSnapshot({ pawns: [pawn({ status: 'completed' })] });
        renderWithIntl(<KoshienPracticeGame snapshot={{ ...snapshot, stopped: true, halted: true }} />);
        expect(screen.getByTestId('koshien-practice-game-me')).toHaveTextContent('GOAL!');
    });

    test('after the stop button: the board, the turn and the journal stay, and it says stopped (#4042)', () => {
        renderWithIntl(<KoshienPracticeGame snapshot={{ ...fakeSnapshot(), stopped: true }} />, ja, 'ja');
        expect(screen.getByTestId('koshien-practice-game-canvas')).toBeInTheDocument();
        expect(screen.getByTestId('koshien-practice-game')).toHaveTextContent('ターン 3 / 50');
        expect(screen.getByTestId('koshien-practice-game-journal').children).toHaveLength(2);
        expect(screen.getByTestId('koshien-practice-game-state')).toHaveTextContent('止めました');
        expect(screen.queryByTestId('koshien-practice-game-not-started')).toBeNull();
    });

    // the blocks pressed after the stop do nothing: the journal says why, once, so the student knows to
    // start over (#4475). The state comes from the extension of the VM in Japanese.
    test('after the stop button, the journal says once that the commands are not accepted (#4475)', () => {
        const formatMessage = FormatMessage.namespace();
        formatMessage.setup({ locale: 'ja', translations: { ja: {} }, missingTranslation: 'ignore' });
        const runtime = {
            on: () => {},
            emit: () => {},
            getEditingTarget: () => ({ getAllVariableNamesInScopeByType: () => [] }),
            getKoshienMockConfig: () => ({ rival: 'stop' }),
            formatMessage,
        };
        const blocks = new KoshienBlocks(runtime);
        blocks.getInfo();
        blocks.connectGame({ NAME: 'p1' });
        blocks.turnOver({});
        blocks._handleProjectStop();
        for (let i = 0; i < 5; i++) {
            blocks.getMapArea({ POSITION: '3:2' });
            blocks.turnOver({});
        }
        renderWithIntl(<KoshienPracticeGame snapshot={runtime.koshienMockState} />, ja, 'ja');
        const lines = Array.from(screen.getByTestId('koshien-practice-game-journal').children).map(
            (line) => line.textContent,
        );
        const notice = '命令は受け付けていません。もう一度「ゲームサーバへ接続する」か緑の旗からやり直してください';
        expect(lines.filter((line) => line.endsWith(notice))).toHaveLength(1);
        expect(lines[lines.length - 1]).toBe(`T2 ${notice}`);
        expect(lines[lines.length - 2]).toContain('もう一度「ゲームサーバへ接続する」か緑の旗を押すと');
    });

    // after the time is up the mock world is on turn 51: the label must not go past the 50 turns (#4039)
    test('the turn never goes past the last turn', () => {
        expect(shownTurnOf(fakeSnapshot({ turn: 13 }).game)).toBe(13);
        expect(shownTurnOf(fakeSnapshot({ turn: 50 }).game)).toBe(50);
        expect(shownTurnOf(fakeSnapshot({ turn: 51, over: true }).game)).toBe(50);
        renderWithIntl(
            <KoshienPracticeGame
                snapshot={fakeSnapshot({ turn: 51, over: true, pawns: [pawn({ status: 'timeup' })] })}
            />,
        );
        expect(screen.getByTestId('koshien-practice-game-turn')).toHaveTextContent(/50 \/ 50$/);
    });

    // the last turn comes from the VM (the snapshot's maxTurn) and is kept only there (#4094)
    test('the last turn is the one of the VM', () => {
        expect(lastTurnOf(fakeSnapshot({ maxTurn: 30 }).game)).toBe(30);
        expect(lastTurnOf(fakeSnapshot().game)).toBe(50);
        expect(lastTurnOf(fakeSnapshot({ maxTurn: 0 }).game)).toBe(50);
        expect(shownTurnOf(fakeSnapshot({ turn: 31, over: true, maxTurn: 30 }).game)).toBe(30);
        renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot({ turn: 3, maxTurn: 30 })} />);
        expect(screen.getByTestId('koshien-practice-game-turn')).toHaveTextContent(/ 3 \/ 30$/);
    });

    test('the turn of a game going on or won is shown as it is', () => {
        const { unmount } = renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot({ turn: 3 })} />);
        expect(screen.getByTestId('koshien-practice-game-turn')).toHaveTextContent(/ 3 \/ 50$/);
        unmount();
        renderWithIntl(
            <KoshienPracticeGame
                snapshot={fakeSnapshot({ turn: 13, over: true, pawns: [pawn({ status: 'completed' })] })}
            />,
        );
        expect(screen.getByTestId('koshien-practice-game-turn')).toHaveTextContent(/ 13 \/ 50$/);
    });

    // 1300×600 with the middle stage: the body is 362 wide and about 460 high, so a board as wide as the
    // column (340) pushed the journal under the bottom of the column
    test('the board is not so high that the journal goes out of the column', () => {
        const tile = boardTileSize({ width: 362, height: 460, rest: 135 }, 17);
        expect(tile).toBe(13);
        expect(17 * tile + 16 + 24 + 135 + 48).toBeLessThanOrEqual(460);
    });

    test('the board is as wide as the body when the column is high enough', () => {
        expect(boardTileSize({ width: 362, height: 1000, rest: 135 }, 17)).toBe(20);
        // before the height is measured (and in jsdom): the width only
        expect(boardTileSize({ width: 362, height: 0, rest: 0 }, 17)).toBe(20);
        expect(boardTileSize({ width: 362, height: 100, rest: 135 }, 17)).toBe(4);
    });

    // moved from the floating panel (removed in #3641)
    test('hovering a cell shows its tip after a beat and hides it after leaving', () => {
        jest.useFakeTimers();
        try {
            renderWithIntl(<KoshienPracticeGame snapshot={fakeSnapshot()} />);
            const canvas = screen.getByTestId('koshien-practice-game-canvas');
            const tile = canvas.width / 3;
            // jsdom rects sit at 0,0: the middle of the cell (1,1)
            fireEvent.mouseMove(canvas, { clientX: tile * 1.5, clientY: tile * 1.5 });
            expect(screen.queryByTestId('koshien-practice-game-tip')).not.toBeInTheDocument();
            act(() => jest.advanceTimersByTime(350));
            expect(screen.getByTestId('koshien-practice-game-tip')).toHaveTextContent('1:1');
            // the rival and the fiend are both on the cell: no full-width separator in English (#5194)
            expect(screen.getByTestId('koshien-practice-game-tip').lastChild.textContent).toMatch(/^[^・]+, [^・]+$/);
            fireEvent.mouseLeave(canvas);
            expect(screen.getByTestId('koshien-practice-game-tip')).toBeInTheDocument();
            act(() => jest.advanceTimersByTime(350));
            expect(screen.queryByTestId('koshien-practice-game-tip')).not.toBeInTheDocument();
        } finally {
            jest.useRealTimers();
        }
    });

    // follows the journal with the scrollTop of the element (scrollHeight is 999)
    const followJournal = () => {
        const journal = screen.getByTestId('koshien-practice-game-journal');
        const scroll = { writes: 0 };
        Object.defineProperty(journal, 'scrollTop', {
            configurable: true,
            get: () => 0,
            set: () => {
                scroll.writes += 1;
            },
        });
        Object.defineProperty(journal, 'scrollHeight', { configurable: true, get: () => 999 });
        return scroll;
    };
    const gameTree = (snapshot) => (
        <IntlProvider locale="en">
            <KoshienPracticeGame snapshot={snapshot} />
        </IntlProvider>
    );
    const withJournal = (snapshot, journal) => ({ ...snapshot, journal });
    const goalLines = [
        { turn: 13, kind: 'event', text: 'Goal! The final score is 96' },
        { turn: 13, kind: 'event', text: 'The game is over' },
    ];

    test('after the game is over, the journal is not pulled back while it is read', () => {
        const { rerender } = render(gameTree(fakeSnapshot()));
        const scroll = followJournal();

        rerender(gameTree(fakeSnapshot()));
        expect(scroll.writes).toBeGreaterThan(0);

        const over = fakeSnapshot({ over: true });
        rerender(gameTree(over));
        scroll.writes = 0;
        // the same journal comes again (a new snapshot of the same end): the reader is not pulled back
        rerender(gameTree(fakeSnapshot({ over: true })));
        rerender(gameTree({ ...over }));
        expect(scroll.writes).toBe(0);

        rerender(gameTree(fakeSnapshot()));
        expect(scroll.writes).toBeGreaterThan(0);
    });

    // #4202: the lines added when the game ends (the goal, the game is over) were left under the bottom
    test('scrolls to the lines added when the game ends (#4202)', () => {
        const running = fakeSnapshot();
        const { rerender } = render(gameTree(running));
        const scroll = followJournal();
        rerender(gameTree({ ...running }));
        scroll.writes = 0;

        rerender(gameTree(withJournal(fakeSnapshot({ over: true }), [...running.journal, ...goalLines])));
        expect(scroll.writes).toBe(1);
    });

    test('scrolls to the lines added at the end even when the journal is full (#4202)', () => {
        // the VM keeps only the last entries: the number of the entries does not change at the end
        const full = withJournal(fakeSnapshot(), [
            { turn: 12, kind: 'action', text: 'a' },
            { turn: 12, kind: 'action', text: 'b' },
        ]);
        const { rerender } = render(gameTree(full));
        const scroll = followJournal();
        rerender(gameTree({ ...full }));
        scroll.writes = 0;

        rerender(gameTree(withJournal(fakeSnapshot({ over: true }), goalLines)));
        expect(scroll.writes).toBe(1);
    });

    test('shows the last line when the game is shown again (#4202)', () => {
        const over = withJournal(fakeSnapshot({ over: true }), goalLines);
        // drawn again (the Ruby tab and back, the strip): the journal of the ended game starts at its last line
        const writes = [];
        const original = Object.getOwnPropertyDescriptor(window.HTMLElement.prototype, 'scrollTop');
        Object.defineProperty(window.HTMLElement.prototype, 'scrollTop', {
            configurable: true,
            get: () => 0,
            set(value) {
                if (this.dataset && this.dataset.testid === 'koshien-practice-game-journal') writes.push(value);
            },
        });
        try {
            render(gameTree(over));
            expect(writes.length).toBe(1);
        } finally {
            if (original) Object.defineProperty(window.HTMLElement.prototype, 'scrollTop', original);
            else delete window.HTMLElement.prototype.scrollTop;
        }
    });

    // in the Japanese tab the column is hidden (display: none) and the scroll goes back to the top
    test('shows the last line when the hidden journal is shown again (#4202)', () => {
        const observers = [];
        const saved = global.ResizeObserver;
        global.ResizeObserver = class {
            constructor(callback) {
                this.callback = callback;
                this.targets = [];
                observers.push(this);
            }
            observe(el) {
                this.targets.push(el);
            }
            disconnect() {
                this.targets = [];
            }
        };
        try {
            const over = withJournal(fakeSnapshot({ over: true }), goalLines);
            render(gameTree(over));
            const journal = screen.getByTestId('koshien-practice-game-journal');
            const scroll = followJournal();
            let height = 62;
            Object.defineProperty(journal, 'clientHeight', { configurable: true, get: () => height });
            const resize = () =>
                act(() => {
                    observers.filter((o) => o.targets.includes(journal)).forEach((o) => o.callback([]));
                });
            expect(observers.some((o) => o.targets.includes(journal))).toBe(true);
            // jsdom lays out nothing: the journal is shown (62px) from here
            resize();
            scroll.writes = 0;

            // resized while it is shown (the wide log): the reader is not pulled back
            height = 120;
            resize();
            expect(scroll.writes).toBe(0);

            height = 0;
            resize();
            height = 62;
            resize();
            expect(scroll.writes).toBe(1);
        } finally {
            global.ResizeObserver = saved;
        }
    });

    // the AI stopped by an error: the log is lower than the error, so its last line hid how the error starts
    describe('when the AI was stopped by an error (#5139)', () => {
        const LINE = 20;
        const errorLines = [
            { turn: 3, kind: 'error', text: 'A text and a number cannot be added. Use to_s.' },
            { turn: 3, kind: 'event', text: 'Stopped the AI because of an error' },
        ];
        const notice = { turn: 3, kind: 'event', text: 'The commands are not accepted' };
        const actions = Array.from({ length: 5 }, (_, i) => ({ turn: 2, kind: 'action', text: `action ${i}` }));
        const running = withJournal(fakeSnapshot(), actions);
        const haltedWith = (journal) => ({ ...withJournal(fakeSnapshot(), journal), stopped: true, halted: true });
        const halted = haltedWith([...actions, ...errorLines]);
        // where the error starts: after the 5 actions
        const ERROR_TOP = 5 * LINE;

        let savedObserver;
        let observers;
        let height;
        let top;

        // jsdom lays out nothing: a log of 60px, the error is 80px high and the other lines 20px
        const layOut = () => {
            const journal = screen.getByTestId('koshien-practice-game-journal');
            const heightOf = (el) => (el.textContent.includes('cannot be added') ? 4 * LINE : LINE);
            const topOf = (el) =>
                Array.from(journal.children)
                    .slice(0, Array.from(journal.children).indexOf(el))
                    .reduce((sum, child) => sum + heightOf(child), 0);
            const scrollHeight = () => Array.from(journal.children).reduce((sum, child) => sum + heightOf(child), 0);
            const clamp = (value) => Math.max(0, Math.min(value, scrollHeight() - height));
            Object.defineProperty(journal, 'clientHeight', { configurable: true, get: () => height });
            Object.defineProperty(journal, 'scrollHeight', { configurable: true, get: scrollHeight });
            Object.defineProperty(journal, 'scrollTop', {
                configurable: true,
                get: () => {
                    top = clamp(top);
                    return top;
                },
                set: (value) => {
                    top = clamp(value);
                },
            });
            jest.spyOn(window.HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
                return { top: this.parentElement === journal ? 300 + topOf(this) - journal.scrollTop : 300 };
            });
            return journal;
        };
        const resizeTo = (journal, next) => {
            height = next;
            // the browser tells a scroll it did itself (the log got higher), before the resize or after it
            fireEvent.scroll(journal);
            act(() => {
                observers.filter((o) => o.targets.includes(journal)).forEach((o) => o.callback([]));
            });
            fireEvent.scroll(journal);
        };
        const scrollByHand = (journal, value) => {
            journal.scrollTop = value;
            fireEvent.scroll(journal);
        };
        const start = () => {
            const view = render(gameTree(running));
            const journal = layOut();
            resizeTo(journal, 60);
            return { ...view, journal };
        };

        beforeEach(() => {
            observers = [];
            height = 60;
            top = 0;
            savedObserver = global.ResizeObserver;
            global.ResizeObserver = class {
                constructor(callback) {
                    this.callback = callback;
                    this.targets = [];
                    observers.push(this);
                }
                observe(el) {
                    this.targets.push(el);
                }
                disconnect() {
                    this.targets = [];
                }
            };
        });
        afterEach(() => {
            global.ResizeObserver = savedObserver;
            jest.restoreAllMocks();
        });

        test('the error starts at the top of the log', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            expect(journal.scrollTop).toBe(ERROR_TOP);
        });

        test('the error starts at the top when the hidden log is shown again', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            resizeTo(journal, 0);
            journal.scrollTop = 0;
            resizeTo(journal, 60);
            expect(journal.scrollTop).toBe(ERROR_TOP);
        });

        test('the error is back at the top after the log was widened and narrowed', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            // the whole journal (200) fits: the browser scrolls to the top
            resizeTo(journal, 300);
            expect(journal.scrollTop).toBe(0);
            resizeTo(journal, 60);
            expect(journal.scrollTop).toBe(ERROR_TOP);
        });

        test('the reader is not pulled back after scrolling', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            scrollByHand(journal, 30);
            rerender(gameTree({ ...halted }));
            expect(journal.scrollTop).toBe(30);
            resizeTo(journal, 70);
            expect(journal.scrollTop).toBe(30);
        });

        test('a line added later (the commands are not accepted) is shown', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            rerender(gameTree(haltedWith([...halted.journal, notice])));
            expect(journal.scrollTop).toBe(journal.scrollHeight - 60);
        });

        test('the next game follows its newest line, and its error is shown from the start again', () => {
            const { journal, rerender } = start();
            rerender(gameTree(halted));
            rerender(gameTree(running));
            expect(journal.scrollTop).toBe(journal.scrollHeight - 60);
            // the same error in the next game: the VM writes new entries
            rerender(gameTree(haltedWith([...actions, ...errorLines.map((entry) => ({ ...entry }))])));
            expect(journal.scrollTop).toBe(ERROR_TOP);
        });

        test('an error line that did not stop the AI does not hold the log', () => {
            const { journal, rerender } = start();
            rerender(gameTree(withJournal(fakeSnapshot(), [...actions, ...errorLines])));
            expect(journal.scrollTop).toBe(journal.scrollHeight - 60);
        });
    });
});

describe('the floating practice game panel (removed in #3641)', () => {
    test('is gone: the board module keeps only what the right column draws with', () => {
        const board = require('../../../src/components/koshien-mock-panel/koshien-mock-panel.jsx');
        expect(board.default).toBeUndefined();
        expect(typeof board.drawGame).toBe('function');
        expect(board.messages.close).toBeUndefined();
        expect(board.messages.shrink).toBeUndefined();
        expect(board.messages.title).toBeUndefined();
    });
});

describe('KoshienPracticeGameButton', () => {
    test('not shown without the extension', () => {
        renderWithIntl(<KoshienPracticeGameButton isShown={false} loaded={false} onShow={jest.fn()} />);
        expect(screen.queryByTestId('koshien-practice-game-button')).toBeNull();
    });

    test('shows the game, and looks pressed while it is shown', () => {
        const onShow = jest.fn();
        const { rerender } = renderWithIntl(<KoshienPracticeGameButton isShown={false} loaded onShow={onShow} />);
        const button = screen.getByTestId('koshien-practice-game-button');
        expect(button).toHaveAttribute('aria-pressed', 'false');
        expect(button).toHaveAttribute('title', 'Show the practice game');
        fireEvent.click(button);
        expect(onShow).toHaveBeenCalledTimes(1);
        rerender(
            <IntlProvider locale="ja" messages={ja}>
                <KoshienPracticeGameButton isShown loaded onShow={onShow} />
            </IntlProvider>,
        );
        expect(screen.getByTestId('koshien-practice-game-button')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByTestId('koshien-practice-game-button')).toHaveAttribute(
            'title',
            '練習ゲームを出しています',
        );
    });
});
