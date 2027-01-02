// === Smalruby: This file is Smalruby-specific (lesson goal monitor) ===
// レッスンモードのあいだ VM を見張り、チャレンジの goal を満たしたら知らせる。
// 判定そのものは goal.js（純粋関数）。ここは VM との接続だけ:
//   - ブロックの実行: vm-execution-hook.js（opcode・引数・スレッド → run）
//   - スクリプトの始まり: vm-execution-hook.js の hookThreadStart（ハットだけで止まったものも・#5856）
//   - 言った文字:     runtime の 'SAY' イベント（looks_say / looks_sayforsecs / think）
//   - 答え:           runtime の 'ANSWER' イベント（「聞いて待つ」に入力したとき）
//   - 基板の命令・センサーの読み: Studuino の拡張機能の 'STUDUINO_COMMAND_LOG' イベント（実機でも練習用の基板でも
//                     同じ記録）。'STUDUINO_COMMAND_LOG_CLEAR'（緑の旗・作品の読みこみ）で「そのときのセンサーの値」を消す
//   - ルビータブの書きかえ: エディタが、書きかえた Ruby をブロックに変えたときに runtime へ出す
//                     RUBY_EDIT_APPLIED_EVENT（emitRubyEditApplied・#3042）
//   - 練習ゲーム:     甲子園の拡張機能の 'KOSHIEN_MOCK_STATE' イベント（練習ゲームの状態）。見張りを始めたあとに
//                     始まったゲームの状態だけを見る（前のゲームの「ゴールした」で、開いたとたんに「できた」にしない）
//   - いまの状態:     takeSnapshot（変数・リスト・スプライト数・コスチューム・位置・拡張機能）と、エディタの画面の状態
//                     （いまのタブ・クイズの答え。attachGoalMonitor の getUi・#2134）
// チャレンジに課題の文の言葉と条件の組（taskParts）があれば、言葉ごとの「できた・まだ」（task-parts.js）と、
// 動かしたのに「できた！」が出ないこと（try-watch.js）も知らせる。
// 判定は、何か記録があったあとの次の step（runtime の 'BEFORE_STEP'）で 1 回だけ行う。
import {
    clearBoardSensors,
    createFacts,
    evaluateGoal,
    forgetSenders,
    recordAnswer,
    recordBoardEntry,
    recordCheck,
    recordExecution,
    recordRubyEdit,
    recordSay,
    recordStart,
    startRun,
    whenTrue,
} from './goal';
import { createTaskPartsTracker } from './task-parts';
import { createTryWatch, isAsking } from './try-watch';
import { hookOpcodeExecution, hookSpriteClick, hookThreadStart, resetExecuteCaches } from './vm-execution-hook';

// scratch-vm の scratch3_smalrubot_s1/command-log.js のイベント名（#2193）
export const STUDUINO_COMMAND_LOG_EVENT = 'STUDUINO_COMMAND_LOG';
export const STUDUINO_COMMAND_LOG_CLEAR_EVENT = 'STUDUINO_COMMAND_LOG_CLEAR';

// ルビータブで書きかえた Ruby をブロックに変えた（エディタが出す。scratch-vm は出さない・#3042）
export const RUBY_EDIT_APPLIED_EVENT = 'SMALRUBY_RUBY_EDIT_APPLIED';

/**
 * ルビータブで書きかえた Ruby をブロックに変えたことを runtime に知らせる（goal の `rubyEdited` が見る）。
 * 旗・タブの切りかえ・ルビータブの実行など、書きかえた Ruby を変えたところから呼ぶ。日本語のプログラムでは呼ばない。
 * @param {object} vm - VM。
 */
export const emitRubyEditApplied = (vm) => {
    if (vm && vm.runtime && typeof vm.runtime.emit === 'function') vm.runtime.emit(RUBY_EDIT_APPLIED_EVENT);
};

// scratch-vm の extensions/koshien/index.js のイベント名（練習ゲームの状態が変わるたびに出る）
export const KOSHIEN_MOCK_STATE_EVENT = 'KOSHIEN_MOCK_STATE';

