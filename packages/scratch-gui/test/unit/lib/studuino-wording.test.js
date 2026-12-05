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
        const left = studuinoEntries(jaHira).filter(([, value]) => withoutKeptForms(value).includes('Studuino'));
        expect(left).toEqual([]);
    });

    test('the practice board of the Studuino mode has the same title as the normal one and a one-line note', () => {
        expect(ja['gui.studuinoModePracticeBoard.title']).toBe('練習用の基板');
        expect(jaHira['gui.studuinoModePracticeBoard.title']).toBe('れんしゅうようのきばん');
        expect(ja['gui.studuinoModePracticeBoard.note']).toBe('［旗のスクリプトを試す］で試せます。');
        expect(jaHira['gui.studuinoModePracticeBoard.note']).toBe('［はたのスクリプトをためす］でためせます。');
    });
});
