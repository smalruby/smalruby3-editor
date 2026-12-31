// === Smalruby: This file is Smalruby-specific (lesson goal evaluation) ===
// チャレンジの「できた」の判定。VM から集めた事実（facts）と、いまの作品の状態
// （snapshot）を、チャレンジの goal（条件の並び）に照らす純粋関数。VM との接続は
// goal-monitor.js。goal の書き方は docs/lessons/README.md。
//
// goal は条件の配列で、全部を満たしたら「できた」。条件の `type`:
//   uses      決めたきっかけ（trigger）から始まったスクリプトで、決めたブロックが動いた（`not: true` なら、
//             きっかけに合ういちばん新しい実行でそう動いていない）。`blocks: []` なら、きっかけだけを見る
//   said      言った（考えた）文字
//   splitSaid 2 本に分けたスクリプトが、調べた結果が「はい」のときと「いいえ」のときで、ちがう言葉を言い分けた（#5922）
//   answered  「聞いて待つ」に、決めた文字を入力した
//   variable  変数の値
//   list      リストの中身（`wrongAnswers` で、まちがえた問題のものだけか）
//   sprites   スプライトの数
//   costumes  コスチューム（背景）の数が始めより増えた
//   extension 拡張機能を読み込んだ
//   moved     スプライトの位置が、見張りを始めたときから変わった（ステージでつかんで動かした・#2134）
//   currentCostume いまのコスチューム（背景）の番号・始めから変わったか
//   tab       いま開いているタブ（コード・コスチューム・音・ルビー）。エディタの画面の状態（snapshot.ui）
//   partQuiz  画面の部分をクリックして答えるクイズ（「どこでしょう？」）に、決めた数だけ正しく答えた（snapshot.ui）
//   readinessCheck じゅんびチェック（#2299）の問いに、決めた数だけ答えた（正しいかは見ない・snapshot.ui）
//   boardCommand 拡張機能（Studuino）が基板に出した命令（LED・モーター・サーボ）。`whenSensor` で、そのときに読んで
//             いたセンサーの値も見る（「暗いときに LED をオンにした」。配列なら、どれか 1 つに合えばよい）。
//             実機でも練習用の基板でも同じ記録（#2193）
//   sensorRead  拡張機能（Studuino）がセンサーの値を読んだ（どのセンサーか・いくつだったか）
//   rubyEdited  ルビータブで書きかえた Ruby をブロックに変えたあとで、スクリプトが動いた（ルビーのコース・#3042）。
//             何が動いたかは uses / said などブロックのコースの条件で見る。Ruby の文の形は見ない
//   koshien   甲子園の練習ゲームの状態（自分のプレイヤー）。ゴールしたか・何ターンでゴールしたか・スコア・取ったアイテム・
//             減点アイテムを取っていないか（snapshot.koshien。見張りを始めてから届いた状態だけ）。手で 1 つずつ押して動かしても、
//             プログラムで動かしても同じに判定する
//   notEchoed 相手から受け取る合図（message）を、自分の作品の中だけで回していない: その名前を受け取るスクリプトが
//             無いか、相手からの合図（from。無ければ message）がもう届いた（trigger の sentBy: 'remote' と同じ見方）。▼ をまちがえて相手の名前で
//             送ったことを見分ける（#5934）。`sending: true` なら、いまのプログラムがその名前を送りもするときだけ
//   anyOf     `options`（goal の配列）のどれか 1 つを満たした（作り方が何通りもあるとき。例: 「ずっと」＋「もし」でも、
//             傾いたときのハットでもよい・#2852）
//
// プログラムの形は見ない（ブロックの並びや個数は条件にしない）。

export const CONDITION_TYPES = Object.freeze([
    'uses',
    'said',
    'splitSaid',
    'answered',
    'variable',
    'list',
    'sprites',
    'costumes',
    'extension',
    'moved',
    'currentCostume',
    'tab',
    'partQuiz',
    'readinessCheck',
    'boardCommand',
    'sensorRead',
    'rubyEdited',
    'koshien',
    'notEchoed',
    'anyOf',
]);

/** `koshien` の `items` の記号（練習ゲームのマップの記号。a〜e が加点、A〜D が減点のアイテム）。 */
export const KOSHIEN_GOOD_ITEMS = Object.freeze(['a', 'b', 'c', 'd', 'e']);
export const KOSHIEN_PENALTY_ITEMS = Object.freeze(['A', 'B', 'C', 'D']);
const KOSHIEN_ITEMS = [...KOSHIEN_GOOD_ITEMS, ...KOSHIEN_PENALTY_ITEMS];

/** `boardCommand` の `kind`（scratch-vm の scratch3_smalrubot_s1/command-log.js の記録の種類）。 */
export const BOARD_COMMAND_KINDS = Object.freeze(['led', 'motor', 'servo', 'servoCalibration']);

/** `tab` の条件のタブ（エディタのタブの並び。reducers/editor-tab.js の index と同じ順。`ruby` は RUBY_TAB_INDEX）。 */
export const EDITOR_TABS = Object.freeze(['code', 'costumes', 'sounds', 'ruby']);

/** `uses` の `trigger.click`: コードエリア・パレットでスクリプトを押して動かしたもの（#2134）。 */
export const CLICK_PLACES = Object.freeze(['palette', 'codeArea', 'any']);

// facts の上限（ずっと動くプログラムでも際限なく増えないように）
const MAX_RUNS = 200;
const MAX_SAYS = 500;
const MAX_ANSWERS = 500;
const MAX_ARGS_SEEN = 50;
const MAX_RAN = 50;
const MAX_BOARD_COMMANDS = 1000;
const MAX_SENSOR_READS = 1000;

// メッセージを送るブロック（送り主の記録用）。メッシュの「といっしょに送る」も、引数は
// 標準の「送る」と同じ BROADCAST_OPTION（goal-monitor でメッセージ名にする）。
const BROADCAST_OPCODES = new Set(['event_broadcast', 'event_broadcastandwait', 'meshV2_broadcastWithValue']);

/**
 * 調べるブロックが「はい」と答えたことを表す名前（`uses` の blocks・order の opcode に書く）。goal-monitor.js が、
 * 「（ ）に触れた」が「はい」のときに、動いた記録とは別に、この名前で記録する。
 * @param {string} opcode - 調べるブロックの opcode。
 * @returns {string} 名前。
 */
export const whenTrue = (opcode) => `${opcode}=true`;

// 問いを出すブロック（答えと問いの文を対にする）
const ASK_OPCODES = new Set(['sensing_askandwait']);

const isUnset = (value) => typeof value === 'undefined' || value === null;

const isNumeric = (value) => {
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value === 'boolean') return false;
    return typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));
};

/**
 * Scratch の比較に合わせて、両方が数なら数として、そうでなければ文字（大文字小文字を
 * 区別しない）として比べる。
 * @param {*} a - 左。
 * @param {*} b - 右。
 * @returns {number} 負・0・正。
 */
export const compareValues = (a, b) => {
    if (isNumeric(a) && isNumeric(b)) return Number(a) - Number(b);
    const sa = String(a).toLowerCase();
    const sb = String(b).toLowerCase();
    if (sa === sb) return 0;
    return sa < sb ? -1 : 1;
};

/**
 * 値の条件（matcher）に合うか。matcher は、値そのもの（等しい）・RegExp（test）・
 * `{eq, ne, gt, gte, lt, lte, includes, matches}` のどれか。
 * @param {*} matcher - 値の条件。undefined / null なら何でも合う。
 * @param {*} value - 調べる値。
 * @returns {boolean} 合えば true。
 */
export const matchValue = (matcher, value) => {
    if (isUnset(matcher)) return true;
    if (matcher instanceof RegExp) return matcher.test(String(value));
    if (typeof matcher !== 'object') return compareValues(value, matcher) === 0;
    return Object.entries(matcher).every(([op, expected]) => {
        switch (op) {
            case 'eq':
                return compareValues(value, expected) === 0;
            case 'ne':
                return compareValues(value, expected) !== 0;
            case 'gt':
                return compareValues(value, expected) > 0;
            case 'gte':
                return compareValues(value, expected) >= 0;
            case 'lt':
                return compareValues(value, expected) < 0;
            case 'lte':
                return compareValues(value, expected) <= 0;
            case 'includes':
                return String(value).includes(String(expected));
            case 'matches':
                return (expected instanceof RegExp ? expected : new RegExp(expected)).test(String(value));
            default:
                return false;
        }
    });
};

/**
 * 見張りで集める事実の入れ物。
 * @returns {object} facts。
 */
