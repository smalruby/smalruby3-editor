/** 矢印のボタンの並び（出す順）。 */
const ARROWS = ['up arrow', 'left arrow', 'right arrow', 'down arrow'];
const NAMED_KEYS = [...ARROWS, 'space', 'enter'];

/** 画面の文字盤の並び。最後の行には、スペース・Enter と［とじる］も置く（key-pad.jsx）。 */
const KEYBOARD_ROWS = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map((row) => [...row]);

/** 1 列に置ける行の数（最低の画面 667 x 320 で、44px のボタンが［最初から］の下に収まる数）。 */
const COLUMN_ROWS = 5;

/** makey makey のブロックの中の、キーの名前。 */
const MAKEY_KEYS = { SPACE: 'space', LEFT: 'left arrow', UP: 'up arrow', RIGHT: 'right arrow', DOWN: 'down arrow' };

/**
 * ブロックに入ったキーを、VM のキーの名前にする（scratch-vm の io/keyboard.js の `_keyArgToScratchKey` と同じ読み方）。
 * @param {*} value - ブロックの値。
 * @returns {string} キーの名前。無ければ空の文字。
 */
const keyName = (value) => {
    const key = String(value ?? '');
    if (NAMED_KEYS.includes(key)) return key;
    return key.startsWith(' ') ? 'space' : key.slice(0, 1).toUpperCase();
};

const CORE_BLOCK = /^(motion|looks|sound|event|control|sensing|operator|data|argument)_/;
const CORE_HAT = /^(event_when|control_start_as_clone$)/;

/**
 * 「〜とき」につながっていて、動くことがあるブロックか。拡張機能と「定義」の下は、動くとみなす。
 * @param {object} blocks - そのスプライトのブロック。
 * @param {object} block - ブロック。
 * @returns {boolean} 置いてあるだけのブロックなら false。
 */
const canRun = (blocks, block) => {
    let top = block;
    while (blocks[top.parent]) top = blocks[top.parent];
    return CORE_HAT.test(top.opcode) || !CORE_BLOCK.test(top.opcode);
};

/**
 * 作品の project.json から、使うキーを洗い出す（全部のスプライトとステージ）。
 * @param {object} project - `project.json` の中身。
 * @returns {{keys: string[], unknown: boolean}} 使うキー。変数などで決まるキーがあれば `unknown`。
 */
const usedKeysOf = (project) => {
    const keys = new Set();
    let any = false;
    let unknown = false;
    const add = (value) => {
        if (value === 'any') any = true;
        else if (keyName(value)) keys.add(keyName(value));
    };
    // ブロックの差しこみ口の値を読む。メニューか、じかに書いた値でなければ、分からない
    const readInput = (blocks, block, input, addValue) => {
        const value = block.inputs?.[input]?.[1];
        if (value === null || typeof value === 'undefined') return;
        const menu = blocks[value];
        if (Array.isArray(value) && value[0] < 12) addValue(value[1]);
        else if (menu?.fields?.[input]) addValue(menu.fields[input][0]);
        else unknown = true;
    };
    const readers = {
        event_whenkeypressed: (blocks, block) => add(block.fields?.KEY_OPTION?.[0]),
        sensing_keypressed: (blocks, block) => readInput(blocks, block, 'KEY_OPTION', add),
        makeymakey_whenMakeyKeyPressed: (blocks, block) =>
            readInput(blocks, block, 'KEY', (key) => add(MAKEY_KEYS[key] || key)),
        makeymakey_whenCodePressed: (blocks, block) =>
            readInput(blocks, block, 'SEQUENCE', (sequence) =>
                String(sequence)
                    .toUpperCase()
                    .split(' ')
                    .forEach((key) => add(MAKEY_KEYS[key] || key)),
            ),
    };
    for (const { blocks = {} } of project.targets || []) {
        for (const block of Object.values(blocks)) {
            const read = readers[block?.opcode];
            if (read && canRun(blocks, block)) read(blocks, block);
        }
    }
    if (any && keys.size === 0) keys.add('space');
    return { keys: [...keys], unknown };
};

/**
 * 使うキーを、画面の左右のどこに出すかを決める。
 * @param {{keys: string[], unknown: boolean}} usedKeys - `usedKeysOf` の結果。
 * @param {object} [options] - 設定。
 * @param {boolean} [options.keepsLeft] - 左に文字のキーを置かないか（メッシュの表示を置く。mesh-status.jsx）。
 * @returns {{arrows: string[], left: string[], right: string[], keyboard: boolean}} 左の矢印・左の文字・右のキー・
 *     文字盤のボタンを出すか。
 */
const keyPadOf = ({ keys, unknown }, { keepsLeft = false } = {}) => {
    const arrows = ARROWS.filter((key) => unknown || keys.includes(key));
    const wide = ['space', 'enter'].filter((key) => keys.includes(key));
    const letters = keys.filter((key) => !NAMED_KEYS.includes(key));
    const rightRoom = (COLUMN_ROWS - wide.length) * 2;
    const leftRoom = arrows.length > 0 || keepsLeft ? 0 : COLUMN_ROWS * 2;
    if (unknown || letters.length > rightRoom + leftRoom) {
        const onKeyboard = KEYBOARD_ROWS.flat();
        const others = letters.filter((key) => !onKeyboard.includes(key));
        const space = unknown || keys.includes('space') ? ['space'] : [];
        return { arrows, left: [], right: [...space, ...others], keyboard: true };
    }
    return {
        arrows,
        left: letters.slice(rightRoom),
        right: [...wide, ...letters.slice(0, rightRoom)],
        keyboard: false,
    };
};

export { KEYBOARD_ROWS, keyPadOf, usedKeysOf };
