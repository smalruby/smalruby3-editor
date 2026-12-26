/**
 * レッスンのチャレンジの操作（子どもが課題の文言どおりにすること）。チャレンジの id ごとに、prepareRun
 * （lesson-goal-run.js）の ctx を受け取って操作する。
 */
import { costume, sleep } from './lesson-goal-run';

// レッスン 5 の 5-2 の NG ワード・5-4 の合言葉（locale ごと）
const L5_NG_WORD = { ja: 'ばか', 'ja-Hira': 'ばか', en: 'stupid' };
const L5_PASSWORD = { ja: 'もみじ', 'ja-Hira': 'もみじ', en: 'maple' };

// コース「キャッチゲームをつくろう」（#2798）: レンダラーが無いので、リンゴ（とそのクローン）の触れ方を y 座標で決める。
// 下の端（y が -150 より下）に触れ、見えているときだけボウル（y が -80 より下）に触れる（隠れたら触れない）。
// 落ちるのを待たないように、ターボモードで動かす
const CATCH_BOWL_Y = -80;
const CATCH_EDGE_Y = -150;
const catchTouching = (target) => {
    target.isTouchingObject = (object) =>
        (object === '_edge_' && target.y < CATCH_EDGE_Y) ||
        (object === 'Bowl' && target.visible && target.y < CATCH_BOWL_Y);
};
const catchRun = async (vm, cat, ms) => {
    catchTouching(cat);
    vm.runtime.on('targetWasCreated', (clone) => catchTouching(clone));
    vm.setTurboMode(true);
    vm.greenFlag();
    await sleep(ms);
};

// 4-2 の答え（4-3 の送る側）。レッスン 4・5 のずるの確かめで、これに足した形を作る
export const L4_SEND_REPEAT =
    'when_flag_clicked do\n  ask("メッセージを入力")\n  loop do\n    $シマラビのメッセージ = answer\n' +
    '    broadcast("シマラビのメッセージ")\n    ask($シマラビのメッセージ)\n  end\nend\n';

// カメラと Teachable Machine のモデルを使わない jest で、TM2Scratch（#3701）の見分けた結果を差しかえる。
// モデルの URL を入れるブロックは何もしない（ネットワークにつながない）。label は AI が見分けたクラス（'' なら何も
// 見分けていない）、confidence はクラスごとの確度。「画像ラベル [ ] を受け取ったとき」は、見分けたクラスが変わったときに
// 動くハット（「どれか」ならどのクラスでも）。戻り値の see で、見分けた結果を変える
const stubClassifier = (vm) => {
    const state = { label: '', confidence: {} };
    const anyLabels = ['のどれか', 'any'];
    const primitives = vm.runtime._primitives;
    primitives.tm2scratch_setImageClassificationModelURL = () => {};
    primitives.tm2scratch_getImageLabel = () => state.label;
    primitives.tm2scratch_whenReceived = (args) =>
        state.label !== '' && (anyLabels.includes(args.LABEL) || args.LABEL === state.label);
    primitives.tm2scratch_imageLabelConfidence = (args) => state.confidence[args.LABEL] || 0;
    vm.runtime.targets.forEach((target) => target.blocks.resetCache());
    return {
        see: async (label, confidence = { [label]: 1 }) => {
            state.label = label;
            state.confidence = confidence;
            await sleep(150);
        },
    };
};
// TM2Scratch のクラスの名前（courses.js の TM_WORDS と同じ）
const TM_LABELS = {
    ja: { rock: 'グー', paper: 'パー', none: 'なし' },
    'ja-Hira': { rock: 'グー', paper: 'パー', none: 'なし' },
    en: { rock: 'rock', paper: 'paper', none: 'nothing' },
};
// 旗で動かしてから、見分けた結果を順に変える（see は [クラスの名前の key, 確度] の並び）
const tmRun = async (vm, locale, sees) => {
    const classifier = stubClassifier(vm);
    vm.greenFlag();
    await sleep(100);
    for (const [key, confidence] of sees) {
        const label = TM_LABELS[locale][key];
        await classifier.see(label, { [label]: confidence });
    }
};

