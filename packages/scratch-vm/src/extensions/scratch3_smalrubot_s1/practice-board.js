/**
 * The practice board: a board inside the browser that receives the Studuino
 * blocks' commands while no real board is connected (#2191, E8 = A).
 *
 * It has the same operations as the real board (`SmalrubotS1`): `led`,
 * `getMotorSpeed` / `setMotorSpeed`, `setArmCalibration`, `action`, `dcMotor`,
 * `bendArm`, `getSensorValue` and `stopAll`, and returns the same types.
 * It never writes to a serial port.
 *
 * Its state is a plain object (see `getState()`). Every change is sent with
 * the runtime event `STUDUINO_PRACTICE_BOARD_STATE` and the latest state is
 * also kept on `runtime.studuinoPracticeBoardState`, so the GUI panel (#2192)
 * and the record of commands and sensor values (#2193) only have to read it.
 */

const { resolveNormalLayout, sensorPort, ledPort } = require('./normal-layout');
const { getActiveStuduinoSettings, STUDUINO_SETTINGS_CHANGED } = require('./studuino-settings');
const { DEFAULT_DC_MOTOR_SPEED: DEFAULT_DC_MOTOR_POWER_RATIO } = require('./dc-motor-speed');

const STATE_EVENT = 'STUDUINO_PRACTICE_BOARD_STATE';

const DEFAULT_ARM_DEGREE = 90;

// The normal mode always uses the fixed ports of the robot car (getActiveStuduinoSettings). See normal-layout.js.
const MOTOR_POSITIONS = ['left', 'right'];
const MOTOR_DIRECTIONS = ['normal', 'reverse', 'stop'];
const POSITION_BY_MOTOR_PORT = { M1: 'left', M2: 'right' };