export const createFacts = () => ({
    // スクリプトの実行 1 回（スレッド 1 本）= run。ブロックが 1 つでも動いたもの
    runs: [],
    // 始まったスクリプト。ハットだけで、ブロックが 1 つも動かなかったものも入る（`blocks: []` の uses 用・#5856）。
    // runs に入れると、上限で古い run が早く消え、`rubyEdited` もハットだけで満たすので分ける
    starts: [],
    // 言った文字（空は入れない）
    says: [],
    // 「聞いて待つ」に入力した答え
    answers: [],
    // 答えと、そのとき聞いていた問いの文（`{question, answer}`。list の `wrongAnswers` 用・#2849）
    answerLog: [],
    // 最後に動いた「聞いて待つ」の問いの文（次の答えと対にする）
    lastQuestion: null,
    // 最後に「聞いて待つ」を動かした run（次の答えと対にする）
    askingRun: null,
    // VM の何番めの step か（同時に始まったスクリプトを見分ける。goal-monitor.js が進める）
    step: 0,
    // メッセージ名（大文字）→ 最後に送ったターゲット id
    lastBroadcast: {},
    // この作品のスクリプトが送ったのではない（相手から届いた）メッセージの名前（大文字）。始まりの記録は上限で消えるので分ける
    fromOthers: new Set(),
    // 拡張機能（Studuino）が基板に出した命令。出した時点で最後に読んでいたセンサーの値を一緒に持つ（#2193）
    boardCommands: [],
    // 拡張機能（Studuino）が読んだセンサーの値
    sensorReads: [],
    // いまの実行（緑の旗から）で、ポートごとに最後に読んだセンサーの値（`{port: {sensor, value}}`）
    latestSensors: {},
    // ルビータブで書きかえた Ruby をブロックに変えた回数（#3042）
    rubyEdits: 0,
    // ブロックに変えたあとで始まったスクリプトがあったか（run は上限で古いものから消えるので、別に覚える）
    ranAfterRubyEdit: false,
});

const upper = (value) => String(value).toUpperCase();

// スクリプトのきっかけと、動かしたターゲット
const describeStart = (facts, info) => {
    const fields = (info.trigger && info.trigger.fields) || {};
    const start = {
        trigger: {
            hat: (info.trigger && info.trigger.hat) || null,
            fields,
            stackClick: Boolean(info.trigger && info.trigger.stackClick),
            palette: Boolean(info.trigger && info.trigger.palette),
        },
        targetId: isUnset(info.targetId) ? null : info.targetId,
        isStage: Boolean(info.isStage),
        // 見張りを始めたあとに足したスプライトか
        isAdded: Boolean(info.isAdded),
        // メッセージを受け取ったスクリプトなら、送ったターゲット id（「別のスプライトから」の判定用）
        broadcaster: null,
    };
    if (start.trigger.hat === 'event_whenbroadcastreceived' && !isUnset(fields.BROADCAST_OPTION)) {
        const sender = facts.lastBroadcast[upper(fields.BROADCAST_OPTION)];
        start.broadcaster = isUnset(sender) ? null : sender;
        // ハットを押して動かしたものは、届いたのではない
        if (start.broadcaster === null && !start.trigger.stackClick) {
            facts.fromOthers.add(upper(fields.BROADCAST_OPTION));
        }
    }
    return start;
};

/**
 * スクリプトが始まったことを記録する（ブロックがまだ 1 つも動いていなくてもよい）。
 * @param {object} facts - facts。
 * @param {object} info - startRun と同じ形。
 * @returns {object} 記録した始まり（`broadcaster` = メッセージを送ったターゲット id。相手から届いたものは null）。
 */
export const recordStart = (facts, info) => {
    const start = describeStart(facts, info);
    facts.starts.push(start);
    if (facts.starts.length > MAX_RUNS) facts.starts.shift();
    return start;
};

/**
 * スクリプトの実行（スレッド）を 1 つ始める。
 * @param {object} facts - facts。
 * @param {object} info - `{trigger: {hat, fields, stackClick, palette}, targetId, isStage, isAdded}`。
 *   `fields` はハットのフィールド名 → 値（例: `{KEY_OPTION: 'space'}`）。`palette` はパレット（ブロックを
 *   置かずに）でブロックを押して動かしたか（stackClick のときだけ意味がある）。
 * @returns {object} run（recordExecution に渡す）。
 */
export const startRun = (facts, info) => {
    const run = {
        ...describeStart(facts, info),
        ops: {},
        seq: 0,
        // 始まった step（同時に始まったスクリプトは同じ）
        startedAt: facts.step,
        // このスクリプトの「聞いて待つ」に、初めに入力した答え
        firstAnswer: null,
        // 調べるブロックの opcode → いまの結果・見終わった結果・結果ごとに言った言葉（splitSaid 用）
        checks: {},
        // 終わりまで動いた（止められたのではない）
        ended: false,
    };
    run.afterRubyEdit = facts.rubyEdits > 0;
    if (run.afterRubyEdit) facts.ranAfterRubyEdit = true;
    facts.runs.push(run);
    if (facts.runs.length > MAX_RUNS) facts.runs.shift();
    return run;
};

/**
 * ブロックが 1 回動いたことを記録する。
 * @param {object} facts - facts。
 * @param {object} run - startRun が返した run。
 * @param {string} opcode - 動いたブロックの opcode。
 * @param {object} [args] - 引数（名前 → 値。BROADCAST_OPTION はメッセージ名の文字列）。
 */
export const recordExecution = (facts, run, opcode, args) => {
    let op = run.ops[opcode];
    if (!op) {
        op = { count: 0, first: run.seq, last: run.seq, argsSeen: new Map(), ran: [] };
        run.ops[opcode] = op;
    }
    op.count += 1;
    op.last = run.seq;
    run.seq += 1;
    // 動いた順の記録（sequence 用）。上限のあとは、いちばん新しいものだけを入れかえる
    const ran = { seq: op.last, args: args || {} };
    if (op.ran.length < MAX_RAN) op.ran.push(ran);
    else op.ran[MAX_RAN - 1] = ran;
    if (ASK_OPCODES.has(opcode)) facts.askingRun = run;
    if (args) {
        const key = JSON.stringify(args);
        const seen = op.argsSeen.get(key);
        if (seen) {
            seen.count += 1;
        } else if (op.argsSeen.size < MAX_ARGS_SEEN) {
            op.argsSeen.set(key, { args: { ...args }, count: 1, first: op.last });
        }
        if (ASK_OPCODES.has(opcode) && !isUnset(args.QUESTION)) facts.lastQuestion = String(args.QUESTION);
        if (BROADCAST_OPCODES.has(opcode) && !isUnset(args.BROADCAST_OPTION)) {
            facts.lastBroadcast[upper(args.BROADCAST_OPTION)] = run.targetId;
        }
    }
};

/**
 * 調べるブロック（「（ ）に触れた」など）の結果を記録する。
 * @param {object} run - startRun が返した run。
 * @param {string} opcode - 調べるブロックの opcode。
 * @param {boolean} result - 結果。
 */
export const recordCheck = (run, opcode, result) => {
    const check = run.checks[opcode];
    if (!check) {
        run.checks[opcode] = { now: result, seen: new Set(), said: { true: new Set(), false: new Set() } };
        return;
    }
    // 見終わった結果に入れるのは、次に調べたとき（調べてから少し待って言うスクリプトを、言う前に決めない）
    check.seen.add(check.now);
    check.now = result;
};

/**
 * だれが送ったメッセージかの記録を消す（プログラムを変えたとき）。▼ をまちがえて相手のメッセージを自分で送ったあとでも、
 * 直せば、次に届いたものを相手からのもの（`sentBy: 'remote'`）とみなす。
 * @param {object} facts - facts。
 * @param {Array<string>} [stillSent] - いまのプログラムがまだ送るメッセージの名前。直していないので、記録を残す。
 */
export const forgetSenders = (facts, stillSent = []) => {
    const kept = new Set(stillSent.map(upper));
    facts.lastBroadcast = Object.fromEntries(Object.entries(facts.lastBroadcast).filter(([name]) => kept.has(name)));
};

/**
 * 言った（考えた）文字を記録する。空の文字（吹き出しを消す）は記録しない。
 * @param {object} facts - facts。
 * @param {object} say - `{targetId, isStage, text, variables, run, remoteValues}`。`variables` は言った時点の
 *   変数名 → 値（`equalsVariable` の判定用）。`run` は言ったスクリプトの run（startRun の戻り値。
 *   分からなければ省く。said の `trigger` の判定用）。`remoteValues` は言った時点で、メッシュで自分以外の
 *   ノード（練習相手を含む）から届いていた変数の値（said の `remoteValue` の判定用）。
 */
