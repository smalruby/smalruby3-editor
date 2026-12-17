// === Smalruby: This file is Smalruby-specific (Koshien practice game panel) ===
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useState, useCallback, useEffect, useRef } from 'react';
import Draggable from 'react-draggable';
import { defineMessages, useIntl } from 'react-intl';
import closeIcon from '../cards/icon--close.svg';
import expandIcon from '../cards/icon--expand.svg';
import shrinkIcon from '../cards/icon--shrink.svg';
import greenFlagIcon from '../green-flag/icon--green-flag.svg';
import stopAllIcon from '../stop-all/icon--stop-all.svg';
import enemyAngry from './enemy-angry.png';
import enemyKill from './enemy-kill.png';
import enemyNormal from './enemy-normal.png';
import itemBomb from './item-bomb.png';
import itemCoin from './item-coin.png';
import itemDolphin from './item-dolphin.png';
import itemPoison from './item-poison.png';
import itemSnake from './item-snake.png';
import itemSweets from './item-sweets.png';
import itemSword from './item-sword.png';
import itemTea from './item-tea.png';
import itemTrap from './item-trap.png';
import styles from './koshien-mock-panel.css';
import player1Sprite from './player1.png';
import player2Sprite from './player2.png';

const MENU_BAR_HEIGHT = 48;
// The menu bar shrinks to 2.5rem when the window is 800px tall or less
// (gui.css "narrow-height vertical chrome compression").
const NARROW_MENU_BAR_HEIGHT = 40;
const NARROW_HEIGHT_MAX = 800;
// The lesson task bar (components/lesson-task-bar/) is one row, 2.5rem.
const LESSON_TASK_BAR_HEIGHT = 40;
const PANEL_GAP = 8;

/**
 * Where the panel starts (Draggable's defaultPosition).
 *
 * Outside a lesson it sits 8px under the menu bar, a board-and-side-column
 * width from the right edge. In a lesson (a challenge is open or being opened)
 * that place hides the task bar's text and hint button, and the hint card
 * covers its green flag, so it starts 8px under the task bar instead, against
 * the right edge (the CSS anchors it there, so x is 0): over the stage column,
 * clear of the hint card.
 * @param {object} options - Options.
 * @param {boolean} options.inLesson - Whether a challenge is open (or opening).
 * @param {number} options.viewportWidth - window.innerWidth.
 * @param {number} options.viewportHeight - window.innerHeight.
 * @param {number} options.boardSize - The board's size in px.
 * @returns {{x: number, y: number}} The start position.
 */
const koshienPanelDefaultPosition = ({ inLesson, viewportWidth, viewportHeight, boardSize }) => {
    if (inLesson) {
        const menuBarHeight = viewportHeight <= NARROW_HEIGHT_MAX ? NARROW_MENU_BAR_HEIGHT : MENU_BAR_HEIGHT;
        return { x: 0, y: menuBarHeight + LESSON_TASK_BAR_HEIGHT + PANEL_GAP };
    }
    return { x: Math.max(0, viewportWidth - (boardSize + 300)), y: MENU_BAR_HEIGHT + PANEL_GAP };
};
const TILE = 22; // 17 tiles * 22px = 374px — fits a 600px-tall viewport

/**
 * Sprite for each item mark on the board (official viewer artwork).
 * @type {object}
 */
const ITEM_SPRITES = {
    a: itemTea,
    b: itemSweets,
    c: itemCoin,
    d: itemDolphin,
    e: itemSword,
    A: itemPoison,
    B: itemSnake,
    C: itemTrap,
    D: itemBomb,
};

/**
 * Fill color for cells the AI has not explored yet ('mine' view).
 * @type {string}
 */
const UNEXPLORED_COLOR = '#2b2f36';

/**
 * Flat terrain colors for the top-down grid.
 * @type {object}
 */
const TERRAIN_COLORS = {
    0: '#efe7d3', // space
    1: '#4a4f55', // wall
    2: '#8a6642', // storehouse wall
    3: '#f5c542', // goal
    4: '#5aa9e6', // water
    5: '#a7adb3', // breakable wall
};

