const test = require('tap').test;

const SmalrubotS1Blocks = require('../../src/extensions/scratch3_smalrubot_s1/index.js');
const studuinoBlocks = require('../../src/extensions/scratch3_smalrubot_s1/studuino-blocks');
const {
    normalizeSettings,
    setStuduinoSettings,
} = require('../../src/extensions/scratch3_smalrubot_s1/studuino-settings');

const formatMessage = (m) => m.default;

const createRuntime = () => ({
    registerPeripheralExtension: () => {},
    on: () => {},
    emit: () => {},
    extensionStorage: {},
    constructor: {
        PERIPHERAL_LIST_UPDATE: 'PERIPHERAL_LIST_UPDATE',
        PERIPHERAL_CONNECTED: 'PERIPHERAL_CONNECTED',
        PERIPHERAL_DISCONNECTED: 'PERIPHERAL_DISCONNECTED',
        PERIPHERAL_CONNECTION_LOST_ERROR: 'PERIPHERAL_CONNECTION_LOST_ERROR',
        PERIPHERAL_REQUEST_ERROR: 'PERIPHERAL_REQUEST_ERROR',
    },
});

const OPCODES = [
    'studuinoDcMotorSpeed',
    'studuinoDcMotorDirection',
    'studuinoDcMotorStop',
    'studuinoServo',
    'studuinoServoReserve',
    'studuinoServoMoveReserved',
    'studuinoServoMoveReservedIn',
    'studuinoLed',
    'studuinoBuzzerOn',
    'studuinoBuzzerOff',
    'studuinoLightSensor',
    'studuinoSoundSensor',
    'studuinoIrPhotoreflector',
    'studuinoTemperatureSensor',
    'studuinoTouchSensorPressed',
    'studuinoButtonPressed',
];

test('getInfo: docs の 16 個の部品のブロックがあり、割り当てた部品のものは通常モードのパレットにも出す（M4）', (t) => {
    const ext = new SmalrubotS1Blocks(createRuntime());
    const info = ext.getInfo();
    const blocks = info.blocks.filter((b) => OPCODES.includes(b.opcode));
    t.same(
        blocks.map((b) => b.opcode),
        OPCODES,
    );
    // 既定の配線（ロボットカー）にブザー・温度センサー・ボタンは無い
    const hidden = blocks.filter((b) => b.hideFromPalette).map((b) => b.opcode);
    t.same(hidden, ['studuinoBuzzerOn', 'studuinoBuzzerOff', 'studuinoTemperatureSensor', 'studuinoButtonPressed']);
    // ポートの既定は、その部品の最初のポート
    const portOf = (op) => blocks.find((b) => b.opcode === op).arguments.PORT.defaultValue;
    t.equal(portOf('studuinoDcMotorSpeed'), 'M1');
    t.equal(portOf('studuinoServo'), 'D10');
    t.equal(portOf('studuinoLed'), 'A0');
    t.equal(portOf('studuinoIrPhotoreflector'), 'A4');
    t.equal(portOf('studuinoBuzzerOn'), '');
    // 通常のブロックとの間に区切り
    t.equal(info.blocks[info.blocks.findIndex((b) => b.opcode === OPCODES[0]) - 1], '---');
    // 通常モードのブロックは出たまま
    t.notOk(info.blocks.find((b) => b.opcode === 'setMotorSpeed').hideFromPalette);
    t.end();
});

test('getInfo: Studuino モードで入出力の設定を変えると、出す部品のブロックとポートの既定が変わる', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'studuino', ports: { A3: 'buzzer', A1: 'buzzer' } });
    const blocks = ext.getInfo().blocks.filter((b) => OPCODES.includes(b.opcode));
    t.same(
        blocks.filter((b) => !b.hideFromPalette).map((b) => b.opcode),
        ['studuinoBuzzerOn', 'studuinoBuzzerOff'],
    );
    t.equal(blocks.find((b) => b.opcode === 'studuinoBuzzerOn').arguments.PORT.defaultValue, 'A1');
    // 何も割り当てていなければ区切りも出さない
    setStuduinoSettings(runtime, { mode: 'studuino', ports: {} });
    const info = ext.getInfo();
    t.notOk(info.blocks.includes('---'));
    t.ok(info.blocks.filter((b) => OPCODES.includes(b.opcode)).every((b) => b.hideFromPalette));
    t.end();
});

