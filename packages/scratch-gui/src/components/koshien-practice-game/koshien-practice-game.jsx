import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import rivalMessages from '../../lib/koshien-rival-messages.js';
import { joinList } from '../../lib/text-separator.js';
import {
    drawGame,
    getSprites,
    ITEM_TIPS,
    messages as panelMessages,
    TERRAIN_MESSAGES,
} from '../koshien-mock-panel/koshien-mock-panel.jsx';
import KoshienPracticeDifferencesModal, {
    descriptorOf as differencesDescriptorOf,
} from '../koshien-practice-differences/koshien-practice-differences-modal.jsx';
import ToggleSwitch from '../toggle-switch/toggle-switch.jsx';
import styles from './koshien-practice-game.css';

const messages = defineMessages({
    title: {
        id: 'gui.koshienPracticeGame.title',
        defaultMessage: 'Practice game',
        description: 'Heading of the practice game of the Smalruby Koshien in the right column',
    },
    notStarted: {
        id: 'gui.koshienPracticeGame.notStarted',
        defaultMessage: 'Not started',
        description: 'State of the practice game in its heading: the AI has not connected to a game yet',
    },
    playing: {
        id: 'gui.koshienPracticeGame.playing',
        defaultMessage: 'Playing',
        description: 'State of the practice game in its heading: the game is going on',
    },
    goal: {
        id: 'gui.koshienPracticeGame.goal',
        defaultMessage: 'Goal!',
        description: 'State of the practice game in its heading: the AI reached the goal',
    },
    stopped: {
        id: 'gui.koshienPracticeGame.stopped',
        defaultMessage: 'Stopped',
        description:
            'State of the practice game in its heading: the game is over without the goal, or the AI was stopped (the stop button, the "stop all" block or an error)',
    },
    howToStart: {
        id: 'gui.koshienPracticeGame.howToStart',
        defaultMessage:
            'Press the green flag to start the practice game. (It starts from the "connect game server" block.)',
        description: 'Shown in place of the board of the practice game before the AI connects to a game',
    },
    wideJournal: {
        id: 'gui.koshienPracticeGame.wideJournal',
        defaultMessage: 'Wide log',
        description:
            'Label of the switch next to the all / mine buttons of the practice game: ON hides the players and makes the log higher',
    },
    wideJournalTitle: {
        id: 'gui.koshienPracticeGame.wideJournalTitle',
        defaultMessage: 'When ON, the log is made higher',
        description: 'Tooltip of the wide log switch of the practice game',
    },
});

// the board before the first measure (the middle stage)
const DEFAULT_WIDTH = 360;
// the padding of the body on its left and right (0.5rem × 2) and the borders
const BODY_PADDING = 18;
// the padding of the body on its top and bottom (0.5rem × 2)
const BODY_PADDING_Y = 16;
// the gaps of the body (0.375rem) between the board, the scores, the pawns, the journal title and the journal
const BODY_GAPS = 4 * 6;
// the least height of the journal (.journal min-height: 3rem)
const JOURNAL_MIN_HEIGHT = 48;
const MIN_TILE = 4;
const TIP_DELAY_MS = 300;
// The turns of a match when the snapshot does not tell them (the 50 turn limit of the published rules). The VM's
// snapshot has the last turn (`maxTurn`, MAX_TURN of the mock world in scratch-vm): that one is used (#4094).
const DEFAULT_LAST_TURN = 50;

/**
 * The size of a cell of the board: the board is as wide as the body, but not so high that the scores and
 * the journal go out of the column (a short screen such as 1300×600 with the middle stage: the journal
 * would be under the bottom of the column and could not be seen).
 * @param {object} size - The size of the body.
 * @param {number} size.width - The width of the body in pixels.
 * @param {number} size.height - The height of the body in pixels (0 before it is measured: the width only).
 * @param {number} size.rest - The height of the scores, the pawns and the journal title in pixels.
 * @param {number} cells - The cells on a side of the board.
 * @returns {number} The size of a cell in pixels.
 */
const boardTileSize = ({ width, height, rest }, cells) => {
    const byWidth = width - BODY_PADDING;
    const byHeight = height > 0 ? height - BODY_PADDING_Y - BODY_GAPS - rest - JOURNAL_MIN_HEIGHT : byWidth;
    return Math.max(MIN_TILE, Math.floor(Math.min(byWidth, byHeight) / cells));
};

