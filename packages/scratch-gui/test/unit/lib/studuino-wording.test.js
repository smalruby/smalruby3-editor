/* eslint-env jest */
// Studuino モードの言葉の決まり（docs/design-system/extension-modals.md の「Studuino モードの言葉」）。
// 「書き込み」ではなく「書きこみ」、ひらがなの表示では Studuino を「スタディーノ」と書く。
import ja from '../../../src/locales/ja';
import jaHira from '../../../src/locales/ja-Hira';

// Studuino モード（アーテックロボ）の画面の文言
const STUDUINO_KEY = new RegExp(
    '^(gui\\.(menuBar\\.smalrubotS1|studuino|smalrubotFirmware|connection\\.error\\.flashFirmware|' +
        'connection\\.smalrubotS1|smalruby3\\.extension\\.smalrubotS1|smalruby3\\.rubyToBlocksConverter\\.studuino)|' +
        'smalrubotS1\\.)',
);

const studuinoEntries = (messages) =>
    Object.entries(messages).filter(([key, value]) => STUDUINO_KEY.test(key) && typeof value === 'string');

// 商標の表記（Studuino®）と Ruby のコード（class Studuino・studuino.xxx）は、ひらがなの表示でもそのまま残す
const withoutKeptForms = (text) =>
    text
        .replace(/Studuino®/g, '')
        .replace(/class Studuino/g, '')
        .replace(/studuino\./g, '');

// 製品名として英字のまま「Studuino」と書く見出し（人間の判断・#3091。LED・DC と同じく英字の名前は英字で出す）
const PRODUCT_NAME_KEYS = ['gui.studuinoPracticeBoard.deviceTitle'];

describe('Studuino mode wording', () => {
    test('the Studuino mode keys exist', () => {
        expect(studuinoEntries(ja).length).toBeGreaterThan(100);
        expect(studuinoEntries(jaHira).length).toBeGreaterThan(100);
    });

    test('ja says 書きこみ, not 書き込み', () => {
        const left = studuinoEntries(ja).filter(([, value]) => value.includes('書き込'));
        expect(left).toEqual([]);
    });

    test('parts are chosen (選ぶ), not assigned (割り当てる)', () => {
        // 「決まった割り当て」（つないで動かすときのポート）のような名詞は残してよい
        const jaLeft = studuinoEntries(ja).filter(([, value]) => /割り当て(る|て|た|ま|ず|な)/.test(value));
        const jaHiraLeft = studuinoEntries(jaHira).filter(([, value]) => /わりあて(る|て|た|ま|ず|な)/.test(value));
        expect(jaLeft).toEqual([]);
        expect(jaHiraLeft).toEqual([]);
    });

    test('ja-Hira writes Studuino as スタディーノ', () => {
        const left = studuinoEntries(jaHira).filter(
            ([key, value]) => !PRODUCT_NAME_KEYS.includes(key) && withoutKeptForms(value).includes('Studuino'),
        );
        expect(left).toEqual([]);
    });

    test('the practice board of the Studuino mode has the same title as the normal one', () => {
        expect(ja['gui.studuinoModePracticeBoard.title']).toBe('練習用の基板');
        expect(jaHira['gui.studuinoModePracticeBoard.title']).toBe('れんしゅうようのきばん');
    });

    test('the green flag tries on the practice board; the button next to it writes (#3097)', () => {
        expect(ja['gui.studuinoModePracticeBoard.note']).toBeUndefined();
        expect(ja['gui.studuinoModePracticeBoard.try']).toBeUndefined();
        expect(ja['gui.studuinoMode.flagChip']).toBeUndefined();
        expect(ja['gui.studuinoMode.writeButton']).toBe('Studuino に書きこむ');
        expect(jaHira['gui.studuinoMode.writeButton']).toBe('スタディーノにかきこむ');
    });

    test('the practice board titles are short (#3091)', () => {
        expect(ja['gui.studuinoPracticeBoard.practiceTitle']).toBe('練習用の基板');
        expect(jaHira['gui.studuinoPracticeBoard.practiceTitle']).toBe('れんしゅうようのきばん');
        expect(ja['gui.studuinoPracticeBoard.deviceTitle']).toBe('実機（Studuino）');
        expect(jaHira['gui.studuinoPracticeBoard.deviceTitle']).toBe('じっき（Studuino）');
    });

    test('a stopped DC motor says only 止まっている, whether braked or coasting (#3091)', () => {
        expect(ja['gui.studuinoModePracticeBoard.motorStop']).toBe('止まっている');
        expect(jaHira['gui.studuinoModePracticeBoard.motorStop']).toBe('とまっている');
        expect(ja['gui.studuinoModePracticeBoard.motorBrake']).toBeUndefined();
        expect(ja['gui.studuinoModePracticeBoard.motorCoast']).toBeUndefined();
        expect(jaHira['gui.studuinoModePracticeBoard.motorBrake']).toBeUndefined();
        expect(jaHira['gui.studuinoModePracticeBoard.motorCoast']).toBeUndefined();
    });
});
