const test = require('tap').test;
const BlockType = require('../../src/extension-support/block-type');
const KoshienBlocks = require('../../src/extensions/koshien/index.js');
const translations = require('../../src/extensions/koshien/translations.json');

const createMockRuntime = (mockConfig) => {
    const runtime = {
        on: () => {},
        emit: (event, data) => {
            runtime.lastEmittedEvent = event;
            runtime.lastEmittedData = data;
        },
        getEditingTarget: () => ({
            getAllVariableNamesInScopeByType: () => [],
        }),
        formatMessage: (messageData, values) =>
            (messageData.default || messageData.defaultMessage).replace(/\{(\w+)\}/g, (all, key) =>
                values && key in values ? String(values[key]) : all,
            ),
        setup: () => ({
            locale: 'en',
            translations: {
                en: {},
            },
        }),
    };
    if (mockConfig) {
        runtime.getKoshienMockConfig = () => mockConfig;
    }
    runtime.formatMessage.setup = runtime.setup;
    return runtime;
};

// Build a fake target + util exposing lookupVariableByNameAndType, mirroring the VM.
// vars: { name: { type: '' | 'list', value } }
const createUtilWithVars = (vars) => {
    const variables = {};
    Object.keys(vars).forEach((name, i) => {
        variables[`id${i}`] = {
            name,
            type: vars[name].type,
            value: vars[name].value,
            _monitorUpToDate: true,
        };
    });
    const target = {
        variables,
        isStage: false,
        lookupVariableByNameAndType(name, type) {
            for (const id of Object.keys(this.variables)) {
                const v = this.variables[id];
                if (v.name === name && v.type === type) return v;
            }
            return null;
        },
    };
    return { util: { target }, target };
};

// Default map ("meadow"): player1 starts at (3,2), player2 at (13,2),
// the goal is at (8,9).
const connectDefault = (blocks) => blocks.connectGame({ NAME: 'p1' });

// Reveal the whole 17x17 my-map: getMapArea is limited to 2 actions per
// turn, so scans are interleaved with turn overs.
const revealAll = (blocks) => {
    const centers = [];
    for (const cy of [2, 7, 12, 14]) {
        for (const cx of [2, 7, 12, 14]) {
            centers.push(`${cx}:${cy}`);
        }
    }
    while (centers.length > 0) {
        blocks.getMapArea({ POSITION: centers.shift() });
        if (centers.length > 0) blocks.getMapArea({ POSITION: centers.shift() });
        blocks.turnOver({});
    }
};

const journalOf = (blocks) => blocks.runtime.koshienMockState.journal;
const lastJournal = (blocks) => journalOf(blocks)[journalOf(blocks).length - 1];