test('getInfo: 通常モードは、入出力の設定を変えても決まったポート（ロボットカーの配線）のブロックを出す', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'normal', ports: { A3: 'buzzer', A1: 'buzzer' } });
    const blocks = ext.getInfo().blocks.filter((b) => OPCODES.includes(b.opcode));
    const hidden = blocks.filter((b) => b.hideFromPalette).map((b) => b.opcode);
    t.same(hidden, ['studuinoBuzzerOn', 'studuinoBuzzerOff', 'studuinoTemperatureSensor', 'studuinoButtonPressed']);
    t.equal(blocks.find((b) => b.opcode === 'studuinoLed').arguments.PORT.defaultValue, 'A0');
    t.same(ext.studuinoLedPorts(), [
        { text: 'LED (A0)', value: 'A0' },
        { text: 'LED (A1)', value: 'A1' },
    ]);
    t.end();
});

test('getInfo: 引数の名前とメニュー（docs の約束）', (t) => {
    const info = new SmalrubotS1Blocks(createRuntime()).getInfo();
    const args = (op) => Object.keys(info.blocks.find((b) => b.opcode === op).arguments);
    t.same(args('studuinoDcMotorSpeed'), ['PORT', 'SPEED']);
    t.same(args('studuinoDcMotorDirection'), ['PORT', 'DIRECTION']);
    t.same(args('studuinoDcMotorStop'), ['PORT', 'MODE']);
    t.same(args('studuinoServoReserve'), ['PORT', 'ANGLE']);
    t.same(args('studuinoServoMoveReserved'), []);
    t.same(args('studuinoServoMoveReservedIn'), ['SECS']);
    t.equal(info.blocks.find((b) => b.opcode === 'studuinoServoMoveReservedIn').arguments.SECS.defaultValue, 1);
    // 速さの既定は、通常モードの「DC モーターの速度を (%) にする」と同じ 50（#3173）
    t.equal(info.blocks.find((b) => b.opcode === 'studuinoDcMotorSpeed').arguments.SPEED.defaultValue, 50);
    t.equal(info.blocks.find((b) => b.opcode === 'setMotorSpeed').arguments.SPEED.defaultValue, 50);
    t.same(args('studuinoLed'), ['PORT', 'STATE']);
    t.same(args('studuinoBuzzerOn'), ['PORT', 'PITCH']);
    t.same(
        info.menus.studuinoDcMotorDirections.items.map((i) => i.value),
        ['normal', 'reverse'],
    );
    t.same(
        info.menus.studuinoDcMotorStopModes.items.map((i) => i.value),
        ['brake', 'coast'],
    );
    t.same(
        info.menus.studuinoLedStates.items.map((i) => i.value),
        ['on', 'off'],
    );
    t.equal(info.menus.studuinoLightSensorPorts.items, 'studuinoLightSensorPorts');
    t.equal(info.blocks.find((b) => b.opcode === 'studuinoTouchSensorPressed').blockType, 'Boolean');
    t.equal(info.blocks.find((b) => b.opcode === 'studuinoLightSensor').blockType, 'reporter');
    t.end();
});

test('ポートのメニュー: 割り当てたポートだけを「部品 (ポート)」で出す', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    // 既定はロボットカーの配線
    t.same(ext.studuinoIrPhotoreflectorPorts(), [
        { text: 'infrared sensor (photoreflector) (A4)', value: 'A4' },
        { text: 'infrared sensor (photoreflector) (A5)', value: 'A5' },
    ]);
    setStuduinoSettings(runtime, { mode: 'studuino', ports: { A6: 'light_sensor', A3: 'light_sensor' } });
    t.same(ext.studuinoLightSensorPorts(), [
        { text: 'light sensor (A3)', value: 'A3' },
        { text: 'light sensor (A6)', value: 'A6' },
    ]);
    // 割り当てが無いときも空にしない（値は空）
    t.same(ext.studuinoBuzzerPorts(), [{ text: 'buzzer', value: '' }]);
    t.end();
});