// micro:bit をつながない jest で、micro:bit More のブロック（ハット・センサー）の関数を差しかえる。make は
// 差しかえた関数（引数を受けて値を返す）。戻り値の set で、関数が見る値を変える
const stubMicrobit = (vm, name, initial, make = (state) => (args) => state.value === args.DIRECTION) => {
    const state = { value: initial };
    vm.runtime._primitives[`microbitMore_${name}`] = make(state);
    vm.runtime.targets.forEach((target) => target.blocks.resetCache());
    return {
        set: (value) => {
            state.value = value;
        },
    };
};

// micro:bit を times 回ふる（「ゆさぶられたとき」は、ふった・ふっていないの切りかわりで動くハット）。つないでいないと
// 「表示する」が終わらずスクリプトが動いたままになり、次にふっても始まらないので、表示するは何もしない
const shakeMicrobit = async (vm, times) => {
    stubMicrobit(vm, 'display', null, () => () => {});
    const shake = stubMicrobit(vm, 'whenGesture', false, (state) => () => state.value);
    for (let i = 0; i < times; i += 1) {
        shake.set(true);
        await sleep(100);
        shake.set(false);
        await sleep(100);
    }
};

// AkaDako をつながない jest で、g2s のセンサー・カラー LED のブロックの関数を差しかえる（#3699）。センサーは
// state.value を返し、LED のブロックは何もしない（つないでいないと待ちのまま終わらないため）。旗で動かし、
// 動いているあいだにセンサーの値を before → after と変える
const sensorRun = async (vm, sensors) => {
    ['neoPixelFillColor', 'neoPixelSetColor', 'neoPixelShow', 'neoPixelClear'].forEach((name) => {
        vm.runtime._primitives[`g2s_${name}`] = () => {};
    });
    const states = sensors.map(({ name, before }) => {
        const state = { value: before };
        vm.runtime._primitives[`g2s_${name}`] = () => state.value;
        return state;
    });
    vm.runtime.targets.forEach((target) => target.blocks.resetCache());
    vm.greenFlag();
    await sleep(100);
    // after は 1 つの値か、順に変える値の並び
    const steps = Math.max(...sensors.map(({ after }) => [].concat(after).length));
    for (let step = 0; step < steps; step += 1) {
        sensors.forEach(({ after }, i) => {
            const values = [].concat(after);
            states[i].value = values[Math.min(step, values.length - 1)];
        });
        await sleep(100);
    }
};
const SENSOR_DARK = { name: 'getAnalogBrightness', before: 80, after: 10 };
const SENSOR_COME = { name: 'motionSensorValue', before: 0, after: 1 };

// 音楽のブロックは拍の数だけ待つ（既定のテンポ 60 では 1 拍 1 秒）。テンポは作品（ステージ）のもの
export const rhythmFlag = async (vm, stage) => {
    stage.tempo = 500;
    vm.greenFlag();
};

// 「ちほうクイズをつくろう」の 3 問の答え（鳥取・宮城・香川。locale ごと・#2797）
const REGION_ANSWERS = {
    ja: ['ちゅうごく', 'とうほく', 'しこく'],
    'ja-Hira': ['ちゅうごく', 'とうほく', 'しこく'],
    en: ['Chugoku', 'Tohoku', 'Shikoku'],
};

// 「AI に相談してつくろう」の 4 で答える食べ物（locale ごと・#3703）
const AI_FOOD = { ja: 'りんご', 'ja-Hira': 'りんご', en: 'apples' };