export const recordSay = (facts, say) => {
    const text = isUnset(say.text) ? '' : String(say.text);
    if (text === '') return;
    Object.values((say.run && say.run.checks) || {}).forEach(({ now, said }) => {
        if (said[now].size < MAX_ARGS_SEEN) said[now].add(text);
    });
    facts.says.push({
        targetId: isUnset(say.targetId) ? null : say.targetId,
        isStage: Boolean(say.isStage),
        text,
        // 言った時点の最後の答え（まだ答えていなければ null）
        answer: facts.answers.length > 0 ? facts.answers[facts.answers.length - 1] : null,
        variables: say.variables || {},
        run: say.run || null,
        // 言ったスクリプトの中の順番（said の `after` 用。run.ops の first と比べる）
        seq: say.run ? say.run.seq : 0,
        remoteValues: Array.isArray(say.remoteValues) ? say.remoteValues : [],
    });
    if (facts.says.length > MAX_SAYS) facts.says.shift();
};

/**
 * ルビータブで書きかえた Ruby をブロックに変えたことを記録する（#3042）。このあとで始まったスクリプトが
 * `rubyEdited` を満たす。
 * @param {object} facts - facts。
 */
export const recordRubyEdit = (facts) => {
    facts.rubyEdits += 1;
};

/**
 * 「聞いて待つ」に入力した答えを記録する。
 * @param {object} facts - facts。
 * @param {*} answer - 答え。
 */
export const recordAnswer = (facts, answer) => {
    facts.answers.push(String(answer));
    if (facts.answers.length > MAX_ANSWERS) facts.answers.shift();
    facts.answerLog.push({ question: facts.lastQuestion, answer: String(answer) });
    if (facts.answerLog.length > MAX_ANSWERS) facts.answerLog.shift();
    facts.lastQuestion = null;
    if (facts.askingRun && facts.askingRun.firstAnswer === null) facts.askingRun.firstAnswer = String(answer);
    facts.askingRun = null;
};

/**
 * 拡張機能（Studuino）の命令とセンサーの読みの記録を 1 つ受け取る（scratch-vm の `STUDUINO_COMMAND_LOG` イベント
 * の entry）。実機（`board: 'device'`）か練習用の基板（`'practice'`）かは見ない（同じ事実で判定する・#2158 Q6）。
 * @param {object} facts - facts。
 * @param {object} entry - `{kind, port, value, speed?, sensor?}`。
 */
export const recordBoardEntry = (facts, entry) => {
    if (!entry || typeof entry !== 'object') return;
    if (entry.kind === 'sensorRead') {
        const read = { port: entry.port, sensor: entry.sensor || null, value: entry.value };
        facts.latestSensors[entry.port] = { sensor: read.sensor, value: read.value };
        facts.sensorReads.push(read);
        if (facts.sensorReads.length > MAX_SENSOR_READS) facts.sensorReads.shift();
        return;
    }
    if (!BOARD_COMMAND_KINDS.includes(entry.kind)) return;
    const sensors = {};
    Object.entries(facts.latestSensors).forEach(([port, read]) => {
        sensors[port] = { ...read };
    });
    facts.boardCommands.push({
        kind: entry.kind,
        port: entry.port,
        value: entry.value,
        speed: isUnset(entry.speed) ? null : entry.speed,
        sensors,
    });
    if (facts.boardCommands.length > MAX_BOARD_COMMANDS) facts.boardCommands.shift();
};

/**
 * 記録が消された（緑の旗・作品の読みこみ）。前の実行で読んだセンサーの値を、次の命令の「そのときの値」にしない。
 * それまでの命令・読みの事実は残す（「できた」は一度でも満たせばよい）。
 * @param {object} facts - facts。
 */
export const clearBoardSensors = (facts) => {
    facts.latestSensors = {};
};

const sameKey = (fieldKey, key) => {
    if (isUnset(fieldKey)) return false;
    // 「どれかのキー」で作ったスクリプトも、そのキーで動いたことにする
    if (String(fieldKey) === 'any') return true;
    return String(fieldKey).toLowerCase() === String(key).toLowerCase();
};

// 押して動かしたスクリプト（stackClick）が `trigger.click` に合うか。`click` を書いていなければ、押して動かしたものは
// 数えない（きっかけが違う）。'palette' = パレットで押した、'codeArea' = コードエリアで押した、'any' = どちらでも
// （'any' はハットから始まった実行も数える）
const clickMatches = (click, run) => {
    if (!run.trigger.stackClick) return isUnset(click) || click === 'any';
    if (click === 'any') return true;
    if (click === 'palette') return run.trigger.palette;
    if (click === 'codeArea') return !run.trigger.palette;
    return false;
};

// ハットのフィールドの条件（フィールド名 → matcher。例: `{DIRECTION: 'LEFT'}`）。そのフィールドの無いハットは合わない
const fieldsMatch = (matchers, fields) =>
    Object.entries(matchers).every(([name, matcher]) => !isUnset(fields[name]) && matchValue(matcher, fields[name]));

// trigger は 1 つか、どれでもよい trigger の配列（「[左] に傾いたとき」と「[左に傾いた] とき」のどちらでもよい、など）
const triggerMatches = (trigger, run) => {
    if (Array.isArray(trigger)) return trigger.some((one) => triggerMatches(one, run));
    if (!clickMatches(trigger ? trigger.click : null, run)) return false;
    if (!trigger) return true;
    if (trigger.hat && run.trigger.hat !== trigger.hat) return false;
    if (trigger.fields && !fieldsMatch(trigger.fields, run.trigger.fields)) return false;
    if (!isUnset(trigger.key) && !sameKey(run.trigger.fields.KEY_OPTION, trigger.key)) return false;
    if (!isUnset(trigger.message)) {
        // 名前の配列なら、どれか 1 つに合えばよい（ペアのどちらの役の名前・どの locale の名前でも通す）
        const field = run.trigger.fields.BROADCAST_OPTION;
        const names = Array.isArray(trigger.message) ? trigger.message : [trigger.message];
        if (isUnset(field) || !names.some((name) => upper(field) === upper(name))) return false;
    }
    if (trigger.target === 'stage' && !run.isStage) return false;
    if (trigger.target === 'sprite' && run.isStage) return false;
    if (!isUnset(trigger.addedSprite) && trigger.addedSprite !== run.isAdded) return false;
    if (trigger.sentBy === 'other' && !(run.broadcaster !== null && run.broadcaster !== run.targetId)) return false;
    // この作品のスクリプトが送っていない合図（メッシュでほかのノード・練習相手から届いた）。メッシュで届いた合図は
    // 「送る」のブロックを通らないので送り手が記録されない（broadcaster が null）。自分で一度でも送った名前は、
    // あとで相手から届いても「この作品が送った」とみなす（#1645）
    if (trigger.sentBy === 'remote' && run.broadcaster !== null) return false;
    return true;
};

const normalizeBlockEntry = (entry) => (typeof entry === 'string' ? { opcode: entry } : entry);

const argsMatch = (matchers, args) =>
    Object.entries(matchers).every(([name, matcher]) => matchValue(matcher, args[name]));

// opcode は 1 つか、どれでもよい opcode の配列（「送る」「送って待つ」「値つきで送る」のどれで送ってもよい、など）
const entryOpcodes = (entry) => (Array.isArray(entry.opcode) ? entry.opcode : [entry.opcode]);

// order の要素は opcode 1 つか、どれでもよい opcode の配列（その中でいちばん先に動いたものを見る）
const firstRunOf = (opcodes, run) =>
    Math.min(
        ...(Array.isArray(opcodes) ? opcodes : [opcodes]).map((opcode) =>
            run.ops[opcode] ? run.ops[opcode].first : Infinity,
        ),
    );

const blockEntrySatisfiedByRun = (entry, run) => {
    const ops = entryOpcodes(entry)
        .map((opcode) => run.ops[opcode])
        .filter(Boolean);
    if (ops.length === 0) return false;
    // lastAfter: 決めた opcode が動いたあとで、もう一度動いた（くり返しの中で、そこを通りすぎたか）
    if (!isUnset(entry.lastAfter) && !(Math.max(...ops.map((op) => op.last)) > firstRunOf(entry.lastAfter, run))) {
        return false;
    }
    const need = entry.count || 1;
    if (entry.distinct) {
        const values = new Set();
        ops.forEach((op) => op.argsSeen.forEach(({ args }) => values.add(String(args[entry.distinct]))));
        return values.size >= need;
    }
    if (entry.args) {
        // after: その引数で初めて動いたのが、決めた opcode が動いたあと（前から言っていた言葉は数えない）
        const from = isUnset(entry.after) ? -1 : firstRunOf(entry.after, run);
        let count = 0;
        ops.forEach((op) =>
            op.argsSeen.forEach((seen) => {
                if (seen.first > from && argsMatch(entry.args, seen.args)) count += seen.count;
            }),
        );
        return count >= need;
    }
    return ops.reduce((sum, op) => sum + op.count, 0) >= need;
};