test('Koshien Blocks', (t) => {
    t.test('constructor', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.type(blocks, KoshienBlocks);
        st.ok(blocks._client);
        st.end();
    });

    t.test('getInfo', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        const info = blocks.getInfo();
        st.equal(info.id, 'koshien');
        st.ok(info.blocks.length > 0);

        // Verify setMessage block exists
        const setMessageBlock = info.blocks.find((b) => b.opcode === 'setMessage');
        st.ok(setMessageBlock);
        st.equal(setMessageBlock.text, 'message [MESSAGE]');
        st.end();
    });

    t.test('connectGame', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);

        st.equal(blocks.connectGame({ NAME: 'player1' }), true);
        st.ok(blocks._client.isConnected());
        st.equal(blocks._client._playerName, 'player1');

        // Second call should return false if already connected
        st.equal(blocks.connectGame({ NAME: 'player2' }), false);
        st.end();
    });

    t.test('position', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.equal(blocks.position({ X: 1, Y: 2 }), '1:2');
        st.end();
    });

    t.test('positionOf', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.equal(blocks.positionOf({ POSITION: '3:4', COORDINATE: 'x' }), 3);
        st.equal(blocks.positionOf({ POSITION: '3:4', COORDINATE: 'y' }), 4);
        st.end();
    });

    t.test('positionOf: a position not seen yet (null) is nil, as in Ruby (#3653)', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.equal(blocks.positionOf({ POSITION: null, COORDINATE: 'x' }), null);
        st.equal(blocks.positionOf({ POSITION: null, COORDINATE: 'y' }), null);
        st.end();
    });

    t.test('positionOf: a value that is not text does not throw (#3653)', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.doesNotThrow(() => blocks.positionOf({ POSITION: undefined, COORDINATE: 'x' }));
        st.equal(blocks.positionOf({ POSITION: 34, COORDINATE: 'x' }), 34);
        st.equal(blocks.positionOf({ POSITION: '', COORDINATE: 'x' }), 0);
        st.end();
    });

    t.test('object', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new KoshienBlocks(mockRuntime);
        st.equal(blocks.object({ OBJECT: 'wall' }), 1);
        st.equal(blocks.object({ OBJECT: 'goal' }), 3);
        st.equal(blocks.object({ OBJECT: 'unknown' }), -1);
        st.end();
    });

    t.test('always uses the built-in mock game (no remote backend)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime());
        st.equal(blocks._client, blocks._mockClient, 'the mock client is the only backend');
        st.equal(blocks.map({ POSITION: '0:0' }), -1, 'mock value (unexplored) works');
        st.end();
    });

    // --- Before connecting: reads answer "unknown", commands are journaled ---

    t.test('before connecting, readers return unknown values', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime());
        st.equal(blocks.map({ POSITION: '3:2' }), -1);
        st.equal(blocks.mapAll({}), '');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), null);
        st.equal(blocks.targetCoordinate({ TARGET: 'goal', COORDINATE: 'position' }), null);
        st.end();
    });

    t.test('commands before connecting do not throw and are reported', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime());
        st.doesNotThrow(() => blocks.getMapArea({ POSITION: '1:1' }));
        st.doesNotThrow(() => blocks.turnOver({}));
        st.doesNotThrow(() => blocks.setItem({ ITEM: 'dynamite', POSITION: '1:1' }));
        st.doesNotThrow(() => blocks.moveTo({ POSITION: '1:1' }));
        st.ok(
            journalOf(blocks).every((e) => e.kind === 'error'),
            'each was journaled as an error',
        );
        st.end();
    });

    // --- Connecting starts a session on the configured map/side ---

    t.test('connecting reports the start position and goal of the default map', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime());
        connectDefault(blocks);
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '3:2');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'x' }), 3);
        st.equal(blocks.targetCoordinate({ TARGET: 'goal', COORDINATE: 'position' }), '8:9');
        // Not seen yet: rival and fiend positions come from getMapArea.
        st.equal(blocks.targetCoordinate({ TARGET: 'other_player', COORDINATE: 'position' }), null);
        st.equal(blocks.targetCoordinate({ TARGET: 'enemy', COORDINATE: 'position' }), null);
        st.end();
    });

    t.test('the GUI config selects the map, side and rival strategy', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ mapId: 'canal', side: 2, rival: 'stop' }));
        connectDefault(blocks);
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '15:15');
        st.equal(blocks.runtime.koshienMockState.game.mapId, 'canal');
        st.equal(blocks.runtime.koshienMockState.strategy, 'stop');
        st.end();
    });

    t.test('the first log line names the rival AI as the practice settings show it (#4279)', (st) => {
        const labels = { goal: 'ゴール優先', item: 'アイテム優先', stop: '停止', random: 'ランダム' };
        Object.keys(labels).forEach((rival) => {
            const runtime = createMockRuntime({ mapId: 'meadow', rival });
            const english = runtime.formatMessage;
            // The log follows the language setting, so read the Japanese texts as the editor does.
            runtime.formatMessage = (message, values) =>
                english({ ...message, default: translations.ja[message.id] || message.default }, values);
            runtime.formatMessage.setup = english.setup;
            const blocks = new KoshienBlocks(runtime);
            connectDefault(blocks);
            const first = journalOf(blocks)[0];
            st.equal(
                first.text,
                `ゲーム開始: マップ「そうげん (meadow)」 / プレイヤー1 / 相手のAI: ${labels[rival]}`,
                `rival ${rival}`,
            );
        });
        st.end();
    });

    t.test('connecting broadcasts the mock state for the GUI panel', (st) => {
        const rt = createMockRuntime();
        const blocks = new KoshienBlocks(rt);
        connectDefault(blocks);
        st.equal(rt.lastEmittedEvent, KoshienBlocks.MOCK_STATE_EVENT);
        st.ok(rt.koshienMockState.connected);
        st.equal(rt.koshienMockState.game.turn, 1);
        st.end();
    });

    // --- Fog of war ---

    t.test('map is unexplored (-1) until getMapArea reveals it', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        st.equal(blocks.map({ POSITION: '3:2' }), -1, 'own cell not revealed yet');
        blocks.getMapArea({ POSITION: '3:2' });
        st.equal(blocks.map({ POSITION: '3:2' }), 0, 'own cell revealed');
        st.equal(blocks.map({ POSITION: '8:9' }), -1, 'far away, still unexplored');
        st.end();
    });

    t.test('mapAll starts fully unexplored and fills in as areas are revealed', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const before = blocks.mapAll({}).split(',');
        st.equal(before.length, 17);
        before.forEach((row) => st.equal(row, '-----------------'));
        blocks.getMapArea({ POSITION: '8:9' });
        const after = blocks.mapAll({});
        st.ok(after.includes('3'), 'the goal is now revealed');
        st.ok(after.includes('-'), 'the rest is still unexplored');
        st.end();
    });

    t.test('once fully revealed, the field is bordered by unbreakable walls (1/2)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        revealAll(blocks);
        const rows = blocks.mapAll({}).split(',');
        const n = rows.length;
        st.equal(n, 17);
        const unbreakable = (ch) => ch === '1' || ch === '2';
        for (let i = 0; i < n; i++) {
            st.ok(unbreakable(rows[0][i]), `top ${i}`);
            st.ok(unbreakable(rows[n - 1][i]), `bottom ${i}`);
            st.ok(unbreakable(rows[i][0]), `left ${i}`);
            st.ok(unbreakable(rows[i][n - 1]), `right ${i}`);
        }
        st.end();
    });

    t.test('getMapArea reports the fiend always, the rival only nearby', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.getMapArea({ POSITION: '3:2' });
        st.equal(
            blocks.targetCoordinate({ TARGET: 'enemy', COORDINATE: 'position' }),
            '8:9',
            'fiend visible from anywhere',
        );
        st.equal(
            blocks.targetCoordinate({ TARGET: 'other_player', COORDINATE: 'position' }),
            null,
            'rival (13:2) outside the scanned window',
        );
        blocks.turnOver({});
        blocks.getMapArea({ POSITION: '13:2' });
        st.equal(
            blocks.targetCoordinate({ TARGET: 'other_player', COORDINATE: 'position' }),
            '13:2',
            'rival visible when scanned nearby',
        );
        st.end();
    });

    t.test('mapFrom parses a map string variable, else returns -1', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        revealAll(blocks);
        const mapString = blocks.mapAll({});
        const { util } = createUtilWithVars({
            $all: { type: '', value: mapString },
        });
        st.equal(blocks.mapFrom({ POSITION: '8:9', MAP: '$all' }, util), 3); // goal
        st.equal(blocks.mapFrom({ POSITION: '13:4', MAP: '$all' }, util), 'c'); // item
        // unknown variable -> -1 (unexplored)
        st.equal(blocks.mapFrom({ POSITION: '3:4', MAP: '$missing' }, util), -1);
        st.end();
    });

    // --- Action limits (the heart of step-by-step debugging) ---

    t.test('a third action in one turn is suppressed and journaled', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.getMapArea({ POSITION: '3:2' });
        blocks.getMapArea({ POSITION: '8:9' });
        const before = journalOf(blocks).filter((e) => e.kind === 'error').length;
        blocks.getMapArea({ POSITION: '13:2' });
        const errors = journalOf(blocks).filter((e) => e.kind === 'error');
        st.equal(errors.length, before + 1, 'the over-limit call was journaled');
        st.match(errors[errors.length - 1].text, /no more actions/);
        blocks.turnOver({});
        blocks.getMapArea({ POSITION: '3:2' });
        st.equal(lastJournal(blocks).kind, 'action', 'the limit resets on turn over');
        st.end();
    });

    t.test('a second move in one turn is suppressed and journaled', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.moveTo({ POSITION: '5:2' });
        st.equal(lastJournal(blocks).kind, 'error');
        st.match(lastJournal(blocks).text, /only one move per turn/);
        st.end();
    });

    // --- Moves are reservations ---

    t.test('moveTo does not change the position until the turn is over', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        st.equal(
            blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }),
            '3:2',
            'still on the start cell',
        );
        blocks.turnOver({});
        st.equal(
            blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }),
            '4:2',
            'moved after the turn resolved',
        );
        st.end();
    });

    t.test('an invalid move is journaled as a rule error', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '3:3' }); // (3,3) is a storehouse wall (2)
        st.equal(lastJournal(blocks).kind, 'error');
        st.match(lastJournal(blocks).text, /移動できない座標/);
        st.end();
    });

    t.test('a refusal for a position not seen yet (null) names it, not "(null)" (#4036)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const notSeen = 'a position not seen yet (nil)';
        blocks.moveTo({ POSITION: null });
        st.equal(lastJournal(blocks).kind, 'error');
        st.equal(lastJournal(blocks).text, `move (${notSeen}): 移動できない座標です`);
        blocks.moveTo({ POSITION: null });
        st.match(lastJournal(blocks).text, `move (${notSeen}): only one move per turn`);
        blocks.getMapArea({ POSITION: null });
        st.equal(lastJournal(blocks).text, `get map (${notSeen}): 指定された座標はマップ上に存在しません`);
        blocks.turnOver({});
        blocks.setItem({ ITEM: 'dynamite', POSITION: null });
        st.equal(lastJournal(blocks).text, `place dynamite (${notSeen}): ダイナマイトを設置できない座標です`);
        blocks.setItem({ ITEM: 'bomb', POSITION: null });
        st.equal(lastJournal(blocks).text, `place bomb (${notSeen}): 爆弾を設置できない座標です`);
        const state = blocks.runtime.koshienMockState;
        st.notOk(state.halted, 'the AI is not stopped');
        st.notOk(state.finished, 'the game goes on');
        st.end();
    });

    t.test('a refusal for an empty position says it is empty, not "()" (#4069)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '' });
        st.equal(lastJournal(blocks).text, 'move (an empty position): 移動できない座標です');
        blocks.getMapArea({ POSITION: '' });
        st.equal(lastJournal(blocks).text, 'get map (an empty position): 指定された座標はマップ上に存在しません');
        blocks.turnOver({});
        blocks.setItem({ ITEM: 'bomb', POSITION: '' });
        st.equal(lastJournal(blocks).text, 'place bomb (an empty position): 爆弾を設置できない座標です');
        st.notOk(blocks.runtime.koshienMockState.halted, 'the AI is not stopped');
        st.end();
    });

    t.test('a refusal for an ordinary out-of-range position still shows it as is (#4036)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.getMapArea({ POSITION: '20:20' });
        st.equal(lastJournal(blocks).text, 'get map (20:20): 指定された座標はマップ上に存在しません');
        blocks.moveTo({ POSITION: 'a:b' });
        st.equal(lastJournal(blocks).text, 'move (a:b): 移動できない座標です');
        blocks.turnOver({});
        blocks.setItem({ ITEM: 'dynamite', POSITION: '-1:0' });
        st.equal(lastJournal(blocks).text, 'place dynamite (-1:0): ダイナマイトを設置できない座標です');
        st.end();
    });

    t.test('setItem places dynamite next to the player', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.setItem({ ITEM: 'dynamite', POSITION: '2:2' });
        st.equal(lastJournal(blocks).kind, 'action');
        st.end();
    });

    // --- Route / object helpers work off the my map ---

    t.test('calcGoalRoute writes a route from player to goal', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const { util, target } = createUtilWithVars({
            route: { type: 'list', value: [] },
        });
        blocks.calcGoalRoute({ RESULT: 'route' }, util);
        const list = target.lookupVariableByNameAndType('route', 'list');
        st.ok(list.value.length > 2); // a multi-step path, not just [src, dst]
        st.equal(list.value[0], '3:2');
        st.equal(list.value[list.value.length - 1], '8:9');
        st.equal(list._monitorUpToDate, false);
        st.end();
    });

    t.test('calcRoute writes a path between two points', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const { util, target } = createUtilWithVars({
            route: { type: 'list', value: [] },
        });
        blocks.calcRoute({ SRC: '1:4', DST: '14:4', EXCEPT_CELLS: ' ', RESULT: 'route' }, util);
        const list = target.lookupVariableByNameAndType('route', 'list');
        st.ok(list.value.length > 2);
        st.equal(list.value[0], '1:4');
        st.equal(list.value[list.value.length - 1], '14:4');
        st.end();
    });

    t.test('locateObjects finds harmful items only after they are revealed', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const { util, target } = createUtilWithVars({
            objs: { type: 'list', value: [] },
        });
        // before exploring, nothing on the my-map is known
        blocks.locateObjects({ POSITION: '8:8', SQ_SIZE: 17, OBJECTS: 'ABCD', RESULT: 'objs' }, util);
        st.same(target.lookupVariableByNameAndType('objs', 'list').value, []);
        // explore the whole field, then the harmful items show up
        revealAll(blocks);
        blocks.locateObjects({ POSITION: '8:8', SQ_SIZE: 17, OBJECTS: 'ABCD', RESULT: 'objs' }, util);
        const list = target.lookupVariableByNameAndType('objs', 'list');
        st.ok(list.value.length > 0);
        // each located cell really holds a harmful item (self-consistency)
        list.value.forEach((pos) => st.ok('ABCD'.includes(String(blocks.map({ POSITION: pos })))));
        st.end();
    });

    t.test('calc* with empty/unknown result list is a no-op (no throw)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const { util } = createUtilWithVars({});
        st.doesNotThrow(() => blocks.calcGoalRoute({ RESULT: ' ' }, util));
        st.doesNotThrow(() => blocks.calcGoalRoute({ RESULT: 'nope' }, util));
        st.end();
    });

    // --- Rivals ---

    t.test('a goal-seeking rival moves once the turn resolves', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'goal' }));
        connectDefault(blocks);
        const start = blocks.runtime.koshienMockState.game.pawns[1];
        blocks.turnOver({});
        const after = blocks.runtime.koshienMockState.game.pawns[1];
        st.ok(after.x !== start.x || after.y !== start.y, 'the rival moved');
        st.end();
    });

    t.test('a stopped rival never moves', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.turnOver({});
        blocks.turnOver({});
        const rival = blocks.runtime.koshienMockState.game.pawns[1];
        st.equal(rival.x, 13);
        st.equal(rival.y, 2);
        st.end();
    });

    // --- Reset ---

    t.test('reset drops the mock world (a new connect starts fresh)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '4:2');

        blocks._resetMockWorld(); // fired by PROJECT_START / RUNTIME_DISPOSED

        st.notOk(blocks._client.isConnected(), 'disconnected');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), null);
        st.equal(blocks.connectGame({ NAME: 'p1' }), true, 'can connect again');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '3:2');
        st.end();
    });

    t.test('stop keeps the board, the scores and the journal, and marks the game stopped (#4042)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        const turn = blocks.runtime.koshienMockState.game.turn;
        const entries = journalOf(blocks).length;

        blocks._handleProjectStop(); // fired by PROJECT_STOP_ALL

        const state = blocks.runtime.koshienMockState;
        st.ok(state.game, 'the board is kept');
        st.equal(state.game.turn, turn, 'the turn is kept');
        st.equal(state.stopped, true, 'the game is marked stopped');
        st.ok(journalOf(blocks).length > entries, 'the journal is kept (and says it was stopped)');
        st.match(lastJournal(blocks).text, /Stopped the AI/);
        st.notOk(blocks._client.isPracticeRunning(), 'the AI is not running any more');

        // A block clicked after the stop sends nothing, until the next game.
        blocks.moveTo({ POSITION: '5:2' });
        blocks.turnOver({});
        st.equal(blocks.runtime.koshienMockState.game.turn, turn, 'nothing moves after the stop');

        // Stop again: nothing changes.
        const after = journalOf(blocks).length;
        blocks._handleProjectStop();
        st.equal(journalOf(blocks).length, after, 'a second stop adds nothing');
        st.end();
    });

    t.test('the green flag after a stop starts over from turn 1 (#4042)', (st) => {
        const runtime = createMockRuntime({ rival: 'stop' });
        runtime.startHats = () => [];
        const blocks = new KoshienBlocks(runtime);
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        blocks._handleProjectStop();

        blocks._handleProjectStart();
        st.equal(runtime.koshienMockState.game, null, 'the old game is gone');
        st.equal(runtime.koshienMockState.stopped, false);
        connectDefault(blocks);
        st.equal(runtime.koshienMockState.game.turn, 1, 'a new game from turn 1');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '3:2');
        st.end();
    });

    t.test('"connect game" after a stop starts over from turn 1 (#4475)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        blocks._handleProjectStop();

        st.equal(connectDefault(blocks), true, 'the script under the hat runs');
        const state = blocks.runtime.koshienMockState;
        st.equal(state.game.turn, 1, 'a new game from turn 1');
        st.equal(state.stopped, false, 'not stopped any more');
        st.match(journalOf(blocks)[0].text, /^Game start/, 'a clean journal');
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '3:2');
        st.ok(blocks._client.isPracticeRunning(), 'the AI runs again');
        st.end();
    });

    t.test('"connect game" after an error starts over from turn 1 (#4475)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.turnOver({});
        blocks._client.haltWithError('x');

        st.equal(connectDefault(blocks), true);
        st.equal(blocks.runtime.koshienMockState.game.turn, 1);
        st.equal(blocks.runtime.koshienMockState.stopped, false);
        st.end();
    });

    t.test('"connect game" after the time-up starts over from turn 1 (#4475)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        for (let i = 0; i < 60 && !blocks.runtime.koshienMockState.game.over; i++) {
            blocks.turnOver({});
        }
        st.ok(blocks.runtime.koshienMockState.game.over, 'time up');

        st.equal(connectDefault(blocks), true);
        st.equal(blocks.runtime.koshienMockState.game.turn, 1);
        st.equal(blocks.runtime.koshienMockState.game.over, false);
        st.equal(blocks.runtime.koshienMockState.finished, false);
        st.end();
    });

    t.test('"connect game" in the middle of a game does nothing (#4475)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.turnOver({});
        const entries = journalOf(blocks).length;

        st.equal(connectDefault(blocks), false, 'the hat reports false');
        st.equal(blocks.runtime.koshienMockState.game.turn, 2, 'the game goes on');
        st.equal(journalOf(blocks).length, entries, 'nothing is journaled');
        st.end();
    });

    t.test('commands after a stop add one notice to start over (#4475)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks.turnOver({});
        blocks._handleProjectStop();
        st.match(lastJournal(blocks).text, /connect game server/, 'the stop line says how to start over');
        const stoppedAt = journalOf(blocks).length;
        for (let i = 0; i < 10; i++) {
            blocks.getMapArea({ POSITION: '3:2' });
            blocks.moveTo({ POSITION: '4:2' });
            blocks.setItem({ ITEM: 'dynamite', POSITION: '4:2' });
            blocks.setMessage({ MESSAGE: 'hi' });
            blocks.turnOver({});
        }
        const added = journalOf(blocks).slice(stoppedAt);
        st.equal(added.length, 1, 'only one line is added');
        st.equal(added[0].kind, 'event');
        st.match(added[0].text, /not accepted/);
        st.match(added[0].text, /connect game server/);
        st.match(added[0].text, /green flag/);

        // A new game and a new stop: the notice comes again, once.
        connectDefault(blocks);
        blocks._handleProjectStop();
        const again = journalOf(blocks).length;
        blocks.turnOver({});
        blocks.turnOver({});
        st.equal(journalOf(blocks).length, again + 1, 'once more after the next stop');
        st.match(lastJournal(blocks).text, /not accepted/);
        st.end();
    });

    t.test('after an error, the command holding it adds no notice, a later one adds one (#4475)', async (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        blocks._client.haltWithError('x');
        // The command whose argument held the error runs in the same step.
        blocks.setMessage({ MESSAGE: 'x' });
        st.match(lastJournal(blocks).text, /Stopped the AI because of an error/, 'nothing after the stop');

        await Promise.resolve();
        const at = journalOf(blocks).length;
        blocks.turnOver({});
        blocks.turnOver({});
        st.equal(journalOf(blocks).length, at + 1, 'one notice');
        st.match(lastJournal(blocks).text, /not accepted/);
        st.end();
    });

    t.test('stop after the goal or the time-up keeps the result as it is (#4042)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        for (let i = 0; i < 60 && !blocks.runtime.koshienMockState.game.over; i++) {
            blocks.turnOver({});
        }
        st.ok(blocks.runtime.koshienMockState.game.over, 'time up');
        const entries = journalOf(blocks).length;
        blocks._handleProjectStop();
        st.ok(blocks.runtime.koshienMockState.game, 'the board is kept');
        st.equal(journalOf(blocks).length, entries, 'nothing is added to the journal');
        st.end();
    });

    t.test('the journal of a time-up ends at turn 50, without "ターン51" (#4093)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        for (let i = 0; i < 60 && !blocks._client._finished; i++) {
            blocks.getMapArea({ POSITION: '3:2' });
            blocks.turnOver({});
        }
        st.ok(blocks.runtime.koshienMockState.game.over, 'time up');
        const journal = journalOf(blocks);
        st.ok(
            journal.every((e) => e.turn <= 50),
            'no entry is numbered after turn 50',
        );
        st.notOk(
            journal.some((e) => /turn 51/.test(e.text)),
            'no entry says turn 51',
        );
        // Then the rival's time-up and the final scores.
        const last = journal.slice(-4);
        st.match(last[0].text, /^End of turn/, 'the last turn over is journaled');
        st.equal(last[0].turn, 50);
        st.match(last[1].text, /time up/, 'the time-up line comes next');
        st.equal(last[1].turn, 50);
        st.match(last[2].text, /rival is over 50 turns/);
        st.match(last[3].text, /^End of the game: final score/, 'the final scores come last');
        st.end();
    });

    t.test('commands after the end of the game add one notice, not repeated lines (#4093)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        // Put the player next to the goal (8:9) and step onto it.
        const pawn = blocks._client._session._pawn(1);
        pawn.x = 8;
        pawn.y = 8;
        blocks.moveTo({ POSITION: '8:9' });
        blocks.turnOver({});
        const goalLine = journalOf(blocks).find((e) => /Reached the goal/.test(e.text));
        st.ok(goalLine, 'the goal is journaled');
        st.notOk(
            journalOf(blocks).some((e) => /turn 51/.test(e.text)),
            'the turns of the rival do not say turn 51, either',
        );
        const finishedAt = journalOf(blocks).length;
        const result = goalLine.text;
        const game = JSON.stringify(blocks.runtime.koshienMockState.game);
        for (let i = 0; i < 20; i++) {
            blocks.getMapArea({ POSITION: '8:9' });
            blocks.moveTo({ POSITION: '4:2' });
            blocks.setItem({ ITEM: 'dynamite', POSITION: '4:2' });
            blocks.setMessage({ MESSAGE: 'hi' });
            blocks.turnOver({});
        }
        const added = journalOf(blocks).slice(finishedAt);
        st.equal(added.length, 1, 'only one line is added');
        st.match(added[0].text, /The game is over/);
        st.equal(added[0].kind, 'event');
        st.ok(added[0].turn <= 50);
        st.ok(
            journalOf(blocks).some((e) => e.text === result),
            'the result line stays in the journal',
        );
        st.equal(JSON.stringify(blocks.runtime.koshienMockState.game), game, 'the game does not change');
        st.end();
    });

    t.test('stop before connecting leaves a clean slate', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        blocks._handleProjectStop();
        st.equal(blocks.runtime.koshienMockState.game, null);
        st.equal(blocks.runtime.koshienMockState.stopped, false);
        st.end();
    });

    t.test('loading another project (RUNTIME_DISPOSED) drops the stopped game (#4042)', (st) => {
        const handlers = {};
        const runtime = createMockRuntime({ rival: 'stop' });
        runtime.on = (event, handler) => {
            handlers[event] = handler;
        };
        const blocks = new KoshienBlocks(runtime);
        connectDefault(blocks);
        blocks.turnOver({});
        handlers.PROJECT_STOP_ALL();
        st.ok(runtime.koshienMockState.game, 'kept after the stop');
        handlers.RUNTIME_DISPOSED();
        st.equal(runtime.koshienMockState.game, null, 'gone with the old project');
        st.end();
    });

    t.test('reset triggers are registered on the runtime', (st) => {
        const events = [];
        const runtime = createMockRuntime();
        runtime.on = (event) => events.push(event);
        // eslint-disable-next-line no-new
        new KoshienBlocks(runtime);
        st.ok(events.includes('PROJECT_START'));
        st.ok(events.includes('PROJECT_STOP_ALL'));
        st.ok(events.includes('RUNTIME_DISPOSED'));
        // The Japanese tab starts the game over after making the blocks again.
        st.ok(events.includes('KOSHIEN_RESTART_GAME'));
        st.end();
    });

    t.test('the green flag resets the world and fires the connect-game hats', (st) => {
        const runtime = createMockRuntime({ rival: 'stop' });
        const started = [];
        runtime.startHats = (opcode) => started.push(opcode);
        const blocks = new KoshienBlocks(runtime);
        connectDefault(blocks);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '4:2');

        blocks._handleProjectStart(); // fired by PROJECT_START (green flag)

        st.notOk(blocks._client.isConnected(), 'world reset');
        st.same(started, ['koshien_connectGame'], 'connect-game hats started');
        // The hat block then reconnects and the script below it replays.
        st.equal(blocks.connectGame({ NAME: 'p1' }), true);
        st.equal(blocks.targetCoordinate({ TARGET: 'player', COORDINATE: 'position' }), '3:2');
        st.end();
    });

    t.test('setMessage', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const result = blocks.setMessage({ MESSAGE: 'hello world' });
        st.type(result, Promise);
        st.equal(blocks.runtime.koshienMockState.game.pawns[0].message, 'hello world');
        st.end();
    });

    t.test('turnOver with turnInterval=0 stays synchronous (legacy no-wait)', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        st.equal(blocks._client._turnInterval, 0, 'default interval is 0');
        let slept = false;
        blocks._client._sleep = () => {
            slept = true;
            return Promise.resolve();
        };
        st.type(blocks.turnOver({}), 'undefined', 'returns no delay promise');
        st.notOk(slept, 'does not sleep');
        st.end();
    });

    t.test('turnOver with turnInterval>0 returns a delay promise while playing', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval: 1 }));
        connectDefault(blocks);
        st.equal(blocks._client._turnInterval, 1, 'interval read from config');
        const sentinel = Promise.resolve('sentinel');
        let sleptMs = null;
        blocks._client._sleep = (ms) => {
            sleptMs = ms;
            return sentinel;
        };
        const result = blocks.turnOver({});
        st.equal(result, sentinel, 'returns the delay promise');
        st.equal(sleptMs, 1000, 'sleeps interval seconds in ms');
        st.end();
    });

    t.test('turnOver does not sleep once the game is over', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval: 1 }));
        connectDefault(blocks);
        let slept = false;
        blocks._client._sleep = () => {
            slept = true;
            return Promise.resolve();
        };
        // Simulate the game having ended: no next turn, so no sleep.
        blocks._client._session._over = true;
        st.type(blocks.turnOver({}), 'undefined', 'returns no delay promise when over');
        st.notOk(slept, 'does not sleep after the game ends');
        st.end();
    });

    // A command block that returns a value shows it in a bubble when it is
    // clicked: turn over used to show "null" (#4733).
    const playToGoal = (blocks) => {
        connectDefault(blocks);
        const pawn = blocks._client._session._pawn(1);
        pawn.x = 8;
        pawn.y = 8;
        blocks.moveTo({ POSITION: '8:9' });
        blocks.turnOver({});
    };
    const playToTimeUp = (blocks) => {
        connectDefault(blocks);
        for (let i = 0; i < 60 && !blocks.runtime.koshienMockState.game.over; i++) {
            blocks.turnOver({});
        }
    };
    const situations = {
        'before connecting': () => {},
        'during the game': connectDefault,
        'with no actions left in the turn': (blocks) => {
            connectDefault(blocks);
            blocks.moveTo({ POSITION: '4:2' });
            blocks.getMapArea({ POSITION: '3:2' });
        },
        'after the stop button': (blocks) => {
            connectDefault(blocks);
            blocks._handleProjectStop();
        },
        'after an error': (blocks) => {
            connectDefault(blocks);
            blocks._client.haltWithError('x');
        },
        'after the goal': playToGoal,
        'after the time-up': playToTimeUp,
    };
    Object.keys(situations).forEach((situation) => {
        [0, 1].forEach((turnInterval) => {
            t.test(`command blocks report no value ${situation}, interval ${turnInterval}s (#4733)`, async (st) => {
                const commands = new KoshienBlocks(createMockRuntime())
                    .getInfo()
                    .blocks.filter((b) => b.blockType === BlockType.COMMAND);
                st.ok(commands.length >= 8, 'the command blocks are found');
                for (const { opcode, arguments: definitions } of commands) {
                    const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval }));
                    // Resolves with nothing, like the real timer, without waiting.
                    blocks._client._sleep = () => Promise.resolve();
                    situations[situation](blocks);
                    const args = {};
                    Object.keys(definitions || {}).forEach((name) => {
                        args[name] = definitions[name].defaultValue;
                    });
                    const { util } = createUtilWithVars({});
                    const value = await blocks[opcode](args, util);
                    st.type(value, 'undefined', `${opcode} reports no value`);
                }
                st.end();
            });
        });
    });

    t.end();
});

