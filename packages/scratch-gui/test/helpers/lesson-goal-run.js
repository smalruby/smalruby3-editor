/**
 * レッスンのチャレンジの goal（「できた」）を本物の VM で確かめるテストの共通の部品
 * （test/unit/lib/lessons/challenge-goals-*.test.js）。
 *
 * チャレンジの code（または上書きしたプログラム）をその locale の新しい作品に入れ、本物の goal-monitor
 * （attachGoalMonitor）の見張りを付けて動かす準備をする（prepareRun）。
 */
import VM from '@smalruby/scratch-vm';
import { findChallenge, localizeCode } from '../../src/lib/lessons/courses';
import { attachGoalMonitor } from '../../src/lib/lessons/goal-monitor';
import { attachPracticeLoopback } from '../../src/lib/lessons/practice-loopback';
import { normalizePartner } from '../../src/lib/lessons/practice-partner';
import { ROLES, challengeForRole, swapRoleText } from '../../src/lib/lessons/role-swap';
import { targetCodeToBlocks } from '../../src/lib/ruby-to-blocks-converter';

// jsdom の performance に mark / measure が無い（scratch-vm が読み込み時に呼ぶ）
if (typeof performance.mark !== 'function') performance.mark = () => {};
if (typeof performance.measure !== 'function') performance.measure = () => {};

// 新しい作品のネコの音の名前（scratch-l10n の gui.defaultProject.meow。ja-Hira は訳が無く Meow）
// The VM here has no storage and is made again for every locale and challenge, so it warns for every costume and
// sound of the project and for every extension it loads again (thousands of lines in one test file). Jest formats
// each console call with its stack trace in the parent process, and on CI that kept the workers waiting for
// minutes after the file had passed. Drop only these known warnings; any other log of the VM is still shown.
const EXPECTED_VM_WARNINGS = [
    /^No storage module present; cannot load /,
    /^Central dispatch replacing existing service provider for /,
];
// eslint-disable-next-line no-console
const consoleLog = console.log;
// eslint-disable-next-line no-console
console.log = (...args) => {
    if (
        args[0] === 'vm' &&
        args[1] === 'warn' &&
        typeof args[2] === 'string' &&
        EXPECTED_VM_WARNINGS.some((pattern) => pattern.test(args[2]))
    ) {
        return;
    }
    consoleLog(...args);
};

const CAT_SOUND = { ja: 'ニャー', 'ja-Hira': 'Meow', en: 'Meow' };
export const LOCALES = Object.keys(CAT_SOUND);

export const costume = (name) => ({
    name,
    assetId: 'cd21514d0531fdffb22204e0ec5ed84a',
    md5ext: 'cd21514d0531fdffb22204e0ec5ed84a.svg',
    dataFormat: 'svg',
    rotationCenterX: 0,
    rotationCenterY: 0,
});
const sound = (name) => ({
    name,
    assetId: '83c36d806dc92327b9e7049a565c6bff',
    md5ext: '83c36d806dc92327b9e7049a565c6bff.wav',
    dataFormat: 'wav',
    rate: 48000,
    sampleCount: 1,
});
// ライブラリのスプライト（spriteCodes で足すもの）のコスチューム・音（sprites.json と同じ名前。レッスン 5 の
// 「Meow の音を鳴らす」「コスチュームを shimacat-b にする」のため）
const LIBRARY_SPRITES = {
    Shimacat: { costumes: ['shimacat-a', 'shimacat-b'], sounds: ['Meow'] },
    // シマネコの役（名前を入れかえた形・#2061）では、spriteCodes の相手がシマラビになる
    Shimaraby: { costumes: ['shimaraby-a', 'shimaraby-b'], sounds: ['Chirp'] },
};
const sprite = (name, sounds, costumes = ['costume1']) => ({
    isStage: false,
    name,
    variables: {},
    lists: {},
    broadcasts: {},
    blocks: {},
    comments: {},
    costumes: costumes.map(costume),
    sounds: sounds.map(sound),
    visible: true,
    x: 0,
    y: 0,
    size: 100,
    direction: 90,
    draggable: false,
    rotationStyle: 'all around',
    currentCostume: 0,
    volume: 100,
    layerOrder: 1,
});

const spriteFor = (name) =>
    LIBRARY_SPRITES[name]
        ? sprite(name, LIBRARY_SPRITES[name].sounds, LIBRARY_SPRITES[name].costumes)
        : sprite(name, []);

