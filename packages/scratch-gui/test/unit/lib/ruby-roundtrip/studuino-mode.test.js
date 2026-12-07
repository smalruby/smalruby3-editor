/**
 * Studuino mode in Ruby (#2218, #3155): `studuino do ... end` at the top of the Stage holds the port
 * settings, and the parts are called as `studuino.<part>` (only one of the part) or
 * `studuino.<part>(:<port>)` (two or more) (docs/studuino-mode/README.md「Ruby」).
 */
import { getStuduinoSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import dedent from 'dedent';
import RubyGenerator from '../../../../src/lib/ruby-generator';
import { partCallCode, studuinoDeclarationCode } from '../../../../src/lib/studuino-ruby/studuino-ruby';
import jaMessages from '../../../../src/locales/ja';
import jaHiraMessages from '../../../../src/locales/ja-Hira';
import {
    blockTrees,
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    makeStageTarget,
    rubyToBlocksToRuby,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const STUDUINO_STORAGE = {
    version: 1,
    mode: 'studuino',
    ports: { D9: 'servo_motor', M1: 'dc_motor', A0: 'led', A2: 'touch_sensor', A6: 'light_sensor' },
};

const withRuntimeApi = (made, storage) => {
    made.runtime.emit = () => {};
    made.runtime.extensionStorage = storage ? { smalrubotS1: storage } : {};
    return made;
};

const convertErrors = async (converter, target, code) => {
    const ok = await converter.targetCodeToBlocks(target, code);
    expect(ok).toBe(false);
    return converter.errors.map((e) => e.text);
};

describe('studuino-ruby helpers', () => {
    test('a call of a part has the port only when two or more of the part are connected', () => {
        const ports = { A0: 'led', A1: 'led', A6: 'light_sensor' };
        expect(partCallCode('light_sensor', 'A6', ports)).toBe('studuino.light_sensor');
        expect(partCallCode('led', 'A0', ports)).toBe('studuino.led(:A0)');
        // a port that is not connected, or no settings: the port is written
        expect(partCallCode('light_sensor', 'A7', ports)).toBe('studuino.light_sensor(:A7)');
        expect(partCallCode('buzzer', 'A3', ports)).toBe('studuino.buzzer(:A3)');
        expect(partCallCode('light_sensor', 'A6', null)).toBe('studuino.light_sensor(:A6)');
    });

    test('studuino do ... end is written in the order of the ports, without the default calibration', () => {
        const code = studuinoDeclarationCode({
            ports: { A6: 'light_sensor', M2: 'dc_motor', M1: 'dc_motor', D9: 'servo_motor' },
            calibration: { dcMotor: { M2: 90 }, servoMotor: { D9: -5 } },
        });
        expect(code).toBe(
            dedent`
            studuino do
              servo_motor :D9, calibration: -5
              dc_motor :M1
              dc_motor :M2, calibration: 90
              light_sensor :A6
            end
        ` + '\n',
        );
    });
});

describe('Ruby Roundtrip: Studuino mode (stage)', () => {
    let target, runtime, converter;

    beforeEach(() => {
        ({ target, runtime } = withRuntimeApi(makeStageTarget()));
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2' });
    });

    test('studuino do and the parts come back as they are, and set the port settings', async () => {
        await expectRoundTrip(
            converter,
            target,
            dedent`
            studuino do
              servo_motor :D9
              dc_motor :M1
              dc_motor :M2, calibration: 90
              led :A0
              buzzer :A1
              touch_sensor :A2
              push_switch :A3
              ir_photoreflector :A4
              temperature_sensor :A5
              light_sensor :A6
              sound_sensor :A7
            end

            when_flag_clicked do
              loop do
                if studuino.light_sensor < 300
                  studuino.led.on
                else
                  studuino.led.off
                end
                if studuino.touch_sensor.pressed?
                  studuino.servo_motor.angle = 90
                  studuino.dc_motor(:M1).speed = 80
                  studuino.dc_motor(:M1).forward
                  sleep(1)
                  studuino.dc_motor(:M1).brake
                end
                studuino.dc_motor(:M2).backward
                studuino.dc_motor(:M2).coast
                studuino.buzzer.on(440)
                studuino.buzzer.off
                wait until studuino.push_switch.pressed?
                $x = studuino.sound_sensor + studuino.ir_photoreflector + studuino.temperature_sensor
              end
            end
            `,
        );
        const settings = getStuduinoSettings(runtime);
        expect(settings.mode).toBe('studuino');
        expect(settings.ports.M2).toBe('dc_motor');
        expect(settings.ports.D10).toBeUndefined();
        expect(settings.calibration.dcMotor).toEqual({ M2: 90 });
    });

    test('the part blocks have the opcodes and the arguments of the docs', async () => {
        await rubyToBlocksToRuby(
            converter,
            target,
            dedent`
            studuino do
              servo_motor :D9
              servo_motor :D10
              dc_motor :M1
            end

            when_flag_clicked do
              studuino.dc_motor.speed = 80
              studuino.dc_motor(:M1).forward
              studuino.servo_motor(:D9).reserve(90)
              studuino.servo_motor(:D10).reserve(45)
              studuino.move_reserved_servo_motors
              studuino.move_reserved_servo_motors(2)
            end
            `,
        );
        const [script] = blockTrees(target);
        const speed = script.next;
        expect(speed.opcode).toBe('smalrubotS1_studuinoDcMotorSpeed');
        expect(speed.fields).toEqual({ PORT: 'M1' });
        expect(speed.inputs.SPEED.fields).toEqual({ NUM: '80' });
        expect(speed.next.opcode).toBe('smalrubotS1_studuinoDcMotorDirection');
        expect(speed.next.fields).toEqual({ PORT: 'M1', DIRECTION: 'normal' });
        const reserve = speed.next.next;
        expect(reserve.opcode).toBe('smalrubotS1_studuinoServoReserve');
        expect(reserve.fields).toEqual({ PORT: 'D9' });
        expect(reserve.inputs.ANGLE.fields).toEqual({ NUM: '90' });
        expect(reserve.next.fields).toEqual({ PORT: 'D10' });
        const move = reserve.next.next;
        expect(move.opcode).toBe('smalrubotS1_studuinoServoMoveReserved');
        expect(move.next.opcode).toBe('smalrubotS1_studuinoServoMoveReservedIn');
        expect(move.next.inputs.SECS.fields).toEqual({ NUM: '2' });
        // The only DC motor is written without its port, even when the Ruby had it
        const code = RubyGenerator.targetToCode(target, { version: '2' });
        expect(code).toContain(
            dedent`
              studuino.dc_motor.speed = 80
              studuino.dc_motor.forward
              studuino.servo_motor(:D9).reserve(90)
              studuino.servo_motor(:D10).reserve(45)
              studuino.move_reserved_servo_motors
              studuino.move_reserved_servo_motors(2)
            `.replace(/^/gm, '  '),
        );
    });

    test('an empty studuino do means that nothing is connected', async () => {
        await expectRoundTrip(converter, target, 'studuino do\nend');
        const settings = getStuduinoSettings(runtime);
        expect(settings.mode).toBe('studuino');
        expect(settings.ports).toEqual({});
    });

    test('without studuino do the port settings are left as they are', async () => {
        runtime.extensionStorage = { smalrubotS1: STUDUINO_STORAGE };
        // The declaration is written again from the settings
        await expectRoundTrip(
            converter,
            target,
            'studuino.led.on',
            dedent`
            studuino do
              servo_motor :D9
              dc_motor :M1
              led :A0
              touch_sensor :A2
              light_sensor :A6
            end

            studuino.led.on
            `,
        );
        expect(getStuduinoSettings(runtime).ports).toEqual(STUDUINO_STORAGE.ports);
    });

    test('normal mode writes no studuino do and calls the parts on the fixed ports', async () => {
        // The fixed ports have one light sensor and two LEDs (A0, A1)
        await expectRoundTrip(
            converter,
            target,
            dedent`
            studuino.action(:forward)

            studuino.light_sensor

            studuino.led(:A1).on
            `,
        );
        expect(getStuduinoSettings(runtime).mode).toBe('normal');
    });

    test('normal mode uses the fixed ports, not the stored port settings', async () => {
        runtime.extensionStorage = {
            smalrubotS1: { version: 1, mode: 'normal', ports: { A0: 'buzzer', A6: 'light_sensor' } },
        };
        await expectRoundTrip(converter, target, 'studuino.led(:A0).on');
    });

    test('errors of studuino do', async () => {
        const cases = [
            ['studuino do\n  led :A6\nend', 'LED cannot be connected to port A6'],
            ['studuino do\n  lamp :A0\nend', 'not a part of Studuino'],
            ['studuino do\n  led :X1\nend', 'not a port of Studuino'],
            ['studuino do\n  led :A0\n  buzzer :A0\nend', 'declared twice'],
            ['studuino do\n  led "A0"\nend', 'not a declaration of a part'],
            [
                'studuino do\n  dc_motor :M1, calibration: 120\nend',
                'The calibration of DC motor must be an integer from 0 to 100',
            ],
            ['studuino do\n  led :A0, calibration: 1\nend', 'LED has no calibration'],
            ['studuino do\nend\nstuduino do\nend', 'only once'],
            ['studuino do |x|\nend', 'not a declaration of a part'],
            ['when_flag_clicked do\n  studuino do\n  end\nend', 'at the top of the Stage script'],
        ];
        for (const [code, message] of cases) {
            const errors = await convertErrors(converter, target, code);
            expect(errors.join('\n')).toContain(message);
        }
    });

    test('errors of the calls of the parts', async () => {
        const head = 'studuino do\n  led :A0\n  led :A1\n  servo_motor :D9\nend\n';
        const cases = [
            [`${head}studuino.led.on`, 'LED is connected to A0, A1'],
            [`${head}studuino.led.on`, 'studuino.led(:A0)'],
            [`${head}studuino.buzzer.on(440)`, 'no Buzzer is connected'],
            [`${head}studuino.led(:A2).on`, 'LED is not connected to port A2'],
            [`${head}studuino.led(:A6).on`, 'LED cannot be connected to port A6'],
            [`${head}studuino.led(:X1).on`, 'not a port of Studuino'],
            [`${head}studuino.led("A0").on`, 'write the port as a symbol'],
            [`${head}studuino.action("forward")`, 'cannot be used in Studuino mode'],
            [`${head}studuino.servo_motor(:D10).reserve(45)`, 'Servo motor is not connected to port D10'],
        ];
        for (const [code, message] of cases) {
            const errors = await convertErrors(converter, target, code);
            expect(errors.join('\n')).toContain(message);
            // The messages of Studuino mode ask for studuino do ... end, not for the fixed ports (#3160)
            expect(errors.join('\n')).not.toContain('normal mode');
        }
    });

    test('errors of the calls of the parts in normal mode show the fixed ports (#3160)', async () => {
        // The stored port settings are not used in normal mode, so a buzzer on A3 is still an error
        runtime.extensionStorage = {
            smalrubotS1: { version: 1, mode: 'normal', ports: { A3: 'buzzer', A0: 'led' } },
        };
        const cases = [
            ['studuino.led(:A3).on', ['LED is connected only to A0, A1', 'studuino.led(:A0)']],
            ['studuino.dc_motor(:M3).forward', ['not a port of Studuino']],
            ['studuino.buzzer.on(440)', ['Buzzer cannot be used', 'Write and run']],
            ['studuino.buzzer(:A3).on(440)', ['Buzzer cannot be used', 'Write and run']],
        ];
        for (const [code, messages] of cases) {
            const text = (await convertErrors(converter, target, code)).join('\n');
            for (const message of messages) expect(text).toContain(message);
            expect(text).not.toContain('studuino do ... end');
            expect(text).not.toContain('port settings');
        }
    });

    describe('the names of the parts in the messages (#3174)', () => {
        const translateWith = (locale) => (message, values) => {
            let text = locale[message.id] || message.defaultMessage;
            Object.keys(values || {}).forEach((key) => {
                text = text.replace(new RegExp(`\\{\\s*${key}\\s*\\}`, 'g'), values[key]);
            });
            return text;
        };

        test('normal mode: the names of the parts of the screen, not of Ruby', async () => {
            converter.setTranslatorFunction(translateWith(jaMessages));
            const led = (await convertErrors(converter, target, 'studuino.led(:A3)')).join('\n');
            expect(led).toContain('通常モード）は、LEDは A0, A1 だけにつないでいます。');
            expect(led).toContain('studuino.led(:A0) のように書いてください');
            const buzzer = (await convertErrors(converter, target, 'studuino.buzzer')).join('\n');
            expect(buzzer).toContain('通常モード）は、ブザーを使えません。');
        });

        test('Studuino mode: the names of the parts, and the Ruby names in the examples of Ruby', async () => {
            converter.setTranslatorFunction(translateWith(jaHiraMessages));
            const head = 'studuino do\n  led :A0\n  led :A1\n  dc_motor :M1\nend\n';
            const cases = [
                [`${head}studuino.buzzer.on(440)`, ['ブザーをつないでいません', 'studuino do ... end に buzzer と']],
                [`${head}studuino.led(:A2).on`, ['ポート A2 にLEDを', 'led :A2 と']],
                [`${head}studuino.light_sensor(:A6)`, ['ポート A6 にひかりセンサーを', 'light_sensor :A6 と']],
                [`${head}studuino.led.on`, ['LEDは A0, A1 に', 'studuino.led(:A0) のように']],
                ['studuino do\n  led :A6\nend', ['LEDはポート A6 に']],
                [
                    'studuino do\n  led :A0, calibration: 1\nend',
                    ['LEDにはほせいちがありません', 'dc_motor と servo_motor'],
                ],
                ['studuino do\n  dc_motor :M1, calibration: 120\nend', ['DCモーターのほせいちは']],
            ];
            for (const [code, messages] of cases) {
                const text = (await convertErrors(converter, target, code)).join('\n');
                for (const message of messages) expect(text).toContain(message);
            }
        });
    });
});

describe('Ruby Roundtrip: Studuino mode (sprite)', () => {
    test('a sprite uses the port settings of the project and has no studuino do', async () => {
        const { target, runtime } = withRuntimeApi(makeSpriteTarget(), STUDUINO_STORAGE);
        setupRubyGenerator();
        const converter = makeConverter(target, runtime, { version: '2' });
        await expectRoundTrip(
            converter,
            target,
            dedent`
            when_flag_clicked do
              studuino.servo_motor.angle = 45
            end
            `,
        );
        const errors = await convertErrors(converter, target, 'studuino do\nend');
        expect(errors.join('\n')).toContain('only be written in the Stage');
        const notDeclared = await convertErrors(converter, target, 'studuino.dc_motor(:M2).forward');
        expect(notDeclared.join('\n')).toContain('DC motor is not connected to port M2');
    });
});