test('Studuino モードのブラウザでは、Studuino モードの練習用の基板を動かす（はじめは 0 / 偽）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'studuino', ports: normalizeSettings(null).ports });
    // 既定の配線: A6 = 光センサー・A2 = タッチセンサー・A0 = LED
    t.equal(ext.studuinoLightSensor({ PORT: 'A6' }), 0);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), false);
    t.equal(ext.studuinoLed({ PORT: 'A0', STATE: 'on' }), undefined);
    const led = ext.getStuduinoPracticeState().ports.find((p) => p.port === 'A0');
    t.same(led, { port: 'A0', part: 'led', on: true });
    ext.setStuduinoPracticeInput('A6', 512);
    t.equal(ext.studuinoLightSensor({ PORT: 'A6' }), 512);
    ext.setStuduinoPracticeInput('A2', true);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), true);
    t.equal(ext.studuinoServoReserve({ PORT: 'D9', ANGLE: 90 }), undefined);
    t.equal(ext.studuinoServoMoveReservedIn({ SECS: 1 }), undefined);
    t.end();
});

test('通常モードのブラウザでは、部品のブロックを通常の練習用の基板に写す（#3033 R9）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    const state = () => ext.getPracticeBoardState();
    // LED
    ext.studuinoLed({ PORT: 'A0', STATE: 'on' });
    t.equal(state().leds.A0, true);
    // DC モーター: 速さは %。回っているあいだに速さを変えると、すぐ変わる
    ext.studuinoDcMotorSpeed({ PORT: 'M1', SPEED: 80 });
    ext.studuinoDcMotorDirection({ PORT: 'M1', DIRECTION: 'reverse' });
    t.same(state().motors.M1, { direction: 'reverse', speed: 80 });
    ext.studuinoDcMotorSpeed({ PORT: 'M1', SPEED: 30 });
    t.equal(state().motors.M1.speed, 30);
    ext.studuinoDcMotorStop({ PORT: 'M1', MODE: 'brake' });
    t.equal(state().motors.M1.direction, 'stop');
    // アーム（D10）は通常のブロックのアームと同じ角度
    ext.studuinoServo({ PORT: 'D10', ANGLE: 45 });
    t.equal(ext.practiceBoard.armDegree, 45);
    // センサー: 通常の基板の値を読む。タッチは 0 = 押した
    ext.setPracticeSensorValue('A6', 512);
    t.equal(ext.studuinoLightSensor({ PORT: 'A6' }), 512);
    ext.setPracticeSensorValue('A2', 1);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), false);
    ext.setPracticeSensorValue('A2', 0);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), true);
    // 通常の基板に無い部品・ポートは何もしない
    t.equal(ext.studuinoServo({ PORT: 'D9', ANGLE: 10 }), undefined);
    t.equal(ext.studuinoLed({ PORT: 'A3', STATE: 'on' }), undefined);
    t.notOk(Object.prototype.hasOwnProperty.call(state().leds, 'A3'));
    // Studuino モードの練習用の基板は動かさない
    t.notOk(ext.getStuduinoPracticeState().ports.find((p) => p.port === 'A0').on);
    t.end();
});

test('paletteBlocks: 割り当てた部品のブロックだけ・予約のブロックはサーボモーターが 1 つでも出す', (t) => {
    const one = normalizeSettings({ version: 1, mode: 'studuino', ports: { D9: 'servo_motor', A0: 'led' } });
    t.same(
        studuinoBlocks.paletteBlocks(one).map((b) => b.opcode),
        [
            'studuinoServo',
            'studuinoServoReserve',
            'studuinoServoMoveReserved',
            'studuinoServoMoveReservedIn',
            'studuinoLed',
        ],
    );
    const two = normalizeSettings({ version: 1, mode: 'studuino', ports: { D9: 'servo_motor', D10: 'servo_motor' } });
    t.same(
        studuinoBlocks.paletteBlocks(two).map((b) => [b.opcode, b.ports, b.hasPort]),
        [
            ['studuinoServo', ['D9', 'D10'], true],
            ['studuinoServoReserve', ['D9', 'D10'], true],
            ['studuinoServoMoveReserved', ['D9', 'D10'], false],
            ['studuinoServoMoveReservedIn', ['D9', 'D10'], false],
        ],
    );
    t.same(studuinoBlocks.paletteBlocks(normalizeSettings({ version: 1, ports: {} })), []);
    t.same(studuinoBlocks.portMenuItems(one, 'led', formatMessage), [{ text: 'LED (A0)', value: 'A0' }]);
    t.end();
});