// チャレンジの操作（子どもが課題の文言どおりにすること）。ctx = {vm, cat, stage, answer, touch}
export const OPERATIONS = {
    'blocks-l1-key-sound': async ({ press }) => press(' '),
    'blocks-l1-arrow-move': async ({ press }) => {
        await press('ArrowUp');
        await press('ArrowDown');
    },
    'blocks-l1-click-say': async ({ vm, cat, click }) => {
        // 課題: コスチュームを 1 つ足す
        cat.addCostume({ ...costume('costume2'), asset: null, skinId: null });
        vm.runtime.emitProjectChanged();
        await click();
    },
    'blocks-l1-repeat': async ({ press }) => press('1'),
    // まちがいをなおそう（#3704）: 2 と同じく上と下の矢印キーを押す
    'blocks-l1-fix-arrow': async ({ press }) => {
        await press('ArrowUp');
        await press('ArrowDown');
    },
    'blocks-l1-if': async ({ vm, touch }) => {
        vm.greenFlag();
        await sleep(150);
        touch(true);
        await sleep(150);
        touch(false);
    },
    // おいかけよう（#2805）: 旗で、ずっとマウスのポインターへ向けて進む
    'blocks-l2-chase': async ({ vm }) => {
        vm.greenFlag();
        await sleep(150);
    },
    'blocks-l1-ask-answer': async ({ click, answer }) => {
        await click();
        await answer('たろう');
    },
    'blocks-l1-quiz': async ({ click, answer }) => {
        await click();
        await answer('7');
        await sleep(2200);
        await click();
        await answer('5');
    },
    'blocks-l1-count': async ({ vm, click }) => {
        vm.greenFlag();
        await sleep(100);
        for (let i = 0; i < 3; i += 1) {
            await click();
            await sleep(100);
        }
    },
    'blocks-l1-broadcast': async ({ click }) => click(),
    // つかまえよう（#2805）: ネコがネズミ（Mouse1）を追いかけて、ふれたら言う。ふれ方はレンダラーが無いので決める
    'blocks-l3-catch': async ({ vm, cat }) => {
        cat.isTouchingObject = (object) => object === 'Mouse1';
        vm.greenFlag();
        await sleep(150);
    },
    'blocks-l1-speak': async ({ click }) => click(),
    'blocks-l1-message-list': async ({ vm, click, answer }) => {
        vm.greenFlag();
        await sleep(100);
        for (const text of ['a', 'b', 'c']) {
            await click();
            await answer(text);
        }
    },
    // コース「チャットをつくろう」のレッスン 1（#1641）。作品ではシマラビに置きかえて始めるが、判定は
    // スプライトを見ないので、ここではネコに入れて動かす
    'chat-l1-sequence': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('hello');
    },
    'chat-l1-repeat': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('hello');
        await answer('again');
    },
    'chat-l1-branch': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('');
        await sleep(2200);
        vm.greenFlag();
        await answer('hello');
    },
    'chat-l1-read-diagram': async ({ vm, answer, locale, isSatisfied }) => {
        const end = locale === 'en' ? 'end' : 'おわり';
        // 1 回目: すぐ「おわり」（くり返しを通らない = まだ「できた」にならない）
        vm.greenFlag();
        await answer(end);
        await sleep(300);
        expect(isSatisfied()).toBe(false);
        // 2 回目: 前の「答え」（おわり）が残っていても、旗を押せば最初に聞く（answer が質問を待つ）
        vm.greenFlag();
        await answer('hello');
        await answer(end);
    },
    // レッスン 2（#1642）。乱数を決めて、課題の両方の場合（大吉と小吉・あいこと勝負あり）を出す
    'chat-l2-omikuji': async ({ click, randoms }) => {
        randoms([1, 2]);
        await click(); // くじ = 1 → 大吉
        await sleep(2200);
        await click(); // くじ = 2 → 小吉
    },
    // タイマーの 10 秒は、リセットのあとで作品のタイマーを 10 秒進めて飛ばす
    'chat-l2-timer': async ({ vm, skipSeconds, isSatisfied }) => {
        vm.greenFlag();
        await sleep(300);
        // まだ 10 秒たっていないので、言っていない
        expect(isSatisfied()).toBe(false);
        skipSeconds(10);
        await sleep(300);
    },
    'chat-l2-janken': async ({ click, answer, randoms }) => {
        randoms([0, 1]);
        await click();
        await answer('0'); // 手 = 0 → あいこ
        await sleep(2200);
        await click();
        await answer('0'); // 手 = 1 → 勝負あり
    },
    // レッスン 3（#1643）。シマラビ（code）はネコに、シマネコは spriteCodes で入れる
    'chat-l3-local-message': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('hello');
    },
    // 拡張機能「メッシュ」を足してスペースキー（自分の送ったメッセージは自分にも届く）。練習相手の「てをふる」も押す
    'chat-l3-mesh-signal': async ({ press, addExtension, partnerPress, isSatisfied }) => {
        await press(' ');
        await sleep(100);
        // メッシュを足すまでは「できた」にならない
        expect(isSatisfied()).toBe(false);
        await addExtension('meshV2');
        await partnerPress(0);
        await press(' ');
    },
    // 1・2 のキーで自分の気分を変え、練習相手の「うれしい」を押してからシマネコを押す
    'chat-l3-mesh-variable': async ({ press, partnerPress, clickSprite, isSatisfied }) => {
        await press('1');
        await press('2');
        // 相手の気分がまだ届いていないので、シマネコは何も言わない
        await clickSprite('Shimacat');
        await sleep(100);
        expect(isSatisfied()).toBe(false);
        await partnerPress(0);
        await clickSprite('Shimacat');
    },
    // レッスン 4（#1644）。シマラビ（code）はネコに、シマネコは spriteCodes で入れる。メッシュは setup で読み込む
    'chat-l4-send-once': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('hello');
    },
    'chat-l4-send-repeat': async ({ vm, answer, isSatisfied }) => {
        vm.greenFlag();
        await answer('hello');
        await sleep(100);
        // 1 回送っただけでは、まだ「できた」にならない
        expect(isSatisfied()).toBe(false);
        await answer('again');
    },
    // 練習相手のボタンを押しただけ（自分から送っていない）では「できた」にならない。送ると相手が「とどいたよ」を返す
    'chat-l4-both-ways': async ({ vm, answer, partnerPress, isSatisfied }) => {
        await partnerPress(0);
        await sleep(100);
        expect(isSatisfied()).toBe(false);
        vm.greenFlag();
        await answer('hello');
    },
    'chat-l4-group': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('たろう');
        await answer('やあ');
    },
    // 自分の名前を「たろう」にし、ミミあてに送る → 練習相手の「ミミに DM」→ 言わない。「あなたに DM」で言う
    'chat-l4-dm': async ({ vm, answer, partnerPress, isSatisfied }) => {
        vm.greenFlag();
        await answer('たろう');
        await answer('やあ');
        await answer('ミミ');
        await partnerPress(1);
        await sleep(200);
        expect(isSatisfied()).toBe(false);
        await partnerPress(0);
    },
    // レッスン 5（#1645）。4-3 の答えに足した形。練習相手のボタンは課題ごと
    // 5-1: 練習相手の「発言する」→ 音。シマネコを押す → 「既読にする」→ シマラビが「既読」
    'chat-l5-read-receipt': async ({ partnerPress, clickSprite, isSatisfied }) => {
        await partnerPress(0);
        await sleep(100);
        await clickSprite('Shimacat');
        await sleep(100);
        // 相手から既読がまだ届いていない
        expect(isSatisfied()).toBe(false);
        await partnerPress(1);
    },
    // 5-2: NG ワードを入力すると注意される（送らない）。そのあとふつうの言葉を送る
    'chat-l5-ng-word': async ({ vm, locale, answer, isSatisfied }) => {
        vm.greenFlag();
        await answer(L5_NG_WORD[locale]);
        await sleep(2200);
        expect(isSatisfied()).toBe(false);
        await answer('hello');
    },
    // 5-3: 昼（12 時）は自動返信しない。夜（23 時）に練習相手の「こんにちは」で自動返信する
    'chat-l5-auto-reply': async ({ hour, partnerPress, isSatisfied }) => {
        hour(12);
        await partnerPress(0);
        await sleep(200);
        expect(isSatisfied()).toBe(false);
        hour(23);
        await partnerPress(0);
    },
    // 5-4: ちがう合言葉で注意される。旗を押し直して合言葉を入れ、メッセージを送る
    'chat-l5-password': async ({ vm, locale, answer, isSatisfied }) => {
        vm.greenFlag();
        await answer('sakura');
        await sleep(2200);
        expect(isSatisfied()).toBe(false);
        vm.greenFlag();
        await answer(L5_PASSWORD[locale]);
        await answer('hello');
    },
    // 5-5: シマラビを押すとスタンプを送り、練習相手がスタンプを返す（シマネコのコスチュームが 2 秒かわる）
    'chat-l5-stamp': async ({ click }) => {
        await click();
    },
    // コース「正多角形をかこう」（#1635）: どれも緑の旗を押してかく
    'polygon-l1-triangle': async ({ vm }) => vm.greenFlag(),
    'polygon-l1-repeat': async ({ vm }) => vm.greenFlag(),
    'polygon-l1-heptagon': async ({ vm }) => vm.greenFlag(),
    'polygon-l1-star': async ({ vm }) => vm.greenFlag(),
    'polygon-l1-circle': async ({ vm }) => vm.greenFlag(),
    // コース「マイクロビットで万歩計をつくろう」（#2799）: 模様は緑の旗で出す
    'mbit-l1-heart': async ({ vm }) => vm.greenFlag(),
    'mbit-l1-draw': async ({ vm }) => vm.greenFlag(),
    // 旗で 0 にもどしてから、3 回ふる
    'mbit-l1-pedometer': async ({ vm }) => {
        vm.greenFlag();
        await sleep(100);
        await shakeMicrobit(vm, 3);
    },
    'mbit-l1-dice': async ({ vm }) => shakeMicrobit(vm, 1),
    // 旗で動かし、左と右にかたむける
    'mbit-l1-tilt': async ({ vm }) => {
        const tilt = stubMicrobit(vm, 'isTilted', null);
        vm.greenFlag();
        await sleep(100);
        tilt.set('LEFT');
        await sleep(100);
        tilt.set('RIGHT');
        await sleep(100);
    },
    // コース「センサーでロボットを動かそう」（#3699）: 旗で動かし、ボタン・明るさ・人感の値を変える
    'sensor-l1-button': async ({ vm }) => sensorRun(vm, [{ name: 'digitalIsHigh', before: false, after: true }]),
    'sensor-l1-night-light': async ({ vm }) => sensorRun(vm, [SENSOR_DARK]),
    'sensor-l1-fix': async ({ vm }) => sensorRun(vm, [SENSOR_COME]),
    // 明るい → 少し暗い → とても暗い
    'sensor-l1-colors': async ({ vm }) =>
        sensorRun(vm, [{ name: 'getAnalogBrightness', before: 80, after: [45, 10] }]),
    'sensor-l1-and': async ({ vm }) => sensorRun(vm, [SENSOR_DARK, SENSOR_COME]),
    // コース「リズムをつくろう」（#2796）: 旗で鳴らす。テストを速くするため、テンポを最大（500）にする
    'rhythm-l1-beat': async ({ vm, stage }) => rhythmFlag(vm, stage),
    'rhythm-l1-repeat': async ({ vm, stage }) => rhythmFlag(vm, stage),
    'rhythm-l1-ending': async ({ vm, stage }) => rhythmFlag(vm, stage),
    'rhythm-l1-fix': async ({ vm, stage }) => rhythmFlag(vm, stage),
    'rhythm-l1-together': async ({ vm, stage }) => rhythmFlag(vm, stage),
    // 旗で楽器をえらんでから、1・2・3 のキーでド・レ・ミ
    'rhythm-l1-melody': async ({ vm, stage, press }) => {
        await rhythmFlag(vm, stage);
        await sleep(100);
        await press('1');
        await press('2');
        await press('3');
    },
    // コース「AI に見分けさせよう」（#3701）: 旗で動かし、AI が見分けた結果（クラスと確度）を変える
    'tm-l1-teach': async ({ vm, locale }) =>
        tmRun(vm, locale, [
            ['rock', 1],
            ['paper', 1],
        ]),
    'tm-l1-say': async ({ vm, locale }) =>
        tmRun(vm, locale, [
            ['rock', 1],
            ['paper', 1],
        ]),
    'tm-l1-fix': async ({ vm, locale }) =>
        tmRun(vm, locale, [
            ['rock', 1],
            ['none', 1],
        ]),
    'tm-l1-confidence': async ({ vm, locale }) =>
        tmRun(vm, locale, [
            ['rock', 0.95],
            ['rock', 0.4],
        ]),
    'tm-l1-unsure': async ({ vm, locale }) =>
        tmRun(vm, locale, [
            ['rock', 0.95],
            ['paper', 0.6],
        ]),
    // コース「ならべかえ・さがす」（#3700）: 旗を押す。3 と 5 は、聞かれたさがす数に答える
    'sort-l1-list': async ({ vm }) => {
        vm.greenFlag();
        await sleep(200);
    },
    'sort-l1-search': async ({ vm }) => {
        vm.greenFlag();
        await sleep(300);
    },
    'sort-l1-count': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('7');
        await sleep(300);
        vm.greenFlag();
        await answer('1');
        await sleep(300);
    },
    'sort-l1-sort': async ({ vm }) => {
        vm.greenFlag();
        await sleep(500);
    },
    'sort-l1-binary': async ({ vm, answer }) => {
        vm.greenFlag();
        await answer('8');
        await sleep(300);
    },
    // コース「ちほうクイズをつくろう」（#2797）: 旗で聞かれた問題に答える。答えは locale ごと（REGION_ANSWERS）
    'region-l1-ask': async ({ vm, answer, locale }) => {
        vm.greenFlag();
        await answer(REGION_ANSWERS[locale][0]);
        await sleep(2200);
        vm.greenFlag();
        await answer(REGION_ANSWERS[locale][1]);
    },
    'region-l1-score': async ({ vm, answer, locale }) => {
        vm.greenFlag();
        for (const text of REGION_ANSWERS[locale]) await answer(text);
    },
    'region-l1-list': async ({ vm, answer, locale }) => {
        vm.greenFlag();
        for (const text of REGION_ANSWERS[locale]) {
            await answer(text);
            await sleep(2100);
        }
    },
    // 2 問目をまちがえる（宮城 → 中国地方）
    'region-l1-weak': async ({ vm, answer, locale }) => {
        vm.greenFlag();
        const [first, , third] = REGION_ANSWERS[locale];
        for (const text of [first, first, third]) {
            await answer(text);
            await sleep(2100);
        }
    },
    // 足したスプライト（Buildings）を押す
    'region-l1-intro': async ({ clickSprite }) => {
        await clickSprite('Buildings');
        await sleep(6300);
    },
    // コース「キャッチゲームをつくろう」（#2798）: 1 は矢印キー、2〜5 は緑の旗（ボウルの触れ方は catchTouching）
    'catch-l1-bowl': async ({ press }) => {
        await press('ArrowRight');
        await press('ArrowLeft');
    },
    'catch-l1-fall': async ({ vm, cat }) => catchRun(vm, cat, 300),
    'catch-l1-catch': async ({ vm, cat }) => catchRun(vm, cat, 300),
    'catch-l1-score': async ({ vm, cat }) => catchRun(vm, cat, 500),
    'catch-l1-clone': async ({ vm, cat }) => catchRun(vm, cat, 2500),
    // コース「AI に相談してつくろう」（#3703）
    'ai-l1-walk': async ({ vm }) => vm.greenFlag(),
    'ai-l1-greet': async ({ click }) => click(),
    // レンダラーが無いので、右の端に触れたことを x 座標で決める。歩くのを待たないように、ターボモードで動かす
    'ai-l1-fix': async ({ vm, cat }) => {
        cat.isTouchingObject = (object) => object === '_edge_' && cat.x > 190;
        vm.setTurboMode(true);
        vm.greenFlag();
        await sleep(300);
    },
    'ai-l1-ask': async ({ click, answer, locale }) => {
        await click();
        await answer(AI_FOOD[locale]);
    },
    'ai-l1-touch': async ({ vm, touch }) => {
        vm.greenFlag();
        await sleep(150);
        touch(true);
        await sleep(150);
    },
    // コース「ガイドブックをつくろう」（#3702）。code（建物の答え）は作品のネコ（Sprite1）に入り、木・矢印・ボタン・
    // 足した場所は spriteCodes のスプライトに入る。旗ではじめのページにしてから、矢印を押してページを進める
    'guide-l1-intro': async ({ clickSprite }) => clickSprite('Sprite1'),
    'guide-l1-signal': async ({ vm, clickSprite }) => {
        vm.greenFlag();
        await sleep(100);
        await clickSprite('Arrow1');
    },
    'guide-l1-fix': async ({ vm, clickSprite }) => {
        vm.greenFlag();
        await sleep(100);
        await clickSprite('Arrow1');
        await clickSprite('Tree1');
    },
    'guide-l1-back': async ({ vm, clickSprite }) => {
        vm.greenFlag();
        await sleep(100);
        await clickSprite('Arrow1');
        await clickSprite('Button2');
    },
    'guide-l1-more': async ({ vm, clickSprite }) => {
        vm.greenFlag();
        await sleep(100);
        await clickSprite('Arrow1');
        await clickSprite('Bananas');
    },
};
