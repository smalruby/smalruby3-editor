const test = require('tap').test;
const minilog = require('minilog');
// Suppress debug and info logs during tests
minilog.suggest.deny('vm', 'debug');
minilog.suggest.deny('vm', 'info');

const SmalrubotS1Blocks = require('../../src/extensions/scratch3_smalrubot_s1/index.js');
const vmLog = require('../../src/util/log');

/**
 * Create a mock runtime for testing
 * @returns {object} Mock runtime
 */
const createMockRuntime = () => {
    const runtime = {
        registerPeripheralExtension: () => {},
        on: () => {},
        emit: (event, data) => {
            runtime.lastEmittedEvent = event;
            runtime.lastEmittedData = data;
        },
        constructor: {
            PERIPHERAL_LIST_UPDATE: 'PERIPHERAL_LIST_UPDATE',
            PERIPHERAL_CONNECTED: 'PERIPHERAL_CONNECTED',
            PERIPHERAL_DISCONNECTED: 'PERIPHERAL_DISCONNECTED',
            PERIPHERAL_CONNECTION_LOST_ERROR: 'PERIPHERAL_CONNECTION_LOST_ERROR',
            PERIPHERAL_REQUEST_ERROR: 'PERIPHERAL_REQUEST_ERROR',
        },
    };
    return runtime;
};

/**
 * Create a mock serial port with configurable behavior
 * @param {object} options - Configuration options
 * @param {boolean} options.closeThrows - Whether close() should throw an error
 * @returns {object} Mock serial port
 */
const createMockSerialPort = ({ closeThrows = false } = {}) => {
    const mockReader = {
        cancel: () => Promise.resolve(),
        read: () => new Promise(() => {}), // Never resolves
    };

    const mockWriter = {
        close: () => Promise.resolve(),
        write: () => Promise.resolve(),
    };

    const mockPort = {
        open: () => Promise.resolve(),
        close: () => {
            if (closeThrows) {
                return Promise.reject(new Error('InvalidStateError: The port is already closed'));
            }
            return Promise.resolve();
        },
        readable: {
            getReader: () => mockReader,
        },
        writable: {
            getWriter: () => mockWriter,
        },
    };

    return mockPort;
};