const orderSatisfiedByRun = (order, run) => {
    for (let i = 0; i + 1 < order.length; i += 1) {
        const after = firstRunOf(order[i + 1], run);
        if (after === Infinity || !(firstRunOf(order[i], run) < after)) return false;
    }
    return true;
};

// sequence の要素（opcode・opcode の配列・`{opcode, args}`）が、決めた順番のあとで初めて動いた順番（無ければ Infinity）
const nextRunOf = (step, after, run) => {
    const entry = Array.isArray(step) ? { opcode: step } : normalizeBlockEntry(step);
    const found = entryOpcodes(entry)
        .flatMap((opcode) => (run.ops[opcode] ? run.ops[opcode].ran : []))
        .filter(({ seq, args }) => seq > after && argsMatch(entry.args || {}, args))
        .map(({ seq }) => seq);
    return Math.min(...found, Infinity);
};

// sequence の並びが、実行の中のどこかで初めてそろった順番（end。無ければ Infinity）。その前に動いた分は数えない
// （始めに変数を 0 にしておく・先に「こんにちは」と言う、など）。sequenceFrom があれば、その opcode が動くたびに区切って見る
// （next = 次の区切り）。くり返しの 1 回めに変数に入れ、2 回めに聞いてから入れる前に送る、のような並びを通さない
const sequenceRounds = ({ sequence, sequenceFrom }, run) => {
    const starts = isUnset(sequenceFrom)
        ? [-1]
        : ((run.ops[sequenceFrom] && run.ops[sequenceFrom].ran) || []).map(({ seq }) => seq);
    return starts.map((start, i) => ({
        end: sequence.reduce((at, step) => nextRunOf(step, at, run), start),
        next: i + 1 < starts.length ? starts[i + 1] : Infinity,
    }));
};

// uses の、1 回の実行の全体を見る項目（きっかけに合う実行を、これでしぼる）
const wholeRunMatches = (condition, run) => {
    if (condition.ended && !run.ended) return false;
    if (!isUnset(condition.firstAnswer)) {
        if (run.firstAnswer === null || !matchValue(condition.firstAnswer, run.firstAnswer)) return false;
    }
    if ((condition.without || []).some((entry) => blockEntrySatisfiedByRun(normalizeBlockEntry(entry), run))) {
        return false;
    }
    return !condition.sequence || sequenceRounds(condition, run).some(({ end, next }) => end < next);
};

// 決めた runs（きっかけに合うスクリプトの実行）の中で、blocks と order を満たしたか
const usesSatisfiedByRuns = (condition, runs) => {
    if (runs.length === 0) return false;
    // sameTarget: 同じスプライトのスクリプトだけで満たす（スクリプトは分かれていてもよい）
    if (condition.sameTarget) {
        return [...new Set(runs.map((run) => run.targetId))].some((id) =>
            usesSatisfiedByRuns(
                { ...condition, sameTarget: false },
                runs.filter((run) => run.targetId === id),
            ),
        );
    }
    const entries = (condition.blocks || []).map(normalizeBlockEntry);
    // together: 全部のブロックが 1 回の実行（スレッド 1 本）の中で動いた（= つながっている）
    if (condition.together) {
        return runs.some(
            (run) =>
                entries.every((entry) => blockEntrySatisfiedByRun(entry, run)) &&
                (!condition.order || condition.order.length < 2 || orderSatisfiedByRun(condition.order, run)),
        );
    }
    if (!entries.every((entry) => runs.some((run) => blockEntrySatisfiedByRun(entry, run)))) return false;
    if (condition.order && condition.order.length > 1) {
        return runs.some((run) => orderSatisfiedByRun(condition.order, run));
    }
    return true;
};

// 実行の中で、blocks のどれかの opcode が（引数を問わず）動いたか
const runUsesAnyOpcode = (condition, run) =>
    (condition.blocks || []).map(normalizeBlockEntry).some((entry) => entryOpcodes(entry).some((op) => run.ops[op]));

// `not: true` の uses は「きっかけに合い、blocks の opcode が動いた**いちばん新しい**スクリプトの実行で、そう動いて
// いない」（NG ワードを変数に入れて送った、など・#1645）。直して旗を押し直せば、新しい実行で見るので満たす（前の
// 実行の記録は見ない）。その opcode の動かない同じきっかけのスクリプト（ステージの旗のリストの準備など）は、
// いちばん新しいものにしない。そういう実行がまだ無ければ満たす
const evaluateUses = (condition, facts) => {
    // きっかけだけ（`blocks: []`）: ハットだけで止まった実行も合う。動くかを自分で決めるハット（「音量 > 10 のとき」など）は、
    // 動かないときも関数が呼ばれて run に残るので、ハットのほかのブロックが動いた run だけを数える
    if (condition.blocks.length === 0) {
        const ranBelowHat = (run) => Object.keys(run.ops).some((opcode) => opcode !== run.trigger.hat);
        return [...facts.starts, ...facts.runs.filter(ranBelowHat)].some((start) =>
            triggerMatches(condition.trigger, start),
        );
    }
    const runs = facts.runs.filter(
        (run) => triggerMatches(condition.trigger, run) && wholeRunMatches(condition, run),
    );
    if (!condition.not) return usesSatisfiedByRuns(condition, runs);
    const using = runs.filter((run) => runUsesAnyOpcode(condition, run));
    return using.length === 0 || !usesSatisfiedByRuns(condition, using.slice(-1));
};

// 変数名の条件（文字列か文字列の配列）を配列にする
const variableNames = (name) => (Array.isArray(name) ? name : [name]);

const isVariableName = (name) =>
    typeof name === 'string' || (Array.isArray(name) && name.length > 0 && name.every((n) => typeof n === 'string'));

// said の `variable`: 言った時点の変数の値が条件に合うか。`equalsAnswer` が true なら最後の答えと同じ、
// false なら最後の答えとちがう（どちらも、まだ答えていなければ合わない）。「1 なら大吉」「同じならあいこ」のように、
// 分岐で言い分けたこと（言ったときの変数の値）を見るため（#1642）
const saidVariableMatches = (spec, value, answer) => {
    if (!matchValue(spec.value, value)) return false;
    if (isUnset(spec.equalsAnswer)) return true;
    if (isUnset(answer)) return false;
    return (compareValues(value, answer) === 0) === spec.equalsAnswer;
};

// 実行の中で「（変数）を〜にする」で値を入れた変数の名前
const variablesSetBy = (run) => {
    const op = run && run.ops.data_setvariableto;
    return op ? [...op.argsSeen.values()].map(({ args }) => args.VARIABLE) : [];
};

const evaluateSaid = (condition, facts) =>
    facts.says.some((say) => {
        if (condition.target === 'stage' && !say.isStage) return false;
        // 言ったスクリプトのきっかけ（「受け取ったとき」のスクリプトで言った、など。uses の trigger と同じ形）
        if (!isUnset(condition.trigger) && !(say.run && triggerMatches(condition.trigger, say.run))) return false;
        // after: 言ったスクリプトの中で、決めた opcode が動いたあとに言った（くり返しに入ってから言った、など）
        if (!isUnset(condition.after) && !(say.run && firstRunOf(condition.after, say.run) < say.seq)) return false;
        // sequence: 言ったスクリプトの中で、決めた並びがそろったあとに言った（答えを変数に入れてから言った、など）
        if (
            condition.sequence &&
            !(say.run && sequenceRounds(condition, say.run).some(({ end, next }) => end < say.seq && say.seq <= next))
        ) {
            return false;
        }
        // ほかのノードから届いた値を言った（自分の変数のセンサーの値を読んだだけでは通さない・#1643）
        if (
            condition.remoteValue &&
            !(say.remoteValues || []).some((value) => compareValues(say.text, value) === 0)
        ) {
            return false;
        }
        if (condition.target === 'sprite' && say.isStage) return false;
        if (!isUnset(condition.text) && !matchValue(condition.text, say.text)) return false;
        if (condition.equalsAnswer && (isUnset(say.answer) || compareValues(say.text, say.answer) !== 0)) {
            return false;
        }
        if (condition.includesAnswer && (!say.answer || !say.text.includes(say.answer))) return false;
        if (
            condition.equalsAnyVariable &&
            !Object.values(say.variables).some((value) => compareValues(say.text, value) === 0)
        ) {
            return false;
        }
        if (!isUnset(condition.equalsVariable)) {
            const names = variableNames(condition.equalsVariable).filter((name) =>
                Object.prototype.hasOwnProperty.call(say.variables, name),
            );
            if (!names.some((name) => compareValues(say.text, say.variables[name]) === 0)) return false;
        }
        if (!isUnset(condition.answer)) {
            if (isUnset(say.answer) || !matchValue(condition.answer, say.answer)) return false;
        }
        if (!isUnset(condition.variable)) {
            // 名前を書かなければ、言ったスクリプトが値を入れた変数（1 台の中で使う変数は、名前がちがっても正しく動く）
            const wanted = isUnset(condition.variable.name)
                ? variablesSetBy(say.run)
                : variableNames(condition.variable.name);
            const names = wanted.filter((name) => Object.prototype.hasOwnProperty.call(say.variables, name));
            if (!names.some((name) => saidVariableMatches(condition.variable, say.variables[name], say.answer))) {
                return false;
            }
        }
        return true;
    });