// その locale の新しい作品に、チャレンジで足すもの（Canyon / Arctic・spriteCodes のスプライト）を足した状態
const projectFor = (locale, { sprites }) => ({
    targets: [
        {
            isStage: true,
            name: 'Stage',
            variables: {},
            lists: {},
            broadcasts: {},
            blocks: {},
            comments: {},
            costumes: [costume('backdrop1'), costume('Canyon'), costume('Arctic')],
            sounds: [sound('pop')],
            currentCostume: 0,
            volume: 100,
            layerOrder: 0,
        },
        sprite('Sprite1', [CAT_SOUND[locale]]),
        ...sprites.map(spriteFor),
    ],
    monitors: [],
    extensions: [],
    meta: { semver: '3.0.0' },
});

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// メッシュの拡張は jest ではサーバーにつなぐ部品（Apollo のクライアント）を作れず meshService が無いので、
// つないでいないときの受信の置き場（remoteData）と読み方（data-sender.js の getRemoteVariable: いちばん新しい
// 値）だけを持つ代わりを入れる。練習相手（practice-loopback.js）はこの置き場に相手の値を入れる
const fakeMeshService = () => ({
    meshId: 'me',
    groupId: null,
    remoteData: {},
    getRemoteVariable(name) {
        let latest = null;
        let latestTimestamp = 0;
        Object.values(this.remoteData).forEach((node) => {
            if (Object.prototype.hasOwnProperty.call(node, name) && node[name].timestamp > latestTimestamp) {
                latestTimestamp = node[name].timestamp;
                latest = node[name].value;
            }
        });
        return latest;
    },
    getGlobalVariables: () => [],
    fireEvent: () => {},
    sendData: async () => {},
});

const loadExtension = async (vm, id) => {
    if (vm.extensionManager.isExtensionLoaded(id)) return;
    // 音楽の拡張は読み込むときに音を decode する。音の無いテストでは decode を空（player が undefined）にして、
    // 読み込んだあとは音の無いまま（player が undefined なら鳴らさずに拍だけ待つ）
    const audioEngine = vm.runtime.audioEngine;
    const silent = id === 'music' && !audioEngine;
    if (silent) vm.runtime.audioEngine = { decodeSoundPlayer: () => Promise.resolve() };
    await vm.extensionManager.loadExtensionURL(id);
    if (silent) vm.runtime.audioEngine = audioEngine;
    const ext = id === 'meshV2' ? vm.runtime.peripheralExtensions.meshV2 : null;
    if (ext && !ext.meshService) ext.meshService = fakeMeshService();
};

export const until = async (predicate, timeout) => {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        if (predicate()) return true;
        await sleep(20);
    }
    return predicate();
};

export const insert = async (vm, target, code) => {
    const converter = await targetCodeToBlocks(vm, target, code, null, { version: '2' });
    expect(converter.errors).toEqual([]);
    await converter.apply();
};

// ステージのプログラムのチャレンジ 4 は 1 秒の待ちが 6 回ある
export const WAIT_FOR_GOAL_MS = 9000;

