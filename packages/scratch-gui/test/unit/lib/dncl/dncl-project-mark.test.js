// === Smalruby: This file is Smalruby-specific (the mark of a project written in Japanese, #4397) ===
import {
    hasJapaneseModeMark,
    JAPANESE_MODE_STORAGE_KEY,
    setJapaneseModeMark,
    shouldOpenJapaneseTab,
} from '../../../../src/lib/dncl/dncl-project-mark';

// 保存・読みこみで印が往復することは scratch-vm の test/unit/sb3_extension_storage.js が確かめる

describe('the mark of a project written in Japanese', () => {
    test('a runtime without the mark is not marked', () => {
        expect(hasJapaneseModeMark({ extensionStorage: {} })).toBe(false);
        expect(hasJapaneseModeMark({})).toBe(false);
        expect(hasJapaneseModeMark(null)).toBe(false);
    });

    test('an unknown value under the key is not the mark', () => {
        expect(hasJapaneseModeMark({ extensionStorage: { [JAPANESE_MODE_STORAGE_KEY]: 'yes' } })).toBe(false);
        expect(hasJapaneseModeMark({ extensionStorage: { [JAPANESE_MODE_STORAGE_KEY]: {} } })).toBe(false);
    });

    test('setJapaneseModeMark writes the mark and takes it away', () => {
        const runtime = { extensionStorage: { smalrubotS1: { mode: 'normal' } } };
        expect(setJapaneseModeMark(runtime, true)).toBe(true);
        expect(hasJapaneseModeMark(runtime)).toBe(true);
        expect(setJapaneseModeMark(runtime, true)).toBe(false);
        expect(setJapaneseModeMark(runtime, false)).toBe(true);
        expect(hasJapaneseModeMark(runtime)).toBe(false);
        expect(runtime.extensionStorage).toEqual({ smalrubotS1: { mode: 'normal' } });
        expect(setJapaneseModeMark(runtime, false)).toBe(false);
    });

    test('setJapaneseModeMark makes the storage when the runtime has none', () => {
        const runtime = {};
        setJapaneseModeMark(runtime, true);
        expect(hasJapaneseModeMark(runtime)).toBe(true);
    });
});

describe('shouldOpenJapaneseTab', () => {
    const base = {
        marked: true,
        japaneseAvailable: true,
        japaneseLocked: false,
        studuinoMode: false,
        japaneseTabActive: false,
    };

    test('a marked project opens the Japanese tab', () => {
        expect(shouldOpenJapaneseTab(base)).toBe(true);
    });

    test('a project without the mark opens as it does now', () => {
        expect(shouldOpenJapaneseTab({ ...base, marked: false })).toBe(false);
    });

    test('not in a locale other than Japanese', () => {
        expect(shouldOpenJapaneseTab({ ...base, japaneseAvailable: false })).toBe(false);
    });

    test('not in a lesson that does not allow Japanese', () => {
        expect(shouldOpenJapaneseTab({ ...base, japaneseLocked: true })).toBe(false);
    });

    test('not for a project of the Studuino mode', () => {
        expect(shouldOpenJapaneseTab({ ...base, studuinoMode: true })).toBe(false);
    });

    test('not again when the Japanese tab is already open', () => {
        expect(shouldOpenJapaneseTab({ ...base, japaneseTabActive: true })).toBe(false);
    });
});