// splitSaid: 同じスプライトの、同時に始まった 2 本のスクリプトで、片方は調べた結果が「はい」のときだけ、もう片方は「いいえ」の
// ときだけ言い、言葉がちがう。どちらも両方の結果を見ていること（結果によらずいつも言うスクリプトを、「まだ『はい』を
// 見ていない」うちに通さない）
const evaluateSplitSaid = (condition, facts) => {
    const speakers = (result) =>
        facts.runs.filter((run) => {
            const check = run.checks[condition.check];
            return (
                Boolean(check) &&
                check.seen.size === 2 &&
                check.said[result].size > 0 &&
                check.said[!result].size === 0 &&
                triggerMatches(condition.trigger, run)
            );
        });
    const others = speakers(false);
    return speakers(true).some((run) =>
        others.some(
            (other) =>
                other.targetId === run.targetId &&
                other.startedAt === run.startedAt &&
                [...run.checks[condition.check].said.true].some((text) =>
                    [...other.checks[condition.check].said.false].some((one) => one !== text),
                ),
        ),
    );
};

// 名前ごとに、ステージ（すべてのスプライト用）の変数を先に探す。name は名前の配列でもよい
// （locale ごとの名前。ja-Hira は「かいすう」、en は「count」と書く）。ja で作った作品を en で開いて
// 「プログラムを入れる」と両方の名前がそろうことがあるので、見つかった変数のどれかが合えばよい
// `target` が 'stage' ならステージ（すべてのスプライト用）の変数だけ、'sprite' ならスプライトの変数だけを見る
// （メッシュで共有されるのはステージの変数だけ・#1643）
const findVariables = (snapshot, name, type, target = null) =>
    variableNames(name)
        .map((n) => {
            const variables = (snapshot.variables || []).filter(
                (v) =>
                    (v.type || '') === type &&
                    v.name === n &&
                    !(target === 'stage' && !v.isStage) &&
                    !(target === 'sprite' && v.isStage),
            );
            return variables.find((v) => v.isStage) || variables[0] || null;
        })
        .filter((v) => v !== null);

const isAnswer = (facts, value) => String(value) !== '' && ((facts && facts.answers) || []).includes(String(value));

const scalarVariables = (snapshot) => (snapshot.variables || []).filter((v) => (v.type || '') === '');

// 値がほかの変数の値（空でない）を含むか（「名前：メッセージ」に名前の変数を入れた、など・#1644）。names が true なら、
// 入力した答えの入っている、ほかのどの変数でもよい
const includesVariableValue = (facts, snapshot, names, variable) =>
    (names === true
        ? scalarVariables(snapshot).filter((other) => other !== variable && isAnswer(facts, other.value))
        : findVariables(snapshot, names, '')
    ).some((other) => String(other.value) !== '' && String(variable.value).includes(String(other.value)));

// `name` を書かない（`fromAnswer` のときだけ）なら、どの名前の変数でもよい（1 台の中で使う変数は、名前がちがっても
// 正しく動く・#5856）。`fromAnswer`: 値が「聞いて待つ」に入力した答えのどれか（空でない）。作っただけの変数（0）や、決まった文字を
// 入れた変数では合わない（#1644）。`except`: 数えない変数の名前。`includesVariable`: 値がその変数の値を含む（名前の配列なら
// どれか 1 つ。true なら、答えの入っているほかの変数のどれか）
const evaluateVariable = (condition, facts, snapshot) =>
    (isUnset(condition.name)
        ? scalarVariables(snapshot)
        : findVariables(snapshot, condition.name, '', condition.target)
    ).some(
        (variable) =>
            matchValue(condition.value, variable.value) &&
            !(condition.except && variableNames(condition.except).includes(variable.name)) &&
            (!condition.fromAnswer || isAnswer(facts, variable.value)) &&
            (isUnset(condition.includesVariable) ||
                includesVariableValue(facts, snapshot, condition.includesVariable, variable)),
    );

// 名前（の配列）で見つかったリストの中身。無ければ null
const findListItems = (snapshot, name) => {
    const found = findVariables(snapshot, name, 'list').find((v) => Array.isArray(v.value));
    return found ? found.value : null;
};

// `wrongAnswers`: リストの項目が全部、まちがえた問題のもの（「にがて」にまちがえた県だけを入れた・#2849）。
// 項目は問いのリスト（`questions`）の何番目かを探し、答えのリスト（`answers`）の同じ番目を正しい答えにする。
// その項目の名前を含む問い（含む名前がいくつもあれば、いちばん長い名前のもの）への、いちばん新しい答えが正しい答えとちがえば、まちがえた問題とみなす
// （比べ方は Scratch の「=」と同じ。問いの文に項目の名前を入れて聞くプログラムを前提にする）
const itemsAnsweredWrong = (spec, facts, snapshot, items) => {
    const questions = findListItems(snapshot, spec.questions);
    const answers = findListItems(snapshot, spec.answers);
    if (!questions || !answers) return false;
    const names = questions.map((question) => String(question).toLowerCase());
    // 問いの文が、問いのリストのどの項目のものか（文に含まれる名前のうち、いちばん長いもの。「京都」と「東京都」の
    // ように、名前が別の名前に含まれるときに取りちがえない）。どれも含まなければ -1
    const subjectOf = (text) => {
        const lower = String(text).toLowerCase();
        let subject = -1;
        names.forEach((name, i) => {
            if (name !== '' && lower.includes(name) && (subject < 0 || name.length > names[subject].length)) {
                subject = i;
            }
        });
        return subject;
    };
    const log = ((facts && facts.answerLog) || [])
        .filter((entry) => !isUnset(entry.question))
        .map((entry) => ({ subject: subjectOf(entry.question), answer: entry.answer }));
    return items.every((item) => {
        const index = questions.findIndex((question) => compareValues(question, item) === 0);
        if (index < 0 || index >= answers.length) return false;
        for (let i = log.length - 1; i >= 0; i -= 1) {
            if (log[i].subject >= 0 && compareValues(questions[log[i].subject], item) === 0) {
                return compareValues(log[i].answer, answers[index]) !== 0;
            }
        }
        return false;
    });
};

const listMatches = (condition, facts, variable, snapshot) => {
    if (!Array.isArray(variable.value)) return false;
    const items = variable.value;
    // itemsFromAnswers: 答えの項目だけを数える。読みこんだ作品や、直す前のプログラムがためたものが残っていてもよい
    const answers = condition.itemsFromAnswers ? new Set(facts.answers) : null;
    const counted = answers ? items.filter((item) => answers.has(String(item))) : items;
    if (answers && counted.length === 0) return false;
    if (!isUnset(condition.length) && !matchValue(condition.length, counted.length)) return false;
    if (condition.wrongAnswers) {
        if (items.length === 0 || !itemsAnsweredWrong(condition.wrongAnswers, facts, snapshot, items)) return false;
    }
    return true;
};

// `name` を書かない（`itemsFromAnswers` のときだけ）なら、どの名前のリストでもよい
const evaluateList = (condition, facts, snapshot) =>
    (isUnset(condition.name)
        ? (snapshot.variables || []).filter((v) => v.type === 'list')
        : findVariables(snapshot, condition.name, 'list')
    ).some((variable) => listMatches(condition, facts, variable, snapshot));

const evaluateSprites = (condition, snapshot) => (snapshot.spriteCount || 0) >= (condition.min || 1);

const evaluateCostumes = (condition, snapshot) => {
    const wantStage = condition.target === 'stage';
    const added = condition.added || 1;
    const baseline = snapshot.baselineCostumes || {};
    return Object.entries(baseline).some(([targetId, before]) => {
        if (Boolean(before.isStage) !== wantStage) return false;
        const now = (snapshot.costumes || {})[targetId];
        return Boolean(now) && now.count >= before.count + added;
    });
};

const evaluateExtension = (condition, snapshot) =>
    typeof snapshot.isExtensionLoaded === 'function' && Boolean(snapshot.isExtensionLoaded(condition.id));

// 見張りを始めたときにあったスプライトの位置が、`min` 以上（既定 1）動いた
const evaluateMoved = (condition, snapshot) => {
    const min = isUnset(condition.min) ? 1 : condition.min;
    const baseline = snapshot.baselinePositions || {};
    return Object.entries(baseline).some(([targetId, before]) => {
        const now = (snapshot.positions || {})[targetId];
        return Boolean(now) && Math.hypot(now.x - before.x, now.y - before.y) >= min;
    });
};