test('[ポート] のメニューに、割り当てていないが作品で使っているポートも部品の名前つきで足す（#3153）', (t) => {
    const settings = normalizeSettings({ version: 1, mode: 'studuino', ports: { A0: 'buzzer' } });
    t.same(studuinoBlocks.portMenuItems(settings, 'buzzer', formatMessage, ['A3', 'A0']), [
        { text: 'buzzer (A0)', value: 'A0' },
        { text: 'buzzer (A3)', value: 'A3' },
    ]);
    const none = normalizeSettings({ version: 1, ports: {} });
    t.same(studuinoBlocks.portMenuItems(none, 'buzzer', formatMessage, ['A3']), [
        { text: 'buzzer (A3)', value: 'A3' },
    ]);
    const runtime = {
        targets: [
            {
                isOriginal: true,
                blocks: {
                    _blocks: {
                        a: {
                            opcode: 'smalrubotS1_studuinoBuzzerOn',
                            fields: { PORT: { name: 'PORT', value: 'A3' } },
                        },
                        b: {
                            opcode: 'smalrubotS1_studuinoBuzzerOff',
                            fields: { PORT: { name: 'PORT', value: 'A3' } },
                        },
                        c: { opcode: 'smalrubotS1_studuinoLed', fields: { PORT: { name: 'PORT', value: 'A1' } } },
                    },
                },
            },
            { isOriginal: false, blocks: { _blocks: {} } },
        ],
    };
    t.same(studuinoBlocks.usedPortsForPart(runtime, 'buzzer'), ['A3']);
    t.same(studuinoBlocks.usedPortsForPart(runtime, 'led'), ['A1']);
    t.end();
});

test('つないだ実機（通常モード）: 部品のブロックの速さ（%）は 0〜255 に変えて送る（#3033 R8）', (t) => {
    const StuduinoPartsDevice = require('../../src/extensions/scratch3_smalrubot_s1/studuino-parts-device');
    const { speedToPower } = require('../../src/extensions/scratch3_smalrubot_s1/studuino-mode-practice');
    const calls = [];
    const smalrubot = {
        connectCount: 0,
        layout: { servo: 'D10' },
        dcMotorPowerRatios: { left: 50, right: 50 },
        setMotorSpeed(position, ratio) {
            this.dcMotorPowerRatios[position] = ratio;
        },
        writeCommand: (...args) => {
            calls.push(args);
            return Promise.resolve();
        },
    };
    const runtime = createRuntime();
    // 通常モードは、設定で M1 を外していても決まったポートで動かす
    setStuduinoSettings(runtime, { mode: 'normal', ports: { A3: 'led' } });
    const device = new StuduinoPartsDevice(smalrubot, runtime);
    return device
        .dcMotorSpeed('M1', 100)
        .then(() => device.dcMotorSpeed('M1', 50))
        .then(() => device.dcMotorSpeed('M1', 150))
        .then(() => device.led('A3', 'on'))
        .then(() => {
            t.same(
                calls.map((c) => c[2]),
                [255, 128, 255],
            );
            t.equal(speedToPower(0), 0);
            t.equal(speedToPower('x'), 0);
            t.equal(speedToPower(-10), 0);
            t.end();
        });
});

