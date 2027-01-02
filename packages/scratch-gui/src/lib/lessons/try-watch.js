// === Smalruby: This file is Smalruby-specific (lesson: the student ran it, but "You did it!" did not come) ===
// 「動かしたのに『できた！』が出ない」を決める（課題バーの［どこがまだ？］を出すとき・#5858）。VM とのつなぎは goal-monitor.js。
//
// - 動かした = 旗・その課題で使うキー・スプライトを押した。ハットが無いとスレッドが 1 つも始まらないので、押したことを見る。
//   ほかのキー・ステージは、押してスクリプトが始まったときだけ数える（ハットのキーを選びまちがえたとき）。
//   エディタでは、スプライトを引っぱって場所を変えるときも「押した」になるので、押して何も始まらなかったときは、
//   離すまで待ち、場所が変わっていれば数えない。
// - 数えないもの: 相手（練習相手）の合図で動いただけ・ブロックを押しただけ（ブロックを押す課題のほか）。
// - 出ない = 動かしたあと、プログラムが止まった。止まらないときは、決めた秒（TRY_SECONDS）がたった。質問の答えを待つ
//   あいだは数えない（入力の遅い生徒に、答える前に出さない）。答えたのにまた聞くときは、答えた数（TRY_ANSWERS）で決める。
// - 相手から届くのを待つ課題で、メッセージを送って止まったときは、返事が届くまで少し（REPLY_WAIT_MS）待つ（#5922）。
import { REPLY_DELAY_MS } from '../mesh-practice/partner';

/** 動き続けるプログラムで、「まだ」とみなすまでの秒。チャレンジの `notYetSeconds` で変えられる。 */
export const TRY_SECONDS = 10;

/**
 * 答えても答えてもまた聞くプログラム（チャット）で、「まだ」とみなすまでの答えの数。止まることも、質問のほかに 10 秒動くことも
 * 無いので、時間では決まらない（#5862）。課題の操作（2 回書く・名前とメッセージとあて先を入れる）が終わる数にする。
 */
export const TRY_ANSWERS = 3;

/** 送ったあと、相手の返事を待つ時間（ms）。練習相手の返事より少し長くする。この間に届かなければ「まだ」とみなす。 */
export const REPLY_WAIT_MS = REPLY_DELAY_MS + 1000;

// 1 回の step で進める時間の上限（ms）。PC のスリープなどで止まっていた時間を数えない
const MAX_STEP_MS = 1000;

// 押して始まったスクリプトのハット（キー・ステージ・スプライト）
const PRESS_HATS = new Set(['event_whenkeypressed', 'event_whenstageclicked', 'event_whenthisspriteclicked']);

// 引っぱったとみなす動き（ステージの座標）。離したときに位置を入れなおすので、計算の誤差は動きに入れない
const MIN_DRAG = 1;

// goal の中の trigger を全部（anyOf の中・trigger の配列もふくむ）
const triggersOf = (conditions) =>
    (conditions || []).flatMap((condition) =>
        condition.type === 'anyOf'
            ? condition.options.flatMap(triggersOf)
            : [].concat(condition.trigger || []).filter(Boolean),
    );

/**
 * 「聞いて待つ」で、答えを待っているスクリプトがあるか。
 * @param {Array<object>} threads - scratch-vm のスレッド。
 * @returns {boolean} あれば true。
 */
export const isAsking = (threads) =>
    threads.some((thread) => {
        // 1 = Thread.STATUS_PROMISE_WAIT
        if (thread.status !== 1 || typeof thread.peekStack !== 'function') return false;
        const container = thread.blockContainer || (thread.target && thread.target.blocks);
        const block = container ? container.getBlock(thread.peekStack()) : null;
        return Boolean(block) && block.opcode === 'sensing_askandwait';
    });

/**
 * 動かしたのに「できた！」が出ないことを見張る。
 * @param {Array<object>} goal - チャレンジの goal（使うキーと、ブロックを押す課題かを見る）。
 * @param {object} [options] - 任意。
 * @param {?number} [options.seconds] - 動き続けるとき、何秒で知らせるか（無ければ TRY_SECONDS）。
 * @param {function(): number} [options.now] - 時計（ms。テスト用）。
 * @returns {{flag: function(): void, sprite: function(object): void, key: function(string): void,
 *   answer: function(): void, sent: function(): void, start: function(object): void, step: function(object): boolean}} 旗・スプライト・キーを押した（flag / sprite / key。
 *   sprite には、押したスプライト `{x, y}` を渡す）・「聞いて待つ」に答えた（answer）と、
 *   メッセージを送った（sent）・スクリプトが始まった（start。goal-monitor.js の describeThread の trigger と、メッセージが相手から
 *   届いたか = fromPartner）を知らせる。step は、「できた！」がまだの
 *   ときに毎 step 呼び（`{running, asking, pressing}` = 動いているか・答えを待っているか・マウス（指）を押しているか）、
 *   知らせるときに 1 回だけ true を返す。
 */
export const createTryWatch = (goal, { seconds = null, now = Date.now } = {}) => {
    const limitMs = (seconds || TRY_SECONDS) * 1000;
    const triggers = triggersOf(goal);
    const usedKeys = new Set(triggers.filter(({ key }) => key).map(({ key }) => String(key).toLowerCase()));
    const clicks = new Set(triggers.map(({ click }) => click).filter(Boolean));
    const needsPartner = triggers.some(({ sentBy }) => sentBy === 'remote');
    let trying = false;
    let told = false;
    let ranMs = 0;
    let last = 0;
    let answers = 0;
    // 相手の返事を待っているか・止まってから待った時間
    let awaiting = false;
    let waitedMs = 0;
    // 押したスプライトと、押したときの場所（離すまで）
    let held = null;

    const begin = () => {
        trying = true;
        ranMs = 0;
        last = now();
        answers = 0;
        awaiting = false;
    };
    // 動いているあいだに押したものは、時間を数え直さない（押し続けるゲームで、いつまでも出なくなる）
    const press = () => {
        if (!trying) begin();
    };

    return {
        // 旗は、動いていたプログラムを止めて始めなおすので、時間も数え直す
        flag: begin,
        sprite: (target) => {
            held = { target, x: target.x, y: target.y };
        },
        key: (key) => {
            if (usedKeys.has(String(key).toLowerCase())) press();
        },
        answer: () => {
            answers += 1;
        },
        sent: () => {
            awaiting = needsPartner;
            waitedMs = 0;
        },
        start: ({ hat, stackClick, palette, fromPartner = false }) => {
            if (hat === 'event_whenbroadcastreceived' && fromPartner) awaiting = false;
            if (stackClick) {
                // 'any' は、どちらで押してもよい（goal.js の clickMatches と同じ）
                if (clicks.has('any') || clicks.has(palette ? 'palette' : 'codeArea')) press();
            } else if (PRESS_HATS.has(hat)) {
                press();
            }
        },
        step: ({ running, asking, pressing = false }) => {
            if (held && !pressing) {
                const { target, x, y } = held;
                held = null;
                if (Math.hypot(target.x - x, target.y - y) < MIN_DRAG) press();
            }
            if (!trying || told) return false;
            const time = now();
            const passed = Math.min(time - last, MAX_STEP_MS);
            last = time;
            if (!running && awaiting) {
                waitedMs += passed;
                if (waitedMs < REPLY_WAIT_MS) return false;
            }
            if (!asking) ranMs += passed;
            const keepsAsking = asking && answers >= TRY_ANSWERS;
            if (running && ranMs < limitMs && !keepsAsking) return false;
            told = true;
            return true;
        },
    };
};