test('Smalrubot S1 Blocks', (t) => {
    // Mock Web Serial API
    // Use global._mockNavigator to avoid Navigator object conversion in Node.js
    const mockNavigator = {
        serial: {
            requestPort: () => Promise.resolve(createMockSerialPort()),
        },
    };

    global._mockNavigator = mockNavigator;

    t.test('constructor', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        st.type(blocks, SmalrubotS1Blocks);
        st.ok(blocks.smalrubot);
        st.end();
    });

    t.test('getInfo', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const info = blocks.getInfo();
        st.equal(info.id, 'smalrubotS1');
        st.equal(info.name, 'ArtecRobo');
        st.ok(info.blocks.length > 0);
        st.equal(info.showStatusButton, true);
        st.end();
    });

    t.test('disconnect handles errors gracefully', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;

        // Set up smalrubot in a connected state with a port that throws on close
        smalrubot.serialPort = createMockSerialPort({ closeThrows: true });
        smalrubot.reader = {
            cancel: () => Promise.reject(new Error('Reader already canceled')),
        };
        smalrubot.writer = {
            close: () => Promise.reject(new Error('Cannot close a ERRORED writable stream')),
        };
        smalrubot.connectionState = 'connected';

        // Perform disconnect
        return smalrubot
            .disconnect()
            .then(() => {
                // Verify state transitioned to disconnected despite errors
                st.equal(
                    smalrubot.connectionState,
                    'disconnected',
                    'should transition to disconnected state even when errors occur',
                );

                // Verify resources are cleaned up
                st.equal(smalrubot.serialPort, null, 'should set serialPort to null');
                st.equal(smalrubot.reader, null, 'should set reader to null');
                st.equal(smalrubot.writer, null, 'should set writer to null');

                // Verify PERIPHERAL_DISCONNECTED event was emitted
                st.equal(
                    mockRuntime.lastEmittedEvent,
                    'PERIPHERAL_DISCONNECTED',
                    'should emit PERIPHERAL_DISCONNECTED event',
                );

                st.end();
            })
            .catch((err) => {
                st.fail(`disconnect should not throw errors: ${err.message}`);
                st.end();
            });
    });

    t.test('disconnect from already disconnected state', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;

        // Already in disconnected state
        smalrubot.connectionState = 'disconnected';

        return smalrubot.disconnect().then(() => {
            st.equal(smalrubot.connectionState, 'disconnected', 'should remain in disconnected state');
            st.end();
        });
    });

    t.test('disconnect without serial port', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;

        // Set connected state but no serial port (edge case)
        smalrubot.connectionState = 'connected';
        smalrubot.serialPort = null;

        return smalrubot.disconnect().then(() => {
            st.equal(smalrubot.connectionState, 'disconnected', 'should transition to disconnected state');
            st.end();
        });
    });

    t.test('disconnect cleans up all resources', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;

        // Set up smalrubot in a connected state
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.reader = {
            cancel: () => Promise.resolve(),
        };
        smalrubot.writer = {
            close: () => Promise.resolve(),
        };
        smalrubot.writing = true;
        smalrubot.writeQueue = ['data1', 'data2'];
        smalrubot.connectionState = 'connected';

        return smalrubot.disconnect().then(() => {
            st.equal(smalrubot.serialPort, null, 'should clear serialPort');
            st.equal(smalrubot.reader, null, 'should clear reader');
            st.equal(smalrubot.writer, null, 'should clear writer');
            st.equal(smalrubot.writing, false, 'should reset writing flag');
            st.same(smalrubot.writeQueue, [], 'should clear writeQueue');
            st.equal(smalrubot.connectionState, 'disconnected', 'should transition to disconnected state');
            st.end();
        });
    });

    t.test('connectDirect sets serial port and calls connect', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;
        const mockPort = createMockSerialPort();

        let connectCalled = false;
        smalrubot.connect = () => {
            connectCalled = true;
            st.equal(smalrubot.serialPort, mockPort, 'serialPort should be set before connect');
            st.equal(smalrubot.connectionState, 'scanned', 'state should be scanned before connect');
            smalrubot.setConnectionState('connected');
            return Promise.resolve();
        };

        return blocks.connectDirect(mockPort).then(() => {
            st.ok(connectCalled, 'should call connect');
            st.equal(smalrubot.serialPort, mockPort, 'should set serial port');
            st.equal(smalrubot.connectionState, 'connected', 'should be in connected state');
            st.end();
        });
    });

    t.test('connectDirect disconnects first when not in disconnected state', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;
        const mockPort = createMockSerialPort();

        let disconnectCalled = false;
        const originalDisconnect = smalrubot.disconnect.bind(smalrubot);
        smalrubot.disconnect = () => {
            disconnectCalled = true;
            return originalDisconnect();
        };

        smalrubot.connect = () => {
            smalrubot.setConnectionState('connected');
            return Promise.resolve();
        };

        // Simulate already-connected state
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.connectionState = 'connected';

        return blocks.connectDirect(mockPort).then(() => {
            st.ok(disconnectCalled, 'should disconnect first');
            st.equal(smalrubot.serialPort, mockPort, 'should set new serial port after disconnect');
            st.equal(smalrubot.connectionState, 'connected', 'should be in connected state');
            st.end();
        });
    });

    t.test('connectDirect propagates connect errors', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        const smalrubot = blocks.smalrubot;
        const mockPort = createMockSerialPort();

        smalrubot.connect = () => Promise.reject(new Error('Connection failed'));

        return blocks.connectDirect(mockPort).then(
            () => {
                st.fail('should reject');
                st.end();
            },
            (err) => {
                st.match(err.message, /Connection failed/, 'should propagate the error');
                st.end();
            },
        );
    });

    t.test('connectDirect rejects when smalrubot is not initialized', (st) => {
        const mockRuntime = createMockRuntime();
        const blocks = new SmalrubotS1Blocks(mockRuntime);
        blocks.smalrubot = null;
        const mockPort = createMockSerialPort();

        return blocks.connectDirect(mockPort).then(
            () => {
                st.fail('should reject');
                st.end();
            },
            (err) => {
                st.ok(err, 'should reject with an error');
                st.end();
            },
        );
    });

    // #2189: menu values are saved in sb3 files. Only add values; never rename or remove them.
    t.test('menus keep the saved names and values', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const info = blocks.getInfo();
        // Studuino モードのメニュー（#2216・studuino で始まる）は別に検査する（studuino_blocks.js）
        st.same(
            Object.keys(info.menus)
                .filter((name) => !name.startsWith('studuino'))
                .sort(),
            ['actions', 'motorDirections', 'motors', 'positions', 'sensorPositions'],
        );
        const values = (name) => info.menus[name].items.map((item) => item.value);
        st.same(values('actions').sort(), ['backward', 'forward', 'left', 'right', 'stop']);
        st.same(values('positions').sort(), ['left', 'right']);
        st.same(values('motors'), ['M1', 'M2']);
        st.same(values('motorDirections'), ['normal', 'reverse', 'stop']);
        ['left', 'right', 'touch', 'light', 'sound'].forEach((value) => {
            st.ok(values('sensorPositions').includes(value), `sensorPositions keeps "${value}"`);
        });
        st.ok(values('sensorPositions').includes('ir_a4'), 'sensorPositions has "ir_a4"');
        st.ok(values('sensorPositions').includes('ir_a5'), 'sensorPositions has "ir_a5"');
        st.end();
    });

    t.test('blocks keep the order of Smalrubot S1 and add the DC motor blocks', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const info = blocks.getInfo();
        // 通常のブロック（役割で部品を指すもの）。部品のブロック（studuino*）は区切りのあとに続く（#2817）
        const opcodes = info.blocks
            .filter((b) => typeof b === 'object' && !b.opcode.startsWith('studuino'))
            .map((b) => b.opcode);
        st.equal(info.blocks[opcodes.length], '---', 'the part blocks follow a separator');
        st.same(opcodes, [
            'action',
            'actionAndStopAfter',
            'bendArm',
            'getSensorValue',
            'turnLedOn',
            'turnLedOff',
            'getMotorSpeed',
            'setMotorSpeed',
            'controlMotor',
            'controlMotorAndStopAfter',
            'setArmCalibration',
        ]);
        st.notOk(
            info.blocks.some((b) => b.blockType === 'label'),
            'no heading',
        );
        st.end();
    });

    t.test('getSensorValue reads the same port for old and new values', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const calls = [];
        blocks.smalrubot.readCommand = (commandName, pin) => {
            calls.push([commandName, pin]);
            return Promise.resolve('12');
        };
        const cases = [
            ['left', 'get_ir_photoreflector_value', 4],
            ['ir_a4', 'get_ir_photoreflector_value', 4],
            ['right', 'get_ir_photoreflector_value', 5],
            ['ir_a5', 'get_ir_photoreflector_value', 5],
            ['touch', 'get_touch_sensor_value', 2],
            ['light', 'get_light_sensor_value', 6],
            ['sound', 'get_sound_sensor_value', 7],
        ];
        return Promise.all(cases.map(([position]) => blocks.smalrubot.getSensorValue(position))).then((results) => {
            st.same(
                results,
                cases.map(() => 12),
            );
            st.same(
                calls,
                cases.map(([, commandName, pin]) => [commandName, pin]),
            );
            st.end();
        });
    });

    // #2189: a project saved before the rename (old menu values) opens with the same blocks and values.
    t.test('a saved project with the old menu values opens unchanged', (st) => {
        const Runtime = require('../../src/engine/runtime');
        const sb3 = require('../../src/serialization/sb3');
        const block = (opcode, extra) =>
            Object.assign(
                { opcode, next: null, parent: null, inputs: {}, fields: {}, shadow: false, topLevel: false },
                extra,
            );
        const blocks = {
            sensor: block('smalrubotS1_getSensorValue', {
                topLevel: true,
                x: 0,
                y: 0,
                inputs: { POSITION: [1, 'sensorMenu'] },
            }),
            sensorMenu: block('smalrubotS1_menu_sensorPositions', {
                parent: 'sensor',
                shadow: true,
                fields: { sensorPositions: ['left', null] },
            }),
            act: block('smalrubotS1_action', {
                topLevel: true,
                x: 0,
                y: 100,
                inputs: { ACTION: [1, 'actMenu'] },
            }),
            actMenu: block('smalrubotS1_menu_actions', {
                parent: 'act',
                shadow: true,
                fields: { actions: ['backward', null] },
            }),
            led: block('smalrubotS1_turnLedOn', {
                topLevel: true,
                x: 0,
                y: 200,
                inputs: { POSITION: [1, 'ledMenu'] },
            }),
            ledMenu: block('smalrubotS1_menu_positions', {
                parent: 'led',
                shadow: true,
                fields: { positions: ['right', null] },
            }),
        };
        const project = {
            targets: [
                {
                    isStage: true,
                    name: 'Stage',
                    variables: {},
                    lists: {},
                    broadcasts: {},
                    blocks: {},
                    comments: {},
                    currentCostume: 0,
                    costumes: [],
                    sounds: [],
                    volume: 100,
                },
                {
                    isStage: false,
                    name: 'Sprite1',
                    variables: {},
                    lists: {},
                    broadcasts: {},
                    blocks,
                    comments: {},
                    currentCostume: 0,
                    costumes: [],
                    sounds: [],
                    volume: 100,
                    visible: true,
                    x: 0,
                    y: 0,
                    size: 100,
                    direction: 90,
                    draggable: false,
                    rotationStyle: 'all around',
                },
            ],
            monitors: [],
            extensions: ['smalrubotS1'],
            meta: { semver: '3.0.0' },
        };
        // Deserialize directly (no costume assets are needed to check the blocks).
        const runtime = new Runtime();
        return sb3.deserialize(project, runtime).then(({ targets, extensions }) => {
            st.ok(extensions.extensionIDs.has('smalrubotS1'), 'the extension is required by the project');
            const sprite = targets.find((target) => !target.isStage);
            const loaded = sprite.blocks._blocks;
            st.equal(loaded.sensor.opcode, 'smalrubotS1_getSensorValue');
            st.equal(loaded.sensorMenu.opcode, 'smalrubotS1_menu_sensorPositions');
            st.equal(loaded.sensorMenu.fields.sensorPositions.value, 'left');
            st.equal(loaded.actMenu.fields.actions.value, 'backward');
            st.equal(loaded.ledMenu.fields.positions.value, 'right');

            // ... and every saved value is still a value of the extension's menus.
            const info = new SmalrubotS1Blocks(createMockRuntime()).getInfo();
            const has = (menu, value) => info.menus[menu].items.some((item) => item.value === value);
            st.ok(has('sensorPositions', 'left'));
            st.ok(has('actions', 'backward'));
            st.ok(has('positions', 'right'));
            st.end();
        });
    });

    // #2191: the practice board (no real board connected).
    const PRACTICE_EVENT = 'STUDUINO_PRACTICE_BOARD_STATE';

    /**
     * A runtime that records every event it sends.
     * @returns {object} Mock runtime with `events`.
     */
    const createRecordingRuntime = () => {
        const runtime = createMockRuntime();
        runtime.events = [];
        runtime.emit = (event, data) => {
            runtime.events.push([event, data]);
            runtime.lastEmittedEvent = event;
            runtime.lastEmittedData = data;
        };
        return runtime;
    };

    /**
     * A util for blocks with a stack frame (bendArm, actionAndStopAfter).
     * @returns {object} Mock util.
     */
    const createUtil = () => ({
        stackFrame: {},
        yielded: 0,
        yield() {
            this.yielded++;
        },
    });

    /**
     * Put the real board in the connected state with a writer that records the serial messages.
     * @param {object} blocks - the extension.
     * @returns {Array<string>} - the serial messages written.
     */
    const connectWithRecordingWriter = (blocks) => {
        const smalrubot = blocks.smalrubot;
        const written = [];
        const decoder = new TextDecoder();
        smalrubot.writer = {
            write: (bytes) => {
                const message = decoder.decode(bytes);
                written.push(message);
                // The board answers a sensor read with "<pin>:<value>".
                const read = message.match(/^!6\d(\d\d)/);
                if (read) {
                    const pin = Number(read[1]);
                    smalrubot.sensorValues[pin] = { value: '77', updatedAt: Number(new Date()) + 1000 };
                }
                return Promise.resolve();
            },
            close: () => Promise.resolve(),
        };
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.armDegree = 90;
        smalrubot.setConnectionState('connected');
        return written;
    };

    t.test('practice board: the initial state', (st) => {
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        const expected = {
            mode: 'practice',
            leds: { A0: false, A1: false },
            motors: { M1: { direction: 'stop', speed: 50 }, M2: { direction: 'stop', speed: 50 } },
            servo: { D10: { degree: 90, calibration: 0 } },
            sensors: { A2: 0, A4: 0, A5: 0, A6: 0, A7: 0 },
            layout: {
                leds: { left: 'A0', right: 'A1' },
                motors: { left: 'M1', right: 'M2' },
                servo: 'D10',
                sensors: { touch: 'A2', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
            },
        };
        st.same(blocks.getPracticeBoardState(), expected);
        st.same(runtime.studuinoPracticeBoardState, expected, 'the latest state is kept on the runtime');
        st.equal(SmalrubotS1Blocks.PRACTICE_BOARD_STATE_EVENT, PRACTICE_EVENT);
        st.equal(blocks.isConnected(), false);
        st.end();
    });

    // #3033 (R2): the normal mode always uses the fixed ports of the robot car, whatever the port settings say.
    // The port settings are kept in the project for the Studuino mode.
    const CUSTOM_PORTS = {
        M1: 'dc_motor',
        D9: 'servo_motor',
        A1: 'light_sensor',
        A2: 'touch_sensor',
        A3: 'led',
        A4: 'ir_photoreflector',
        A5: 'led',
    };
    const withCustomPorts = (runtime, mode = 'normal') => {
        runtime.extensionStorage = { smalrubotS1: { version: 1, mode, ports: CUSTOM_PORTS } };
        return runtime;
    };
    const FIXED_LAYOUT = {
        leds: { left: 'A0', right: 'A1' },
        motors: { left: 'M1', right: 'M2' },
        servo: 'D10',
        sensors: { touch: 'A2', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
    };

    t.test('port settings: the practice board of the normal mode keeps the fixed ports', (st) => {
        const blocks = new SmalrubotS1Blocks(withCustomPorts(createRecordingRuntime()));
        const state = blocks.getPracticeBoardState();
        st.same(state.leds, { A0: false, A1: false });
        st.same(Object.keys(state.motors), ['M1', 'M2']);
        st.same(Object.keys(state.servo), ['D10']);
        st.same(state.layout, FIXED_LAYOUT);
        st.end();
    });

    t.test('port settings: the normal blocks use the fixed ports on the practice board', (st) => {
        const blocks = new SmalrubotS1Blocks(withCustomPorts(createRecordingRuntime()));
        blocks.setPracticeSensorValue('A6', 300);
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => {
                st.same(blocks.getPracticeBoardState().leds, { A0: true, A1: false });
                blocks.action({ ACTION: 'forward' });
                st.equal(blocks.getPracticeBoardState().motors.M2.direction, 'normal');
                return blocks.getSensorValue({ POSITION: 'light' });
            })
            .then((light) => {
                st.equal(light, 300);
                const ports = blocks.getCommandLog().map((entry) => `${entry.kind}:${entry.port}`);
                st.ok(ports.includes('led:A0'), 'the record uses the fixed LED port');
                st.ok(ports.includes('motor:M2'));
                st.ok(ports.includes('sensorRead:A6'));
                st.end();
            });
    });

    t.test('port settings: the sensor menu of the normal mode shows the fixed ports', (st) => {
        const blocks = new SmalrubotS1Blocks(withCustomPorts(createMockRuntime()));
        const items = blocks.getInfo().menus.sensorPositions.items;
        const text = (value) => items.find((item) => item.value === value).text;
        st.equal(text('light'), 'light sensor (A6)');
        st.equal(text('ir_a5'), 'infrared sensor (photoreflector) (A5)');
        st.equal(text('sound'), 'sound sensor (A7)');
        st.end();
    });

    t.test('port settings: switching to the Studuino mode and back keeps the normal board fixed', (st) => {
        const handlers = {};
        const runtime = createRecordingRuntime();
        runtime.on = (event, handler) => {
            (handlers[event] = handlers[event] || []).push(handler);
        };
        const blocks = new SmalrubotS1Blocks(runtime);
        withCustomPorts(runtime);
        handlers.STUDUINO_SETTINGS_CHANGED.forEach((handler) => handler());
        st.same(blocks.getPracticeBoardState().layout, FIXED_LAYOUT, 'the normal mode is fixed');
        withCustomPorts(runtime, 'studuino');
        handlers.STUDUINO_SETTINGS_CHANGED.forEach((handler) => handler());
        // the Studuino mode's practice board shows the port settings
        st.same(
            blocks
                .getStuduinoPracticeState()
                .ports.map((p) => p.port)
                .sort(),
            Object.keys(CUSTOM_PORTS).sort(),
        );
        withCustomPorts(runtime);
        handlers.STUDUINO_SETTINGS_CHANGED.forEach((handler) => handler());
        st.same(blocks.getPracticeBoardState().layout, FIXED_LAYOUT, 'back to the fixed ports');
        st.end();
    });

    t.test('port settings: the real board in the normal mode gets the fixed ports ready', (st) => {
        const blocks = new SmalrubotS1Blocks(withCustomPorts(createRecordingRuntime()));
        const written = connectWithRecordingWriter(blocks);
        return blocks.smalrubot
            .initPorts()
            .then(() => {
                st.notOk(written.includes('!2503001.'), 'A3 is not made an LED');
                st.notOk(written.includes('!2304000.'), 'D9 is not made a servo');
                written.length = 0;
                return blocks.turnLedOn({ POSITION: 'left' });
            })
            .then(() => {
                st.same(written, ['!5100001.'], 'the left LED is A0');
                written.length = 0;
                return blocks.smalrubot.bendArm(45);
            })
            .then(() => {
                st.same(written, ['!4405045.'], 'the arm is D10');
                st.end();
            });
    });

    t.test('part blocks: while connected in the normal mode, they write the firmware commands (M4)', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        const before = blocks.getStuduinoPracticeState();
        return Promise.resolve()
            .then(() => blocks.studuinoDcMotorSpeed({ PORT: 'M2', SPEED: 300 }))
            .then(() => blocks.studuinoDcMotorDirection({ PORT: 'M2', DIRECTION: 'reverse' }))
            .then(() => blocks.studuinoDcMotorStop({ PORT: 'M1', MODE: 'brake' }))
            .then(() => blocks.studuinoDcMotorStop({ PORT: 'M1', MODE: 'coast' }))
            .then(() => blocks.studuinoServo({ PORT: 'D10', ANGLE: 45.4 }))
            .then(() => blocks.studuinoLed({ PORT: 'A1', STATE: 'on' }))
            .then(() => blocks.studuinoLed({ PORT: 'A1', STATE: 'off' }))
            .then(() => {
                st.same(written, [
                    '!4201255.', // M2 speed (300 % is clamped to 100 % = 255)
                    '!4201255.', // M2 speed again before the direction, as the normal blocks do (#3173)
                    '!4301001.', // M2 reverse
                    '!4300002.', // M1 brake
                    '!4300003.', // M1 coast
                    '!4405045.', // D10 servo
                    '!5101001.', // A1 LED on
                    '!5101000.', // A1 LED off
                ]);
                st.equal(blocks.smalrubot.armDegree, 45, 'the arm of the normal blocks is the same servo');
                st.equal(
                    blocks.smalrubot.dcMotorPowerRatios.right,
                    100,
                    'the speed is shared with the normal blocks',
                );
                written.length = 0;
                return blocks.studuinoLightSensor({ PORT: 'A6' });
            })
            .then((value) => {
                st.equal(value, 77);
                st.same(written, ['!6206000.']);
                written.length = 0;
                return blocks.studuinoIrPhotoreflector({ PORT: 'A5' });
            })
            .then((value) => {
                st.equal(value, 77);
                st.same(written, ['!6405000.']);
                written.length = 0;
                return blocks.studuinoTouchSensorPressed({ PORT: 'A2' });
            })
            .then((pressed) => {
                st.equal(pressed, false, '77 is not 0 (released)');
                st.same(written, ['!6102000.']);
                st.same(blocks.getStuduinoPracticeState(), before, 'the practice board is not changed');
                st.end();
            });
    });

    t.test('part blocks: while connected, they are recorded in the command log as the real board (#3063)', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        connectWithRecordingWriter(blocks);
        blocks.clearCommandLog();
        return Promise.resolve()
            .then(() => blocks.studuinoLed({ PORT: 'A0', STATE: 'on' }))
            .then(() => blocks.studuinoDcMotorSpeed({ PORT: 'M2', SPEED: 80 }))
            .then(() => blocks.studuinoDcMotorDirection({ PORT: 'M2', DIRECTION: 'normal' }))
            .then(() => blocks.studuinoDcMotorStop({ PORT: 'M2', MODE: 'coast' }))
            .then(() => blocks.studuinoServo({ PORT: 'D10', ANGLE: 120 }))
            .then(() => blocks.studuinoLightSensor({ PORT: 'A6' }))
            .then(() => blocks.studuinoTouchSensorPressed({ PORT: 'A2' }))
            .then(() => {
                st.same(
                    blocks
                        .getCommandLog()
                        .map(({ board, kind, port, value, speed, sensor }) =>
                            JSON.parse(JSON.stringify({ board, kind, port, value, speed, sensor })),
                        ),
                    [
                        { board: 'device', kind: 'led', port: 'A0', value: 'on' },
                        { board: 'device', kind: 'motor', port: 'M2', value: 'normal', speed: 80 },
                        { board: 'device', kind: 'motor', port: 'M2', value: 'stop', speed: 0 },
                        { board: 'device', kind: 'servo', port: 'D10', value: 120 },
                        { board: 'device', kind: 'sensorRead', port: 'A6', sensor: 'light', value: 77 },
                        // 77 is not 0 (released)
                        { board: 'device', kind: 'sensorRead', port: 'A2', sensor: 'touch', value: 1 },
                    ],
                );
                st.end();
            });
    });

    t.test(
        'part blocks: in the Studuino mode, they are recorded as the practice board even while connected',
        (st) => {
            const runtime = createRecordingRuntime();
            runtime.extensionStorage = { smalrubotS1: { version: 1, mode: 'studuino', ports: { A3: 'led' } } };
            const blocks = new SmalrubotS1Blocks(runtime);
            connectWithRecordingWriter(blocks);
            blocks.clearCommandLog();
            blocks.studuinoLed({ PORT: 'A3', STATE: 'on' });
            st.same(
                blocks.getCommandLog().map(({ board, kind, port, value }) => ({ board, kind, port, value })),
                [{ board: 'practice', kind: 'led', port: 'A3', value: 'on' }],
            );
            st.end();
        },
    );

    t.test('part blocks: the servo of the arm follows the angle the normal blocks sent', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        return Promise.resolve()
            .then(() => blocks.studuinoServo({ PORT: 'D10', ANGLE: 60 }))
            .then(() => blocks.smalrubot.bendArm(30))
            .then(() => blocks.studuinoServo({ PORT: 'D10', ANGLE: 60 }))
            .then(() => blocks.studuinoServo({ PORT: 'D10', ANGLE: 60 }))
            .then(() => {
                // the second 60 is sent again because the arm moved to 30; the third is the same angle
                st.same(written, ['!4405060.', '!4405030.', '!4405060.']);
                st.end();
            });
    });

    t.test('part blocks: ports that are not assigned and commands the firmware lacks do nothing', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        return Promise.resolve()
            .then(() => blocks.studuinoLed({ PORT: 'A6', STATE: 'on' })) // A6 is the light sensor
            .then(() => blocks.studuinoServo({ PORT: 'D9', ANGLE: 10 })) // nothing on D9
            .then(() => blocks.studuinoBuzzerOn({ PORT: 'A0', PITCH: 440 }))
            .then(() => blocks.studuinoTemperatureSensor({ PORT: 'A7' }))
            .then((value) => {
                st.equal(value, 0);
                st.same(written, []);
                st.end();
            });
    });

    t.test('part blocks: in the normal mode, a port outside the fixed wiring does nothing', (st) => {
        const runtime = createRecordingRuntime();
        // the port settings (for the Studuino mode) have a button on A3, but the normal mode uses the fixed ports
        runtime.extensionStorage = { smalrubotS1: { version: 1, mode: 'normal', ports: { A3: 'push_switch' } } };
        const blocks = new SmalrubotS1Blocks(runtime);
        const written = connectWithRecordingWriter(blocks);
        return Promise.resolve(blocks.studuinoButtonPressed({ PORT: 'A3' })).then((pressed) => {
            st.equal(pressed, false);
            st.same(written, []);
            st.end();
        });
    });

    t.test('part blocks: reserved servos move on the real board', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        blocks.studuinoServoReserve({ PORT: 'D10', ANGLE: 170 });
        st.same(written, [], 'reserving does not move');
        blocks.studuinoServoMoveReserved({});
        const flush = () => new Promise((resolve) => setTimeout(resolve));
        const util = createUtil();
        let elapsed = 500;
        return flush()
            .then(() => {
                st.same(written, ['!4405170.']);
                written.length = 0;
                // M seconds: from the current angle little by little, and the same angle is not sent again
                blocks.studuinoServoReserve({ PORT: 'D10', ANGLE: 50 });
                blocks.studuinoServoMoveReservedIn({ SECS: 1 }, util);
                st.equal(util.yielded, 1);
                util.stackFrame.studuinoMove.timer = { timeElapsed: () => elapsed };
                blocks.studuinoServoMoveReservedIn({ SECS: 1 }, util);
                return flush();
            })
            .then(() => {
                blocks.studuinoServoMoveReservedIn({ SECS: 1 }, util);
                elapsed = 1000;
                blocks.studuinoServoMoveReservedIn({ SECS: 1 }, util);
                return flush();
            })
            .then(() => {
                st.same(written, ['!4405110.', '!4405050.']);
                st.end();
            });
    });

    t.test('part blocks: in the Studuino mode they drive the practice board even while connected', (st) => {
        const runtime = createRecordingRuntime();
        runtime.extensionStorage = { smalrubotS1: { version: 1, mode: 'studuino', ports: { A0: 'led' } } };
        const blocks = new SmalrubotS1Blocks(runtime);
        const written = connectWithRecordingWriter(blocks);
        blocks.studuinoLed({ PORT: 'A0', STATE: 'on' });
        st.same(written, []);
        st.same(
            blocks.getStuduinoPracticeState().ports.find((p) => p.port === 'A0'),
            {
                port: 'A0',
                part: 'led',
                on: true,
            },
        );
        st.end();
    });

    t.test('practice board: loading a project (a new one) puts the servo back, the green flag does not', (st) => {
        const runtime = createRecordingRuntime();
        const handlers = {};
        runtime.on = (event, handler) => {
            (handlers[event] = handlers[event] || []).push(handler);
        };
        const blocks = new SmalrubotS1Blocks(runtime);
        const fire = (event) => (handlers[event] || []).forEach((handler) => handler());
        return blocks.practiceBoard
            .bendArm(30)
            .then(() => blocks.practiceBoard.setArmCalibration(10))
            .then(() => {
                fire('PROJECT_START');
                st.same(blocks.getPracticeBoardState().servo, { D10: { degree: 30, calibration: 10 } }, 'flag');
                runtime.events.length = 0;
                fire('PROJECT_LOADED');
                st.same(blocks.getPracticeBoardState().servo, { D10: { degree: 90, calibration: 0 } });
                st.equal(blocks.practiceBoard.armDegree, 90, 'bendArm starts from the initial angle');
                st.ok(
                    runtime.events.some(([event]) => event === PRACTICE_EVENT),
                    'the state is sent',
                );
                st.end();
            });
    });

    t.test('loading a project (a new one) puts the motor speeds back to 50%, the green flag does not', (st) => {
        const runtime = createRecordingRuntime();
        const handlers = {};
        runtime.on = (event, handler) => {
            (handlers[event] = handlers[event] || []).push(handler);
        };
        const blocks = new SmalrubotS1Blocks(runtime);
        const fire = (event) => (handlers[event] || []).forEach((handler) => handler());
        // Make the real board too: it keeps its own speeds (#3183).
        const smalrubot = blocks.smalrubot;
        blocks.setMotorSpeed({ POSITION: 'left', SPEED: 100 });
        blocks.setMotorSpeed({ POSITION: 'right', SPEED: 10 });
        return blocks.practiceBoard
            .action('forward')
            .then(() => {
                fire('PROJECT_START');
                st.same(blocks.practiceBoard.dcMotorPowerRatios, { left: 100, right: 10 }, 'flag');
                st.same(smalrubot.dcMotorPowerRatios, { left: 100, right: 10 }, 'flag (real board)');
                return blocks.practiceBoard.stopAll();
            })
            .then(() => {
                runtime.events.length = 0;
                fire('PROJECT_LOADED');
                st.same(blocks.practiceBoard.dcMotorPowerRatios, { left: 50, right: 50 });
                st.same(smalrubot.dcMotorPowerRatios, { left: 50, right: 50 }, 'the real board too');
                st.same(
                    Object.values(blocks.getPracticeBoardState().motors).map((motor) => motor.speed),
                    [50, 50],
                    'the panel shows the first speed',
                );
                st.ok(
                    runtime.events.some(([event]) => event === PRACTICE_EVENT),
                    'the state is sent',
                );
                return blocks.practiceBoard.action('forward');
            })
            .then(() => {
                st.same(
                    Object.values(blocks.getPracticeBoardState().motors).map((motor) => motor.speed),
                    [50, 50],
                    'forward turns at the first speed',
                );
                st.end();
            });
    });

    t.test('practice board: LEDs turn on and off', (st) => {
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => {
                st.same(blocks.getPracticeBoardState().leds, { A0: true, A1: false });
                const [event, state] = runtime.events[runtime.events.length - 1];
                st.equal(event, PRACTICE_EVENT, 'a change is sent with the event');
                st.same(state.leds, { A0: true, A1: false });
                return blocks.turnLedOn({ POSITION: 'right' });
            })
            .then(() => blocks.turnLedOff({ POSITION: 'left' }))
            .then(() => {
                st.same(blocks.getPracticeBoardState().leds, { A0: false, A1: true });
                st.end();
            });
    });

    t.test('practice board: actions set the motor directions', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const directions = () => {
            const { motors } = blocks.getPracticeBoardState();
            return [motors.M1.direction, motors.M2.direction];
        };
        const cases = [
            ['forward', ['normal', 'normal']],
            ['backward', ['reverse', 'reverse']],
            ['left', ['reverse', 'normal']],
            ['right', ['normal', 'reverse']],
            ['stop', ['stop', 'stop']],
        ];
        cases.forEach(([action, expected]) => {
            blocks.action({ ACTION: action });
            st.same(directions(), expected, action);
        });
        st.end();
    });

    t.test('practice board: the speed is used from the next action', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.setMotorSpeed({ POSITION: 'left', SPEED: 120 });
        blocks.setMotorSpeed({ POSITION: 'right', SPEED: '30' });
        st.equal(blocks.getMotorSpeed({ POSITION: 'left' }), 100);
        st.equal(blocks.getMotorSpeed({ POSITION: 'right' }), 30);
        st.equal(blocks.getPracticeBoardState().motors.M1.speed, 50, 'not yet used');
        blocks.action({ ACTION: 'forward' });
        const { motors } = blocks.getPracticeBoardState();
        st.same(motors, { M1: { direction: 'normal', speed: 100 }, M2: { direction: 'normal', speed: 30 } });
        st.end();
    });

    t.test('practice board: actionAndStopAfter stops the motors at the end', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        let finished = false;
        const util = {
            stackTimerNeedsInit: () => !util.started,
            startStackTimer: () => {
                util.started = true;
            },
            stackTimerFinished: () => finished,
            yield: () => {},
        };
        blocks.runtime.requestRedraw = () => {};
        blocks.actionAndStopAfter({ ACTION: 'backward', SECS: 1 }, util);
        st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'reverse');
        finished = true;
        blocks.actionAndStopAfter({ ACTION: 'backward', SECS: 1 }, util);
        st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'stop');
        st.end();
    });

    t.test('practice board: controlMotor turns one motor with its speed', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.setMotorSpeed({ POSITION: 'right', SPEED: 30 });
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'reverse' });
        st.same(blocks.getPracticeBoardState().motors, {
            M1: { direction: 'stop', speed: 50 },
            M2: { direction: 'reverse', speed: 30 },
        });
        blocks.controlMotor({ MOTOR: 'M1', DIRECTION: 'normal' });
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'stop' });
        st.same(blocks.getPracticeBoardState().motors, {
            M1: { direction: 'normal', speed: 50 },
            M2: { direction: 'stop', speed: 30 },
        });
        blocks.controlMotor({ MOTOR: 'M3', DIRECTION: 'normal' });
        blocks.controlMotor({ MOTOR: 'M1', DIRECTION: 'up' });
        st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'normal', 'unknown values change nothing');
        st.end();
    });

    t.test('practice board: controlMotorAndStopAfter stops only that motor at the end', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        let finished = false;
        const util = {
            stackTimerNeedsInit: () => !util.started,
            startStackTimer: (ms) => {
                util.started = true;
                util.duration = ms;
            },
            stackTimerFinished: () => finished,
            yield: () => {},
        };
        blocks.runtime.requestRedraw = () => {};
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'normal' });
        blocks.controlMotorAndStopAfter({ MOTOR: 'M1', DIRECTION: 'reverse', SECS: 0.25 }, util);
        st.equal(util.duration, 250);
        st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'reverse');
        finished = true;
        blocks.controlMotorAndStopAfter({ MOTOR: 'M1', DIRECTION: 'reverse', SECS: 0.25 }, util);
        st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'stop');
        st.equal(blocks.getPracticeBoardState().motors.M2.direction, 'normal', 'the other motor keeps turning');
        st.end();
    });

    t.test('switching: while connected, controlMotor writes the power and the direction of one motor', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        blocks.setMotorSpeed({ POSITION: 'right', SPEED: 20 });
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'reverse' });
        return new Promise((resolve) => setTimeout(resolve, 10))
            .then(() => {
                st.same(written, ['!4201051.', '!4301001.']);
                written.length = 0;
                blocks.controlMotor({ MOTOR: 'M1', DIRECTION: 'stop' });
                return new Promise((resolve) => setTimeout(resolve, 10));
            })
            .then(() => {
                st.same(written, ['!4300003.'], 'stop writes no power');
                st.end();
            });
    });

    t.test('command log: controlMotor records one motor', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.setMotorSpeed({ POSITION: 'right', SPEED: 20 });
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'normal' });
        blocks.controlMotor({ MOTOR: 'M2', DIRECTION: 'stop' });
        const log = blocks.getCommandLog().map(({ kind, port, value, speed }) => ({ kind, port, value, speed }));
        st.same(log, [
            { kind: 'motor', port: 'M2', value: 'normal', speed: 20 },
            { kind: 'motor', port: 'M2', value: 'stop', speed: 0 },
        ]);
        st.end();
    });

    t.test('practice board: bendArm with 0 seconds', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const util = createUtil();
        blocks.bendArm({ DEGREE: 200, SECS: 0 }, util);
        st.equal(blocks.getPracticeBoardState().servo.D10.degree, 180, 'clamped to 180');
        st.equal(util.yielded, 0);
        st.end();
    });

    t.test('practice board: bendArm moves the arm little by little', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const util = createUtil();
        blocks.bendArm({ DEGREE: 0, SECS: 1 }, util);
        st.equal(util.yielded, 1);
        st.equal(blocks.getPracticeBoardState().servo.D10.degree, 90, 'not moved yet');

        util.stackFrame.timer = { timeElapsed: () => 500 };
        blocks.bendArm({ DEGREE: 0, SECS: 1 }, util);
        st.equal(blocks.getPracticeBoardState().servo.D10.degree, 45, 'half way after half the time');

        util.stackFrame.timer = { timeElapsed: () => 1000 };
        blocks.bendArm({ DEGREE: 0, SECS: 1 }, util);
        st.equal(blocks.getPracticeBoardState().servo.D10.degree, 0);
        st.equal(util.yielded, 2, 'finished');
        st.end();
    });

    t.test('practice board: setArmCalibration keeps the value', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        return blocks.setArmCalibration({ DEGREE: -20 }).then(() => {
            st.equal(blocks.getPracticeBoardState().servo.D10.calibration, -15);
            st.end();
        });
    });

    t.test('practice board: sensors return the values set from the panel', (st) => {
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        st.ok(blocks.setPracticeSensorValue('A6', 80), 'by port');
        st.ok(blocks.setPracticeSensorValue('ir_a4', '15'), 'by menu value');
        st.ok(blocks.setPracticeSensorValue('right', 3));
        st.ok(blocks.setPracticeSensorValue('touch', 1));
        st.ok(blocks.setPracticeSensorValue('sound', 42));
        st.notOk(blocks.setPracticeSensorValue('A3', 1), 'an unknown port is refused');
        st.notOk(blocks.setPracticeSensorValue('A6', 'abc'), 'a non-number is refused');
        st.same(runtime.lastEmittedData.sensors, { A2: 1, A4: 15, A5: 3, A6: 80, A7: 42 });
        const positions = ['light', 'ir_a4', 'left', 'ir_a5', 'right', 'touch', 'sound', 'unknown'];
        return Promise.all(positions.map((position) => blocks.getSensorValue({ POSITION: position }))).then(
            (values) => {
                st.same(values, [80, 15, 15, 3, 3, 1, 42, 0]);
                st.end();
            },
        );
    });

    t.test('practice board: stop turns the LEDs off and stops the motors', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.action({ ACTION: 'forward' });
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => blocks.stopAll())
            .then(() => {
                const state = blocks.getPracticeBoardState();
                st.same(state.leds, { A0: false, A1: false });
                st.equal(state.motors.M1.direction, 'stop');
                st.equal(state.motors.M2.direction, 'stop');
                st.end();
            });
    });

    t.test('practice board: works without Web Serial', (st) => {
        const saved = global._mockNavigator;
        global._mockNavigator = {};
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        blocks.setPracticeSensorValue('light', 5);
        return blocks
            .getSensorValue({ POSITION: 'light' })
            .then((value) => {
                st.equal(value, 5);
                return blocks.turnLedOn({ POSITION: 'left' });
            })
            .then(() => {
                st.equal(blocks.getPracticeBoardState().leds.A0, true);
                st.notOk(
                    runtime.events.some(([event]) => event === 'PERIPHERAL_REQUEST_ERROR'),
                    'no connection error is reported',
                );
                global._mockNavigator = saved;
                st.end();
            });
    });

    t.test('switching: connecting and disconnecting change the mode', (st) => {
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        connectWithRecordingWriter(blocks);
        st.equal(blocks.getPracticeBoardState().mode, 'device');
        st.equal(runtime.studuinoPracticeBoardState.mode, 'device');
        st.ok(runtime.events.some(([event, state]) => event === PRACTICE_EVENT && state.mode === 'device'));
        runtime.events = [];
        return blocks.smalrubot.requestDisconnect().then(() => {
            st.equal(blocks.getPracticeBoardState().mode, 'practice');
            st.ok(runtime.events.some(([event, state]) => event === PRACTICE_EVENT && state.mode === 'practice'));
            st.end();
        });
    });

    t.test('switching: while connected, the blocks write the same serial commands as before', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        const before = blocks.getPracticeBoardState();
        const util = createUtil();
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => blocks.turnLedOff({ POSITION: 'right' }))
            .then(() => {
                blocks.setMotorSpeed({ POSITION: 'right', SPEED: 20 });
                blocks.action({ ACTION: 'forward' });
                blocks.bendArm({ DEGREE: 45, SECS: 0 }, util);
                return blocks.setArmCalibration({ DEGREE: 5 });
            })
            .then(() => blocks.getSensorValue({ POSITION: 'ir_a4' }))
            .then((value) => {
                st.equal(value, 77, 'the value read from the serial port');
                // `action` does not wait for its writes, so compare without the order.
                st.same(written.slice().sort(), [
                    '!2105005.',
                    '!4200128.',
                    '!4201051.',
                    '!4300000.',
                    '!4301000.',
                    '!4405045.',
                    // The adjustment sends the current angle again so the arm moves at once.
                    '!4405045.',
                    '!5100001.',
                    '!5101000.',
                    '!6404000.',
                ]);
                const after = blocks.getPracticeBoardState();
                st.same(after.leds, before.leds, 'the practice board is not changed');
                st.same(after.motors, before.motors);
                st.same(after.servo, before.servo);
                st.end();
            });
    });

    t.test('switching: stop while connected writes the same commands and stops the practice board', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        blocks.practiceBoard.action('forward');
        blocks.stopAll();
        // stopAll of the real board is a chain of promises: wait for it.
        return new Promise((resolve) => setTimeout(resolve, 10)).then(() => {
            st.same(written, ['!5100000.', '!5101000.', '!4300003.', '!4301003.']);
            st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'stop');
            st.end();
        });
    });

    t.test('switching: stop after the real board was made but not connected writes nothing', (st) => {
        // The connection modal makes the real board when it scans. Stopping (loading a new project)
        // without connecting must not write to the closed port: that only logs "Serial port closed" (#3094).
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const written = connectWithRecordingWriter(blocks);
        blocks.smalrubot.setConnectionState('disconnected');
        const errors = [];
        const savedError = vmLog.error;
        vmLog.error = (...args) => errors.push(args.join(' '));
        blocks.stopAll();
        return new Promise((resolve) => setTimeout(resolve, 10)).then(() => {
            vmLog.error = savedError;
            st.same(written, []);
            st.same(errors, []);
            st.equal(blocks.getPracticeBoardState().motors.M1.direction, 'stop');
            st.end();
        });
    });

    t.test('switching: the speed set before connecting is used by the real board', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.setMotorSpeed({ POSITION: 'left', SPEED: 10 });
        const written = connectWithRecordingWriter(blocks);
        st.equal(blocks.getMotorSpeed({ POSITION: 'left' }), 10);
        blocks.action({ ACTION: 'backward' });
        return new Promise((resolve) => setTimeout(resolve, 10)).then(() => {
            st.equal(written[0], '!4200026.');
            st.end();
        });
    });

    // #2193: the record of the commands sent and the sensor values read.
    const LOG_EVENT = 'STUDUINO_COMMAND_LOG';
    const LOG_CLEAR_EVENT = 'STUDUINO_COMMAND_LOG_CLEAR';

    /**
     * Run the same blocks and return the record without `seq` / `t`.
     * @param {object} blocks - the extension.
     * @returns {Promise<Array<object>>} - the entries.
     */
    const runSameBlocks = (blocks) => {
        const util = createUtil();
        blocks.runtime.requestRedraw = () => {};
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => blocks.turnLedOff({ POSITION: 'right' }))
            .then(() => {
                blocks.setMotorSpeed({ POSITION: 'right', SPEED: 20 });
                blocks.action({ ACTION: 'forward' });
                blocks.action({ ACTION: 'stop' });
                blocks.bendArm({ DEGREE: 200, SECS: 0 }, util);
                return blocks.setArmCalibration({ DEGREE: 20 });
            })
            .then(() => blocks.getSensorValue({ POSITION: 'light' }))
            .then(() => blocks.getSensorValue({ POSITION: 'ir_a4' }))
            .then(() =>
                blocks.getCommandLog().map((entry) => {
                    const copy = Object.assign({}, entry);
                    delete copy.seq;
                    delete copy.t;
                    return copy;
                }),
            );
    };

    const EXPECTED_LOG = [
        { kind: 'led', port: 'A0', value: 'on' },
        { kind: 'led', port: 'A1', value: 'off' },
        { kind: 'motor', port: 'M1', value: 'normal', speed: 50 },
        { kind: 'motor', port: 'M2', value: 'normal', speed: 20 },
        { kind: 'motor', port: 'M1', value: 'stop', speed: 0 },
        { kind: 'motor', port: 'M2', value: 'stop', speed: 0 },
        { kind: 'servo', port: 'D10', value: 180 },
        { kind: 'servoCalibration', port: 'D10', value: 15 },
        { kind: 'sensorRead', port: 'A6', sensor: 'light', value: 77 },
        { kind: 'sensorRead', port: 'A4', sensor: 'irPhotoreflector', value: 77 },
    ];

    t.test('command log: the practice board and the real board make the same record', (st) => {
        const practice = new SmalrubotS1Blocks(createRecordingRuntime());
        practice.setPracticeSensorValue('light', 77);
        practice.setPracticeSensorValue('ir_a4', 77);
        const device = new SmalrubotS1Blocks(createRecordingRuntime());
        connectWithRecordingWriter(device);
        return Promise.all([runSameBlocks(practice), runSameBlocks(device)]).then(([practiceLog, deviceLog]) => {
            st.same(
                practiceLog,
                EXPECTED_LOG.map((entry) => Object.assign({ board: 'practice' }, entry)),
            );
            st.same(
                deviceLog,
                EXPECTED_LOG.map((entry) => Object.assign({ board: 'device' }, entry)),
            );
            st.end();
        });
    });

    t.test('command log: every entry is sent with the event, with seq and t', (st) => {
        const runtime = createRecordingRuntime();
        const blocks = new SmalrubotS1Blocks(runtime);
        let now = 1000;
        blocks.commandLog.now = () => now;
        blocks.clearCommandLog();
        now = 1250;
        return blocks.turnLedOn({ POSITION: 'right' }).then(() => {
            const sent = runtime.events.filter(([event]) => event === LOG_EVENT).map(([, entry]) => entry);
            st.equal(SmalrubotS1Blocks.COMMAND_LOG_EVENT, LOG_EVENT);
            st.equal(SmalrubotS1Blocks.COMMAND_LOG_CLEAR_EVENT, LOG_CLEAR_EVENT);
            st.equal(sent.length, 1);
            st.match(sent[0], { board: 'practice', kind: 'led', port: 'A1', value: 'on', t: 250 });
            st.same(blocks.getCommandLog(), sent, 'getCommandLog returns the same entries');
            st.end();
        });
    });

    t.test('command log: the same command again is recorded again', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        return blocks
            .turnLedOn({ POSITION: 'left' })
            .then(() => blocks.turnLedOn({ POSITION: 'left' }))
            .then(() => {
                st.equal(blocks.getCommandLog().length, 2, 'even though the practice board state did not change');
                st.end();
            });
    });

    t.test('command log: keeps only the latest entries', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        blocks.commandLog.max = 3;
        ['left', 'right', 'left', 'right', 'left'].forEach((position) => blocks.turnLedOn({ POSITION: position }));
        const log = blocks.getCommandLog();
        st.equal(log.length, 3);
        st.same(
            log.map((entry) => entry.seq),
            [3, 4, 5],
            'the oldest are dropped',
        );
        st.same(
            blocks.getCommandLog(2).map((entry) => entry.seq),
            [4, 5],
            'the latest N',
        );
        st.same(blocks.getCommandLog(0), []);
        st.end();
    });

    t.test('command log: cleared by clearCommandLog, the green flag and loading a project', (st) => {
        const runtime = createRecordingRuntime();
        const handlers = {};
        runtime.on = (event, handler) => {
            (handlers[event] = handlers[event] || []).push(handler);
        };
        const blocks = new SmalrubotS1Blocks(runtime);
        const fire = (event) => (handlers[event] || []).forEach((handler) => handler());
        ['PROJECT_START', 'PROJECT_LOADED'].forEach((event) => {
            blocks.turnLedOn({ POSITION: 'left' });
            st.equal(blocks.getCommandLog().length, 1);
            fire(event);
            st.same(blocks.getCommandLog(), [], event);
        });
        blocks.turnLedOn({ POSITION: 'left' });
        blocks.clearCommandLog();
        st.same(blocks.getCommandLog(), []);
        st.ok(
            runtime.events.some(([event]) => event === LOG_CLEAR_EVENT),
            'clearing is sent with the event',
        );
        blocks.turnLedOn({ POSITION: 'left' });
        st.equal(blocks.getCommandLog()[0].seq, 4, 'seq keeps growing after clearing');
        st.end();
    });

    t.test('command log: a timed bendArm records the angles on the way only when they change', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        const util = createUtil();
        blocks.bendArm({ DEGREE: 0, SECS: 1 }, util);
        [500, 500, 1000].forEach((elapsed) => {
            util.stackFrame.timer = { timeElapsed: () => elapsed };
            blocks.bendArm({ DEGREE: 0, SECS: 1 }, util);
        });
        st.same(
            blocks.getCommandLog().map((entry) => entry.value),
            [45, 0],
        );
        st.end();
    });

    t.test('command log: stop (the stop button) is not a command of the project', (st) => {
        const blocks = new SmalrubotS1Blocks(createRecordingRuntime());
        return blocks.stopAll().then(() => {
            st.same(blocks.getCommandLog(), []);
            st.end();
        });
    });

    t.end();
});