/**
 * 練習ゲームの状態（`runtime.koshienMockState` と同じ形）から、自分のプレイヤーの分を取り出す。
 * @param {?object} state - 練習ゲームの状態。
 * @returns {?object} `{status, score, goalTurn, items, turn, over}`。ゲームがまだ無ければ null。
 */
export const readKoshienPlayer = (state) => {
    const game = state && state.game;
    if (!game || !Array.isArray(game.pawns)) return null;
    const pawn = game.pawns.find((one) => one && one.isUser);
    if (!pawn) return null;
    return {
        status: pawn.status,
        score: pawn.score,
        goalTurn: typeof pawn.goalTurn === 'number' ? pawn.goalTurn : null,
        items: { ...(pawn.items || {}) },
        turn: game.turn,
        over: Boolean(game.over),
    };
};

const originalTargets = (runtime) => (runtime.targets || []).filter((target) => target.isOriginal !== false);

const costumeCount = (target) => {
    if (typeof target.getCostumes === 'function') return target.getCostumes().length;
    return target.sprite && Array.isArray(target.sprite.costumes) ? target.sprite.costumes.length : 0;
};

/**
 * ターゲットごとのコスチューム（背景）の数と、いまのコスチュームの番号（0 から）。
 * @param {object} runtime - VM の runtime。
 * @returns {object} ターゲット id → `{isStage, count, current}`。
 */
export const takeCostumeCounts = (runtime) => {
    const counts = {};
    originalTargets(runtime).forEach((target) => {
        counts[target.id] = {
            isStage: Boolean(target.isStage),
            count: costumeCount(target),
            current: Number.isInteger(target.currentCostume) ? target.currentCostume : null,
        };
    });
    return counts;
};

/**
 * スプライトごとの位置（ステージは入れない）。
 * @param {object} runtime - VM の runtime。
 * @returns {object} ターゲット id → `{x, y}`。
 */
export const takePositions = (runtime) => {
    const positions = {};
    originalTargets(runtime).forEach((target) => {
        if (target.isStage || typeof target.x !== 'number' || typeof target.y !== 'number') return;
        positions[target.id] = { x: target.x, y: target.y };
    });
    return positions;
};

// ターゲット id → 名前。ステージは 1 つだけなので、名前を見ない（null）
const takeNames = (runtime) => {
    const names = {};
    originalTargets(runtime).forEach((target) => {
        names[target.id] = target.isStage || typeof target.getName !== 'function' ? null : target.getName();
    });
    return names;
};

// 作品を読みこむとターゲットの id が変わるので、始めの id を、同じ名前のターゲットの新しい id に付けかえる。
// 同じ名前が無いものは、そのまま残す（あとでまた読みこんだ作品にあるかもしれない）
const renameKeys = (byId, newIds) =>
    Object.fromEntries(Object.entries(byId).map(([id, value]) => [newIds[id] || id, value]));

const variablesOf = (target) => Object.values(target.variables || {});

/**
 * いまの作品の状態（goal.js の result 系の条件が見るもの）。
 * @param {object} vm - VM。
 * @param {object} baselineCostumes - 見張りを始めたときの takeCostumeCounts。
 * @param {object} [baselinePositions] - 見張りを始めたときの takePositions。
 * @param {object} [ui] - エディタの画面の状態（`{activeTab, partQuizSolved, readinessAnswered}`）。
 * @param {?object} [koshienState] - 見張りを始めたあとに始まったゲームの、いちばん新しい練習ゲームの状態（無ければ null）。
 * @returns {object} snapshot。
 */