test('つないだ実機: 速さは通常のブロックと共有し、向きを送る前にいまの速さを送る（既定は 50% = 128・#3173）', (t) => {
    const StuduinoPartsDevice = require('../../src/extensions/scratch3_smalrubot_s1/studuino-parts-device');
    const calls = [];
    const smalrubot = {
        connectCount: 0,
        layout: { servo: 'D10' },
        // 実機（index.js の SmalrubotS1）のはじめの速さ
        dcMotorPowerRatios: { left: 50, right: 50 },
        setMotorSpeed(position, ratio) {
            this.dcMotorPowerRatios[position] = ratio;
        },
        writeCommand: (...args) => {
            calls.push(args);
            return Promise.resolve();
        },
    };
    const runtime = createRuntime();
    setStuduinoSettings(runtime, { mode: 'normal', ports: {} });
    const device = new StuduinoPartsDevice(smalrubot, runtime);
    const names = () => calls.map((c) => `${c[0]}:${c[2]}`);
    return device
        .dcMotorDirection('M1', 'reverse')
        .then(() => {
            // 速さを決めずに向きだけを送ると、既定の 50%（128）で回る
            t.same(names(), ['dc_motor_power:128', 'dc_motor_control:1']);
            calls.length = 0;
            // 部品のブロックで決めた速さは、通常のブロックの右の速さにもなる（通常の練習用の基板と同じ）
            return device.dcMotorSpeed('M2', 80).then(() => device.dcMotorDirection('M2', 'normal'));
        })
        .then(() => {
            t.same(names(), ['dc_motor_power:204', 'dc_motor_power:204', 'dc_motor_control:0']);
            t.same(smalrubot.dcMotorPowerRatios, { left: 50, right: 80 });
            calls.length = 0;
            // 通常のブロックで決めた速さ（「左の DC モーターの速度を 30 % にする」）で、部品のブロックも回る
            smalrubot.setMotorSpeed('left', 30);
            return device.dcMotorDirection('M1', 'normal');
        })
        .then(() => {
            t.same(names(), ['dc_motor_power:77', 'dc_motor_control:0']);
            t.end();
        });
});

/**
 * 命令の記録の項目から、seq と t を除いたもの（比べやすくする）。
 * @param {object} ext - 拡張機能
 * @returns {Array<object>} 記録
 */
const logOf = (ext) =>
    ext.getCommandLog().map((entry) => {
        const copy = { ...entry };
        delete copy.seq;
        delete copy.t;
        return copy;
    });

test('命令の記録: 通常モードのブラウザでは、部品のブロックも通常のブロックと同じ形で残す（#3063）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    ext.studuinoLed({ PORT: 'A0', STATE: 'on' });
    ext.studuinoLed({ PORT: 'A1', STATE: 'off' });
    // 速さを変えるだけのブロックは、通常のブロックと同じく残さない
    ext.studuinoDcMotorSpeed({ PORT: 'M1', SPEED: 80 });
    ext.studuinoDcMotorDirection({ PORT: 'M1', DIRECTION: 'reverse' });
    // 速さを決めていない M2 は既定の速さ（%）
    ext.studuinoDcMotorDirection({ PORT: 'M2', DIRECTION: 'normal' });
    ext.studuinoDcMotorStop({ PORT: 'M1', MODE: 'brake' });
    ext.studuinoDcMotorStop({ PORT: 'M2', MODE: 'coast' });
    ext.studuinoServo({ PORT: 'D10', ANGLE: 45.4 });
    ext.setPracticeSensorValue('A6', 512);
    t.equal(ext.studuinoLightSensor({ PORT: 'A6' }), 512);
    ext.setPracticeSensorValue('A2', 0);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), true);
    ext.setPracticeSensorValue('A2', 1);
    t.equal(ext.studuinoTouchSensorPressed({ PORT: 'A2' }), false);
    t.same(logOf(ext), [
        { board: 'practice', kind: 'led', port: 'A0', value: 'on' },
        { board: 'practice', kind: 'led', port: 'A1', value: 'off' },
        { board: 'practice', kind: 'motor', port: 'M1', value: 'reverse', speed: 80 },
        { board: 'practice', kind: 'motor', port: 'M2', value: 'normal', speed: 50 },
        { board: 'practice', kind: 'motor', port: 'M1', value: 'stop', speed: 0 },
        { board: 'practice', kind: 'motor', port: 'M2', value: 'stop', speed: 0 },
        { board: 'practice', kind: 'servo', port: 'D10', value: 45 },
        { board: 'practice', kind: 'sensorRead', port: 'A6', sensor: 'light', value: 512 },
        // タッチセンサーは通常のブロックと同じく 0 = 押した
        { board: 'practice', kind: 'sensorRead', port: 'A2', sensor: 'touch', value: 0 },
        { board: 'practice', kind: 'sensorRead', port: 'A2', sensor: 'touch', value: 1 },
    ]);
    t.end();
});