const messages = defineMessages({
    title: {
        id: 'gui.koshienMockPanel.title',
        defaultMessage: 'Koshien practice game',
        description: 'Title for the Koshien practice game panel',
    },
    shrink: {
        id: 'gui.koshienMockPanel.shrink',
        defaultMessage: 'Shrink',
        description: 'Title for button to shrink the koshien panel',
    },
    expand: {
        id: 'gui.koshienMockPanel.expand',
        defaultMessage: 'Expand',
        description: 'Title for button to expand the koshien panel',
    },
    close: {
        id: 'gui.koshienMockPanel.close',
        defaultMessage: 'Close',
        description: 'Title for button to close the koshien panel',
    },
    notConnected: {
        id: 'gui.koshienMockPanel.notConnected',
        defaultMessage: 'Run "connect to game server" to start a practice game.',
        description: 'Shown in the koshien panel before the AI connects',
    },
    viewAll: {
        id: 'gui.koshienMockPanel.viewAll',
        defaultMessage: 'All',
        description: 'Board view showing the whole true game state',
    },
    viewMine: {
        id: 'gui.koshienMockPanel.viewMine',
        defaultMessage: 'My AI',
        description: 'Board view showing only what the AI has explored',
    },
    turn: {
        id: 'gui.koshienMockPanel.turn',
        defaultMessage: 'Turn',
        description: 'Label for the current turn in the koshien panel',
    },
    gameOver: {
        id: 'gui.koshienMockPanel.gameOver',
        defaultMessage: 'Game over',
        description: 'Shown in the koshien panel when the round has ended',
    },
    you: {
        id: 'gui.koshienMockPanel.you',
        defaultMessage: 'You',
        description: 'Label for the user pawn in the koshien panel',
    },
    rival: {
        id: 'gui.koshienMockPanel.rival',
        defaultMessage: 'Rival',
        description: 'Label for the rival pawn in the koshien panel',
    },
    score: {
        id: 'gui.koshienMockPanel.score',
        defaultMessage: 'Score',
        description: 'Label for a score in the koshien panel',
    },
    actionsLeft: {
        id: 'gui.koshienMockPanel.actionsLeft',
        defaultMessage: 'Actions left',
        description: 'Label for the remaining actions this turn',
    },
    canMove: {
        id: 'gui.koshienMockPanel.canMove',
        defaultMessage: 'Move left',
        description: 'Label for whether a move is still available this turn',
    },
    dynamite: {
        id: 'gui.koshienMockPanel.dynamite',
        defaultMessage: 'Dynamite',
        description: 'Label for the remaining dynamite',
    },
    bomb: {
        id: 'gui.koshienMockPanel.bomb',
        defaultMessage: 'Bombs',
        description: 'Label for the remaining bombs',
    },
    inWater: {
        id: 'gui.koshienMockPanel.inWater',
        defaultMessage: 'In water!',
        description: 'Shown when the pawn is stuck in water',
    },
    journal: {
        id: 'gui.koshienMockPanel.journal',
        defaultMessage: 'Log',
        description: 'Label for the action/error log in the koshien panel',
    },
    expandLog: {
        id: 'gui.koshienMockPanel.expandLog',
        defaultMessage: '🔲 Expand',
        description: 'Button that hides the player panes so the log gets tall',
    },
    shrinkLog: {
        id: 'gui.koshienMockPanel.shrinkLog',
        defaultMessage: '🔳 Normal',
        description: 'Button that restores the normal panel layout',
    },
    statusPlaying: {
        id: 'gui.koshienMockPanel.statusPlaying',
        defaultMessage: 'playing',
        description: 'Player status: still playing',
    },
    statusCompleted: {
        id: 'gui.koshienMockPanel.statusCompleted',
        defaultMessage: 'GOAL!',
        description: 'Player status: reached the goal',
    },
    statusTimeup: {
        id: 'gui.koshienMockPanel.statusTimeup',
        defaultMessage: 'time up',
        description: 'Player status: ran out of turns',
    },
    greenFlag: {
        id: 'gui.koshienMockPanel.greenFlag',
        defaultMessage: 'Go (green flag)',
        description: 'Panel button that acts like the stage green flag',
    },
    stopAll: {
        id: 'gui.koshienMockPanel.stopAll',
        defaultMessage: 'Stop',
        description: 'Panel button that acts like the stage stop button',
    },
    tipCoordinate: {
        id: 'gui.koshienMockPanel.tipCoordinate',
        defaultMessage: 'Cell',
        description: 'Tooltip label for the hovered cell coordinate',
    },
    tipMap: {
        id: 'gui.koshienMockPanel.tipMap',
        defaultMessage: 'Map',
        description: 'Tooltip label for the map value of the hovered cell',
    },
    tipItem: {
        id: 'gui.koshienMockPanel.tipItem',
        defaultMessage: 'Item',
        description: 'Tooltip label for the item on the hovered cell',
    },
    tipNone: {
        id: 'gui.koshienMockPanel.tipNone',
        defaultMessage: 'none',
        description: 'Tooltip text when the hovered cell has no item',
    },
    tipRivalHere: {
        id: 'gui.koshienMockPanel.tipRivalHere',
        defaultMessage: 'Rival',
        description: 'Tooltip text when the rival stands on the hovered cell',
    },
    tipFiendHere: {
        id: 'gui.koshienMockPanel.tipFiendHere',
        defaultMessage: 'Fiend',
        description: 'Tooltip text when the fiend stands on the hovered cell',
    },
    terrainSpace: {
        id: 'gui.koshienMockPanel.terrainSpace',
        defaultMessage: 'space',
        description: 'Terrain name for map value 0',
    },
    terrainWall: {
        id: 'gui.koshienMockPanel.terrainWall',
        defaultMessage: 'wall',
        description: 'Terrain name for map value 1',
    },
    terrainStorehouse: {
        id: 'gui.koshienMockPanel.terrainStorehouse',
        defaultMessage: 'storehouse',
        description: 'Terrain name for map value 2',
    },
    terrainGoal: {
        id: 'gui.koshienMockPanel.terrainGoal',
        defaultMessage: 'goal',
        description: 'Terrain name for map value 3',
    },
    terrainWater: {
        id: 'gui.koshienMockPanel.terrainWater',
        defaultMessage: 'water',
        description: 'Terrain name for map value 4',
    },
    terrainBreakable: {
        id: 'gui.koshienMockPanel.terrainBreakable',
        defaultMessage: 'breakable wall',
        description: 'Terrain name for map value 5',
    },
    terrainUnknown: {
        id: 'gui.koshienMockPanel.terrainUnknown',
        defaultMessage: 'unexplored',
        description: 'Terrain name for map value -1',
    },
    itemTea: {
        id: 'gui.koshienMockPanel.itemTea',
        defaultMessage: 'tea',
        description: 'Item name for mark a',
    },
    itemSweets: {
        id: 'gui.koshienMockPanel.itemSweets',
        defaultMessage: 'sweets',
        description: 'Item name for mark b',
    },
    itemCoin: {
        id: 'gui.koshienMockPanel.itemCoin',
        defaultMessage: 'coin',
        description: 'Item name for mark c',
    },
    itemDolphin: {
        id: 'gui.koshienMockPanel.itemDolphin',
        defaultMessage: 'dolphin',
        description: 'Item name for mark d',
    },
    itemSword: {
        id: 'gui.koshienMockPanel.itemSword',
        defaultMessage: 'sword',
        description: 'Item name for mark e',
    },
    itemPoison: {
        id: 'gui.koshienMockPanel.itemPoison',
        defaultMessage: 'poison',
        description: 'Item name for mark A',
    },
    itemSnake: {
        id: 'gui.koshienMockPanel.itemSnake',
        defaultMessage: 'snake',
        description: 'Item name for mark B',
    },
    itemTrap: {
        id: 'gui.koshienMockPanel.itemTrap',
        defaultMessage: 'trap',
        description: 'Item name for mark C',
    },
    itemBomb: {
        id: 'gui.koshienMockPanel.itemBomb',
        defaultMessage: 'bomb',
        description: 'Item name for mark D',
    },
});

