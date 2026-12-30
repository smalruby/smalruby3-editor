// === Smalruby: This file is Smalruby-specific (Koshien practice game board) ===
// The board, the sprites and the words of the practice game of the Smalruby Koshien. The game itself is
// drawn in the right column (components/koshien-practice-game/, docs/design-system/code-tab.md
// 「甲子園の練習ゲームの右の列」); the floating panel that was here is gone (#3641).
import { defineMessages } from 'react-intl';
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
import player1Sprite from './player1.png';
import player2Sprite from './player2.png';

// the size of a cell when the caller passes none (the right column passes the size that fits it)
const TILE = 22;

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
    pawnLeft: {
        id: 'gui.koshienMockPanel.pawnLeft',
        defaultMessage: '{actions} · {dynamite} · {bombs}',
        description: 'What the player has left, on one line (each part is a label and a number)',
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
    statusHalted: {
        id: 'gui.koshienMockPanel.statusHalted',
        defaultMessage: 'stopped by an error',
        description: 'Player status: the AI program was stopped by an error',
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
 * The sprites, loaded once and shared by every board of the practice game in the right column.
 * @returns {object} - name -> HTMLImageElement.
 */
const getSprites = () => {
    if (!spriteCache) spriteCache = loadSprites();
    return spriteCache;
};

/**
 * Fill one board cell (terrain color + item sprite when present).
 * @param {CanvasRenderingContext2D} ctx - the 2d context.
 * @param {object} sprites - preloaded sprite images.
 * @param {number} x - the cell x.
 * @param {number} y - the cell y.
 * @param {(number|string)} cell - terrain code or item mark.
 * @param {number} tile - the size of a cell in pixels.
 */
const drawCell = (ctx, sprites, x, y, cell, tile = TILE) => {
    const ch = String(cell);
    const isItem = !!ITEM_SPRITES[ch];
    ctx.fillStyle = isItem ? TERRAIN_COLORS[0] : TERRAIN_COLORS[ch] || TERRAIN_COLORS[0];
    ctx.fillRect(x * tile, y * tile, tile, tile);
    if (isItem && sprites[ch] && sprites[ch].complete) {
        ctx.drawImage(sprites[ch], x * tile + 2, y * tile + 2, tile - 4, tile - 4);
    }
};

/**
 * Draw the fiend sprite for its state.
 * @param {CanvasRenderingContext2D} ctx - the 2d context.
 * @param {object} sprites - preloaded sprite images.
 * @param {object} fiend - {x, y, state} (skipped when slain).
 * @param {number} tile - the size of a cell in pixels.
 */
const drawFiend = (ctx, sprites, fiend, tile = TILE) => {
    if (!fiend || fiend.state === 'done') return;
    const sprite =
        fiend.state === 'angry'
            ? sprites.enemyAngry
            : fiend.state === 'kill'
              ? sprites.enemyKill
              : sprites.enemyNormal;
    if (sprite && sprite.complete) {
        ctx.drawImage(sprite, fiend.x * tile, fiend.y * tile, tile, tile);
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
 * @param {number} tile - the size of a cell in pixels.
 */
const drawGame = (canvas, snapshot, sprites, view, tile = TILE) => {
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
                    ctx.fillRect(x * tile, y * tile, tile, tile);
                } else {
                    drawCell(ctx, sprites, x, y, known, tile);
                }
            } else {
                drawCell(ctx, sprites, x, y, rows[y][x], tile);
            }
        }
    }

    // Grid lines.
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= size; i++) {
        ctx.beginPath();
        ctx.moveTo(i * tile + 0.5, 0);
        ctx.lineTo(i * tile + 0.5, size * tile);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i * tile + 0.5);
        ctx.lineTo(size * tile, i * tile + 0.5);
        ctx.stroke();
    }

    if (mine) {
        // Only what the AI knows: the goal (told on connect), the fiend and
        // the rival as of the last look-around, and the own pawn.
        const goal = game.goal;
        ctx.strokeStyle = TERRAIN_COLORS[3];
        ctx.lineWidth = 2;
        ctx.strokeRect(goal[0] * tile + 1, goal[1] * tile + 1, tile - 2, tile - 2);
        drawFiend(ctx, sprites, snapshot.myFiend, tile);
        const me = game.pawns.find((pawn) => pawn.isUser);
        const rival = game.pawns.find((pawn) => !pawn.isUser);
        if (snapshot.myRival && rival) {
            const sprite = rival.side === 1 ? sprites.player1 : sprites.player2;
            if (sprite && sprite.complete) {
                ctx.globalAlpha = 0.8;
                ctx.drawImage(sprite, snapshot.myRival[0] * tile, snapshot.myRival[1] * tile - 2, tile, tile);
                ctx.globalAlpha = 1;
            }
        }
        if (me) {
            const sprite = me.side === 1 ? sprites.player1 : sprites.player2;
            if (sprite && sprite.complete) {
                ctx.drawImage(sprite, me.x * tile, me.y * tile - 2, tile, tile);
            }
        }
        return;
    }

    // Fiend (hidden once slain).
    drawFiend(ctx, sprites, game.fiend, tile);

    // Pawns (both on one cell -> nudge apart; finished pawns fade).
    const together =
        game.pawns.length === 2 && game.pawns[0].x === game.pawns[1].x && game.pawns[0].y === game.pawns[1].y;
    game.pawns.forEach((pawn, i) => {
        const sprite = pawn.side === 1 ? sprites.player1 : sprites.player2;
        if (!sprite || !sprite.complete) return;
        const nudge = together ? (i === 0 ? -tile / 4 : tile / 4) : 0;
        ctx.globalAlpha = pawn.status === 'playing' ? 1 : 0.55;
        ctx.drawImage(sprite, pawn.x * tile + nudge, pawn.y * tile - 2, tile, tile);
        ctx.globalAlpha = 1;
    });

    // Veil the cells the user's AI has not explored yet.
    if (Array.isArray(myMap) && myMap.length === size) {
        ctx.fillStyle = 'rgba(20, 20, 30, 0.35)';
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < myMap[y].length; x++) {
                if (myMap[y][x] === -1) {
                    ctx.fillRect(x * tile, y * tile, tile, tile);
                }
            }
        }
    }
};

export { drawGame, getSprites, ITEM_TIPS, messages, TERRAIN_MESSAGES };
