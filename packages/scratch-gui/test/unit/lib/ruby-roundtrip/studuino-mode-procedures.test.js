/**
 * Block definitions (My Blocks) in the Ruby of Studuino mode (#3162): the `def` and the calls of Ruby v2
 * are used as they are. The forms that cannot be written into the board (a recursive call, a string to an
 * argument) are errors of the conversion, decided as the blocks decide them (docs/studuino-mode/README.md
 * 「Ruby」「ブロック定義を使う」).
 */
import dedent from 'dedent';
import jaMessages from '../../../../src/locales/ja';
import {
    expectRoundTrip,
    makeConverter,
    makeSpriteTarget,
    makeStageTarget,
    setupRubyGenerator,
} from '../../helpers/ruby-roundtrip-helper';

const STUDUINO_STORAGE = {
    version: 1,
    mode: 'studuino',
    ports: { M1: 'dc_motor', M2: 'dc_motor', A0: 'led' },
};

const HEAD = 'studuino do\n  dc_motor :M1\n  dc_motor :M2\n  led :A0\nend\n\n';

const withRuntimeApi = (made, storage) => {
    made.runtime.emit = () => {};
    made.runtime.extensionStorage = storage ? { smalrubotS1: storage } : {};
    return made;
};

const translateWith = (locale) => (message, values) => {
    let text = locale[message.id] || message.defaultMessage;
    Object.keys(values || {}).forEach((key) => {
        text = text.replace(new RegExp(`\\{\\s*${key}\\s*\\}`, 'g'), values[key]);
    });
    return text;
};

const blocksOf = (converter, opcode) => Object.values(converter._context.blocks).filter((b) => b.opcode === opcode);