export const takeSnapshot = (vm, baselineCostumes, baselinePositions = {}, ui = {}, koshienState = null) => {
    const runtime = vm.runtime;
    const targets = originalTargets(runtime);
    const variables = [];
    targets.forEach((target) => {
        variablesOf(target).forEach((variable) => {
            variables.push({
                name: variable.name,
                type: variable.type || '',
                value: variable.value,
                isStage: Boolean(target.isStage),
            });
        });
    });
    const extensionManager = vm.extensionManager;
    return {
        spriteCount: targets.filter((target) => !target.isStage).length,
        costumes: takeCostumeCounts(runtime),
        baselineCostumes,
        positions: takePositions(runtime),
        baselinePositions,
        ui,
        koshien: readKoshienPlayer(koshienState),
        variables,
        // 全部のブロックを見るので、条件（notEchoed）が読むときだけ調べる（判定はほぼ毎 step 走る）
        get receivedMessages() {
            return receivedMessageNames(runtime);
        },
        get sentMessages() {
            return sentMessageNames(runtime);
        },
        isExtensionLoaded: (id) =>
            Boolean(extensionManager && typeof extensionManager.isExtensionLoaded === 'function') &&
            extensionManager.isExtensionLoaded(id),
    };
};

// 言った時点の変数（ステージ + そのスプライト。スカラーだけ）
const readScalarVariables = (runtime, target) => {
    const values = {};
    const stage = typeof runtime.getTargetForStage === 'function' ? runtime.getTargetForStage() : null;
    [stage, target].forEach((owner) => {
        if (!owner) return;
        variablesOf(owner).forEach((variable) => {
            if ((variable.type || '') === '') values[variable.name] = variable.value;
        });
    });
    return values;
};

// メッシュで自分以外のノード（練習相手を含む）から届いている変数の値。自分の値（`remoteData[meshId]`。
// 自分の変数の「センサーの値」用）は入れない。メッシュの拡張が無ければ空
const readRemoteValues = (runtime) => {
    const ext = runtime.peripheralExtensions && runtime.peripheralExtensions.meshV2;
    const service = ext && ext.meshService;
    if (!service || !service.remoteData) return [];
    const values = [];
    Object.entries(service.remoteData).forEach(([nodeId, node]) => {
        if (nodeId === service.meshId || !node) return;
        Object.values(node).forEach((entry) => {
            if (entry && typeof entry.value !== 'undefined') values.push(String(entry.value));
        });
    });
    return values;
};

// スレッドの始まり（ハット）を run の形にする。パレットで押したブロックはスプライトのブロックに無く、
// runtime.flyoutBlocks にある（execute.js も flyoutBlocks から探す）。それを `palette` として分ける（#2134）
export const describeThread = (thread, runtime) => {
    const container = thread.blockContainer || (thread.target && thread.target.blocks);
    const own = container && typeof container.getBlock === 'function' ? container.getBlock(thread.topBlock) : null;
    const flyout = runtime && runtime.flyoutBlocks;
    const fromPalette =
        !own && Boolean(thread.stackClick) && Boolean(flyout && flyout.getBlock && flyout.getBlock(thread.topBlock));
    const block = own || (fromPalette ? flyout.getBlock(thread.topBlock) : null);
    const fields = {};
    if (block && block.fields) {
        Object.entries(block.fields).forEach(([name, field]) => {
            fields[name] = field && typeof field.value !== 'undefined' ? field.value : field;
        });
    }
    return {
        trigger: {
            hat: block ? block.opcode : null,
            fields,
            stackClick: Boolean(thread.stackClick),
            palette: fromPalette,
        },
        targetId: thread.target ? thread.target.id : null,
        isStage: Boolean(thread.target && thread.target.isStage),
    };
};

// メッセージを送るブロック（goal.js の BROADCAST_OPCODES と同じ）
const BROADCAST_OPCODES = new Set(['event_broadcast', 'event_broadcastandwait', 'meshV2_broadcastWithValue']);

// 拍の数だけ待つ音楽のブロック。待つあいだ毎フレーム呼ばれるので、待ちの呼び直し（スタックのタイマーがもうある）は
// 記録しない（「ドラムを 3 回鳴らした」を、鳴らした回数で数える・#2796）
const MUSIC_TIMED_OPCODES = new Set(['music_playDrumForBeats', 'music_restForBeats', 'music_playNoteForBeats']);
const isWaitingRecall = (opcode, util) =>
    MUSIC_TIMED_OPCODES.has(opcode) && Boolean(util.stackFrame && util.stackFrame.timer);