// チャレンジの code（または codeOverride）をその locale の新しい作品に入れ、goal の見張りを付けて動かす準備をする。
// codeOverride は code の Ruby か、ほかのスプライトにも入れるときは `{code, sprites: {名前: Ruby}}`。
// 戻り値の ctx でチャレンジの操作をし、isSatisfied() で「できた」かを見る
// withoutAddedSprites は、課題で足すスプライトを足し忘れた作品にする
// notYetSeconds は、動き続けるプログラムで「まだ」と知らせるまでの秒（待つテストを短くするとき）
export const prepareRun = async (
    id,
    locale,
    override = null,
    { role = ROLES.SHIMARABY, notYetSeconds = null, withoutAddedSprites = false } = {},
) => {
    const codeOverride = override !== null && typeof override === 'object' ? override.code : override;
    const spriteOverrides = override !== null && typeof override === 'object' ? override.sprites || {} : {};
    // シマネコの役は、名前を入れかえた形のチャレンジ（答え・練習相手も入れかわる）
    const challenge = challengeForRole(findChallenge(id).challenge, role);
    // 操作で押すスプライトの名前も、役に合わせて入れかえる
    const roleName = (name) => (role === ROLES.SHIMACAT ? swapRoleText(name) : name);
    const vm = new VM();
    // 生徒が足すスプライト（始めからいないもの）は、見張りを付けたあとに足す（「足したスプライト」を見る条件のため）
    const startSprites = (challenge.setup && challenge.setup.sprites) || [];
    const allSprites = challenge.spriteCodes.map((s) => s.sprite);
    const addedSprites = allSprites.filter((name) => !startSprites.includes(name));
    await vm.loadProject(projectFor(locale, { sprites: allSprites.filter((name) => startSprites.includes(name)) }));
    // 始めるときに読み込む拡張機能（3-3 のメッシュ）。プログラムを入れる前に読み込む
    for (const id of (challenge.setup && challenge.setup.extensions) || []) {
        await loadExtension(vm, id);
    }
    const stage = vm.runtime.getTargetForStage();
    const cat = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === 'Sprite1');
    vm.setEditingTarget(cat.id);

    let satisfied = false;
    let partsDone = null;
    let notYetCount = 0;
    const attach = () =>
        attachGoalMonitor(
            vm,
            challenge.goal,
            () => {
                satisfied = true;
            },
            {
                parts: challenge.taskParts,
                onPartsChange: (done) => {
                    partsDone = done;
                },
                onNotYet: () => {
                    notYetCount += 1;
                },
                notYetSeconds: notYetSeconds || challenge.notYetSeconds,
            },
        );
    if (addedSprites.length > 0 && !withoutAddedSprites) {
        attach();
        for (const name of addedSprites) await vm.addSprite(spriteFor(name));
        vm.setEditingTarget(cat.id);
    }

    // 始めるときにステージに入れるプログラム（5-2 のリスト「NGワード」の用意）。答えのプログラムはそのリストを使う
    if (challenge.setup && challenge.setup.stageCode) {
        await insert(vm, stage, localizeCode(challenge.setup.stageCode, locale));
    }
    if (codeOverride === null) {
        for (const { sprite: name, code } of challenge.spriteCodes) {
            const target = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === name);
            await insert(vm, target, localizeCode(code, locale));
        }
    }
    for (const [name, code] of Object.entries(spriteOverrides)) {
        const target = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === name);
        await insert(vm, target, code);
    }
    await insert(
        vm,
        challenge.codeTarget === 'stage' ? stage : cat,
        codeOverride === null ? localizeCode(challenge.code, locale) : codeOverride,
    );

    // 音声合成（チャレンジ 10）はネットワークにつながないので、しゃべるブロックは何もしない
    if (vm.runtime._primitives.text2speech_speakAndWait) {
        vm.runtime._primitives.text2speech_speakAndWait = () => {};
    }
    // マウスのふれ方はレンダラーが無いので、テストで決める
    let touching = false;
    cat.isTouchingObject = (object) => object === '_mouse_' && touching;

    let questions = 0;
    vm.runtime.on('QUESTION', (q) => {
        if (q !== null) questions += 1;
    });
    // 練習相手（ひとりのとき）。ボタンは ctx.partnerPress で押す
    const partner = normalizePartner(challenge.partner, locale);
    const loop = partner ? attachPracticeLoopback({ vm, partner }) : null;
    if (addedSprites.length === 0 || withoutAddedSprites) attach();
    vm.start();

    const ctx = {
        vm,
        locale,
        cat,
        stage,
        isSatisfied: () => satisfied,
        // 「動かしたのに『できた！』が出ない」と知らせた回数（［どこがまだ？］を出す）
        notYetCount: () => notYetCount,
        // 課題の文の言葉のうち、できたもの（ja の言葉。taskParts のあるチャレンジ）
        doneWords: () => challenge.taskParts.filter((_, i) => partsDone && partsDone[i]).map((p) => p.words.ja),
        // 拡張機能を足す（課題で生徒が足す）
        addExtension: (id) => loadExtension(vm, id),
        // 練習相手のパネルのボタンを押す（何番目か）
        partnerPress: async (index) => {
            const result = loop.press(index);
            await sleep(50);
            return result;
        },
        // シマネコ（spriteCodes のスプライト）を押す
        clickSprite: async (name) => {
            const target = vm.runtime.targets.find((t) => t.isOriginal && t.getName() === roleName(name));
            vm.runtime.startHats('event_whenthisspriteclicked', null, target);
            await sleep(50);
        },
        // 作品のタイマー（「タイマー」ブロックの値）を進める
        skipSeconds: (seconds) => {
            vm.runtime.ioDevices.clock._projectTimer.startTime -= seconds * 1000;
        },
        // 「乱数」ブロックが返す数を、決めた数のくり返しにする（Math.random はほかでも呼ばれるので、ブロックの
        // 関数を差しかえる。見張りは差しかえた関数も包むので、引数 FROM / TO は記録される）
        randoms: (values) => {
            let i = 0;
            vm.runtime._primitives.operator_random = () => {
                const value = values[i % values.length];
                i += 1;
                return value;
            };
            vm.runtime.targets.forEach((target) => target.blocks.resetCache());
        },
        // 「現在の (時)」が返す時を決める（5-3 の夜の自動返信。ほかの「現在の」はそのまま）
        hour: (value) => {
            const original = vm.runtime._primitives.sensing_current;
            vm.runtime._primitives.sensing_current = (args, util) =>
                String(args.CURRENTMENU).toLowerCase() === 'hour' ? value : original(args, util);
            vm.runtime.targets.forEach((target) => target.blocks.resetCache());
        },
        touch: (value) => {
            touching = value;
        },
        press: async (key) => {
            vm.postIOData('keyboard', { key, isDown: true });
            await sleep(50);
            vm.postIOData('keyboard', { key, isDown: false });
            await sleep(50);
        },
        click: async () => {
            vm.runtime.startHats('event_whenthisspriteclicked', null, cat);
            await sleep(50);
        },
        answer: async (text) => {
            const asked = questions;
            expect(await until(() => questions > asked - 1 && questions > 0, 2000)).toBe(true);
            vm.runtime.emit('ANSWER', text);
            questions = 0;
            await sleep(50);
        },
    };
    return { vm, ctx, isSatisfied: () => satisfied };
};

export const quitVm = (vm) => {
    if (vm) {
        vm.stopAll();
        vm.runtime.quit();
    }
};