describe('Ruby Roundtrip: block definitions in Studuino mode (#3162)', () => {
    let target, runtime, converter;

    const setup = (made, storage, options = {}) => {
        ({ target, runtime } = withRuntimeApi(made, storage));
        setupRubyGenerator();
        converter = makeConverter(target, runtime, { version: '2', ...options });
    };

    const convertErrors = async (code) => {
        const ok = await converter.targetCodeToBlocks(target, code);
        expect(ok).toBe(false);
        return converter.errors;
    };

    const convertOk = async (code) => {
        const ok = await converter.targetCodeToBlocks(target, code);
        expect(converter.errors).toEqual([]);
        expect(ok).toBe(true);
    };

    beforeEach(() => setup(makeStageTarget(), STUDUINO_STORAGE));

    test('forward, backward and spin come back as they are', async () => {
        await expectRoundTrip(
            converter,
            target,
            HEAD +
                dedent`
            def 前に進む
              studuino.dc_motor(:M1).forward
              studuino.dc_motor(:M2).forward
            end

            def 後ろに進む
              studuino.dc_motor(:M1).backward
              studuino.dc_motor(:M2).backward
            end

            def スピンする(秒)
              studuino.dc_motor(:M1).forward
              studuino.dc_motor(:M2).backward
              sleep(秒)
              studuino.dc_motor(:M1).brake
              studuino.dc_motor(:M2).brake
            end

            when_flag_clicked do
              前に進む
              sleep(1)
              後ろに進む
              sleep(1)
              スピンする(2)
            end
            `,
        );
        expect(blocksOf(converter, 'procedures_definition')).toHaveLength(3);
        expect(blocksOf(converter, 'procedures_call')).toHaveLength(3);
    });

    test('a boolean argument and a call from a definition come back as they are', async () => {
        await expectRoundTrip(
            converter,
            target,
            HEAD +
                dedent`
            def 止まる
              studuino.dc_motor(:M1).brake
              studuino.dc_motor(:M2).brake
            end

            def 光って進む(秒, 光る)
              if 光る
                studuino.led.on
              end
              studuino.dc_motor(:M1).forward
              studuino.dc_motor(:M2).forward
              sleep(秒 * 2)
              止まる
              studuino.led.off
            end

            when_flag_clicked do
              光って進む(0.5, true)
              光って進む(1, false)
            end
            `,
        );
        expect(blocksOf(converter, 'argument_reporter_boolean').filter((b) => !b.shadow)).toHaveLength(1);
    });

    test('a definition in a sprite comes back as it is', async () => {
        setup(makeSpriteTarget(), STUDUINO_STORAGE);
        await expectRoundTrip(
            converter,
            target,
            dedent`
            def 前に進む
              studuino.dc_motor(:M1).forward
              studuino.dc_motor(:M2).forward
            end

            when_flag_clicked do
              前に進む
            end
            `,
        );
    });

    test('a definition that calls itself is an error, at the call', async () => {
        const errors = await convertErrors(
            HEAD +
                dedent`
            def ずっと進む
              studuino.dc_motor(:M1).forward
              ずっと進む
            end

            when_flag_clicked do
              ずっと進む
            end
        `,
        );
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(8);
        expect(errors[0].text).toContain('"ずっと進む"');
        expect(errors[0].text).toContain('calls itself');
    });

    test('a definition that comes back to itself through another definition is an error', async () => {
        const errors = await convertErrors(
            HEAD +
                dedent`
            def 進む
              曲がる
            end

            def 曲がる
              進む
            end

            when_flag_clicked do
              進む
            end
        `,
        );
        expect(errors).toHaveLength(1);
        // 進む → 曲がる → 進む: the call that comes back is in 曲がる
        expect(errors[0].row).toBe(11);
        expect(errors[0].text).toContain('"進む"');
    });

    test('a loop closed by a call before the definition is an error, at that call', async () => {
        const errors = await convertErrors(
            HEAD +
                dedent`
            def 進む
              曲がる
            end

            def 曲がる
              進む
            end

            when_flag_clicked do
              曲がる
            end
        `,
        );
        expect(errors).toHaveLength(1);
        // 曲がる → 進む → 曲がる: the call that comes back is in 進む, before 曲がる is defined
        expect(errors[0].row).toBe(7);
        expect(errors[0].text).toContain('"曲がる"');
        expect(errors[0].text).toContain('calls itself');
    });

    test('a variable to an argument is not an error', async () => {
        await convertOk(
            HEAD +
                dedent`
            def スピンする(秒)
              sleep(秒)
            end

            when_flag_clicked do
              $x = 1
              @y = 2
              スピンする($x)
              スピンする(@y)
            end
        `,
        );
    });

    test('a string to an argument is an error', async () => {
        const errors = await convertErrors(
            HEAD +
                dedent`
            def スピンする(秒)
              sleep(秒)
            end

            when_flag_clicked do
              スピンする("すこし")
            end
        `,
        );
        expect(errors).toHaveLength(1);
        expect(errors[0].row).toBe(11);
        expect(errors[0].text).toContain('"スピンする"');
        expect(errors[0].text).toContain('number');
    });

    test('a string of a number to an argument is a number, as in the blocks', async () => {
        await convertOk(
            HEAD +
                dedent`
            def スピンする(秒)
              sleep(秒)
            end

            when_flag_clicked do
              スピンする("2")
            end
        `,
        );
    });

    test('a definition that is not called from the flag is not checked, as in the blocks', async () => {
        await convertOk(
            HEAD +
                dedent`
            def ずっと進む
              ずっと進む
            end

            def スピンする(秒)
              sleep(秒)
            end

            when_key_pressed("space") do
              ずっと進む
              スピンする("すこし")
            end
        `,
        );
    });

    test('normal mode does not check the definitions', async () => {
        setup(makeStageTarget(), null);
        await convertOk(dedent`
            def ずっと進む(秒)
              ずっと進む(秒)
            end

            when_flag_clicked do
              ずっと進む("すこし")
            end
        `);
    });

    test('the messages in Japanese', async () => {
        converter.setTranslatorFunction(translateWith(jaMessages));
        const recursive = await convertErrors(
            HEAD +
                dedent`
            def ずっと進む
              ずっと進む
            end

            when_flag_clicked do
              ずっと進む
            end
        `,
        );
        expect(recursive[0].text).toContain('「ずっと進む」');
        expect(recursive[0].text).toContain('自分を呼ぶ');
        const string = await convertErrors(
            HEAD +
                dedent`
            def スピンする(秒)
              sleep(秒)
            end

            when_flag_clicked do
              スピンする("すこし")
            end
        `,
        );
        expect(string[0].text).toContain('「スピンする」');
        expect(string[0].text).toContain('数');
    });
});