// --- After the user's goal: the game plays the rival's turns on its own ---
// Put the user's pawn on the goal and end the turn, so it is "completed".
const reachGoal = (blocks) => {
    const session = blocks._client._session;
    const me = session._pawns[blocks._client._side - 1];
    [me.x, me.y] = session.goal;
    return blocks.turnOver({});
};

const flush = () => new Promise((resolve) => setImmediate(resolve));

test('koshien practice game after the user reached the goal', (t) => {
    t.test('with turnInterval=0 the rest of the round is played at once', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        st.type(reachGoal(blocks), 'undefined', 'no wait for the user that finished');
        const game = blocks.runtime.koshienMockState.game;
        const me = game.pawns.find((pawn) => pawn.isUser);
        const rival = game.pawns.find((pawn) => !pawn.isUser);
        st.equal(me.status, 'completed', 'the user is at the goal');
        st.ok(game.over, 'the game is over');
        st.equal(game.turn, 51, 'the rival played until turn 50');
        st.equal(rival.status, 'timeup', 'the rival timed up');
        st.ok(rival.score <= -70, 'the -70 penalty is in the rival score');
        const texts = blocks.runtime.koshienMockState.journal.map((entry) => entry.text);
        st.ok(
            texts.some((text) => text.includes('End of the game') && text.includes(String(rival.score))),
            'the final scores are journaled',
        );
        st.end();
    });

    t.test('with turnInterval>0 the rival turns go on one per interval', async (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval: 1 }));
        connectDefault(blocks);
        const sleeps = [];
        blocks._client._sleep = (ms) =>
            new Promise((resolve) => {
                sleeps.push({ ms, resolve });
            });
        st.type(reachGoal(blocks), 'undefined', 'the user that finished does not wait');
        const turnAtGoal = blocks.runtime.koshienMockState.game.turn;
        st.notOk(blocks.runtime.koshienMockState.game.over, 'not over yet');
        st.equal(sleeps.length, 1, 'waits one interval before the next turn');
        st.equal(sleeps[0].ms, 1000);
        sleeps.shift().resolve();
        await flush();
        st.equal(blocks.runtime.koshienMockState.game.turn, turnAtGoal + 1, 'one rival turn per interval');
        while (sleeps.length > 0) {
            sleeps.shift().resolve();
            await flush();
        }
        const game = blocks.runtime.koshienMockState.game;
        st.ok(game.over, 'the game ends');
        st.equal(game.turn, 51);
        st.end();
    });

    t.test('the rival goal is journaled once, not on every later user turn', (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop' }));
        connectDefault(blocks);
        const session = blocks._client._session;
        const rivalPawn = session._pawns[blocks._client._rivalSide() - 1];
        [rivalPawn.x, rivalPawn.y] = session.goal;
        blocks.turnOver({});
        st.equal(session.pawnAt(blocks._client._rivalSide()).state, 'completed', 'the rival reached the goal');
        blocks.turnOver({});
        blocks.turnOver({});
        const texts = blocks.runtime.koshienMockState.journal.map((entry) => entry.text);
        st.equal(texts.filter((text) => text.startsWith('The rival reached the goal')).length, 1, 'journaled once');
        st.end();
    });

    t.test('commands while the rival still plays add no line; once the game is over, one notice', async (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval: 1 }));
        connectDefault(blocks);
        const sleeps = [];
        blocks._client._sleep = () =>
            new Promise((resolve) => {
                sleeps.push(resolve);
            });
        reachGoal(blocks);
        const texts = () => blocks.runtime.koshienMockState.journal.map((entry) => entry.text);
        const before = texts().length;
        blocks.moveTo({ POSITION: '4:2' });
        const waiting = blocks.turnOver({});
        st.ok(waiting && typeof waiting.then === 'function', 'turn over waits, so a forever loop does not spin');
        st.equal(texts().length, before, 'no "the game is over" while the rival still plays');
        while (sleeps.length > 0) {
            sleeps.shift()();
            await flush();
        }
        st.ok(blocks.runtime.koshienMockState.game.over);
        blocks.moveTo({ POSITION: '4:2' });
        blocks.turnOver({});
        st.equal(texts().filter((text) => text.startsWith('The game is over')).length, 1, 'one notice');
        st.end();
    });

    t.test('stop and the green flag stop the turns the game plays on its own', async (st) => {
        const blocks = new KoshienBlocks(createMockRuntime({ rival: 'stop', turnInterval: 1 }));
        connectDefault(blocks);
        const sleeps = [];
        blocks._client._sleep = () =>
            new Promise((resolve) => {
                sleeps.push(resolve);
            });
        reachGoal(blocks);
        st.equal(sleeps.length, 1);
        const turn = blocks.runtime.koshienMockState.game.turn;
        blocks._handleProjectStop();
        sleeps.shift()();
        await flush();
        // The board is kept to be read (#4042), but nothing goes on.
        st.equal(blocks.runtime.koshienMockState.game.turn, turn, 'nothing runs after stop');
        st.equal(blocks.runtime.koshienMockState.stopped, true, 'the game is marked stopped');
        st.equal(sleeps.length, 0, 'no further wait is scheduled');

        connectDefault(blocks);
        reachGoal(blocks);
        const pending = sleeps.shift();
        blocks._handleProjectStart(); // the green flag starts a new game
        connectDefault(blocks);
        pending();
        await flush();
        st.equal(blocks.runtime.koshienMockState.game.turn, 1, 'the new game is not advanced by the old loop');
        st.equal(sleeps.length, 0);
        st.end();
    });

    t.end();
});
