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

test('getInfo: 入出力の設定を変えると、出す部品のブロックとポートの既定が変わる', (t) => {
    const runtime = createRuntime();
    const ext = new SmalrubotS1Blocks(runtime);
    setStuduinoSettings(runtime, { mode: 'normal', ports: { A3: 'buzzer', A1: 'buzzer' } });
    const blocks = ext.getInfo().blocks.filter((b) => OPCODES.includes(b.opcode));
    t.same(
        blocks.filter((b) => !b.hideFromPalette).map((b) => b.opcode),
        ['studuinoBuzzerOn', 'studuinoBuzzerOff'],
    );
    t.equal(blocks.find((b) => b.opcode === 'studuinoBuzzerOn').arguments.PORT.defaultValue, 'A1');
    // 何も割り当てていなければ区切りも出さない
    setStuduinoSettings(runtime, { mode: 'normal', ports: {} });
    const info = ext.getInfo();
    t.notOk(info.blocks.includes('---'));
    t.ok(info.blocks.filter((b) => OPCODES.includes(b.opcode)).every((b) => b.hideFromPalette));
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

test('ブラウザでは練習用の基板を動かす（はじめは 0 / 偽）', (t) => {
    const ext = new SmalrubotS1Blocks(createRuntime());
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