// The direction of the left (M1) and right (M2) motors for each action, as the real board does.
const MOTOR_DIRECTIONS_BY_ACTION = {
    forward: ['normal', 'normal'],
    backward: ['reverse', 'reverse'],
    left: ['reverse', 'normal'],
    right: ['normal', 'reverse'],
    stop: ['stop', 'stop'],
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

class StuduinoPracticeBoard {
    /**
     * @returns {string} - the runtime event sent on every change of the state.
     */
    static get STATE_EVENT() {
        return STATE_EVENT;
    }

    /**
     * @param {Runtime} runtime - the runtime to send the state with. Its port settings decide the ports.
     */
    constructor(runtime) {
        this.runtime = runtime;
        // 'practice' while no real board is connected, 'device' while it is.
        this.mode = 'practice';
        this.dcMotorPowerRatios = {
            left: DEFAULT_DC_MOTOR_POWER_RATIO,
            right: DEFAULT_DC_MOTOR_POWER_RATIO,
        };
        this.leds = {};
        this.motors = {};
        this.servo = { degree: DEFAULT_ARM_DEGREE, calibration: 0 };
        this.sensors = {};
        this.applyLayout();
        if (runtime && typeof runtime.on === 'function') {
            // A project read in replaces the settings without STUDUINO_SETTINGS_CHANGED: the extension stays
            // loaded across projects, so read them again then too.
            runtime.on(STUDUINO_SETTINGS_CHANGED, () => this.syncLayout());
            runtime.on('PROJECT_LOADED', () => this.resetForNewProject());
        }
    }

    /**
     * Read the port settings again and send the state when the ports changed.
     * @returns {boolean} - true when the ports changed (the state was sent).
     */
    syncLayout() {
        const before = JSON.stringify(this.layout);
        this.applyLayout();
        if (JSON.stringify(this.layout) === before) {
            return false;
        }
        this.emitState();
        return true;
    }

    /**
     * A project was read in (also "File > New"): put the servo back to its first angle and calibration, put the
     * motor speeds back to the first speed, and read the port settings again. Loading a project stops all
     * (PROJECT_STOP_ALL), which turns off the LEDs and stops the motors, but stopAll keeps the servo's angle and
     * the speeds, as the real board does. The green flag (PROJECT_START) keeps them too (#3159, #3183).
     */
    resetForNewProject() {
        let changed = this.servo.degree !== DEFAULT_ARM_DEGREE || this.servo.calibration !== 0;
        this.servo = { degree: DEFAULT_ARM_DEGREE, calibration: 0 };
        MOTOR_POSITIONS.forEach((position) => {
            this.dcMotorPowerRatios[position] = DEFAULT_DC_MOTOR_POWER_RATIO;
        });
        Object.values(this.motors).forEach((motor) => {
            if (motor.speed !== DEFAULT_DC_MOTOR_POWER_RATIO) {
                motor.speed = DEFAULT_DC_MOTOR_POWER_RATIO;
                changed = true;
            }
        });
        if (!this.syncLayout() && changed) {
            this.emitState();
        }
    }

    /**
     * Read the port settings again and keep the values of the parts that stay on the same ports.
     */
    applyLayout() {
        this.layout = resolveNormalLayout(getActiveStuduinoSettings(this.runtime));
        const leds = {};
        [this.layout.leds.left, this.layout.leds.right].forEach((port) => {
            if (port) leds[port] = Boolean(this.leds[port]);
        });
        this.leds = leds;
        const motors = {};
        MOTOR_POSITIONS.forEach((position) => {
            const port = this.layout.motors[position];
            if (port) {
                motors[port] = this.motors[port] || {
                    direction: 'stop',
                    speed: DEFAULT_DC_MOTOR_POWER_RATIO,
                };
            }
        });
        this.motors = motors;
        const sensors = {};
        Object.values(this.layout.sensors).forEach((port) => {
            if (port) sensors[port] = Number(this.sensors[port]) || 0;
        });
        this.sensors = sensors;
    }

    /**
     * The arm's angle, read by the bendArm block to start its interpolation.
     * @returns {number} - degrees (0-180).
     */
    get armDegree() {
        return this.servo.degree;
    }

    /**
     * @returns {object} - a copy of the state. The shape is described in docs/extension-smalrubot-s1/README.md.
     */
    getState() {
        const motors = {};
        Object.keys(this.motors).forEach((port) => {
            motors[port] = Object.assign({}, this.motors[port]);
        });
        return {
            mode: this.mode,
            leds: Object.assign({}, this.leds),
            motors,
            servo: this.layout.servo ? { [this.layout.servo]: Object.assign({}, this.servo) } : {},
            sensors: Object.assign({}, this.sensors),
            layout: {
                leds: Object.assign({}, this.layout.leds),
                motors: Object.assign({}, this.layout.motors),
                servo: this.layout.servo,
                sensors: Object.assign({}, this.layout.sensors),
            },
        };
    }

    emitState() {
        const state = this.getState();
        if (this.runtime) {
            this.runtime.studuinoPracticeBoardState = state;
            if (typeof this.runtime.emit === 'function') {
                this.runtime.emit(STATE_EVENT, state);
            }
        }
        return state;
    }

    /**
     * @param {string} mode - 'practice' or 'device'.
     */
    setMode(mode) {
        if (this.mode === mode) {
            return;
        }
        this.mode = mode;
        this.emitState();
    }

    /**
     * Change a sensor value (the GUI panel's sliders and buttons).
     * @param {string} portOrPosition - a port with a sensor ('A6') or a menu value ('light', 'ir_a4', ...).
     * @param {number|string} value - the new value.
     * @returns {boolean} - true when the value was changed.
     */
    setSensorValue(portOrPosition, value) {
        const port = sensorPort(this.layout, portOrPosition) || portOrPosition;
        const number = Number(value);
        if (!Object.prototype.hasOwnProperty.call(this.sensors, port) || !Number.isFinite(number)) {
            return false;
        }
        if (this.sensors[port] !== number) {
            this.sensors[port] = number;
            this.emitState();
        }
        return true;
    }

    led(position, state) {
        const port = ledPort(this.layout, position);
        const on = !!state;
        if (port && this.leds[port] !== on) {
            this.leds[port] = on;
            this.emitState();
        }
        return Promise.resolve();
    }

    /**
     * Turn an LED on or off by its port (the part blocks, normal-practice-parts.js). A port without an LED does
     * nothing.
     * @param {string} port - 'A0', 'A1', ...
     * @param {boolean} on - true to turn it on.
     */
    setLedAt(port, on) {
        if (!Object.prototype.hasOwnProperty.call(this.leds, port) || this.leds[port] === on) {
            return;
        }
        this.leds[port] = on;
        this.emitState();
    }

    /**
     * @param {string} port - a port with a sensor ('A6').
     * @returns {number} - its value (0 when the board has no sensor there).
     */
    sensorAt(port) {
        return Number(this.sensors[port]) || 0;
    }

    /**
     * Change a motor's speed now, as the part block (DCMotorPower of the library) does: a motor that is turning
     * changes its speed at once. The normal blocks use setMotorSpeed, which waits for the next action.
     * @param {string} position - 'left' (M1) or 'right' (M2).
     * @param {number} speedRatio - %.
     */
    setRunningMotorSpeed(position, speedRatio) {
        this.setMotorSpeed(position, speedRatio);
        const port = this.layout.motors[position];
        const motor = port && this.motors[port];
        if (!motor || motor.direction === 'stop' || motor.speed === this.dcMotorPowerRatios[position]) {
            return;
        }
        motor.speed = this.dcMotorPowerRatios[position];
        this.emitState();
    }

    getMotorSpeed(position) {
        return this.dcMotorPowerRatios[position];
    }

    setMotorSpeed(position, speedRatio) {
        // Like the real board, the speed is used from the next action (forward, backward, ...).
        this.dcMotorPowerRatios[position] = clamp(speedRatio, 0, 100);
    }

    setArmCalibration(degree) {
        const calibration = clamp(degree, -15, 15);
        if (this.servo.calibration !== calibration) {
            this.servo.calibration = calibration;
            this.emitState();
        }
        return Promise.resolve();
    }

    action(direction) {
        const directions = MOTOR_DIRECTIONS_BY_ACTION[direction];
        if (!directions) {
            return Promise.reject(new Error(`Could not action: reason=<Invalid direction> direction=<${direction}>`));
        }
        MOTOR_POSITIONS.forEach((position, index) => {
            const port = this.layout.motors[position];
            if (!port) return;
            this.motors[port].direction = directions[index];
            if (direction !== 'stop') {
                this.motors[port].speed = this.dcMotorPowerRatios[position];
            }
        });
        this.emitState();
        return Promise.resolve();
    }

    /**
     * Turn one DC motor, as the real board does. A motor that is not in the port settings does nothing.
     * @param {string} port - 'M1' or 'M2'.
     * @param {string} direction - 'normal', 'reverse' or 'stop'.
     * @returns {Promise} - resolved when done, rejected for an unknown port or direction.
     */
    dcMotor(port, direction) {
        const position = POSITION_BY_MOTOR_PORT[port];
        if (!position || !MOTOR_DIRECTIONS.includes(direction)) {
            return Promise.reject(
                new Error(
                    `Could not dcMotor: reason=<Invalid port or direction> port=<${port}> direction=<${direction}>`,
                ),
            );
        }
        if (!this.motors[port]) {
            return Promise.resolve();
        }
        this.motors[port].direction = direction;
        if (direction !== 'stop') {
            this.motors[port].speed = this.dcMotorPowerRatios[position];
        }
        this.emitState();
        return Promise.resolve();
    }

    bendArm(degree) {
        if (degree < 0) {
            degree = 0;
        } else if (degree > 180) {
            degree = 180;
        } else {
            degree = Math.round(degree);
        }
        if (this.servo.degree !== degree) {
            this.servo.degree = degree;
            this.emitState();
        }
        return Promise.resolve();
    }

    getSensorValue(position) {
        const port = sensorPort(this.layout, position);
        return Promise.resolve(port ? this.sensors[port] : 0);
    }

    stopAll() {
        return this.led('left', false)
            .then(() => this.led('right', false))
            .then(() => this.action('stop'));
    }
}

module.exports = StuduinoPracticeBoard;