// 答えも記録するブロック。「はい」は動いた記録にも入れる（「〜したら言う」が、したあとに言ったかを見る。goal.js の whenTrue）
const CHECK_OPCODES = new Set(['sensing_touchingobject']);

// 最後に動いたブロックが「すべてを止める」か
const stopsAll = (run) => {
    const last = run.ops.control_stop && run.ops.control_stop.ran.slice(-1)[0];
    return Boolean(last) && last.seq === run.seq - 1 && last.args.STOP_OPTION === 'all';
};

// ブロックの「送る」メッセージの名前（▼ の影ブロックの BROADCAST_OPTION）。レポーターを入れているなど
// 分からないときは null
const blockMessageName = (container, block) => {
    if (block.fields && block.fields.BROADCAST_OPTION) return block.fields.BROADCAST_OPTION.value;
    const input = block.inputs && block.inputs.BROADCAST_INPUT;
    if (!input || input.block !== input.shadow) return null;
    const shadow = container.getBlock(input.shadow);
    const field = shadow && shadow.fields && shadow.fields.BROADCAST_OPTION;
    return field ? field.value : null;
};

// いまのプログラム（ハットから始まるスクリプト）が送るメッセージの名前。置きっぱなしのブロックは動かないので入れない
const sentMessageNames = (runtime) =>
    originalTargets(runtime).flatMap(({ blocks }) =>
        Object.values((blocks && blocks._blocks) || {})
            .filter((block) => BROADCAST_OPCODES.has(block.opcode))
            .filter((block) => {
                const top = blocks.getBlock(blocks.getTopLevelScript(block.id));
                return Boolean(top) && runtime.getIsHat(top.opcode);
            })
            .map((block) => blockMessageName(blocks, block))
            .filter((name) => name !== null),
    );

// いまのプログラムが受け取るメッセージの名前（「〜を受け取ったとき」のハット）
const receivedMessageNames = (runtime) =>
    originalTargets(runtime).flatMap(({ blocks }) =>
        Object.values((blocks && blocks._blocks) || {})
            .filter((block) => block.opcode === 'event_whenbroadcastreceived')
            .map((block) => blockMessageName(blocks, block))
            .filter((name) => name !== null),
    );

// メッシュの拡張は、ほかのノードから届いた合図を「送る」の関数（つないだときに取った関数 = 見張りの包み）を直接
// 呼んで流す（broadcast-receiver.js）。そのときの util は最後に使われたもので、スレッドは「送る」を動かしていない。
// それを「このスレッドが送った」と記録すると、届いた合図の送り手がこの作品のスプライトになる（`sentBy: 'remote'`
// が通らない・送っていないスクリプトの「送る」が数えられる）ので、スレッドがいま送るブロックにいて、そのブロックの
// メッセージが送る名前と同じときだけ記録する（たまたま別の「送る」で止まっているスレッドに数えない）。
// スタックの分からないスレッド（テストの作り物）は記録する（#1645）
const isSendingThread = (thread, args) => {
    if (typeof thread.peekStack !== 'function') return true;
    const container = thread.blockContainer || (thread.target && thread.target.blocks);
    const block =
        container && typeof container.getBlock === 'function' ? container.getBlock(thread.peekStack()) : null;
    if (!block || !BROADCAST_OPCODES.has(block.opcode)) return false;
    const option = args && args.BROADCAST_OPTION;
    const sent = option && typeof option === 'object' ? option.name : option;
    const name = blockMessageName(container, block);
    if (name === null || sent === null || typeof sent === 'undefined') return true;
    return String(name).toUpperCase() === String(sent).toUpperCase();
};

// execute.js は引数のオブジェクトを使い回すので、記録する分は写す。
// BROADCAST_OPTION は `{id, name}` なのでメッセージ名だけにする。
const copyArgs = (args) => {
    if (!args || typeof args !== 'object') return {};
    const copy = {};
    Object.entries(args).forEach(([name, value]) => {
        if (value !== null && typeof value === 'object') {
            copy[name] = Object.prototype.hasOwnProperty.call(value, 'name') ? value.name : String(value);
        } else {
            copy[name] = value;
        }
    });
    return copy;
};