// いまのコスチューム（`target: 'stage'` なら背景）。`number` = 何番め（1 から）、`changed: true` = 見張りを始めた
// ときと別のコスチュームになった。後から足したスプライトは見ない（始めにいたものだけ）
const evaluateCurrentCostume = (condition, snapshot) => {
    const wantStage = condition.target === 'stage';
    const baseline = snapshot.baselineCostumes || {};
    return Object.entries(baseline).some(([targetId, before]) => {
        if (Boolean(before.isStage) !== wantStage) return false;
        const now = (snapshot.costumes || {})[targetId];
        if (!now || isUnset(now.current)) return false;
        if (!isUnset(condition.number) && now.current !== condition.number - 1) return false;
        if (condition.changed && now.current === before.current) return false;
        return true;
    });
};

// 文字列か文字列の配列のどれかに合うか。省けば何でも合う
const oneOf = (expected, actual) => {
    if (isUnset(expected)) return true;
    const list = Array.isArray(expected) ? expected : [expected];
    return list.some((one) => String(one) === String(actual));
};

// センサーの読み 1 つ（`{port, sensor, value}`）が `{port, sensor, value}` の条件に合うか。port も sensor も
// 書かなければ、どのセンサーでもよい（手元に無いセンサーの代わりに、ほかのセンサーで試してもよい・#2158 Q7）
const sensorMatches = (spec, port, read) =>
    oneOf(spec.port, port) && oneOf(spec.sensor, read.sensor) && matchValue(spec.value, read.value);

const evaluateBoardCommand = (condition, facts) =>
    ((facts && facts.boardCommands) || []).some((command) => {
        if (!oneOf(condition.kind, command.kind)) return false;
        if (!oneOf(condition.port, command.port)) return false;
        if (!matchValue(condition.value, command.value)) return false;
        if (!isUnset(condition.speed) && (command.speed === null || !matchValue(condition.speed, command.speed))) {
            return false;
        }
        if (isUnset(condition.whenSensor)) return true;
        // 配列なら、どれか 1 つに合えばよい（向きの違うセンサーを両方通す・#2674）
        const specs = Array.isArray(condition.whenSensor) ? condition.whenSensor : [condition.whenSensor];
        return Object.entries(command.sensors).some(([port, read]) =>
            specs.some((spec) => sensorMatches(spec, port, read)),
        );
    });

const evaluateSensorRead = (condition, facts) =>
    ((facts && facts.sensorReads) || []).some((read) => sensorMatches(condition, read.port, read));

// 甲子園の練習ゲーム。判定の正は練習ゲームの状態（ブロックの並びは見ない）。状態がまだ無ければ合わない
const itemCountOf = (items, mark) => Number((items || {})[mark]) || 0;

const evaluateKoshien = (condition, snapshot) => {
    const player = snapshot.koshien;
    if (!player) return false;
    const completed = player.status === 'completed';
    if (!isUnset(condition.goal) && completed !== condition.goal) return false;
    if (!isUnset(condition.finished) && (player.status !== 'playing') !== condition.finished) return false;
    if (!isUnset(condition.goalTurn) && !(completed && matchValue(condition.goalTurn, player.goalTurn))) return false;
    if (!isUnset(condition.score) && !matchValue(condition.score, player.score)) return false;
    if (
        !isUnset(condition.items) &&
        !Object.entries(condition.items).every(([mark, matcher]) =>
            matchValue(matcher, itemCountOf(player.items, mark)),
        )
    ) {
        return false;
    }
    if (!isUnset(condition.itemCount)) {
        const count = KOSHIEN_GOOD_ITEMS.reduce((sum, mark) => sum + itemCountOf(player.items, mark), 0);
        if (!matchValue(condition.itemCount, count)) return false;
    }
    if (condition.noPenaltyItems && KOSHIEN_PENALTY_ITEMS.some((mark) => itemCountOf(player.items, mark) > 0)) {
        return false;
    }
    return true;
};

const uiOf = (snapshot) => snapshot.ui || {};

const evaluateTab = (condition, snapshot) => uiOf(snapshot).activeTab === condition.tab;

const evaluatePartQuiz = (condition, snapshot) => (uiOf(snapshot).partQuizSolved || 0) >= condition.count;

const evaluateReadinessCheck = (condition, snapshot) => (uiOf(snapshot).readinessAnswered || 0) >= condition.count;

/**
 * 条件 1 つを判定する。
 * @param {object} condition - 条件。
 * @param {object} facts - 見張りで集めた事実。
 * @param {object} snapshot - いまの作品の状態（goal-monitor の takeSnapshot）。
 * @returns {boolean} 満たしていれば true。
 */
export const evaluateCondition = (condition, facts, snapshot) => {
    switch (condition.type) {
        case 'uses':
            return evaluateUses(condition, facts);
        case 'said':
            return evaluateSaid(condition, facts);
        case 'splitSaid':
            return evaluateSplitSaid(condition, facts);
        case 'answered':
            return facts.answers.some((answer) => matchValue(condition.value, answer));
        case 'variable':
            return evaluateVariable(condition, facts, snapshot);
        case 'list':
            return evaluateList(condition, facts, snapshot);
        case 'sprites':
            return evaluateSprites(condition, snapshot);
        case 'costumes':
            return evaluateCostumes(condition, snapshot);
        case 'extension':
            return evaluateExtension(condition, snapshot);
        case 'moved':
            return evaluateMoved(condition, snapshot);
        case 'currentCostume':
            return evaluateCurrentCostume(condition, snapshot);
        case 'tab':
            return evaluateTab(condition, snapshot);
        case 'partQuiz':
            return evaluatePartQuiz(condition, snapshot);
        case 'readinessCheck':
            return evaluateReadinessCheck(condition, snapshot);
        case 'boardCommand':
            return evaluateBoardCommand(condition, facts);
        case 'sensorRead':
            return evaluateSensorRead(condition, facts);
        case 'rubyEdited':
            return Boolean(facts && facts.ranAfterRubyEdit);
        case 'koshien':
            return evaluateKoshien(condition, snapshot);
        case 'notEchoed': {
            const names = [].concat(condition.message).map(upper);
            const inProgram = (key) => new Set(((snapshot && snapshot[key]) || []).map(upper));
            const received = inProgram('receivedMessages');
            const sent = condition.sending ? inProgram('sentMessages') : null;
            return (
                !names.some((name) => received.has(name) && (!sent || sent.has(name))) ||
                [].concat(condition.from || condition.message).some((name) => facts.fromOthers.has(upper(name)))
            );
        }
        case 'anyOf':
            return condition.options.some((option) => evaluateGoal(option, facts, snapshot).satisfied);
        default:
            return false;
    }
};

/**
 * goal（条件の並び）を判定する。全部を満たしたら「できた」。
 * @param {Array<object>} goal - 条件の並び。
 * @param {object} facts - 見張りで集めた事実。
 * @param {object} snapshot - いまの作品の状態。
 * @returns {{satisfied: boolean, results: Array<boolean>}} 全体と条件ごとの結果。
 */
export const evaluateGoal = (goal, facts, snapshot) => {
    const results = (goal || []).map((condition) => evaluateCondition(condition, facts, snapshot));
    return { satisfied: results.length > 0 && results.every(Boolean), results };
};

const isMatcher = (value) =>
    isUnset(value) ||
    typeof value === 'string' ||
    typeof value === 'number' ||
    value instanceof RegExp ||
    (typeof value === 'object' &&
        value !== null &&
        Object.keys(value).every((key) =>
            ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'includes', 'matches'].includes(key),
        ));

// uses / said の `trigger` の形（1 つか、どれでもよい trigger の配列）
const validateTrigger = (trigger, at) => {
    if (isUnset(trigger)) return [];
    if (Array.isArray(trigger)) {
        if (trigger.length === 0) return [`${at}: trigger must be an object or a non-empty array of objects`];
        // 配列の中の null は、判定ではどの実行にも合ってしまうので通さない
        return trigger.flatMap((one, i) =>
            Array.isArray(one) || isUnset(one)
                ? [`${at}.trigger[${i}]: trigger must be an object`]
                : validateTrigger(one, `${at}.trigger[${i}]`),
        );
    }
    if (typeof trigger !== 'object') return [`${at}: trigger must be an object`];
    const errors = [];
    if (!isUnset(trigger.fields)) {
        if (typeof trigger.fields !== 'object' || Array.isArray(trigger.fields)) {
            errors.push(`${at}: trigger.fields must be an object of matchers`);
        } else {
            Object.entries(trigger.fields).forEach(([name, matcher]) => {
                if (!isMatcher(matcher)) errors.push(`${at}: trigger.fields.${name}: invalid matcher`);
            });
        }
    }
    if (!isUnset(trigger.target) && !['stage', 'sprite'].includes(trigger.target)) {
        errors.push(`${at}: trigger.target must be 'stage' or 'sprite'`);
    }
    if (!isUnset(trigger.addedSprite) && typeof trigger.addedSprite !== 'boolean') {
        errors.push(`${at}: trigger.addedSprite must be true or false`);
    }
    if (!isUnset(trigger.sentBy) && !['other', 'remote'].includes(trigger.sentBy)) {
        errors.push(`${at}: trigger.sentBy must be 'other' or 'remote'`);
    }
    if (!isUnset(trigger.message) && !isVariableName(trigger.message)) {
        errors.push(`${at}: trigger.message must be a message name or an array of names`);
    }
    if (!isUnset(trigger.click) && !CLICK_PLACES.includes(trigger.click)) {
        errors.push(`${at}: trigger.click must be one of ${CLICK_PLACES.join(', ')}`);
    }
    return errors;
};