/**
 * Tooltip metadata: terrain names by map value and item name/points by mark.
 * (The points are the published game rules.)
 * @type {object}
 */
const TERRAIN_MESSAGES = {
    0: 'terrainSpace',
    1: 'terrainWall',
    2: 'terrainStorehouse',
    3: 'terrainGoal',
    4: 'terrainWater',
    5: 'terrainBreakable',
    '-1': 'terrainUnknown',
};
const ITEM_TIPS = {
    a: { message: 'itemTea', points: 10 },
    b: { message: 'itemSweets', points: 20 },
    c: { message: 'itemCoin', points: 30 },
    d: { message: 'itemDolphin', points: 40 },
    e: { message: 'itemSword', points: 60 },
    A: { message: 'itemPoison', points: -10 },
    B: { message: 'itemSnake', points: -20 },
    C: { message: 'itemTrap', points: -30 },
    D: { message: 'itemBomb', points: -40 },
};

/**
 * How long the pointer must rest on a cell before the tooltip shows, and how
 * long the tooltip lingers after the pointer moves on.
 * @type {number}
 */
const TIP_DELAY_MS = 300;

/**
 * Preload the sprites once per module (shared by every render).
 * @returns {object} - name -> HTMLImageElement (or null outside the browser).
 */
const loadSprites = () => {
    if (typeof Image === 'undefined') return {};
    const sources = Object.assign({}, ITEM_SPRITES, {
        player1: player1Sprite,
        player2: player2Sprite,
        enemyNormal,
        enemyAngry,
        enemyKill,
    });
    const sprites = {};
    for (const [name, src] of Object.entries(sources)) {
        const img = new Image();
        img.src = src;
        sprites[name] = img;
    }
    return sprites;
};
let spriteCache = null;