/**
 * VM を見張り、goal を満たしたら onSatisfied を 1 回だけ呼ぶ（呼んだら自分で外れる）。
 * @param {object} vm - VM（`vm.runtime` を使う）。
 * @param {Array<object>} goal - チャレンジの goal（goal.js）。
 * @param {function(): void} onSatisfied - 満たしたときに呼ぶ。
 * @param {object} [options] - 任意。
 * @param {function(): object} [options.getUi] - エディタの画面の状態（`{activeTab, partQuizSolved, readinessAnswered}`）を返す。
 *   `tab` / `partQuiz` の条件が見る。画面の状態が変わったら、返す関数の `refresh()` で判定を予約する。
 * @param {?Array<object>} [options.parts] - チャレンジの taskParts。あれば、全部の言葉ができたら満たしたことにする
 *   （goal は同じ条件から作ってある。一度できた言葉を覚える分だけ、実行の記録が消えても戻らない）。
 * @param {function(Array<boolean>): void} [options.onPartsChange] - 言葉ごとの「できた」（parts の順）。始めの判定のときと、
 *   変わったときに呼ぶ（onSatisfied より前）。
 * @param {function(): void} [options.onNotYet] - 動かしたのに「できた！」が出ないときに、1 回だけ呼ぶ（parts があるときだけ）。
 * @param {?number} [options.notYetSeconds] - 動き続けるプログラムで、onNotYet を呼ぶまでの秒（無ければ TRY_SECONDS）。
 * @returns {function(): void} 見張りをやめる関数（`refresh()` で次の step に判定し直す）。
 */
