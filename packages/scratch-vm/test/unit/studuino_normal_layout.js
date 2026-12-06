const test = require('tap').test;

const {
    resolveNormalLayout,
    sensorPort,
    ledPort,
    withPort,
} = require('../../src/extensions/scratch3_smalrubot_s1/normal-layout.js');
const { defaultSettings } = require('../../src/extensions/scratch3_smalrubot_s1/studuino-settings.js');

test('the default settings give the fixed ports of the robot car', (t) => {
    t.same(resolveNormalLayout(defaultSettings()), {
        leds: { left: 'A0', right: 'A1' },
        motors: { left: 'M1', right: 'M2' },
        servo: 'D10',
        sensors: { touch: 'A2', irLeft: 'A4', irRight: 'A5', light: 'A6', sound: 'A7' },
    });
    t.end();
});

test('the ports follow the settings', (t) => {
    const layout = resolveNormalLayout({
        ports: {
            M2: 'dc_motor',
            D2: 'servo_motor',
            D9: 'servo_motor',
            A1: 'ir_photoreflector',
            A3: 'led',
            A4: 'touch_sensor',
            A5: 'led',
            A6: 'ir_photoreflector',
            A7: 'light_sensor',
        },
    });
    t.same(layout, {
        leds: { left: 'A3', right: 'A5' },
        motors: { left: null, right: 'M2' },
        servo: 'D2',
        sensors: { touch: 'A4', irLeft: 'A1', irRight: 'A6', light: 'A7', sound: null },
    });
    t.end();
});

test('no settings means no parts', (t) => {
    const layout = resolveNormalLayout({ ports: {} });
    t.same(layout.leds, { left: null, right: null });
    t.same(layout.motors, { left: null, right: null });
    t.equal(layout.servo, null);
    t.equal(sensorPort(layout, 'light'), null);
    t.end();
});

test('sensorPort and ledPort read the menu values', (t) => {
    const layout = resolveNormalLayout(defaultSettings());
    t.equal(sensorPort(layout, 'touch'), 'A2');
    t.equal(sensorPort(layout, 'left'), 'A4');
    t.equal(sensorPort(layout, 'ir_a4'), 'A4');
    t.equal(sensorPort(layout, 'right'), 'A5');
    t.equal(sensorPort(layout, 'ir_a5'), 'A5');
    t.equal(sensorPort(layout, 'light'), 'A6');
    t.equal(sensorPort(layout, 'sound'), 'A7');
    t.equal(sensorPort(layout, 'unknown'), null);
    t.equal(ledPort(layout, 'left'), 'A0');
    t.equal(ledPort(layout, 'right'), 'A1');
    t.equal(ledPort(layout, 'other'), 'A1', 'anything but left is right, as before');
    t.end();
});

test('withPort replaces the port at the end of a menu text', (t) => {
    t.equal(withPort('光センサー (A6)', 'A3'), '光センサー (A3)');
    t.equal(withPort('infrared sensor (photoreflector) (A4)', 'A1'), 'infrared sensor (photoreflector) (A1)');
    t.equal(withPort('light sensor (A6)', null), 'light sensor (-)');
    t.equal(withPort('light sensor (A6)', 'A6'), 'light sensor (A6)');
    t.equal(withPort('no port', 'A6'), 'no port');
    t.end();
});
