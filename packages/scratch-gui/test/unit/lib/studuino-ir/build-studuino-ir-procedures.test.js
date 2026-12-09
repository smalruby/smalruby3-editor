// ブロック定義（「ブロックを作る」）を構文木の `functions` と文の `call` にする（#3210・#3162）。
import {
    buildStuduinoIr,
    dcMotorSpeedPrelude,
    measureStuduinoIr,
} from '../../../../src/lib/studuino-ir/build-studuino-ir';
import { STUDUINO_IR_LIMITS } from '../../../../src/lib/studuino-ir/limits';

/**
 * ブロックを小さく組み立てる道具（VM の `target.blocks._blocks` と同じ形）。ブロック定義の道具つき。
 * @returns {object} 道具
 */
const workspace = () => {
    const blocks = {};
    let n = 0;
    const add = (opcode, { inputs = {}, fields = {}, shadow = false, mutation } = {}) => {
        n += 1;
        const id = `blk${n}`;
        const block = { id, opcode, inputs: {}, fields: {}, next: null, parent: null, shadow, topLevel: false };
        if (mutation) block.mutation = mutation;
        for (const [name, v] of Object.entries(fields)) {
            block.fields[name] = v && typeof v === 'object' ? { name, ...v } : { name, value: v };
        }
        for (const [name, v] of Object.entries(inputs)) {
            if (v === null) continue;
            block.inputs[name] = { name, ...v };
            const child = blocks[v.block || v.shadow];
            if (child) child.parent = id;
        }
        blocks[id] = block;
        return id;
    };
    const lit = (opcode, field, value) => {
        const id = add(opcode, { fields: { [field]: value }, shadow: true });
        return { block: id, shadow: id };
    };
    const api = {
        blocks,
        add,
        num: (value) => lit('math_number', 'NUM', value),
        txt: (value) => lit('text', 'TEXT', value),
        rep: (id) => ({ block: id, shadow: add('math_number', { fields: { NUM: '0' }, shadow: true }) }),
        cond: (id) => ({ block: id, shadow: null }),
        sub: (first) => ({ block: first, shadow: null }),
        stack: (...ids) => {
            for (let i = 0; i < ids.length - 1; i++) {
                blocks[ids[i]].next = ids[i + 1];
                blocks[ids[i + 1]].parent = ids[i];
            }
            return ids[0];
        },
        top: (id) => {
            blocks[id].topLevel = true;
            return id;
        },
        script: (...ids) => {
            const hat = api.top(add('event_whenflagclicked'));
            api.stack(hat, ...ids);
            return hat;
        },
        /**
         * ブロック定義を作る。
         * @param {string} proccode - 例 `spin %s secs`
         * @param {Array<{id: string, name: string, type: string}>} args - 引数（type は `number` / `bool`）
         * @param {...string} body - 定義の下の文
         * @returns {string} 定義（ハット）の ID
         */
        define: (proccode, args, ...body) => {
            const argInputs = {};
            args.forEach((a) => {
                const opcode = a.type === 'bool' ? 'argument_reporter_boolean' : 'argument_reporter_string_number';
                const r = add(opcode, { fields: { VALUE: a.name }, shadow: true });
                argInputs[a.id] = { block: r, shadow: r };
            });
            const proto = add('procedures_prototype', {
                inputs: argInputs,
                shadow: true,
                mutation: {
                    tagName: 'mutation',
                    children: [],
                    proccode,
                    argumentids: JSON.stringify(args.map((a) => a.id)),
                    argumentnames: JSON.stringify(args.map((a) => a.name)),
                    argumentdefaults: JSON.stringify(args.map((a) => (a.type === 'bool' ? 'false' : ''))),
                    warp: 'false',
                },
            });
            const def = api.top(
                add('procedures_definition', { inputs: { custom_block: { block: proto, shadow: proto } } }),
            );
            if (body.length > 0) api.stack(def, ...body);
            return def;
        },
        call: (proccode, argIds = [], inputs = {}) =>
            add('procedures_call', {
                inputs,
                mutation: {
                    tagName: 'mutation',
                    children: [],
                    proccode,
                    argumentids: JSON.stringify(argIds),
                    warp: 'false',
                },
            }),
        argNum: (name) => add('argument_reporter_string_number', { fields: { VALUE: name } }),
        argBool: (name) => add('argument_reporter_boolean', { fields: { VALUE: name } }),
    };
    return api;
};

const SETTINGS = {
    mode: 'studuino',
    ports: { M1: 'dc_motor', M2: 'dc_motor', D9: 'servo_motor', A0: 'led', A2: 'touch_sensor' },
    calibration: { dcMotor: {}, servoMotor: {} },
};