export const attachGoalMonitor = (
    vm,
    goal,
    onSatisfied,
    { getUi = null, parts = null, onPartsChange = null, onNotYet = null, notYetSeconds = null } = {},
) => {
    const runtime = vm.runtime;
    const facts = createFacts();
    const runs = new WeakMap();
    // まだ動いているスクリプト（終わりまで動いたかを見る）
    const unfinished = new Map();
    const tracker = parts ? createTaskPartsTracker(parts) : null;
    const tryWatch = parts && onNotYet ? createTryWatch(goal, { seconds: notYetSeconds }) : null;
    let partsDone = null;
    let baselineCostumes = takeCostumeCounts(runtime);
    let baselinePositions = takePositions(runtime);
    let baselineNames = takeNames(runtime);
    // 作品の読みこみで、前のターゲットが消えたか（新しいターゲットが入ったら、始めの数と位置を引きつぐ）
    let disposed = false;
    let dirty = true;
    let detached = false;
    // 最後にブロックを動かした run。「言う」「聞いて待つ」は、見張りが呼ばれたすぐあとに同じブロックの中で
    // 'SAY' を出すので、言ったスクリプトはこの run（said の trigger 用）
    let lastRun = null;
    // 見張りを始めてから始まったゲームの、いちばん新しい練習ゲームの状態
    let koshienState = null;
    // 見張りを始めたあとに新しいゲームが始まったか。新しいゲームは、拡張機能の reset（game が null の状態）を
    // 出してから始まる。それまでに届いた状態は前のゲームのもの（ゴールしたあとも、動いたままのプログラムが
    // 命令を出すと、ゴールした状態が届く）なので見ない。見張りを始めたときにゲームが無ければ、次に届くゲームは新しい
    let koshienFresh = !(runtime.koshienMockState && runtime.koshienMockState.game);

    // スレッドの始まりと、見張りを始めたあとに足したスプライトのものか（クローンは、もとのスプライトで見る）
    const describe = (thread) => {
        const { target } = thread;
        const original = target && target.sprite && target.sprite.clones ? target.sprite.clones[0] : target;
        return {
            ...describeThread(thread, runtime),
            isAdded: Boolean(original) && !(original.id in baselineCostumes),
        };
    };

    const runFor = (thread) => {
        let run = runs.get(thread);
        if (!run) {
            run = startRun(facts, describe(thread));
            runs.set(thread, run);
            unfinished.set(thread, run);
        }
        return run;
    };

    const onExecute = (opcode, args, util) => {
        const thread = util && util.thread;
        // モニター（ステージの表示）のスレッドはプログラムではない
        if (!thread || thread.updateMonitor) return;
        if (BROADCAST_OPCODES.has(opcode) && !isSendingThread(thread, args)) return;
        if (isWaitingRecall(opcode, util)) return;
        const run = runFor(thread);
        recordExecution(facts, run, opcode, copyArgs(args));
        lastRun = run;
        if (tryWatch && BROADCAST_OPCODES.has(opcode)) tryWatch.sent();
        dirty = true;
    };

    const onResult = (opcode, args, util, result) => {
        const thread = util && util.thread;
        if (!CHECK_OPCODES.has(opcode) || !thread || thread.updateMonitor) return;
        const run = runFor(thread);
        recordCheck(run, opcode, result === true);
        if (result === true) recordExecution(facts, run, whenTrue(opcode), copyArgs(args));
    };

    const onSay = (target, type, text) => {
        recordSay(facts, {
            targetId: target ? target.id : null,
            isStage: Boolean(target && target.isStage),
            text,
            variables: readScalarVariables(runtime, target),
            // ちがうスプライトの run なら、言ったスクリプトは分からない（ブロックの外から出た 'SAY'）
            run: lastRun && target && lastRun.targetId === target.id ? lastRun : null,
            remoteValues: readRemoteValues(runtime),
        });
        // 1 つのブロックが出す SAY は 1 回だけ。あとから出た SAY（「秒言う」の終わりの消去など）に使わない
        lastRun = null;
        dirty = true;
    };

    const onAnswer = (answer) => {
        recordAnswer(facts, answer);
        if (tryWatch) tryWatch.answer();
        dirty = true;
    };

    const markDirty = () => {
        dirty = true;
    };

    const onProjectChange = () => {
        if (Object.keys(facts.lastBroadcast).length > 0) forgetSenders(facts, sentMessageNames(runtime));
        dirty = true;
    };

    const onStart = (thread) => {
        if (!thread || thread.updateMonitor) return;
        const start = describe(thread);
        if (typeof runtime.getOpcodeFunction(start.trigger.hat) === 'function') {
            // 関数を持つハット（「音量 > 10 のとき」など）は、毎回スレッドを作ってから、動くかを自分で決める。まだ始まりではない。
            // ハットの無いブロックも関数を持つ。どちらも、直に押したときは、動かしたことだけを知らせる
            // （facts.starts は、ハットの始まりの記録なので入れない）
            if (tryWatch && start.trigger.stackClick) tryWatch.start(start.trigger);
            return;
        }
        const { broadcaster } = recordStart(facts, start);
        if (tryWatch) tryWatch.start({ ...start.trigger, fromPartner: broadcaster === null });
        dirty = true;
    };

    const onDispose = () => {
        disposed = true;
        dirty = true;
    };

    // 始めにいたターゲットの、いまの名前を覚える（生徒が名前を変えてから保存しても、読みこんだあとに見つかるように）。
    // 読みこんだあとは、同じ名前のターゲットに付けかえる。スプライトを消して同じ名前のものを足しただけでは引きつがない
    const followTargets = () => {
        const names = takeNames(runtime);
        const ids = Object.keys(names);
        if (ids.length === 0) return;
        if (disposed) {
            disposed = false;
            const newIds = {};
            Object.entries(baselineNames).forEach(([id, name]) => {
                const same = ids.find((one) => names[one] === name);
                if (same) newIds[id] = same;
            });
            baselineCostumes = renameKeys(baselineCostumes, newIds);
            baselinePositions = renameKeys(baselinePositions, newIds);
            baselineNames = renameKeys(baselineNames, newIds);
        }
        Object.keys(baselineNames).forEach((id) => {
            if (id in names) baselineNames[id] = names[id];
        });
    };

    const onBoardEntry = (entry) => {
        recordBoardEntry(facts, entry);
        dirty = true;
    };

    const onBoardClear = () => {
        clearBoardSensors(facts);
    };

    const onRubyEdit = () => {
        recordRubyEdit(facts);
        dirty = true;
    };

    const onKoshienState = (state) => {
        if (!state || !state.game) {
            koshienFresh = true;
            koshienState = null;
        } else if (koshienFresh) {
            koshienState = state;
        } else {
            return;
        }
        dirty = true;
    };

    const unhook = hookOpcodeExecution(runtime, onExecute, onResult);
    const unhookStart = hookThreadStart(runtime, onStart);
    const unhookClick = tryWatch ? hookSpriteClick(runtime, tryWatch.sprite) : null;
    resetExecuteCaches(runtime);

    // 実行とは関係なく変わるもの（スプライト・コスチューム・拡張機能）も判定を予約する
    const listeners = [
        ['SAY', onSay],
        ['ANSWER', onAnswer],
        [STUDUINO_COMMAND_LOG_EVENT, onBoardEntry],
        [STUDUINO_COMMAND_LOG_CLEAR_EVENT, onBoardClear],
        [RUBY_EDIT_APPLIED_EVENT, onRubyEdit],
        [KOSHIEN_MOCK_STATE_EVENT, onKoshienState],
        ['RUNTIME_DISPOSED', onDispose],
        ['PROJECT_CHANGED', onProjectChange],
        ['EXTENSION_ADDED', markDirty],
        ['targetWasCreated', markDirty],
        // コスチュームの切りかえ・スプライトの移動（コスチュームタブで選んだときは PROJECT_CHANGED が出ない）
        ['TARGETS_UPDATE', markDirty],
    ];
    if (tryWatch) listeners.push(['PROJECT_START', tryWatch.flag], ['KEY_PRESSED', tryWatch.key]);

    const detach = () => {
        if (detached) return;
        detached = true;
        unhook();
        unhookStart();
        if (unhookClick) unhookClick();
        listeners.forEach(([event, listener]) => runtime.removeListener(event, listener));
    };

    // スクリプトが終わりまで動いたか。旗の押し直しや止めるボタンで止められたものは、終わりまで動いていない。
    // 自分の「すべてを止める」で止まったものは、終わりまで動いた
    const followEnds = () => {
        facts.step += 1;
        unfinished.forEach((run, thread) => {
            // 4 = Thread.STATUS_DONE
            const done = thread.status === 4;
            if (!done && (runtime.threads || []).includes(thread)) return;
            unfinished.delete(thread);
            if (!stopsAll(run) && (!done || thread.isKilled)) return;
            run.ended = true;
            dirty = true;
        });
    };

    const check = () => {
        // 読みこみの途中は、新しいターゲットが入るまで毎 step 見る
        if (detached || !(dirty || disposed)) return;
        dirty = false;
        followTargets();
        const ui = getUi ? getUi() || {} : {};
        const snapshot = takeSnapshot(vm, baselineCostumes, baselinePositions, ui, koshienState);
        if (tracker) {
            const done = tracker.update(facts, snapshot);
            if (!partsDone || done.some((one, i) => one !== partsDone[i])) {
                partsDone = done;
                if (onPartsChange) onPartsChange(done);
            }
            if (!done.every(Boolean)) return;
        } else if (!evaluateGoal(goal, facts, snapshot).satisfied) {
            return;
        }
        detach();
        onSatisfied();
    };
    // 「できた！」の判定のあとに見る（できていれば、見張りはもう外れている）
    const checkNotYet = () => {
        if (detached || !tryWatch) return;
        const threads = (runtime.threads || []).filter((thread) => !thread.updateMonitor && !thread.isKilled);
        const { mouse } = runtime.ioDevices || {};
        const pressing = Boolean(mouse && mouse.getIsDown());
        if (tryWatch.step({ running: threads.length > 0, asking: isAsking(threads), pressing })) onNotYet();
    };
    listeners.push(['BEFORE_STEP', followEnds], ['BEFORE_STEP', check], ['BEFORE_STEP', checkNotYet]);

    listeners.forEach(([event, listener]) => runtime.on(event, listener));

    detach.refresh = markDirty;
    return detach;
};