const validateSensorSpec = (spec, at) => {
    if (!spec || typeof spec !== 'object') return [`${at}: must be an object`];
    const errors = [];
    if (!isUnset(spec.port) && !isVariableName(spec.port))
        errors.push(`${at}: port must be a port or an array of ports`);
    if (!isUnset(spec.sensor) && !isVariableName(spec.sensor)) {
        errors.push(`${at}: sensor must be a sensor name or an array of names`);
    }
    if (!isMatcher(spec.value)) errors.push(`${at}: value must be a matcher`);
    return errors;
};

const validateKoshien = (condition, at) => {
    const errors = [];
    ['goal', 'finished', 'noPenaltyItems'].forEach((name) => {
        if (!isUnset(condition[name]) && typeof condition[name] !== 'boolean') {
            errors.push(`${at}: koshien.${name} must be true or false`);
        }
    });
    ['goalTurn', 'score', 'itemCount'].forEach((name) => {
        if (!isMatcher(condition[name])) errors.push(`${at}: koshien.${name} must be a matcher`);
    });
    if (!isUnset(condition.items)) {
        if (typeof condition.items !== 'object' || Array.isArray(condition.items)) {
            errors.push(`${at}: koshien.items must be an object of item marks to matchers`);
        } else {
            Object.entries(condition.items).forEach(([mark, matcher]) => {
                if (!KOSHIEN_ITEMS.includes(mark)) {
                    errors.push(`${at}: koshien.items.${mark}: item must be one of ${KOSHIEN_ITEMS.join(', ')}`);
                } else if (!isMatcher(matcher)) {
                    errors.push(`${at}: koshien.items.${mark}: invalid matcher`);
                }
            });
        }
    }
    // noPenaltyItems や goal: false だけでは、ゲームを始めたとたんに満たしてしまう
    if (
        (isUnset(condition.goal) || condition.goal === false) &&
        ['goalTurn', 'score', 'items', 'itemCount', 'finished'].every((name) => isUnset(condition[name]))
    ) {
        errors.push(`${at}: koshien needs goal: true, goalTurn, score, items, itemCount or finished`);
    }
    return errors;
};

// 動いたブロックの一覧（opcode・opcode の配列・`{opcode, args}`）の形か
const isEntryList = (list) =>
    Array.isArray(list) &&
    list.length > 0 &&
    list.every((step) => {
        const entry = Array.isArray(step) ? { opcode: step } : normalizeBlockEntry(step);
        return Boolean(entry) && isVariableName(entry.opcode) && Object.values(entry.args || {}).every(isMatcher);
    });

const validateSequence = ({ sequence, sequenceFrom }, at) => {
    const errors = [];
    if (!isUnset(sequence) && !isEntryList(sequence)) errors.push(`${at}: sequence must be an array of blocks`);
    if (!isUnset(sequenceFrom) && (typeof sequenceFrom !== 'string' || isUnset(sequence))) {
        errors.push(`${at}: sequenceFrom must be an opcode, with sequence`);
    }
    return errors;
};