/**
 * Fill one board cell (terrain color + item sprite when present).
 * @param {CanvasRenderingContext2D} ctx - the 2d context.
 * @param {object} sprites - preloaded sprite images.
 * @param {number} x - the cell x.
 * @param {number} y - the cell y.
 * @param {(number|string)} cell - terrain code or item mark.
 */
const drawCell = (ctx, sprites, x, y, cell) => {
    const ch = String(cell);
    const isItem = !!ITEM_SPRITES[ch];
    ctx.fillStyle = isItem ? TERRAIN_COLORS[0] : TERRAIN_COLORS[ch] || TERRAIN_COLORS[0];
    ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
    if (isItem && sprites[ch] && sprites[ch].complete) {
        ctx.drawImage(sprites[ch], x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
    }
};

/**
 * Draw the fiend sprite for its state.
 * @param {CanvasRenderingContext2D} ctx - the 2d context.
 * @param {object} sprites - preloaded sprite images.
 * @param {object} fiend - {x, y, state} (skipped when slain).
 */
const drawFiend = (ctx, sprites, fiend) => {
    if (!fiend || fiend.state === 'done') return;
    const sprite =
        fiend.state === 'angry'
            ? sprites.enemyAngry
            : fiend.state === 'kill'
              ? sprites.enemyKill
              : sprites.enemyNormal;
    if (sprite && sprite.complete) {
        ctx.drawImage(sprite, fiend.x * TILE, fiend.y * TILE, TILE, TILE);
    }
};

/**
 * Draw the whole practice game onto the canvas.
 *
 * The 'all' view shows the true game state (with a light veil over the cells
 * the AI has not explored). The 'mine' view shows exactly what the user's AI
 * knows: each cell as of its last scan (a taken item stays visible until the
 * cell is scanned again), unexplored cells dark, and the rival only at the
 * position it was last seen.
 * @param {HTMLCanvasElement} canvas - the target canvas.
 * @param {object} snapshot - the mock state snapshot from the VM.
 * @param {object} sprites - preloaded sprite images.
 * @param {string} view - 'all' or 'mine'.
 */
const drawGame = (canvas, snapshot, sprites, view) => {
    const game = snapshot.game;
    if (!canvas || !game) return;
    const ctx = canvas.getContext && canvas.getContext('2d');
    if (!ctx) return; // e.g. jsdom in unit tests
    const rows = game.rows;
    const size = rows.length;
    const myMap = snapshot.myMap;
    const mine = view === 'mine';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Board cells.
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < rows[y].length; x++) {
            if (mine) {
                const known = Array.isArray(myMap) && myMap[y] ? myMap[y][x] : -1;
                if (known === -1) {
                    ctx.fillStyle = UNEXPLORED_COLOR;
                    ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
                } else {
                    drawCell(ctx, sprites, x, y, known);
                }
            } else {
                drawCell(ctx, sprites, x, y, rows[y][x]);
            }
        }
    }

    // Grid lines.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i++) {
        ctx.beginPath();
        ctx.moveTo(i * TILE + 0.5, 0);
        ctx.lineTo(i * TILE + 0.5, size * TILE);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * TILE + 0.5);
        ctx.lineTo(size * TILE, i * TILE + 0.5);
        ctx.stroke();
    }

    if (mine) {
        // Only what the AI knows: the goal (told on connect), the fiend and
        // the rival as of the last look-around, and the own pawn.
        const goal = game.goal;
        ctx.strokeStyle = TERRAIN_COLORS[3];
        ctx.lineWidth = 2;
        ctx.strokeRect(goal[0] * TILE + 1, goal[1] * TILE + 1, TILE - 2, TILE - 2);
        drawFiend(ctx, sprites, snapshot.myFiend);
        const me = game.pawns.find((pawn) => pawn.isUser);
        const rival = game.pawns.find((pawn) => !pawn.isUser);
        if (snapshot.myRival && rival) {
            const sprite = rival.side === 1 ? sprites.player1 : sprites.player2;
            if (sprite && sprite.complete) {
                ctx.globalAlpha = 0.8;
                ctx.drawImage(sprite, snapshot.myRival[0] * TILE, snapshot.myRival[1] * TILE - 2, TILE, TILE);
                ctx.globalAlpha = 1;
            }
        }
        if (me) {
            const sprite = me.side === 1 ? sprites.player1 : sprites.player2;
            if (sprite && sprite.complete) {
                ctx.drawImage(sprite, me.x * TILE, me.y * TILE - 2, TILE, TILE);
            }
        }
        return;
    }

    // Fiend (hidden once slain).
    drawFiend(ctx, sprites, game.fiend);

    // Pawns (both on one cell -> nudge apart; finished pawns fade).
    const together =
        game.pawns.length === 2 && game.pawns[0].x === game.pawns[1].x && game.pawns[0].y === game.pawns[1].y;
    game.pawns.forEach((pawn, i) => {
        const sprite = pawn.side === 1 ? sprites.player1 : sprites.player2;
        if (!sprite || !sprite.complete) return;
        const nudge = together ? (i === 0 ? -TILE / 4 : TILE / 4) : 0;
        ctx.globalAlpha = pawn.status === 'playing' ? 1 : 0.55;
        ctx.drawImage(sprite, pawn.x * TILE + nudge, pawn.y * TILE - 2, TILE, TILE);
        ctx.globalAlpha = 1;
    });

    // Veil the cells the user's AI has not explored yet.
    if (Array.isArray(myMap) && myMap.length === size) {
        ctx.fillStyle = 'rgba(20, 20, 30, 0.35)';
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < myMap[y].length; x++) {
                if (myMap[y][x] === -1) {
                    ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
                }
            }
        }
    }
};

