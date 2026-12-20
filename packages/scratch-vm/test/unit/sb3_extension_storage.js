const test = require('tap').test;

const Runtime = require('../../src/engine/runtime');
const sb3 = require('../../src/serialization/sb3');

// extensionStorage は拡張機能の ID でないキーもそのまま往復する。
// GUI は日本語モードで作った作品の印を extensionStorage.smalrubyJapaneseMode に置く
// （scratch-gui の src/lib/dncl/dncl-project-mark.js・#4397）。
test('sb3: extensionStorage keeps a key that is not an extension ID', (t) => {
    const rt = new Runtime();
    rt.extensionStorage.smalrubyJapaneseMode = { written: true };
    const json = JSON.parse(JSON.stringify(sb3.serialize(rt)));
    t.same(json.extensionStorage, { smalrubyJapaneseMode: { written: true } });

    const rt2 = new Runtime();
    return sb3.deserialize(json, rt2, null, false).then(() => {
        t.same(rt2.extensionStorage, { smalrubyJapaneseMode: { written: true } });
    });
});

test('sb3: a project without the key opens without it', (t) => {
    const rt = new Runtime();
    rt.extensionStorage.smalrubyJapaneseMode = { written: true };
    return sb3.deserialize({ targets: [], monitors: [], meta: {} }, rt, null, false).then(() => {
        t.same(rt.extensionStorage, {});
    });
});