const PRELUDE = dcMotorSpeedPrelude(SETTINGS.ports);

const build = (ws) =>
    buildStuduinoIr({
        targets: [{ id: 'stage', isStage: true, blocks: ws.blocks, variables: {} }],
        settings: SETTINGS,
    });

const mainOf = (result) => result.ir.main.slice(PRELUDE.length);

const dir = (ws, port, direction) =>
    ws.add('smalrubotS1_studuinoDcMotorDirection', { fields: { PORT: port, DIRECTION: direction } });

describe('buildStuduinoIr: ブロック定義（#3210）', () => {
    test('引数の無い定義を関数 f0 にし、呼び出しを call にする（前に進む）', () => {
        const ws = workspace();
        ws.define('forward', [], dir(ws, 'M1', 'normal'), dir(ws, 'M2', 'normal'));
        ws.script(ws.call('forward'));
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir.functions).toEqual([
            {
                id: 'f0',
                params: [],
                body: [
                    { op: 'dc_motor_dir', port: 'M1', dir: 'normal' },
                    { op: 'dc_motor_dir', port: 'M2', dir: 'normal' },
                ],
            },
        ]);
        expect(mainOf(result)).toEqual([{ op: 'call', fn: 'f0', args: [] }]);
    });

    test('数と真偽の引数を a0・a1 にし、本体の引数のブロックを arg にする（スピンする（秒））', () => {
        const ws = workspace();
        ws.define(
            'kurukuru %s %b',
            [
                { id: 'argSecs', name: 'byo-kan', type: 'number' },
                { id: 'argLight', name: 'hikari', type: 'bool' },
            ],
            dir(ws, 'M1', 'normal'),
            dir(ws, 'M2', 'reverse'),
            ws.add('control_if', {
                inputs: {
                    CONDITION: ws.cond(ws.argBool('hikari')),
                    SUBSTACK: ws.sub(ws.add('smalrubotS1_studuinoLed', { fields: { PORT: 'A0', STATE: 'on' } })),
                },
            }),
            ws.add('control_wait', { inputs: { DURATION: ws.rep(ws.argNum('byo-kan')) } }),
        );
        ws.script(
            ws.call('kurukuru %s %b', ['argSecs', 'argLight'], {
                argSecs: ws.txt('1.5'),
                argLight: ws.cond(ws.add('smalrubotS1_studuinoTouchSensorPressed', { fields: { PORT: 'A2' } })),
            }),
        );
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir.functions).toEqual([
            {
                id: 'f0',
                params: [
                    { id: 'a0', type: 'number' },
                    { id: 'a1', type: 'bool' },
                ],
                body: [
                    { op: 'dc_motor_dir', port: 'M1', dir: 'normal' },
                    { op: 'dc_motor_dir', port: 'M2', dir: 'reverse' },
                    { op: 'if', cond: { arg: 'a1' }, then: [{ op: 'led', port: 'A0', on: true }] },
                    { op: 'wait', secs: { arg: 'a0' } },
                ],
            },
        ]);
        expect(mainOf(result)).toEqual([
            {
                op: 'call',
                fn: 'f0',
                args: [{ num: 1.5 }, { op: 'button', kind: 'touch_sensor', port: 'A2' }],
            },
        ]);
        // 利用者の文字（ブロックの名前・引数の名前）は構文木に入らない
        const text = JSON.stringify(result.ir);
        expect(text).not.toContain('kurukuru');
        expect(text).not.toContain('byo-kan');
        expect(text).not.toContain('hikari');
    });

    test('真偽の引数を数の所に入れたら to_num にし、引数の入力が空なら 0 と偽', () => {
        const ws = workspace();
        ws.define(
            'go %s %b',
            [
                { id: 'x', name: 'x', type: 'number' },
                { id: 'b', name: 'b', type: 'bool' },
            ],
            ws.add('control_wait', { inputs: { DURATION: ws.rep(ws.argBool('b')) } }),
        );
        ws.script(ws.call('go %s %b', ['x', 'b'], { x: ws.txt('') }));
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir.functions[0].body).toEqual([{ op: 'wait', secs: { op: 'to_num', a: { arg: 'a1' } } }]);
        expect(mainOf(result)).toEqual([{ op: 'call', fn: 'f0', args: [{ num: 0 }, { bool: false }] }]);
    });

    test('同じ定義を何回呼んでも関数は 1 つ。ID は呼ばれた順に付ける（定義から定義も呼べる）', () => {
        const ws = workspace();
        ws.define('stop', [], ws.add('smalrubotS1_studuinoDcMotorStop', { fields: { PORT: 'M1', MODE: 'brake' } }));
        ws.define(
            'back %s',
            [{ id: 's', name: 'secs', type: 'number' }],
            dir(ws, 'M1', 'reverse'),
            ws.add('control_wait', { inputs: { DURATION: ws.rep(ws.argNum('secs')) } }),
            ws.call('stop'),
        );
        ws.script(
            ws.call('back %s', ['s'], { s: ws.num('2') }),
            ws.call('stop'),
            ws.call('back %s', ['s'], { s: ws.num('1') }),
        );
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir.functions.map((f) => f.id)).toEqual(['f0', 'f1']);
        expect(result.ir.functions[0].body[2]).toEqual({ op: 'call', fn: 'f1', args: [] });
        expect(mainOf(result)).toEqual([
            { op: 'call', fn: 'f0', args: [{ num: 2 }] },
            { op: 'call', fn: 'f1', args: [] },
            { op: 'call', fn: 'f0', args: [{ num: 1 }] },
        ]);
    });

    test('呼ばれない定義は構文木に入れず、検査もしない（ほかのスクリプトと同じ）', () => {
        const ws = workspace();
        ws.define('unused', [], ws.add('looks_say'));
        ws.script(ws.add('sensing_resettimer'));
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir).not.toHaveProperty('functions');
    });

    test('定義の無い呼び出しは、Scratch と同じく何もしない', () => {
        const ws = workspace();
        ws.script(ws.call('nothing'), ws.add('sensing_resettimer'));
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(mainOf(result)).toEqual([{ op: 'timer_reset' }]);
        expect(result.ir).not.toHaveProperty('functions');
    });

    test('定義の外の引数のブロックは、Scratch と同じく 0 と偽', () => {
        const ws = workspace();
        ws.script(
            ws.add('control_wait', { inputs: { DURATION: ws.rep(ws.argNum('secs')) } }),
            ws.add('control_wait_until', { inputs: { CONDITION: ws.cond(ws.argBool('b')) } }),
        );
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(mainOf(result)).toEqual([
            { op: 'wait', secs: { num: 0 } },
            { op: 'wait_until', cond: { bool: false } },
        ]);
    });

    test('定義の本体の使えないブロックに印を付ける', () => {
        const ws = workspace();
        const say = ws.add('looks_say');
        ws.define('hello', [], say);
        ws.script(ws.call('hello'));
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([{ blockId: say, targetId: 'stage', reason: 'unsupported_block' }]);
    });

    test('数の引数に文字を入れたら string_value（文字の引数は使えない）', () => {
        const ws = workspace();
        ws.define('spin %s', [{ id: 's', name: 'secs', type: 'number' }]);
        const call = ws.call('spin %s', ['s'], { s: ws.txt('abc') });
        ws.script(call);
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([{ blockId: call, targetId: 'stage', reason: 'string_value' }]);
    });

    test('自分を呼ぶ定義（再帰）は、輪を閉じる呼び出しに recursive_call', () => {
        const ws = workspace();
        const self = ws.call('loop');
        ws.define('loop', [], self);
        ws.script(ws.call('loop'));
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([{ blockId: self, targetId: 'stage', reason: 'recursive_call' }]);
    });

    test('f0 → f1 → f0 のような呼び出しの輪も recursive_call', () => {
        const ws = workspace();
        const back = ws.call('a');
        ws.define('a', [], ws.call('b'));
        ws.define('b', [], back);
        ws.script(ws.call('a'));
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([{ blockId: back, targetId: 'stage', reason: 'recursive_call' }]);
    });

    test('定義が多すぎたら too_large（too_many_functions）', () => {
        const ws = workspace();
        const calls = [];
        for (let i = 0; i <= STUDUINO_IR_LIMITS.maxFunctions; i++) {
            ws.define(`p${i}`, [], ws.add('sensing_resettimer'));
            calls.push(ws.call(`p${i}`));
        }
        ws.script(...calls);
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([
            {
                blockId: calls[STUDUINO_IR_LIMITS.maxFunctions],
                targetId: 'stage',
                reason: 'too_large',
                detail: 'too_many_functions',
                limit: 32,
            },
        ]);
    });

    test('引数が多すぎたら定義に too_large（too_many_arguments）', () => {
        const ws = workspace();
        const args = [];
        for (let i = 0; i <= STUDUINO_IR_LIMITS.maxArguments; i++)
            args.push({ id: `x${i}`, name: `x${i}`, type: 'number' });
        const proccode = `many${' %s'.repeat(args.length)}`;
        const def = ws.define(proccode, args);
        const inputs = Object.fromEntries(args.map((a) => [a.id, ws.num('1')]));
        ws.script(
            ws.call(
                proccode,
                args.map((a) => a.id),
                inputs,
            ),
        );
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([
            { blockId: def, targetId: 'stage', reason: 'too_large', detail: 'too_many_arguments', limit: 8 },
        ]);
    });

    test('呼び出しが深すぎたら、深すぎる定義に too_large（too_deep_calls）', () => {
        const ws = workspace();
        const depth = STUDUINO_IR_LIMITS.maxCallDepth + 1;
        const defs = [];
        for (let i = 0; i < depth; i++) {
            defs.push(ws.define(`d${i}`, [], i + 1 < depth ? ws.call(`d${i + 1}`) : ws.add('sensing_resettimer')));
        }
        ws.script(ws.call('d0'));
        const result = build(ws);
        expect(result.ok).toBe(false);
        expect(result.errors).toEqual([
            { blockId: defs[0], targetId: 'stage', reason: 'too_large', detail: 'too_deep_calls', limit: 8 },
        ]);
    });

    test('呼び出しの深さがちょうど上限なら通る', () => {
        const ws = workspace();
        const depth = STUDUINO_IR_LIMITS.maxCallDepth;
        for (let i = 0; i < depth; i++) {
            ws.define(`d${i}`, [], i + 1 < depth ? ws.call(`d${i + 1}`) : ws.add('sensing_resettimer'));
        }
        ws.script(ws.call('d0'));
        expect(build(ws).ok).toBe(true);
    });

    test('定義の中のサーボの予約も、見えない変数を用意する', () => {
        const ws = workspace();
        ws.define(
            'arm',
            [],
            ws.add('smalrubotS1_studuinoServoReserve', { fields: { PORT: 'D9' }, inputs: { ANGLE: ws.num('30') } }),
            ws.add('smalrubotS1_studuinoServoMoveReserved'),
        );
        ws.script(ws.call('arm'));
        const result = build(ws);
        expect(result.ok).toBe(true);
        expect(result.ir.variables).toEqual([{ id: 'v0', init: -1 }]);
        expect(result.ir.functions[0].body[0]).toEqual({ op: 'set', var: 'v0', value: { num: 30 } });
    });

    test('定義の中の変数も v0 からの ID にする', () => {
        const ws = workspace();
        ws.define(
            'count',
            [],
            ws.add('data_changevariableby', {
                fields: { VARIABLE: { id: 'var1', value: 'n' } },
                inputs: { VALUE: ws.num('1') },
            }),
        );
        ws.script(ws.call('count'));
        const result = buildStuduinoIr({
            targets: [
                {
                    id: 'stage',
                    isStage: true,
                    blocks: ws.blocks,
                    variables: { var1: { id: 'var1', name: 'n', type: '', value: '5' } },
                },
            ],
            settings: SETTINGS,
        });
        expect(result.ok).toBe(true);
        expect(result.ir.variables).toEqual([{ id: 'v0', init: 5 }]);
        expect(result.ir.functions[0].body).toEqual([{ op: 'change', var: 'v0', by: { num: 1 } }]);
    });

    test('ほかのスプライトの同じ名前の定義とは別の関数にする', () => {
        const stage = workspace();
        const sprite = workspace();
        sprite.define('go', [], dir(sprite, 'M1', 'normal'));
        sprite.script(sprite.call('go'));
        // ステージにも同じ名前の定義がある（呼ばれない）
        stage.define('go', [], stage.add('looks_say'));
        const result = buildStuduinoIr({
            targets: [
                { id: 'stage', isStage: true, blocks: stage.blocks, variables: {} },
                { id: 'sprite', isStage: false, blocks: sprite.blocks, variables: {} },
            ],
            settings: SETTINGS,
        });
        expect(result.ok).toBe(true);
        expect(result.ir.functions[0].body).toEqual([{ op: 'dc_motor_dir', port: 'M1', dir: 'normal' }]);
    });
});

describe('measureStuduinoIr: ブロック定義（Lambda と同じ数え方）', () => {
    test('定義の本体（深さ 1 から）と、呼び出しの引数も数える', () => {
        const ir = {
            functions: [
                {
                    id: 'f0',
                    params: [{ id: 'a0', type: 'number' }],
                    body: [{ op: 'wait', secs: { op: '+', a: { arg: 'a0' }, b: { num: 1 } } }],
                },
            ],
            main: [{ op: 'call', fn: 'f0', args: [{ num: 2 }] }],
        };
        // wait 1・+ 1・arg 1・num 1（深さ 3）／ call 1・num 1
        expect(measureStuduinoIr(ir)).toEqual({ nodes: 6, depth: 3, over: null });
    });
});