test('closePort closes the port of the normal mode (#4539)', (t) => {
    global._mockNavigator = {
        serial: {
            requestPort: () => Promise.resolve(createMockSerialPort()),
        },
    };

    t.test('does not make the board when it was never made', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        st.equal(blocks.isPortOpen(), false);
        return blocks.closePort().then(() => {
            st.equal(blocks._smalrubot, null, 'the board is not made');
            st.end();
        });
    });

    t.test('closes an open port and waits for it', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const smalrubot = blocks.smalrubot;
        let closed = false;
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.serialPort.close = () => {
            closed = true;
            return Promise.resolve();
        };
        smalrubot.connectionState = 'connected';
        st.equal(blocks.isPortOpen(), true);
        return blocks.closePort().then(() => {
            st.equal(closed, true, 'the port is closed before the promise resolves');
            st.equal(smalrubot.connectionState, 'disconnected');
            st.equal(blocks.isPortOpen(), false);
            st.end();
        });
    });

    t.test('closes a port that is still connecting', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const smalrubot = blocks.smalrubot;
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.connectionState = 'connecting';
        st.equal(blocks.isPortOpen(), true);
        return blocks.closePort().then(() => {
            st.equal(smalrubot.connectionState, 'disconnected');
            st.end();
        });
    });

    t.test('waits for a disconnect already going on, without closing twice', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const smalrubot = blocks.smalrubot;
        let closeCount = 0;
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.serialPort.close = () => {
            closeCount++;
            return Promise.resolve();
        };
        smalrubot.connectionState = 'connected';
        const first = blocks.closePort();
        st.equal(smalrubot.connectionState, 'disconnecting');
        st.equal(blocks.isPortOpen(), true, 'still open while it is closing');
        const second = blocks.closePort();
        return Promise.all([first, second]).then(() => {
            st.equal(closeCount, 1);
            st.equal(smalrubot.connectionState, 'disconnected');
            st.end();
        });
    });

    t.test('does nothing when only a port was chosen (scanned, not open)', (st) => {
        const blocks = new SmalrubotS1Blocks(createMockRuntime());
        const smalrubot = blocks.smalrubot;
        smalrubot.serialPort = createMockSerialPort();
        smalrubot.connectionState = 'scanned';
        st.equal(blocks.isPortOpen(), false);
        return blocks.closePort().then(() => {
            st.equal(smalrubot.connectionState, 'scanned');
            st.end();
        });
    });

    t.end();
});