/**
 * The state of the game for the small label in the heading. The goal of the AI comes first: the game is not
 * over while the rival stays on the board (the "stop" rival), but the AI has finished (#5020).
 * @param {?object} game - The game of the snapshot.
 * @param {boolean} [stopped] - The AI does not run any more though the game is not over (the stop button, the
 *   "stop all" block or an error): the board and the journal stay to be read until the next green flag (#4042).
 * @returns {string} One of notStarted, playing, goal, stopped.
 */
const gameStateOf = (game, stopped = false) => {
    if (!game) return 'notStarted';
    const me = game.pawns.find((pawn) => pawn.isUser);
    if (me && me.status === 'completed') return 'goal';
    return game.over || stopped ? 'stopped' : 'playing';
};

/**
 * The last turn of the match: the one of the VM's snapshot, or 50 when the snapshot does not have it.
 * @param {object} game - The game of the snapshot.
 * @returns {number} The last turn of the match.
 */
const lastTurnOf = (game) => (Number.isInteger(game.maxTurn) && game.maxTurn > 0 ? game.maxTurn : DEFAULT_LAST_TURN);

/**
 * The turn shown under the board. Once the time is up the mock world has moved on to the turn after the last
 * one, but the match has only so many turns: the label stops at the last turn (#4039). The world's turn is not
 * changed.
 * @param {object} game - The game of the snapshot.
 * @returns {number} The turn to show, at most the last turn.
 */
const shownTurnOf = (game) => Math.min(game.turn, lastTurnOf(game));

/**
 * The last entry of the journal, to know whether entries were added: the VM keeps only the last entries, so the
 * number of the entries does not tell it once the journal is full.
 * @param {?object} snapshot - The latest mock state of the VM (or null).
 * @returns {?string} The key of the last entry, or null when the journal is empty.
 */
const lastEntryKeyOf = (snapshot) => {
    const journal = (snapshot && snapshot.journal) || [];
    const last = journal[journal.length - 1];
    return last ? `${journal.length}:${last.turn}:${last.kind}:${last.text}` : null;
};

/**
 * The line of the error that stopped the AI. The VM writes it when it marks the game halted; after it, only
 * lines of the kind "event" come.
 * @param {?object} snapshot - The latest mock state of the VM (or null).
 * @returns {number} The index of the entry in the journal, or -1 when no error stopped the AI.
 */
const haltErrorIndexOf = (snapshot) => {
    if (!snapshot || !snapshot.halted) return -1;
    return (snapshot.journal || []).map((entry) => entry.kind).lastIndexOf('error');
};

/**
 * Scrolls the journal so that a line starts at its top. Only the journal is scrolled: scrollIntoView could move
 * the page around it, too.
 * @param {HTMLElement} journal - The element of the journal.
 * @param {HTMLElement} line - The element of the line in it.
 */
const scrollToLine = (journal, line) => {
    const distance = line.getBoundingClientRect().top - journal.getBoundingClientRect().top - journal.clientTop;
    // rounded down: the top of the letters is not cut
    journal.scrollTop = Math.floor(journal.scrollTop + distance);
};

/**
 * Follows the size of an element.
 * @param {object} ref - The ref of the element.
 * @returns {{width: number, height: number, measured: boolean}} The width and the height in pixels, and
 *   whether the element has been measured (false while it has no size: hidden, or before the first measure).
 */
const useSize = (ref) => {
    const [size, setSize] = useState({ width: DEFAULT_WIDTH, height: 0, measured: false });
    useEffect(() => {
        const el = ref.current;
        if (!el) return () => {};
        const measure = () => {
            if (el.clientWidth <= 0) return;
            const width = el.clientWidth;
            const height = el.clientHeight;
            setSize((prev) =>
                prev.measured && prev.width === width && prev.height === height
                    ? prev
                    : { width, height, measured: true },
            );
        };
        measure();
        if (typeof ResizeObserver === 'undefined') return () => {};
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        return () => observer.disconnect();
    }, [ref]);
    return size;
};