/**
 * Movable/minimizable panel visualizing the Koshien practice game: the whole
 * board (with the AI's unexplored cells veiled), both players, the fiend,
 * remaining actions/items, and a journal of actions and rule errors. Sized to
 * stay fully visible on a 1380x600 viewport.
 * @param {object} props - component props.
 * @param {boolean} [props.inLesson] - a challenge is open (or opening): start under the lesson task bar.
 * @param {object} props.snapshot - the latest mock state snapshot (or null).
 * @param {Function} props.onClose - called when the close button is pressed.
 * @param {Function} props.onGreenFlag - green flag (start) button handler.
 * @param {Function} props.onStopAll - stop button handler.
 * @returns {JSX.Element} - the rendered panel.
 */
const KoshienMockPanel = ({ inLesson, snapshot, onClose, onGreenFlag, onStopAll }) => {
    const intl = useIntl();
    const [expanded, setExpanded] = useState(true);
    const [view, setView] = useState('all');
    const [logExpanded, setLogExpanded] = useState(false);
    const [tipCell, setTipCell] = useState(null);
    const canvasRef = useRef(null);
    const nodeRef = useRef(null);
    const journalRef = useRef(null);
    const hoverCellRef = useRef(null);
    const tipTimerRef = useRef(null);
    if (!spriteCache) spriteCache = loadSprites();

    const handleToggleExpanded = useCallback(() => setExpanded((value) => !value), []);
    const handleViewAll = useCallback(() => setView('all'), []);
    const handleViewMine = useCallback(() => setView('mine'), []);
    const handleToggleLogExpanded = useCallback(() => setLogExpanded((value) => !value), []);

    // Tooltip timing: it shows a beat after the pointer rests on a cell, and
    // when the pointer moves on it lingers for the same beat before it
    // switches to the new cell (or goes away).
    const scheduleTip = useCallback((next) => {
        clearTimeout(tipTimerRef.current);
        tipTimerRef.current = setTimeout(() => setTipCell(next), TIP_DELAY_MS);
    }, []);
    const handleBoardMouseMove = useCallback(
        (e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const x = Math.floor((e.clientX - rect.left) / TILE);
            const y = Math.floor((e.clientY - rect.top) / TILE);
            const prev = hoverCellRef.current;
            if (prev && prev.x === x && prev.y === y) return;
            hoverCellRef.current = { x, y };
            scheduleTip({ x, y });
        },
        [scheduleTip],
    );
    const handleBoardMouseLeave = useCallback(() => {
        hoverCellRef.current = null;
        scheduleTip(null);
    }, [scheduleTip]);
    useEffect(() => () => clearTimeout(tipTimerRef.current), []);

    const game = snapshot && snapshot.game;
    const boardSize = game ? game.rows.length * TILE : 17 * TILE;

    useEffect(() => {
        if (!expanded || !game) return;
        const canvas = canvasRef.current;
        drawGame(canvas, snapshot, spriteCache, view);
        // Redraw once more when sprites finish loading the first time.
        const pending = Object.values(spriteCache).filter((img) => img && !img.complete);
        pending.forEach((img) => {
            img.addEventListener('load', () => drawGame(canvas, snapshot, spriteCache, view), { once: true });
        });
        // inLesson is a dependency because it remounts the board (the Draggable's key).
    }, [snapshot, expanded, game, view, inLesson]);

    useEffect(() => {
        // Keep the newest journal entry in view while the game is running.
        // After game over, stop auto-scrolling so the user can scroll up and
        // read the full journal (it resumes when a new game sets over=false).
        if (game && game.over) return;
        const el = journalRef.current;
        if (el) el.scrollTop = el.scrollHeight;
        // inLesson remounts the journal too (the Draggable's key), so scroll it again.
    }, [snapshot, game, inLesson]);

    const me = game && game.pawns.find((pawn) => pawn.isUser);
    const rival = game && game.pawns.find((pawn) => !pawn.isUser);

    // Assemble the hovered-cell tooltip from whichever view is displayed.
    let tipInfo = null;
    if (
        tipCell &&
        game &&
        tipCell.y >= 0 &&
        tipCell.y < game.rows.length &&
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
            ? intl.formatMessage(messages.tipItem)
            : intl.formatMessage(messages[TERRAIN_MESSAGES[String(cell)]] || messages.terrainUnknown);
        const who = [];
        if (view === 'mine') {
            if (snapshot.myRival && snapshot.myRival[0] === x && snapshot.myRival[1] === y) {
                who.push(intl.formatMessage(messages.tipRivalHere));
            }
            const fiend = snapshot.myFiend;
            if (fiend && fiend.state !== 'done' && fiend.x === x && fiend.y === y) {
                who.push(intl.formatMessage(messages.tipFiendHere));
            }
        } else {
            if (rival && rival.x === x && rival.y === y) {
                who.push(intl.formatMessage(messages.tipRivalHere));
            }
            if (game.fiend && game.fiend.state !== 'done' && game.fiend.x === x && game.fiend.y === y) {
                who.push(intl.formatMessage(messages.tipFiendHere));
            }
        }
        // Keep the box near the cell but inside the board: flip to the left
        // half for cells on the right, clamp vertically.
        const style = {
            top: `${Math.max(2, Math.min(y * TILE - 8, boardSize - 92))}px`,
        };
        if (x < game.rows.length / 2) {
            style.left = `${(x + 1) * TILE + 6}px`;
        } else {
            style.right = `${boardSize - x * TILE + 6}px`;
        }
        tipInfo = {
            x,
            y,
            style,
            lines: [
                `${intl.formatMessage(messages.tipCoordinate)} ${x}:${y}`,
                `${intl.formatMessage(messages.tipMap)} ${cell} (${mapName})`,
                `${intl.formatMessage(messages.tipItem)} ${
                    item
                        ? `${cell} ${intl.formatMessage(messages[item.message])} ${
                              item.points > 0 ? `+${item.points}` : item.points
                          }`
                        : intl.formatMessage(messages.tipNone)
                }`,
                who.length > 0 ? who.join('・') : '-',
            ],
        };
    }
    const statusLabel = (status) => {
        if (status === 'completed') return intl.formatMessage(messages.statusCompleted);
        if (status === 'timeup') return intl.formatMessage(messages.statusTimeup);
        return intl.formatMessage(messages.statusPlaying);
    };

    const defaultPosition =
        typeof window === 'undefined'
            ? { x: 0, y: MENU_BAR_HEIGHT + PANEL_GAP }
            : koshienPanelDefaultPosition({
                  inLesson: Boolean(inLesson),
                  viewportWidth: window.innerWidth,
                  viewportHeight: window.innerHeight,
                  boardSize,
              });
    // The stage may be hidden behind the panel, so its green flag / stop pair
    // lives here too — including before the AI has connected.
    const runButtons = (
        <span className={styles.runButtons}>
            <button
                className={styles.runButton}
                data-testid="koshien-mock-panel-green-flag"
                title={intl.formatMessage(messages.greenFlag)}
                onClick={onGreenFlag}
            >
                <img alt={intl.formatMessage(messages.greenFlag)} draggable={false} src={greenFlagIcon} />
            </button>
            <button
                className={styles.runButton}
                data-testid="koshien-mock-panel-stop-all"
                title={intl.formatMessage(messages.stopAll)}
                onClick={onStopAll}
            >
                <img alt={intl.formatMessage(messages.stopAll)} draggable={false} src={stopAllIcon} />
            </button>
        </span>
    );

    return (
        <div className={styles.overlay}>
            {/* A new key when a lesson starts or ends moves the panel to that place's start position. */}
            <Draggable
                bounds="parent"
                defaultPosition={defaultPosition}
                handle={`.${styles.header}`}
                key={inLesson ? 'lesson' : 'free'}
                nodeRef={nodeRef}
            >
                <div
                    className={classNames(styles.panelContainer, { [styles.panelContainerInLesson]: inLesson })}
                    data-placement={inLesson ? 'lesson' : 'free'}
                    data-testid="koshien-mock-panel"
                    ref={nodeRef}
                >
                    <div className={styles.header}>
                        <div className={styles.headerTitle}>{intl.formatMessage(messages.title)}</div>
                        <div className={styles.headerButtons}>
                            <button
                                className={styles.headerButton}
                                data-testid="koshien-mock-panel-toggle"
                                title={intl.formatMessage(expanded ? messages.shrink : messages.expand)}
                                onClick={handleToggleExpanded}
                            >
                                <img
                                    alt={intl.formatMessage(expanded ? messages.shrink : messages.expand)}
                                    src={expanded ? shrinkIcon : expandIcon}
                                />
                            </button>
                            <button
                                className={styles.headerButton}
                                data-testid="koshien-mock-panel-close"
                                title={intl.formatMessage(messages.close)}
                                onClick={onClose}
                            >
                                <img alt={intl.formatMessage(messages.close)} src={closeIcon} />
                            </button>
                        </div>
                    </div>
                    {expanded ? (
                        <div className={styles.body}>
                            {game ? (
                                <React.Fragment>
                                    {/* The CSS size is pinned to the bitmap size so
                                    flex stretching can never distort the 1:1 tiles. */}
                                    <div
                                        className={styles.boardWrap}
                                        style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
                                    >
                                        <canvas
                                            className={styles.board}
                                            data-testid="koshien-mock-panel-canvas"
                                            height={boardSize}
                                            ref={canvasRef}
                                            style={{ width: `${boardSize}px`, height: `${boardSize}px` }}
                                            width={boardSize}
                                            onMouseLeave={handleBoardMouseLeave}
                                            onMouseMove={handleBoardMouseMove}
                                        />
                                        {tipInfo ? (
                                            <div
                                                className={styles.cellTip}
                                                data-testid="koshien-mock-panel-tip"
                                                style={tipInfo.style}
                                            >
                                                {tipInfo.lines.map((line, i) => (
                                                    <div key={i}>{line}</div>
                                                ))}
                                            </div>
                                        ) : null}
                                    </div>
                                    {/* Matches the board height so the journal scrolls
                                    instead of growing the panel. */}
                                    <div className={styles.side} style={{ height: `${boardSize}px` }}>
                                        <div className={styles.viewRow}>
                                            <button
                                                aria-pressed={view === 'all'}
                                                className={
                                                    view === 'all' ? styles.viewButtonActive : styles.viewButton
                                                }
                                                data-testid="koshien-mock-panel-view-all"
                                                onClick={handleViewAll}
                                            >
                                                {intl.formatMessage(messages.viewAll)}
                                            </button>
                                            <button
                                                aria-pressed={view === 'mine'}
                                                className={
                                                    view === 'mine' ? styles.viewButtonActive : styles.viewButton
                                                }
                                                data-testid="koshien-mock-panel-view-mine"
                                                onClick={handleViewMine}
                                            >
                                                {intl.formatMessage(messages.viewMine)}
                                            </button>
                                        </div>
                                        <div className={styles.turnRow}>
                                            <span data-testid="koshien-mock-panel-turn">
                                                {`${intl.formatMessage(messages.turn)} ${game.turn} / 50`}
                                                {game.over ? (
                                                    <span className={styles.gameOver}>
                                                        {` ${intl.formatMessage(messages.gameOver)}`}
                                                    </span>
                                                ) : null}
                                            </span>
                                            {runButtons}
                                        </div>
                                        {me && !logExpanded ? (
                                            <div className={styles.pawnCard} data-testid="koshien-mock-panel-me">
                                                <div className={styles.pawnName}>
                                                    {`${intl.formatMessage(messages.you)}: ${me.name} (player${me.side})`}
                                                    <span className={styles.pawnStatus}>
                                                        {` ${statusLabel(me.status)}`}
                                                    </span>
                                                </div>
                                                <div className={styles.pawnStats}>
                                                    {`${intl.formatMessage(messages.score)} ${me.score} / (${me.x}:${me.y})`}
                                                </div>
                                                <div className={styles.pawnStats}>
                                                    {`${intl.formatMessage(messages.actionsLeft)} ${Math.max(
                                                        0,
                                                        me.actionsLimit - me.actionsUsed,
                                                    )} ・ ${intl.formatMessage(messages.canMove)} ${me.canMove ? '○' : '×'}`}
                                                </div>
                                                <div className={styles.pawnStats}>
                                                    {`${intl.formatMessage(messages.dynamite)} ${me.dynamiteLeft} ・ ${intl.formatMessage(
                                                        messages.bomb,
                                                    )} ${me.bombLeft}`}
                                                    {me.inWater ? (
                                                        <span className={styles.inWater}>
                                                            {` ${intl.formatMessage(messages.inWater)}`}
                                                        </span>
                                                    ) : null}
                                                </div>
                                            </div>
                                        ) : null}
                                        {rival && !logExpanded ? (
                                            <div className={styles.pawnCard} data-testid="koshien-mock-panel-rival">
                                                <div className={styles.pawnName}>
                                                    {`${intl.formatMessage(messages.rival)}: player${rival.side} (${snapshot.strategy})`}
                                                    <span className={styles.pawnStatus}>
                                                        {` ${statusLabel(rival.status)}`}
                                                    </span>
                                                </div>
                                                <div className={styles.pawnStats}>
                                                    {`${intl.formatMessage(messages.score)} ${rival.score} / (${rival.x}:${rival.y})`}
                                                </div>
                                            </div>
                                        ) : null}
                                        <div className={styles.journalTitleRow}>
                                            <span className={styles.journalTitle}>
                                                {intl.formatMessage(messages.journal)}
                                            </span>
                                            <button
                                                className={styles.logToggleButton}
                                                data-testid="koshien-mock-panel-log-toggle"
                                                onClick={handleToggleLogExpanded}
                                            >
                                                {intl.formatMessage(
                                                    logExpanded ? messages.shrinkLog : messages.expandLog,
                                                )}
                                            </button>
                                        </div>
                                        <div
                                            className={styles.journal}
                                            data-testid="koshien-mock-panel-journal"
                                            ref={journalRef}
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
                                    </div>
                                </React.Fragment>
                            ) : (
                                <div className={styles.notConnected} data-testid="koshien-mock-panel-not-connected">
                                    <div className={styles.notConnectedButtons}>{runButtons}</div>
                                    {intl.formatMessage(messages.notConnected)}
                                </div>
                            )}
                        </div>
                    ) : null}
                </div>
            </Draggable>
        </div>
    );
};

KoshienMockPanel.propTypes = {
    inLesson: PropTypes.bool,
    onClose: PropTypes.func.isRequired,
    onGreenFlag: PropTypes.func.isRequired,
    onStopAll: PropTypes.func.isRequired,
    snapshot: PropTypes.shape({
        connected: PropTypes.bool,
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

export { koshienPanelDefaultPosition };

export default KoshienMockPanel;