// goal（条件の配列）の形を確かめる。`path` は問題の説明の頭（いちばん外は 'goal'、anyOf の中は 'goal[0].options[1]'）
const validateConditions = (goal, path) => {
    const errors = [];
    if (!Array.isArray(goal) || goal.length === 0) {
        return [`${path === 'goal' ? '' : `${path}: `}goal must be a non-empty array of conditions`];
    }
    goal.forEach((condition, index) => {
        const at = `${path}[${index}]`;
        if (!condition || typeof condition !== 'object' || !CONDITION_TYPES.includes(condition.type)) {
            errors.push(`${at}: type must be one of ${CONDITION_TYPES.join(', ')}`);
            return;
        }
        // `not` は uses だけ（ほかの条件に書いても効かないので、書きまちがいとして弾く）
        if (condition.type !== 'uses' && !isUnset(condition.not)) {
            errors.push(`${at}: not is only for uses`);
        }
        switch (condition.type) {
            case 'uses': {
                const blocks = condition.blocks;
                const hasHat = [].concat(condition.trigger || []).some((one) => one && one.hat);
                if (Array.isArray(blocks) && blocks.length === 0 && hasHat) {
                    if (condition.not || condition.together || condition.order) {
                        errors.push(`${at}: uses without blocks cannot have not, together or order`);
                    }
                    if (['sequence', 'firstAnswer', 'without', 'ended'].some((name) => !isUnset(condition[name]))) {
                        errors.push(`${at}: uses without blocks cannot have sequence, firstAnswer, without or ended`);
                    }
                    errors.push(...validateTrigger(condition.trigger, at));
                    break;
                }
                if (!Array.isArray(blocks) || blocks.length === 0) {
                    errors.push(`${at}: uses.blocks must be a non-empty array`);
                    break;
                }
                blocks.forEach((entry, i) => {
                    const e = normalizeBlockEntry(entry);
                    const opcodeOk =
                        e &&
                        ((typeof e.opcode === 'string' && e.opcode !== '') ||
                            (Array.isArray(e.opcode) &&
                                e.opcode.length > 0 &&
                                e.opcode.every((o) => typeof o === 'string' && o !== '')));
                    if (!opcodeOk) {
                        errors.push(`${at}.blocks[${i}]: opcode is required`);
                        return;
                    }
                    if (!isUnset(e.count) && !(Number.isInteger(e.count) && e.count >= 1)) {
                        errors.push(`${at}.blocks[${i}]: count must be a positive integer`);
                    }
                    if (!isUnset(e.args) && (typeof e.args !== 'object' || e.args === null)) {
                        errors.push(`${at}.blocks[${i}]: args must be an object of matchers`);
                    } else if (e.args) {
                        Object.entries(e.args).forEach(([name, matcher]) => {
                            if (!isMatcher(matcher)) errors.push(`${at}.blocks[${i}].args.${name}: invalid matcher`);
                        });
                    }
                    if (!isUnset(e.distinct) && typeof e.distinct !== 'string') {
                        errors.push(`${at}.blocks[${i}]: distinct must be an argument name`);
                    }
                    if (!isUnset(e.lastAfter) && !isVariableName(e.lastAfter)) {
                        errors.push(`${at}.blocks[${i}]: lastAfter must be an opcode or an array of opcodes`);
                    }
                    if (!isUnset(e.after) && !(typeof e.after === 'string' && e.args)) {
                        errors.push(`${at}.blocks[${i}]: after must be an opcode, with args`);
                    }
                });
                if (!isUnset(condition.order) && !Array.isArray(condition.order)) {
                    errors.push(`${at}: order must be an array of opcodes`);
                }
                errors.push(...validateSequence(condition, at));
                if (!isUnset(condition.firstAnswer) && !isMatcher(condition.firstAnswer)) {
                    errors.push(`${at}: uses.firstAnswer must be a matcher`);
                }
                if (!isUnset(condition.without) && !isEntryList(condition.without)) {
                    errors.push(`${at}: uses.without must be an array of blocks`);
                }
                if (!isUnset(condition.ended) && condition.ended !== true) {
                    errors.push(`${at}: uses.ended must be true`);
                }
                if (!isUnset(condition.not) && typeof condition.not !== 'boolean') {
                    errors.push(`${at}: uses.not must be true or false`);
                }
                if (!isUnset(condition.together) && typeof condition.together !== 'boolean') {
                    errors.push(`${at}: uses.together must be true or false`);
                }
                if (!isUnset(condition.sameTarget) && typeof condition.sameTarget !== 'boolean') {
                    errors.push(`${at}: uses.sameTarget must be true or false`);
                }
                errors.push(...validateTrigger(condition.trigger, at));
                break;
            }
            case 'said':
                errors.push(...validateTrigger(condition.trigger, at));
                if (!isMatcher(condition.text)) errors.push(`${at}: said.text must be a string, RegExp or matcher`);
                if (!isMatcher(condition.answer)) errors.push(`${at}: said.answer must be a matcher`);
                if (
                    isUnset(condition.text) &&
                    !condition.equalsAnswer &&
                    !condition.includesAnswer &&
                    !condition.equalsAnyVariable &&
                    isUnset(condition.equalsVariable) &&
                    isUnset(condition.answer) &&
                    isUnset(condition.variable)
                ) {
                    errors.push(
                        `${at}: said needs text, equalsAnswer, includesAnswer, equalsVariable, equalsAnyVariable, answer or variable`,
                    );
                }
                if (!isUnset(condition.remoteValue) && typeof condition.remoteValue !== 'boolean') {
                    errors.push(`${at}: said.remoteValue must be true or false`);
                }
                if (!isUnset(condition.after) && !isVariableName(condition.after)) {
                    errors.push(`${at}: said.after must be an opcode or an array of opcodes`);
                }
                errors.push(...validateSequence(condition, at));
                if (!isUnset(condition.equalsVariable) && !isVariableName(condition.equalsVariable)) {
                    errors.push(`${at}: said.equalsVariable must be a variable name or an array of names`);
                }
                if (!isUnset(condition.variable)) {
                    const spec = condition.variable;
                    if (typeof spec !== 'object' || !(isUnset(spec.name) || isVariableName(spec.name))) {
                        errors.push(`${at}: said.variable.name must be a variable name or an array of names`);
                    } else {
                        if (isUnset(spec.value) && isUnset(spec.equalsAnswer)) {
                            errors.push(`${at}: said.variable needs value or equalsAnswer`);
                        }
                        if (!isMatcher(spec.value)) errors.push(`${at}: said.variable.value must be a matcher`);
                        if (!isUnset(spec.equalsAnswer) && typeof spec.equalsAnswer !== 'boolean') {
                            errors.push(`${at}: said.variable.equalsAnswer must be true or false`);
                        }
                    }
                }
                break;
            case 'splitSaid':
                errors.push(...validateTrigger(condition.trigger, at));
                if (typeof condition.check !== 'string' || condition.check === '') {
                    errors.push(`${at}: splitSaid.check must be an opcode`);
                }
                break;
            case 'answered':
                if (isUnset(condition.value) || !isMatcher(condition.value)) {
                    errors.push(`${at}: answered.value must be a matcher`);
                }
                break;
            case 'variable':
                if (!isVariableName(condition.name) && !(isUnset(condition.name) && condition.fromAnswer === true)) {
                    errors.push(`${at}: variable.name is required`);
                }
                if (!isMatcher(condition.value)) errors.push(`${at}: variable.value must be a matcher`);
                if (!isUnset(condition.target) && !['stage', 'sprite'].includes(condition.target)) {
                    errors.push(`${at}: variable.target must be 'stage' or 'sprite'`);
                }
                if (!isUnset(condition.fromAnswer) && typeof condition.fromAnswer !== 'boolean') {
                    errors.push(`${at}: variable.fromAnswer must be true or false`);
                }
                if (
                    !isUnset(condition.includesVariable) &&
                    condition.includesVariable !== true &&
                    !isVariableName(condition.includesVariable)
                ) {
                    errors.push(
                        `${at}: variable.includesVariable must be a variable name or an array of names, or true`,
                    );
                }
                if (!isUnset(condition.except) && !isVariableName(condition.except)) {
                    errors.push(`${at}: variable.except must be a variable name or an array of names`);
                }
                break;
            case 'list':
                if (!isVariableName(condition.name) && !(isUnset(condition.name) && condition.itemsFromAnswers)) {
                    errors.push(`${at}: list.name is required`);
                }
                if (!isMatcher(condition.length)) errors.push(`${at}: list.length must be a matcher`);
                if (
                    !isUnset(condition.wrongAnswers) &&
                    !(
                        condition.wrongAnswers &&
                        isVariableName(condition.wrongAnswers.questions) &&
                        isVariableName(condition.wrongAnswers.answers)
                    )
                ) {
                    errors.push(`${at}: list.wrongAnswers needs questions and answers (list names)`);
                }
                break;
            case 'sprites':
                if (!(Number.isInteger(condition.min) && condition.min >= 1)) {
                    errors.push(`${at}: sprites.min must be a positive integer`);
                }
                break;
            case 'costumes':
                if (!isUnset(condition.added) && !(Number.isInteger(condition.added) && condition.added >= 1)) {
                    errors.push(`${at}: costumes.added must be a positive integer`);
                }
                if (!isUnset(condition.target) && !['stage', 'sprite'].includes(condition.target)) {
                    errors.push(`${at}: costumes.target must be 'stage' or 'sprite'`);
                }
                break;
            case 'extension':
                if (typeof condition.id !== 'string' || condition.id === '')
                    errors.push(`${at}: extension.id is required`);
                break;
            case 'moved':
                if (!isUnset(condition.min) && !(typeof condition.min === 'number' && condition.min > 0)) {
                    errors.push(`${at}: moved.min must be a positive number`);
                }
                break;
            case 'currentCostume':
                if (!isUnset(condition.target) && !['stage', 'sprite'].includes(condition.target)) {
                    errors.push(`${at}: currentCostume.target must be 'stage' or 'sprite'`);
                }
                if (!isUnset(condition.number) && !(Number.isInteger(condition.number) && condition.number >= 1)) {
                    errors.push(`${at}: currentCostume.number must be a positive integer`);
                }
                if (!isUnset(condition.changed) && typeof condition.changed !== 'boolean') {
                    errors.push(`${at}: currentCostume.changed must be true or false`);
                }
                if (isUnset(condition.number) && !condition.changed) {
                    errors.push(`${at}: currentCostume needs number or changed`);
                }
                break;
            case 'tab':
                if (!EDITOR_TABS.includes(condition.tab)) {
                    errors.push(`${at}: tab.tab must be one of ${EDITOR_TABS.join(', ')}`);
                }
                break;
            case 'partQuiz':
            case 'readinessCheck':
                if (!(Number.isInteger(condition.count) && condition.count >= 1)) {
                    errors.push(`${at}: ${condition.type}.count must be a positive integer`);
                }
                break;
            case 'boardCommand': {
                const kinds = Array.isArray(condition.kind) ? condition.kind : [condition.kind];
                if (kinds.length === 0 || !kinds.every((kind) => BOARD_COMMAND_KINDS.includes(kind))) {
                    errors.push(`${at}: boardCommand.kind must be one of ${BOARD_COMMAND_KINDS.join(', ')}`);
                }
                if (!isUnset(condition.port) && !isVariableName(condition.port)) {
                    errors.push(`${at}: boardCommand.port must be a port or an array of ports`);
                }
                if (!isMatcher(condition.value)) errors.push(`${at}: boardCommand.value must be a matcher`);
                if (!isMatcher(condition.speed)) errors.push(`${at}: boardCommand.speed must be a matcher`);
                if (Array.isArray(condition.whenSensor)) {
                    if (condition.whenSensor.length === 0) errors.push(`${at}.whenSensor: must not be empty`);
                    condition.whenSensor.forEach((spec, i) => {
                        errors.push(...validateSensorSpec(spec, `${at}.whenSensor[${i}]`));
                    });
                } else if (!isUnset(condition.whenSensor)) {
                    errors.push(...validateSensorSpec(condition.whenSensor, `${at}.whenSensor`));
                }
                break;
            }
            case 'sensorRead':
                errors.push(...validateSensorSpec(condition, at));
                break;
            case 'koshien':
                errors.push(...validateKoshien(condition, at));
                break;
            case 'notEchoed':
                if (!isVariableName(condition.message)) {
                    errors.push(`${at}: notEchoed.message must be a message name or an array of names`);
                }
                if (!isUnset(condition.from) && !isVariableName(condition.from)) {
                    errors.push(`${at}: notEchoed.from must be a message name or an array of names`);
                }
                if (!isUnset(condition.sending) && typeof condition.sending !== 'boolean') {
                    errors.push(`${at}: notEchoed.sending must be true or false`);
                }
                break;
            case 'anyOf':
                if (!Array.isArray(condition.options) || condition.options.length === 0) {
                    errors.push(`${at}: anyOf.options must be a non-empty array of goals`);
                    break;
                }
                condition.options.forEach((option, i) => {
                    errors.push(...validateConditions(option, `${at}.options[${i}]`));
                });
                break;
            default:
                break;
        }
    });
    return errors;
};

/**
 * goal の形を確かめる（courses.js に入れる前のテスト用）。
 * @param {*} goal - goal。
 * @returns {Array<string>} 問題の説明（空なら正しい）。
 */
export const validateGoal = (goal) => validateConditions(goal, 'goal');