/**
 * The practice game of the Smalruby Koshien in the right column (docs/design-system/code-tab.md
 * 「甲子園の練習ゲームの右の列」, #3640): from the top, the board (as wide as the column, 1:1), the turn and
 * the scores, and the journal, which takes the rest of the height and scrolls. What is drawn is the board of
 * components/koshien-mock-panel/ as the removed floating panel drew it (the sprites, the colors of both
 * players, the veil on the cells not explored yet, the all / mine switch, the rule errors in red). Next to the
 * all / mine switch, the wide log switch hides the pawns and lets the journal take their height (#4210). At the
 * bottom, the link to the list of the differences between the practice game and the real match (#3632).
 * @param {object} props - The props.
 * @param {?object} props.snapshot - The latest mock state of the VM (or null).
 * @returns {React.ReactElement} The practice game.
 */
const KoshienPracticeGame = ({ snapshot = null }) => {
    const intl = useIntl();
    const [view, setView] = useState('all');
    // the wide log (#4210): only in this component, not in Redux nor in the browser
    const [wideJournal, setWideJournal] = useState(false);
    const [tipCell, setTipCell] = useState(null);
    const [differencesOpen, setDifferencesOpen] = useState(false);
    const bodyRef = useRef(null);
    const canvasRef = useRef(null);
    const journalRef = useRef(null);
    const hoverCellRef = useRef(null);
    const tipTimerRef = useRef(null);
    const scoreRef = useRef(null);
    const pawnsRef = useRef(null);
    const journalTitleRef = useRef(null);
    const bodySize = useSize(bodyRef);
    const [rest, setRest] = useState(0);

    // the height under the board (the scores, the pawns and the journal title change with the game). While the
    // log is wide the pawns are hidden, but they are still measured (.pawns-hidden): the board keeps its size, so
    // the switch, the board and the row of the scores do not move when the switch is turned (#4210), even when
    // the pawns changed their height in the meantime (#4221)
    useLayoutEffect(() => {
        const next = [scoreRef, pawnsRef, journalTitleRef].reduce(
            (sum, ref) => sum + (ref.current ? ref.current.offsetHeight : 0),
            0,
        );
        if (next !== rest) setRest(next);
    });

    const game = snapshot && snapshot.game;
    const cells = game ? game.rows.length : 17;
    const tile = boardTileSize({ ...bodySize, rest }, cells);
    const boardSize = cells * tile;

    const handleOpenDifferences = useCallback(() => setDifferencesOpen(true), []);
    const handleCloseDifferences = useCallback(() => setDifferencesOpen(false), []);
    const handleViewAll = useCallback(() => setView('all'), []);
    const handleViewMine = useCallback(() => setView('mine'), []);
    const handleToggleWideJournal = useCallback(() => setWideJournal((prev) => !prev), []);
    const scheduleTip = useCallback((next) => {
        clearTimeout(tipTimerRef.current);
        tipTimerRef.current = setTimeout(() => setTipCell(next), TIP_DELAY_MS);
    }, []);
    const handleBoardMouseMove = useCallback(
        (e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = Math.floor((e.clientX - rect.left) / tile);
            const y = Math.floor((e.clientY - rect.top) / tile);
            const prev = hoverCellRef.current;
            if (prev && prev.x === x && prev.y === y) return;
            hoverCellRef.current = { x, y };
            scheduleTip({ x, y });
        },
        [scheduleTip, tile],
    );
    const handleBoardMouseLeave = useCallback(() => {
        hoverCellRef.current = null;
        scheduleTip(null);
    }, [scheduleTip]);
    useEffect(() => () => clearTimeout(tipTimerRef.current), []);

    useEffect(() => {
        // Not before the body is measured: the cell size would be the one of the default width, and the canvas
        // would be drawn again at once with another size (#4203).
        if (!game || !bodySize.measured) return () => {};
        const canvas = canvasRef.current;
        const sprites = getSprites();
        const draw = () => drawGame(canvas, snapshot, sprites, view, tile);
        draw();
        // Redraw once more when the sprites finish loading the first time. The listeners are removed when the
        // board is drawn again: a listener left from an older render would draw with its older cell size over
        // the canvas of the new size (back on the code tab after the Japanese tab, the board was drawn as its
        // top left cells, magnified: #4203).
        const loading = Object.values(sprites).filter((img) => img && !img.complete);
        loading.forEach((img) => img.addEventListener('load', draw, { once: true }));
        return () => loading.forEach((img) => img.removeEventListener('load', draw));
    }, [snapshot, game, view, tile, bodySize.measured]);

    // the journal is drawn only with a game
    const hasGame = Boolean(game);
    // the last entry the journal was scrolled to (see lastEntryKeyOf)
    const followedEntryRef = useRef(null);
    // the entry of the error that stopped the AI the journal was scrolled to: the entry itself, because the
    // next game can stop at an error with the same words
    const followedErrorRef = useRef(null);
    // the element of that error while the AI is stopped by it (null in any other game)
    const errorLineRef = useRef(null);
    // where the journal was scrolled to show the error and its height then, or null once the reader scrolled it
    const errorPlaceRef = useRef(null);
    const showError = useCallback(() => {
        const el = journalRef.current;
        scrollToLine(el, errorLineRef.current);
        // read back: the browser keeps it within the journal
        errorPlaceRef.current = { top: el.scrollTop, height: el.clientHeight };
    }, []);
    const handleJournalScroll = useCallback(() => {
        const el = journalRef.current;
        const place = errorPlaceRef.current;
        // With another height, it is the browser that scrolled (a higher journal has less to scroll): the
        // observer of the size, told after this, shows the error again.
        if (!place || el.clientHeight !== place.height) return;
        if (Math.abs(el.scrollTop - place.top) > 1) errorPlaceRef.current = null;
    }, []);
    useEffect(() => {
        // Keep the newest entry in view while the game runs. After the game, follow only the entries added at
        // the end (the goal, the game is over), then let the journal be read: it is not pulled back (#4202).
        // When an error stopped the AI, show how the error starts instead: it says what is wrong, and it is
        // longer than the journal is high (#5139).
        const el = journalRef.current;
        if (!el) return;
        const errorIndex = haltErrorIndexOf(snapshot);
        errorLineRef.current = errorIndex < 0 ? null : el.children[errorIndex];
        const key = lastEntryKeyOf(snapshot);
        if (errorIndex >= 0 && snapshot.journal[errorIndex] !== followedErrorRef.current) {
            followedErrorRef.current = snapshot.journal[errorIndex];
            followedEntryRef.current = key;
            showError();
            return;
        }
        if (game && (game.over || errorIndex >= 0) && key === followedEntryRef.current) return;
        followedEntryRef.current = key;
        errorPlaceRef.current = null;
        el.scrollTop = el.scrollHeight;
    }, [snapshot, game, showError]);

    // In the Japanese tab the column is hidden and the scroll of the journal goes back to the top: when it is
    // shown again, show the newest entry (#4202), or the error that stopped the AI (#5139). A resize while it is
    // shown (the wide log) does not move it, but the error stays at the top until the journal is scrolled: a
    // higher journal scrolls back by itself, and would hide the error when it is low again.
    useEffect(() => {
        const el = journalRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return () => {};
        let shown = el.clientHeight > 0;
        const observer = new ResizeObserver(() => {
            const now = el.clientHeight > 0;
            if (now && errorLineRef.current && (!shown || errorPlaceRef.current)) showError();
            else if (now && !shown) el.scrollTop = el.scrollHeight;
            shown = now;
        });
        observer.observe(el);
        return () => observer.disconnect();
    }, [hasGame, showError]);

    const me = game && game.pawns.find((pawn) => pawn.isUser);
    const rival = game && game.pawns.find((pawn) => !pawn.isUser);
    const state = gameStateOf(game, Boolean(snapshot && snapshot.stopped));

    let tip = null;
    if (
        tipCell &&
        game &&
        tipCell.y >= 0 &&
        tipCell.y < cells &&
        tipCell.x >= 0 &&
        tipCell.x < game.rows[tipCell.y].length
    ) {
        const { x, y } = tipCell;
        let cell;
        if (view === 'mine') {
            cell = Array.isArray(snapshot.myMap) && snapshot.myMap[y] ? snapshot.myMap[y][x] : -1;
        } else {
            const ch = game.rows[y][x];
            cell = /[0-9]/.test(ch) ? Number(ch) : ch;
        }
        const item = ITEM_TIPS[cell];
        const mapName = item
            ? intl.formatMessage(panelMessages.tipItem)
            : intl.formatMessage(panelMessages[TERRAIN_MESSAGES[String(cell)]] || panelMessages.terrainUnknown);
        const who = [];
        const rivalAt = view === 'mine' ? snapshot.myRival : rival && [rival.x, rival.y];
        if (rivalAt && rivalAt[0] === x && rivalAt[1] === y) who.push(intl.formatMessage(panelMessages.tipRivalHere));
        const fiend = view === 'mine' ? snapshot.myFiend : game.fiend;
        if (fiend && fiend.state !== 'done' && fiend.x === x && fiend.y === y) {
            who.push(intl.formatMessage(panelMessages.tipFiendHere));
        }
        const style = { top: `${Math.max(2, Math.min(y * tile - 8, boardSize - 92))}px` };
        if (x < cells / 2) {
            style.left = `${(x + 1) * tile + 6}px`;
        } else {
            style.right = `${boardSize - x * tile + 6}px`;
        }
        const points = item && (item.points > 0 ? `+${item.points}` : item.points);
        tip = {
            style,
            lines: [
                `${intl.formatMessage(panelMessages.tipCoordinate)} ${x}:${y}`,
                `${intl.formatMessage(panelMessages.tipMap)} ${cell} (${mapName})`,
                `${intl.formatMessage(panelMessages.tipItem)} ${
                    item
                        ? `${cell} ${intl.formatMessage(panelMessages[item.message])} ${points}`
                        : intl.formatMessage(panelMessages.tipNone)
                }`,
                who.length > 0 ? joinList(intl, who) : '-',
            ],
        };
    }
    const statusLabel = (status, halted = false) => {
        if (status === 'completed') return intl.formatMessage(panelMessages.statusCompleted);
        if (status === 'timeup') return intl.formatMessage(panelMessages.statusTimeup);
        // The user's AI was stopped by an error: the game is kept for reading
        // but nothing runs any more, so it is no longer "playing".
        if (halted) return intl.formatMessage(panelMessages.statusHalted);
        return intl.formatMessage(panelMessages.statusPlaying);
    };

    return (
        <section
            aria-labelledby="koshien-practice-game-title"
            className={styles.panel}
            data-testid="koshien-practice-game"
        >
            <div className={styles.header}>
                <h2 className={styles.title} id="koshien-practice-game-title">
                    {intl.formatMessage(messages.title)}
                </h2>
                <span className={styles.state} data-state={state} data-testid="koshien-practice-game-state">
                    {intl.formatMessage(messages[state])}
                </span>
            </div>
            <div className={styles.body} ref={bodyRef}>
                {game ? (
                    <React.Fragment>
                        <div
                            className={styles.boardWrap}
                            style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
                        >
                            <canvas
                                className={styles.board}
                                data-testid="koshien-practice-game-canvas"
                                height={boardSize}
                                ref={canvasRef}
                                style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
                                width={boardSize}
                                onMouseLeave={handleBoardMouseLeave}
                                onMouseMove={handleBoardMouseMove}
                            />
                            {tip ? (
                                <div
                                    className={styles.cellTip}
                                    data-testid="koshien-practice-game-tip"
                                    style={tip.style}
                                >
                                    {tip.lines.map((line, i) => (
                                        <div key={i}>{line}</div>
                                    ))}
                                </div>
                            ) : null}
                        </div>
                        <div className={styles.scoreRow} ref={scoreRef}>
                            <span data-testid="koshien-practice-game-turn">
                                {`${intl.formatMessage(panelMessages.turn)} ${shownTurnOf(game)} / ${lastTurnOf(game)}`}
                            </span>
                            <span className={styles.viewRow}>
                                <button
                                    aria-pressed={view === 'all'}
                                    className={view === 'all' ? styles.viewButtonActive : styles.viewButton}
                                    data-testid="koshien-practice-game-view-all"
                                    type="button"
                                    onClick={handleViewAll}
                                >
                                    {intl.formatMessage(panelMessages.viewAll)}
                                </button>
                                <button
                                    aria-pressed={view === 'mine'}
                                    className={view === 'mine' ? styles.viewButtonActive : styles.viewButton}
                                    data-testid="koshien-practice-game-view-mine"
                                    type="button"
                                    onClick={handleViewMine}
                                >
                                    {intl.formatMessage(panelMessages.viewMine)}
                                </button>
                                {/* the switch of docs/design-system/components/buttons.md: here and not next to
                                    the journal title, which moves up when the pawns are hidden (#4210) */}
                                <ToggleSwitch
                                    checked={wideJournal}
                                    data-testid="koshien-practice-game-wide-journal"
                                    label={intl.formatMessage(messages.wideJournal)}
                                    size="small"
                                    title={intl.formatMessage(messages.wideJournalTitle)}
                                    onClick={handleToggleWideJournal}
                                />
                            </span>
                        </div>
                        <div
                            aria-hidden={wideJournal ? true : null}
                            className={classNames(styles.pawns, { [styles.pawnsHidden]: wideJournal })}
                            data-testid="koshien-practice-game-pawns"
                            ref={pawnsRef}
                        >
                            {me ? (
                                <div className={styles.pawnMe} data-testid="koshien-practice-game-me">
                                    <div className={styles.pawnName}>
                                        {`${intl.formatMessage(panelMessages.you)}: ${me.name} (player${me.side})`}
                                        <span className={styles.pawnStatus}>
                                            {` ${statusLabel(me.status, Boolean(snapshot.halted))}`}
                                        </span>
                                    </div>
                                    <div>
                                        {`${intl.formatMessage(panelMessages.score)} ${me.score} / (${me.x}:${me.y})`}
                                    </div>
                                    <div>
                                        {intl.formatMessage(panelMessages.pawnLeft, {
                                            actions: `${intl.formatMessage(panelMessages.actionsLeft)} ${Math.max(0, me.actionsLimit - me.actionsUsed)}`,
                                            dynamite: `${intl.formatMessage(panelMessages.dynamite)} ${me.dynamiteLeft}`,
                                            bombs: `${intl.formatMessage(panelMessages.bomb)} ${me.bombLeft}`,
                                        })}
                                        {me.inWater ? (
                                            <span className={styles.inWater}>
                                                {` ${intl.formatMessage(panelMessages.inWater)}`}
                                            </span>
                                        ) : null}
                                    </div>
                                </div>
                            ) : null}
                            {rival ? (
                                <div className={styles.pawnRival} data-testid="koshien-practice-game-rival">
                                    <div className={styles.pawnName}>
                                        {`${intl.formatMessage(panelMessages.rival)}: player${rival.side} (${intl.formatMessage(rivalMessages[snapshot.strategy])})`}
                                        <span className={styles.pawnStatus}>{` ${statusLabel(rival.status)}`}</span>
                                    </div>
                                    <div>
                                        {`${intl.formatMessage(panelMessages.score)} ${rival.score} / (${rival.x}:${rival.y})`}
                                    </div>
                                </div>
                            ) : null}
                        </div>
                        <div className={styles.journalTitle} ref={journalTitleRef}>
                            {intl.formatMessage(panelMessages.journal)}
                        </div>
                        <div
                            className={styles.journal}
                            data-testid="koshien-practice-game-journal"
                            ref={journalRef}
                            onScroll={handleJournalScroll}
                        >
                            {(snapshot.journal || []).map((entry, i) => (
                                <div
                                    className={
                                        entry.kind === 'error'
                                            ? styles.journalError
                                            : entry.kind === 'event'
                                              ? styles.journalEvent
                                              : styles.journalAction
                                    }
                                    key={i}
                                >
                                    {`T${entry.turn} ${entry.text}`}
                                </div>
                            ))}
                        </div>
                    </React.Fragment>
                ) : (
                    <p className={styles.howToStart} data-testid="koshien-practice-game-not-started">
                        {intl.formatMessage(messages.howToStart)}
                    </p>
                )}
            </div>
            <div className={styles.differencesFooter}>
                <button
                    className={styles.differencesLink}
                    data-testid="koshien-practice-game-differences"
                    type="button"
                    onClick={handleOpenDifferences}
                >
                    {intl.formatMessage(differencesDescriptorOf('open'))}
                </button>
            </div>
            {differencesOpen ? <KoshienPracticeDifferencesModal onRequestClose={handleCloseDifferences} /> : null}
        </section>
    );
};

KoshienPracticeGame.propTypes = {
    snapshot: PropTypes.shape({
        connected: PropTypes.bool,
        halted: PropTypes.bool,
        stopped: PropTypes.bool,
        strategy: PropTypes.string,
        game: PropTypes.object,
        myMap: PropTypes.array,
        myRival: PropTypes.array,
        myFiend: PropTypes.object,
        journal: PropTypes.arrayOf(
            PropTypes.shape({
                turn: PropTypes.number,
                kind: PropTypes.string,
                text: PropTypes.string,
            }),
        ),
    }),
};

export { boardTileSize, gameStateOf, lastTurnOf, shownTurnOf };
export default KoshienPracticeGame;