test('命令の記録: 割り当てていないポート・知らない値・ブザーは残さない（#3063）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    ext.studuinoLed({ PORT: 'A3', STATE: 'on' });
    ext.studuinoLed({ PORT: 'A6', STATE: 'on' }); // A6 は光センサー
    ext.studuinoLed({ PORT: 'A0', STATE: 'blink' });
    ext.studuinoDcMotorDirection({ PORT: 'M1', DIRECTION: 'sideways' });
    ext.studuinoDcMotorStop({ PORT: 'M1', MODE: 'jump' });
    ext.studuinoServo({ PORT: 'D9', ANGLE: 10 });
    ext.studuinoBuzzerOn({ PORT: 'A3', PITCH: 440 });
    ext.studuinoTemperatureSensor({ PORT: 'A3' });
    t.same(logOf(ext), []);
    t.end();
});

test('命令の記録: Studuino モードでは、ほかのポートの部品と、予約したサーボモーターも残す（#3063）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, {
        mode: 'studuino',
        ports: {
            D9: 'servo_motor',
            D10: 'servo_motor',
            A3: 'led',
            A4: 'temperature_sensor',
            A2: 'push_switch',
        },
    });
    ext.studuinoLed({ PORT: 'A3', STATE: 'on' });
    ext.studuinoServoReserve({ PORT: 'D9', ANGLE: 30 });
    ext.studuinoServoReserve({ PORT: 'D10', ANGLE: 120 });
    ext.studuinoServoMoveReserved({});
    ext.setStuduinoPracticeInput('A4', 300);
    t.equal(ext.studuinoTemperatureSensor({ PORT: 'A4' }), 300);
    ext.setStuduinoPracticeInput('A2', true);
    t.equal(ext.studuinoButtonPressed({ PORT: 'A2' }), true);
    t.same(logOf(ext), [
        { board: 'practice', kind: 'led', port: 'A3', value: 'on' },
        { board: 'practice', kind: 'servo', port: 'D9', value: 30 },
        { board: 'practice', kind: 'servo', port: 'D10', value: 120 },
        { board: 'practice', kind: 'sensorRead', port: 'A4', sensor: 'temperature', value: 300 },
        { board: 'practice', kind: 'sensorRead', port: 'A2', sensor: 'button', value: 0 },
    ]);
    t.end();
});

test('命令の記録: M 秒で動かすあいだは、角度が変わったときだけ残す（#3063）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'studuino', ports: { D9: 'servo_motor' } });
    ext.studuinoServo({ PORT: 'D9', ANGLE: 0 });
    ext.studuinoServoReserve({ PORT: 'D9', ANGLE: 10 });
    let elapsed = 0;
    const util = { stackFrame: {}, yield: () => {} };
    ext.studuinoServoMoveReservedIn({ SECS: 1 }, util);
    // 時計を差しかえて、いくつかのフレームを動かす
    util.stackFrame.studuinoMove.timer = { timeElapsed: () => elapsed };
    [10, 20, 500, 520, 1000].forEach((ms) => {
        elapsed = ms;
        ext.studuinoServoMoveReservedIn({ SECS: 1 }, util);
    });
    t.same(
        logOf(ext).map((entry) => entry.value),
        [0, 5, 10],
        '0（はじめ）・5（途中）・10（終わり）。0 のまま・5 のままのフレームは残さない',
    );
    t.end();
});

test('命令の記録: M 秒で動かす最後の角度は、変わらなくても残す（通常のブロックと同じ・#3063）', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'studuino', ports: { D9: 'servo_motor' } });
    ext.studuinoServo({ PORT: 'D9', ANGLE: 10 });
    // いまと同じ角度へ M 秒で動かす
    ext.studuinoServoReserve({ PORT: 'D9', ANGLE: 10 });
    let elapsed = 0;
    const util = { stackFrame: {}, yield: () => {} };
    ext.studuinoServoMoveReservedIn({ SECS: 1 }, util);
    util.stackFrame.studuinoMove.timer = { timeElapsed: () => elapsed };
    [500, 1000].forEach((ms) => {
        elapsed = ms;
        ext.studuinoServoMoveReservedIn({ SECS: 1 }, util);
    });
    t.same(
        logOf(ext).map((entry) => entry.value),
        [10, 10],
        '10（はじめ）・10（終わり）。途中の 10 のままのフレームは残さない',
    );
    t.end();
});
