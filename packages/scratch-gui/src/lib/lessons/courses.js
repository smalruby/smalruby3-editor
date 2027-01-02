// === Smalruby: This file is Smalruby-specific (lesson courses data) ===
// コース › レッスン › チャレンジのデータ。形の説明は docs/lessons/README.md。
// 文言は lessons.locale.js（message descriptor の id で引く）。
import { ARRAY_INDEX } from './answer-problems/array-index';
import { FULL_PRACTICE } from './answer-problems/full-practice';
import { NESTED_LOOPS } from './answer-problems/nested-loops';
import { problemLessons } from './answer-problems/problem-lessons';
import { TIME_MODEL } from './answer-problems/time-model';
import { TRACE_TABLE } from './answer-problems/trace-table';
import { whenTrue } from './goal';
import { CONNECT_STEP_KIND } from './hint-pages';
import { HINT_FOCUS, HINT_TARGETS } from './hint-targets';
import arrowKeysImage from './images/arrow-keys.svg';
import turnAngleImage from './images/turn-angle.svg';
import { ROLE_STEP_KIND } from './lesson-role';
import { ja } from './lessons.locale';
import { applyChallengeMode } from './read-diagram';
import { goalFromTaskParts } from './task-parts';

/** コースの言語。言語の中にコースが並ぶ。 */
export const LANGUAGES = Object.freeze({
    BLOCKS: 'blocks',
    RUBY: 'ruby',
    DNCL: 'dncl',
});

/**
 * チャレンジの「なかま」（パレットの色で見せる）。値はパレットのカテゴリ id と
 * 同じにして、レッスン表が色を引けるようにする。
 */
export const CATEGORIES = Object.freeze({
    MOTION: 'motion',
    LOOKS: 'looks',
    SOUND: 'sound',
    EVENTS: 'events',
    CONTROL: 'control',
    SENSING: 'sensing',
    OPERATORS: 'operators',
    VARIABLES: 'variables',
    LISTS: 'lists',
    EXTENSIONS: 'extensions',
});

/**
 * コースのカテゴリ（作るものの種類）。レッスン表は、言語の中でこのカテゴリの見出しで区切って並べる（#2792）。
 * 「小学生」のような対象ではくくらない（スモウルビーが幼いと思われないように。対象は `audience` に持つ）。
 */
export const COURSE_CATEGORIES = Object.freeze({
    BASICS: 'basics',
    SOUND_AND_SHAPES: 'sound-and-shapes',
    APPS_AND_GAMES: 'apps-and-games',
    HARDWARE: 'hardware',
});

/** レッスン表のカテゴリの見出しの並び。 */
export const COURSE_CATEGORY_ORDER = Object.freeze([
    COURSE_CATEGORIES.BASICS,
    COURSE_CATEGORIES.SOUND_AND_SHAPES,
    COURSE_CATEGORIES.APPS_AND_GAMES,
    COURSE_CATEGORIES.HARDWARE,
]);

/** コースの対象の教科（`audience.subject`）。表示の文字は `gui.lessons.subject.<値>`。 */
export const SUBJECTS = Object.freeze({
    // 各教科（教科を決めない。プログラミング体験など）
    GENERAL: 'general',
    MATH: 'math',
    MUSIC: 'music',
    SOCIAL_STUDIES: 'social-studies',
    SCIENCE: 'science',
    CLASS_ACTIVITIES: 'class-activities',
    TECHNOLOGY: 'technology',
    INFORMATICS: 'informatics',
});

/**
 * 関連する教材の種類（#2795）。レッスン表と「できた！」の 1 行のカルーセルで、題名の前のアイコンになる
 * （components/lesson-materials の `materialIcon`）。
 */
export const MATERIAL_KINDS = Object.freeze({
    // 書籍（『小学生から楽しむ きらきら Ruby プログラミング』の章など）
    BOOK: 'book',
    // 教科書会社のページ
    TEXTBOOK: 'textbook',
    // スモウルビーのワークシート（assignments/）
    WORKSHEET: 'worksheet',
});

// スモウルビーの標準課題の置き場。レッスンの「関連する教材」は単元の URL（`<ASSIGNMENTS_URL><単元>/`）を開く
export const ASSIGNMENTS_URL = 'https://smalruby.app/assignments/';

// 書籍『小学生から楽しむ きらきら Ruby プログラミング』を出版社（日経 BP）が公式に紹介しているページ。どの章もここへ飛ぶ
export const KIRAKIRA_RUBY_URL = 'https://bookplus.nikkei.com/atcl/catalog/20/P60510/';

// 対象の学年は、小 1 = 1 〜 中 3 = 9 〜 高 3 = 12 の通しの数
const GRADE_MIN = 1;
const GRADE_MAX = 12;
const ELEMENTARY_LAST_GRADE = 6;
const JUNIOR_HIGH_LAST_GRADE = 9;

// 「言う」のブロック。秒のあり・なしは、文に書いてあっても問わない（taskParts の条件用）
const SAY_OPCODES = ['looks_say', 'looks_sayforsecs'];
// 同じ条件を何度も書かないためのきっかけ
const FLAG_TRIGGER = { hat: 'event_whenflagclicked' };
const CLICK_TRIGGER = { hat: 'event_whenthisspriteclicked' };
const SWITCH_BACKDROP_OPCODES = ['looks_switchbackdropto', 'looks_switchbackdroptoandwait'];
const TURN_OPCODES = ['motion_turnright', 'motion_turnleft'];
const IF_OPCODES = ['control_if', 'control_if_else'];
const CHANGE_COSTUME_OPCODES = ['looks_switchcostumeto', 'looks_nextcostume'];
// 2 つに分けて動かした: 「もし〜なら でなければ」か、「もし〜なら」を 2 つ（1 つだけだと、片方をいつも動かす作品も合う）
const branches = (trigger) => ({
    type: 'anyOf',
    options: [
        [{ type: 'uses', trigger, blocks: ['control_if_else'] }],
        [{ type: 'uses', trigger, blocks: [{ opcode: 'control_if', count: 2 }] }],
    ],
});
// 作り方が何通りもあるとき（どれか 1 つの、条件の組を満たす）
const eitherOf = (...options) => ({ type: 'anyOf', options });
// 聞いたあとに (答え) を読み、そのあと then の順に動いた。その前に動いた分は数えない（始めに変数を 0 にしておいてよい・#5922）。
// 聞く前に (答え) を読むプログラム（「ずっと」の中で、変数に入れてから聞く。聞くのを 1 つ忘れた形）は通さない
const afterAnswer = (trigger, ...then) => ({
    type: 'uses',
    trigger,
    blocks: ['sensing_askandwait'],
    order: ['sensing_askandwait', 'sensing_answer'],
    sequence: ['sensing_answer', ...then],
    // 聞くたびに見る（くり返しの中で、入れる前に送る・言うものは通さない）
    sequenceFrom: 'sensing_askandwait',
    together: true,
});
// 聞いて、変数に入れて、then の順に動いた。それぞれが初めて動いた順か、始めの分を除いた順で見る
const asksThenSets = (trigger, { blocks, set = 'data_setvariableto', then = [] }) =>
    eitherOf(
        [
            {
                type: 'uses',
                trigger,
                blocks,
                order: [
                    'sensing_askandwait',
                    'data_setvariableto',
                    ...then.map((step) => (Array.isArray(step) ? step : step.opcode)),
                ],
            },
        ],
        [afterAnswer(trigger, set, ...then)],
    );
// 「ずっと」は、ブロックの形ではなく、1 回の実行の中でこの回数より続けて動いたことで見る
const KEEPS_RUNNING = 10;
// 始めよりコスチュームが増えた（1-3 の 2 つの言葉で使う）
const COSTUME_ADDED = { type: 'costumes', added: 1 };

// defaultMessage は ja の文言（FormattedMessage が locale に無いときの表示）。
const message = (id) => ({ id, defaultMessage: ja[id] });
// 任意の文言: ja にキーがあるときだけ message descriptor、無ければ null
const optionalMessage = (id) => (typeof ja[id] === 'string' ? message(id) : null);

// locale ごとに持つ Ruby（`code` / `spriteCodes[].code` / ヒントの `blocks`）で、いまの locale の
// キーが無いときに使う locale（en → ja の順）
const CODE_FALLBACK_LOCALES = ['en', 'ja'];

const isLocalizedCode = (value) => value !== null && typeof value === 'object';

/**
 * locale ごとに持てる Ruby から、いまの locale のものを選ぶ。作品の中の名前（ネコの音「ニャー」/
 * "Meow" など）は作品を作ったときの locale で変わるので、`code` などは文字列のほかに
 * `{ja: '...', 'ja-Hira': '...', en: '...'}` の形でも書ける。キーが無い locale は en、en も無ければ ja。
 * @param {?(string|object)} value - Ruby の文字列か、locale → Ruby のオブジェクト。
 * @param {string} locale - いまの locale（例: `ja` / `ja-Hira` / `en`）。
 * @returns {?string} Ruby。無ければ null。
 */
export const localizeCode = (value, locale) => {
    if (!isLocalizedCode(value)) return typeof value === 'string' ? value : null;
    const key = [locale, ...CODE_FALLBACK_LOCALES].find((l) => Object.prototype.hasOwnProperty.call(value, l));
    return key ? value[key] : null;
};

/**
 * 「プログラムを入れる」で入れる組（`code` と `spriteCodes`）を、locale の Ruby にして返す。
 * @param {object} challenge - チャレンジ。
 * @param {string} locale - いまの locale。
 * @returns {{code: ?string, spriteCodes: Array<{sprite: string, code: ?string}>}} 入れる組。
 */
export const challengeCodeFor = (challenge, locale) => ({
    code: localizeCode(challenge.code, locale),
    spriteCodes: (challenge.spriteCodes || []).map(({ sprite, code }) => ({
        sprite,
        code: localizeCode(code, locale),
    })),
});

/**
 * 「プログラムを入れる」で試す組を、使いたい順に返す（同じ中身は 1 つにまとめる）。先頭はいまの
 * locale の組。作品はそれを作ったときの locale の名前を持つので（日本語の作品を英語の UI で開く、
 * 先生が配った日本語の作品を英語の生徒が開く）、いまの locale の組が作品に合わないときは、ほかの
 * locale の組を試す。
 * @param {object} challenge - チャレンジ。
 * @param {string} locale - いまの locale。
 * @returns {Array<{code: ?string, spriteCodes: Array<object>}>} 試す組（1 つ以上）。
 */
export const challengeCodeCandidates = (challenge, locale) => {
    const locales = [locale, ...CODE_FALLBACK_LOCALES];
    [challenge.code, ...(challenge.spriteCodes || []).map((s) => s.code)]
        .filter(isLocalizedCode)
        .forEach((value) => locales.push(...Object.keys(value)));
    const seen = new Set();
    return locales
        .map((l) => challengeCodeFor(challenge, l))
        .filter((candidate) => {
            const key = JSON.stringify(candidate);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
};

/**
 * チャレンジの定義に既定値を埋める。いまの deck の項目（allowedBlocks / setup /
 * steps / code）をそのまま持ち、レッスン用の項目を足す。読む側が項目の有無を
 * 毎回確かめなくてよいように、ここで全部そろえる。
 * @param {object} def - チャレンジの定義（id は必須。number は defineLesson が付ける）。
 * @returns {object} 正規化したチャレンジ。
 */
export const defineChallenge = (def) => {
    if (def.taskParts && def.goal) {
        throw new Error(`${def.id}: goal is made from taskParts; write only one of them`);
    }
    return applyChallengeMode({
        name: message(`gui.lessons.challenge.${def.id}.name`),
        // 課題の 1 行（message descriptor）。課題バーの下に出す全文では改行（\n）をそのまま出すので、
        // 長い課題は読みやすいところで改行しておく（バーの 1 行では改行を取ってつなぐ）
        task: null,
        // 課題の全文といっしょに出す画像（任意）: {src, alt}。src は import した画像の URL
        // （webpack の asset。チュートリアルの deck の画像と同じ扱い）、alt は message descriptor
        image: null,
        // レッスン表のカード: {category, main}。category = カードの左の帯の色（なかま。`CATEGORIES` の値）、
        // main = そのチャレンジで覚えるメインのなかま。category は「できあがりのプログラム（code と
        // spriteCodes）でいちばん多いなかま、同じ数なら main」（card-color.js・docs/lessons/design.md の「カード」）。
        // 決め方どおりかは test/unit/lib/lessons/card-color.test.js が本物の変換で数えて確かめる。
        // 無ければ null（レッスン表は色無しで出す）
        card: null,
        // できた の判定: 条件の配列（全部を満たしたら「できた」）。形は goal.js と
        // docs/lessons/README.md。null ならそのチャレンジは判定しない
        goal: null,
        // 課題の文の言葉と、その条件の組（任意・#5856）: [{words: {ja, 'ja-Hira', en}, goal: [条件]}]。どの言葉ができて、
        // どこがまだかを分ける。あれば goal はこの条件から作る（goal は書かない）。形は task-parts.js
        taskParts: null,
        // 動き続けるプログラムで、課題バーに［どこがまだ？］を出すまでの秒（taskParts のあるチャレンジ）。null なら
        // try-watch.js の TRY_SECONDS。答えのプログラムが、それより長くかかるチャレンジだけに書く
        notYetSeconds: null,
        // code のほかに、名前で決めたスプライトに入れるプログラム: [{sprite, code}]（`sprite` はライブラリの
        // スプライトの名前。いなければライブラリから足す）。このときの code は残りのスプライト（ネコ）に入る
        spriteCodes: [],
        allowedBlocks: null,
        setup: null,
        // 最後の手段の「プログラムを入れる」（いまの deck の code）。Ruby の文字列か、作品の中の名前が
        // locale で変わるときは locale ごとの `{ja, 'ja-Hira', en}`（`localizeCode`）。spriteCodes の code と
        // ヒントの blocks も同じ
        code: null,
        // code を入れる相手。null = いま編集中のスプライト、'stage' = ステージ（ステージのプログラムの
        // チャレンジ。入れる前にステージをえらぶ）
        codeTarget: null,
        // うまく動かないときは: [message descriptor]
        debug: [],
        // 答えのプログラム（code と spriteCodes）から描くアクティビティ図を、課題の全文とヒントの 1 ページ目に
        // 出すか（lib/lessons/activity-diagram/・docs/lessons/design.md の「アクティビティ図」）
        activityDiagram: false,
        // メッシュの練習相手（データだけ）: {name, buttons: [{label, set, broadcast}], replies: [{onBroadcast, set,
        // broadcast}]}（set = {variable, value} か、その配列）。チャレンジ中に練習相手のパネルを出し
        // （lib/lessons/practice-partner.js）、図では相手のスイムレーンになる。無ければ null
        partner: null,
        // ペアでやるチャレンジで、役（シマラビの役 / シマネコの役）を選べるか（#2061）。true なら、シマネコの役を
        // 選ぶと名前を入れかえた形（鏡の形）で出す（lib/lessons/role-swap.js）。みんな同じ名前を使う段は false
        roles: false,
        // ふりかえりのクイズ（任意）: {question, choices: [3 つ], answer, explanation}。文言は message descriptor、
        // answer は choices の何番目が正解か（0 から）。「できた！」の中に出す（「できた」の判定には入れない）。
        // ふつうは challengeQuiz(id, answer) で書く。形は validateQuiz
        quiz: null,
        // 「どこでしょう？」のクイズ（任意・#2134）: {questions: [label, ...]}。label は名前の札（「ガイド」）の名前
        // （lib/lessons/part-names.js の PART_NAMES の label）。画面の部分をクリックして答え、全部正しく答えたら
        // goal の `partQuiz` を満たす（lib/lessons/part-quiz.js・components/lesson-part-quiz/）。クイズのあいだは
        // 画面のクリックをクイズが受ける（下の部品は動かない）・名前の札は出さない
        partQuiz: null,
        // じゅんびチェック（任意・#2299）: {questions: [{baseChallengeId, blocks, question, choices, answer, explanation}]}。
        // コースの土台のチャレンジ（コースの `baseChallenges`）1 つに 3 択の問いを 1 つ。問いの上に `blocks`（Ruby。
        // ヒントの `blocks` と同じ描き方）のブロックの絵を出す。1 回めに選んだものだけを数え、まちがえたらその場で正しい
        // 答えと解説を出す。全部の問いに答えたら goal の `readinessCheck` を満たす（lib/lessons/readiness.js・
        // components/lesson-readiness-check/）。ふつうは readinessQuestion(checkId, baseChallengeId, answer, blocks) で書く。
        // 形は validateReadinessCheck
        readinessCheck: null,
        // 答えを書く問題（任意）: {course, step}。動かす前に、表や回数の答えを書く。プログラムは日本語タブに、答えを書く
        // 欄（components/lesson-answer/）は右の列に出す。「できた」はこの画面が決めるので goal は無い。
        // 問題のデータの形は lib/lessons/answer-problems/。ふつうは problemLessons で書く
        answerProblem: null,
        // チャレンジの形。null = ふつう、'readDiagram' = 読んで作る（説明とアクティビティ図だけで指示する。
        // 図は必ず出し、ヒントは「図と説明 → 試す → 答えを見る」の 3 ページに置き換える。`steps` は使わない。
        // 「正解のプログラムを確認する」（置き換え）は置かない。lib/lessons/read-diagram.js）
        mode: null,
        // 読んで作るチャレンジのヒントの 1 ページ目の説明（message descriptor）。無ければ task を出す
        explanation: null,
        // まちがった場所での操作にすぐ出す一言（任意）: {click: 'codeArea', blocks: [opcode], message}。そのブロックを
        // スクリプトエリアで押したら、ヒントの吹き出しに message を出す（lib/lessons/hint-advance.js の isWrongPlaceClick）
        wrongPlaceTip: null,
        // 発展のチャレンジか（#2793）。false = 必須（ルーブリックの A）、true = 発展（できたら S。レッスン表では ☆ と
        // 点線の枠）。レッスン・コースの ✓（「できた！」）は必須だけで決める（lesson-progress.js）。書いていなければ必須
        // （印の無いいまのコースは全部が必須）。クラス管理の課題では、先生がこの既定を変えられる
        advanced: false,
        ...def,
        ...(def.taskParts ? { goal: goalFromTaskParts(def.taskParts) } : {}),
        // 答えを見せないか（#4437）。true = ヒントの最後の手段に「正解のプログラムを確認する」（code を入れる）を出さない。
        // null = レッスン・コースの指定に従う（isAnswerHidden）。レッスンと同じく、書いてあれば真偽にそろえる
        hideAnswer: typeof def.hideAnswer === 'undefined' || def.hideAnswer === null ? null : Boolean(def.hideAnswer),
        // ヒント。title = 文言（text = 訳さない文。答えを書く問題のヒントは、問題文と同じく日本語のデータ）、target = 指す場所、focus = 場所の中の指す 1 つのもの（見つからなければ target。
        // hint-targets.js の HINT_FOCUS）、blocks = 吹き出しに描くブロック（Ruby）、
        // ruby = ブロックの絵の右に並べて見せる Ruby の文（Ruby のコース。blocks と同じく locale ごとにも書ける）、
        // spotlight = はじめて開いたチャレンジだけ周りを暗くして指す場所を照らす、
        // advanceOn = できたら自分で次のページへ進む操作（`autoAdvanceHints` のレッスンだけ・hint-advance.js）
        // alsoTarget = 同じページでもう 1 つ押す場所（スプライトをえらんでから、パレットのブロックを置くページ。吹き出しを
        // どちらも隠さない所に置く・hint-targets.js の hintGroup）、
        // noPalette = パレットを使わないページ（入れてあるスクリプトを読む・直すだけ）。スマホで、スクリプトエリアを指す
        // 吹き出しを、ステージをふさがないようパレットの上に出してよい（hint-targets.js の findHintClearance）
        steps: (def.steps || []).map((step) => ({
            title: null,
            target: null,
            focus: null,
            blocks: null,
            ruby: null,
            spotlight: false,
            advanceOn: null,
            alsoTarget: null,
            noPalette: false,
            ...step,
        })),
    });
};

/**
 * レッスンを定義する。何個めか（`number`。レッスンの中の番号）は並びから付ける（並びを
 * 変えたときに番号がずれないように、定義には書かない）。レッスンの「全部できた」（✓）は、ふつうは
 * チャレンジが全部できたとき（lesson-progress.js）。テーマを選んでやるレッスン（「チャットをつくろう」の
 * レッスン 5）だけ `checkCount` で数を決める。発展のチャレンジ（`advanced: true`・#2793）は ✓ に数えない。
 * 先生が課題で必須にするチャレンジは、クラス管理の課題の側に持つ（#1529）。
 * @param {object} def - レッスンの定義。
 * @param {string} def.id - レッスン id。
 * @param {Array<object>} def.challenges - チャレンジの定義（並び順）。
 * @param {boolean} [def.allowDnclMode] - レッスンのあいだ Ruby タブを日本語モードに切りかえてよいか。
 *   書いていなければ不可（日本語モードのパレットの絞り込みがチャレンジの絞り込みに重なり、チャレンジの
 *   ブロックが出なくなるため・#1741）。setup で日本語モードにするレッスン（DNCL のコースなど）は true にする。
 * @param {number} [def.checkCount] - レッスンの ✓ に要る、必須のチャレンジのできた数。書いていなければ必須の
 *   チャレンジの数（全部。発展は数えない）。テーマを 1 つ以上選んでやるレッスンは 1（#1616 の Q17）。
 * @param {boolean} [def.showPartNames] - チャレンジを開いたときから画面の部分の名前の札を出しておくか
 *   （「ガイド」ボタンで消せる。画面の部分の名前を覚えるレッスン 0 で使う・#2133）。書いていなければ出さない。
 * @param {boolean} [def.autoAdvanceHints] - ヒントのページの操作ができたら、自分で次のページへ進めるか（ページの
 *   `advanceOn`・lib/lessons/hint-advance.js）。書いていなければ進めない（「次へ」で進める）。レッスン 0 で使う。
 * @param {boolean} [def.warmup] - コースの数に入れない、はじめのレッスン（レッスン 0・#2134）か。レッスン表では
 *   コースの最初に「レッスン 0」として出すが、コースの数（進みぐあい・クラスの課題・先生の表）には入れない
 *   （defineCourse が `lessons` から分けて `warmupLessons` に置く）。書いていなければ数えるレッスン。
 * @param {?boolean} [def.hideAnswer] - 答えを見せないか（#4437・isAnswerHidden）。書いていなければコースの指定に従う。
 * @returns {object} レッスン。
 */
export const defineLesson = ({
    id,
    challenges,
    allowDnclMode = false,
    checkCount = null,
    showPartNames = false,
    autoAdvanceHints = false,
    warmup = false,
    hideAnswer = null,
}) => {
    const requiredCount = challenges.filter((def) => !def.advanced).length;
    return {
        id,
        name: message(`gui.lessons.lesson.${id}.name`),
        allowDnclMode: Boolean(allowDnclMode),
        showPartNames: Boolean(showPartNames),
        autoAdvanceHints: Boolean(autoAdvanceHints),
        warmup: Boolean(warmup),
        hideAnswer: hideAnswer === null ? null : Boolean(hideAnswer),
        checkCount: checkCount === null ? requiredCount : Math.min(checkCount, requiredCount),
        challenges: challenges.map((def, index) => defineChallenge({ ...def, number: index + 1 })),
    };
};

/**
 * コースを定義する。はじめのレッスン（`warmup: true` のレッスン 0）は `lessons` から外して `warmupLessons` に置く。
 * `lessons` はコースの数（レッスン表の進みぐあい・クラスの課題のチャレンジ・先生の進みぐあいの表・ウェルカムの案内）
 * に使うので、レッスン 0 を足してもそれらの数は変わらない（#2134。「きょうからプログラマー」は 11 のまま）。
 * レッスン表・チャレンジの検索・「次のレッスン」は `courseLessons`（レッスン 0 が先頭）を使う。
 * @param {object} def - コースの定義。
 * @param {string} def.id - コース id。
 * @param {string} def.language - 言語（`LANGUAGES`）。
 * @param {Array<object>} def.lessons - レッスン（並び順。レッスン 0 も入れてよい）。
 * @param {Array<string>} [def.baseChallenges] - コースの土台のチャレンジ id（じゅんびチェックで聞く・#2299）。
 * @param {string} [def.category] - カテゴリ（`COURSE_CATEGORIES`・#2792）。
 * @param {{grades: Array<number>, subject: string}} [def.audience] - 対象の学年の範囲（通しの数）と教科（`SUBJECTS`）。
 * @param {Array<{id: string, kind: string, url: ?string, editions: ?Array<{from: string, url: string}>}>} [def.materials] -
 *   関連する教材（#2795）。題名と一言は `gui.lessons.material.<id>.title` / `.note`。「できた！」で使う短い題名と短い一言は
 *   `.shortTitle` / `.shortNote`（任意・#3292）。`url` が無ければリンクなしで出す。`editions`（任意・#5551）は標準課題の新しい
 *   年度版で、`from` の 0 時（日本時間）から `url` の代わりに開く（古い日から並べる。`material-url.js`）。
 * @param {object} [def.setup] - コースのどのチャレンジにも当てる setup（`lib/lessons/challenge-setup.js`。言語の既定を
 *   上書きし、チャレンジの setup に上書きされる）。小学生向けの Ruby のコースのふりがなモード（`{rubyMode: 'furigana'}`・#3045）。
 * @param {boolean} [def.hideAnswer] - 答えを見せないコースか（#4437）。true なら、ヒントの最後の手段に「正解のプログラムを
 *   確認する」（答えのプログラムを作品に入れる）を出さない（ヒントと「うまく動かないときは」は出す）。レッスン・チャレンジの
 *   `hideAnswer` で上書きできる（isAnswerHidden）。書いていなければ見せる。
 * @returns {object} コース。
 */
export const defineCourse = ({
    id,
    language,
    lessons,
    baseChallenges = [],
    category = null,
    audience = null,
    materials = [],
    setup = null,
    hideAnswer = false,
}) => ({
    id,
    language,
    // 答えを見せないコースか（#4437・isAnswerHidden）
    hideAnswer: Boolean(hideAnswer),
    // コースのどのチャレンジにも当てる setup（challenge-setup.js）。無ければ null（言語の既定のまま）
    setup: setup ? { ...setup } : null,
    // カテゴリ（`COURSE_CATEGORIES`）。レッスン表の見出し。無ければ null（見出しの無い最後のまとまりに出す）
    category,
    // 対象: {grades: [はじめ, おわり], subject}（学年は通しの数・教科は `SUBJECTS`）。コース名の横の印と、
    // クラス管理の絞り込みに使う。無ければ null（印を出さない）
    audience: audience ? { grades: [...audience.grades], subject: audience.subject } : null,
    name: message(`gui.lessons.course.${id}.name`),
    // そのコースで学べること（1〜2 文）。クラス管理の課題のページに入れるレッスンの説明文で使う
    description: message(`gui.lessons.course.${id}.description`),
    // 数えるレッスン（並び順）
    lessons: lessons.filter((lesson) => !lesson.warmup),
    // 数えない、はじめのレッスン（レッスン 0）
    warmupLessons: lessons.filter((lesson) => lesson.warmup),
    // コースの土台のチャレンジ（#2299）: このコースを始める前にできていてほしいことを教えるチャレンジ id（ほかのコースの
    // チャレンジでもよい）。じゅんびチェック（レッスン 0 の `readinessCheck`）は、この 1 つに 1 問ずつ聞く
    baseChallenges: [...baseChallenges],
    // 関連する教材（#2795）: レッスン表のコース名の下と「できた！」の 1 行のカルーセルで紹介する
    materials: materials.map(({ id: materialId, kind, url = null, editions = null }) => ({
        id: materialId,
        kind,
        url,
        ...(editions ? { editions } : {}),
        title: message(`gui.lessons.material.${materialId}.title`),
        note: message(`gui.lessons.material.${materialId}.note`),
        // 短い題名と短い一言（#3292）: 幅の狭い「できた！」の画面で、省かずに出すため。無い教材は null（長い文言を使う）
        shortTitle: optionalMessage(`gui.lessons.material.${materialId}.shortTitle`),
        shortNote: optionalMessage(`gui.lessons.material.${materialId}.shortNote`),
    })),
});

const isHttpsUrl = (url) => typeof url === 'string' && url.startsWith('https://');

// 教材の年度版: 日付（YYYY-MM-DD）と https の URL。古い日から並べる
const areEditionsValid = (editions) =>
    editions.every(
        ({ from, url }, i) =>
            /^\d{4}-\d{2}-\d{2}$/.test(from) && isHttpsUrl(url) && (i === 0 || from > editions[i - 1].from),
    );

// 教材のリンクは https だけ（新しいタブで開く外のページ）。無ければ null（リンクなしで書名だけを出す）
const isMaterialValid = (material) =>
    Object.values(MATERIAL_KINDS).includes(material.kind) &&
    (material.url === null || isHttpsUrl(material.url)) &&
    areEditionsValid(material.editions || []);

const isGrade = (value) => Number.isInteger(value) && value >= GRADE_MIN && value <= GRADE_MAX;

/**
 * チャレンジの答え（「正解のプログラムを確認する」で入れる code）を見せないか（#4437）。チャレンジ → レッスン → コースの
 * 順に、`hideAnswer` が書いてある（null でない）いちばん近いものに従う。先生が答えを見せないと決めたコースでは、
 * ヒントだけで進める。
 * @param {?{course: object, lesson: object, challenge: object}} found - findChallenge の結果。
 * @returns {boolean} 見せないとき true。
 */
export const isAnswerHidden = (found) => {
    if (!found) return false;
    for (const owner of [found.challenge, found.lesson, found.course]) {
        if (owner && typeof owner.hideAnswer === 'boolean') return owner.hideAnswer;
    }
    return false;
};

/**
 * コースのカテゴリと対象、レッスンの必須、関連する教材を確かめる（`COURSES` のコースはどれも持つ。テストで使う）。
 * @param {object} course - コース。
 * @returns {Array<string>} おかしい項目の名前（無ければ空）。
 */
export const validateCourse = (course) => {
    const errors = [];
    if (!COURSE_CATEGORY_ORDER.includes(course.category)) errors.push('category');
    // チャレンジのあるレッスンは、必須を 1 つ以上持つ（発展だけのレッスンは、何もしないうちに ✓ がついてしまう・#2793）
    const lessons = [...course.warmupLessons, ...course.lessons];
    if (lessons.some((l) => l.challenges.length > 0 && l.challenges.every((c) => c.advanced))) {
        errors.push('lessons.required');
    }
    const materials = course.materials || [];
    if (!materials.every(isMaterialValid) || new Set(materials.map((m) => m.id)).size !== materials.length) {
        errors.push('materials');
    }
    const audience = course.audience;
    if (!audience) return [...errors, 'audience'];
    const grades = audience.grades;
    if (!Array.isArray(grades) || grades.length !== 2 || !grades.every(isGrade) || grades[0] > grades[1]) {
        errors.push('audience.grades');
    }
    if (!Object.values(SUBJECTS).includes(audience.subject)) errors.push('audience.subject');
    return errors;
};

/**
 * カテゴリの見出しの文言。
 * @param {string} category - カテゴリ（`COURSE_CATEGORIES`）。
 * @returns {object} message descriptor。
 */
export const courseCategoryMessage = (category) => message(`gui.lessons.courseCategory.${category}`);

/**
 * 学年（通しの数）を、学校の段の中の学年の文言にする（ja「小学 5 年生」・en「Grade 5」）。
 * @param {number} grade - 学年（通しの数）。
 * @param {{formatMessage: Function}} intl - react-intl の intl。
 * @returns {string} 文言。
 */
const gradeLabel = (grade, intl) => {
    if (grade <= ELEMENTARY_LAST_GRADE) {
        return intl.formatMessage(message('gui.lessons.audience.elementary'), { grade, number: grade });
    }
    if (grade <= JUNIOR_HIGH_LAST_GRADE) {
        return intl.formatMessage(message('gui.lessons.audience.juniorHigh'), {
            grade: grade - ELEMENTARY_LAST_GRADE,
            number: grade,
        });
    }
    return intl.formatMessage(message('gui.lessons.audience.highSchool'), {
        grade: grade - JUNIOR_HIGH_LAST_GRADE,
        number: grade,
    });
};

/**
 * コース名の横の小さな印（「算数・小学 5 年生」）。学年に幅があれば、はじめの学年から（「小学 3 年生〜」）。
 * 子どもの見るレッスン表なので「小学生」「小学生向け」とは書かない（#2792）。
 * @param {object} course - コース。
 * @param {{formatMessage: Function}} intl - react-intl の intl。
 * @returns {?string} 印の文言。対象の無いコースは null。
 */
export const courseAudienceLabel = (course, intl) => {
    const audience = course.audience;
    if (!audience) return null;
    const [from, to] = audience.grades;
    const grade = gradeLabel(from, intl);
    return intl.formatMessage(message('gui.lessons.audience.label'), {
        subject: intl.formatMessage(message(`gui.lessons.subject.${audience.subject}`)),
        grades: from === to ? grade : intl.formatMessage(message('gui.lessons.audience.from'), { grade }),
    });
};

/**
 * コースの全部のレッスン（レッスン表に出す順。レッスン 0 が先頭）。
 * @param {object} course - コース。
 * @returns {Array<object>} レッスン。
 */
export const courseLessons = (course) => [...(course.warmupLessons || []), ...course.lessons];

/**
 * コースの中のレッスンの番号（レッスン表の「レッスン n」・「できた！」の「レッスン n」）。レッスン 0 は 0。
 * @param {object} course - コース。
 * @param {object} lesson - レッスン。
 * @returns {number} 番号。
 */
export const lessonNumberOf = (course, lesson) => (lesson.warmup ? 0 : course.lessons.indexOf(lesson) + 1);

// チャレンジの文言（task / stepN / debugN）を id から引く
const challengeMessage = (challengeId, field) => message(`gui.lessons.challenge.${challengeId}.${field}`);
/** ふりかえりのクイズの選択肢の数（3 択）。 */
export const QUIZ_CHOICE_COUNT = 3;

/**
 * ふりかえりのクイズ（#1639）を、文言の id の決まりどおりに作る。文言は
 * `gui.lessons.challenge.<id>.quiz.question` / `.quiz.choice1`〜`3` / `.quiz.explanation`（en / ja / ja-Hira）。
 * @param {string} challengeId - チャレンジ id。
 * @param {number} answer - 正解の選択肢の何番目か（0 から。choice1 が 0）。
 * @returns {{question: object, choices: Array<object>, answer: number, explanation: object}} クイズ。
 */
export const challengeQuiz = (challengeId, answer) => ({
    question: challengeMessage(challengeId, 'quiz.question'),
    choices: Array.from({ length: QUIZ_CHOICE_COUNT }, (_, i) =>
        challengeMessage(challengeId, `quiz.choice${i + 1}`),
    ),
    answer,
    explanation: challengeMessage(challengeId, 'quiz.explanation'),
});

const isMessage = (value) => Boolean(value) && typeof value === 'object' && typeof value.id === 'string';

/**
 * ふりかえりのクイズの形を確かめる（定義の誤りをテストで見つけるため。アプリでは投げない）。
 * @param {*} quiz - チャレンジの `quiz`。
 * @returns {Array<string>} 誤り（無ければ空）。
 */
export const validateQuiz = (quiz) => {
    if (!quiz || typeof quiz !== 'object') return ['quiz must be an object'];
    const errors = [];
    if (!isMessage(quiz.question)) errors.push('question must be a message');
    if (!Array.isArray(quiz.choices) || quiz.choices.length !== QUIZ_CHOICE_COUNT || !quiz.choices.every(isMessage)) {
        errors.push(`choices must be ${QUIZ_CHOICE_COUNT} messages`);
    }
    if (!Number.isInteger(quiz.answer) || quiz.answer < 0 || quiz.answer >= QUIZ_CHOICE_COUNT) {
        errors.push('answer must be 0, 1 or 2 (the index of choices)');
    }
    if (!isMessage(quiz.explanation)) errors.push('explanation must be a message');
    return errors;
};

/**
 * じゅんびチェックの問い 1 つ（#2299）。文言はふりかえりのクイズと同じ形で、チャレンジの中に土台のチャレンジ id で置く:
 * `gui.lessons.challenge.<checkId>.<baseChallengeId>.question` / `.choice1`〜`3` / `.explanation`（en / ja / ja-Hira）。
 * @param {string} checkId - じゅんびチェックのチャレンジ id。
 * @param {string} baseChallengeId - この問いで確かめる土台のチャレンジ id（まちがえたら「おすすめ」にする）。
 * @param {number} answer - 正解の choices の何番目か（0 から）。
 * @param {string|object} blocks - 問いの上に描くブロック（Ruby。locale ごとの `{ja, 'ja-Hira', en}` でもよい）。
 * @returns {{baseChallengeId: string, blocks: (string|object), question: object, choices: Array<object>,
 *   answer: number, explanation: object}} 問い。
 */
export const readinessQuestion = (checkId, baseChallengeId, answer, blocks) => ({
    baseChallengeId,
    blocks,
    question: challengeMessage(checkId, `${baseChallengeId}.question`),
    choices: Array.from({ length: QUIZ_CHOICE_COUNT }, (_, i) =>
        challengeMessage(checkId, `${baseChallengeId}.choice${i + 1}`),
    ),
    answer,
    explanation: challengeMessage(checkId, `${baseChallengeId}.explanation`),
});

/**
 * じゅんびチェックの形を確かめる（定義の誤りをテストで見つけるため。アプリでは投げない）。問いはふりかえりのクイズと
 * 同じ形（validateQuiz）に、土台のチャレンジ id とブロックの絵を足したもの。
 * @param {*} check - チャレンジの `readinessCheck`。
 * @returns {Array<string>} 誤り（無ければ空）。
 */
export const validateReadinessCheck = (check) => {
    if (!check || typeof check !== 'object' || !Array.isArray(check.questions) || check.questions.length === 0) {
        return ['readinessCheck.questions must be a non-empty array'];
    }
    const errors = [];
    check.questions.forEach((q, i) => {
        validateQuiz(q).forEach((e) => errors.push(`readinessCheck.questions[${i}]: ${e}`));
        if (!q || typeof q.baseChallengeId !== 'string' || q.baseChallengeId === '') {
            errors.push(`readinessCheck.questions[${i}]: baseChallengeId must be a challenge id`);
        }
        if (!q || !q.blocks) errors.push(`readinessCheck.questions[${i}]: blocks must be a Ruby program`);
    });
    const ids = check.questions.map((q) => q && q.baseChallengeId);
    if (new Set(ids).size !== ids.length) errors.push('readinessCheck.questions must ask each base challenge once');
    return errors;
};
// ヒントの文言は並びの番号（step1, step2, ...）で引く。
// いくつものチャレンジで同じ文の手順（「メッシュにつなごう」）は、`title` / `classroomTitle` を書いておけば
// それを使う（その番号の stepN は使わない）
const withTitles = (challengeId, steps) =>
    steps.map((step, i) => ({
        ...step,
        title: step.title || challengeMessage(challengeId, `step${i + 1}`),
    }));

/** ヒントの 1 ページ目「課題の説明と、アクティビティ図を理解しよう」の `kind`。 */
export const UNDERSTAND_STEP_KIND = 'understand';

/**
 * アクティビティ図を出すチャレンジのヒント。1 ページ目に「課題の説明と、アクティビティ図を理解しよう」の
 * ページ（図はこのページだけに出る・lesson-hint.jsx）を足し、渡した手順を 2 ページ目からにする。
 * 手順のページに図を重ねると情報が多すぎるため、図を読むことを 1 つの手順に分ける。吹き出しは図が
 * 読めるようステージの左に出す（読んで作るチャレンジの 1 ページ目と同じ）。文言は step1 が 1 ページ目。
 * @param {string} challengeId - チャレンジ id。
 * @param {Array<object>} steps - 2 ページ目からの手順。
 * @returns {Array<object>} ヒントのページ。
 */
const withDiagramFirst = (challengeId, steps) =>
    withTitles(challengeId, [{ kind: UNDERSTAND_STEP_KIND, target: HINT_TARGETS.STAGE }, ...steps]);
// 「言う」の初期値「こんにちは！」（仕様の表記。ツールボックスの初期値は半角の「こんにちは!」なので書く）
const SAY_HELLO = { MESSAGE: { ja: 'こんにちは！', 'ja-Hira': 'こんにちは！', en: 'Hello!' } };
const debugTips = (challengeId, count) =>
    Array.from({ length: count }, (_, i) => challengeMessage(challengeId, `debug${i + 1}`));

// レッスン 0「スモウルビーをたんけんしよう」（#2134）。画面の部分の名前とレッスンの進め方（ヒントを見ながら操作する）を、
// 1 チャレンジで 1〜2 個ずつさわって覚える（docs/lessons/design.md の「はじめの一歩」）。どのブロックも使える
// （パレットをしぼらない）。コースの数には入れない（`warmup`。レッスン表の「レッスン 0」・課題・進みぐあいの 11 は変えない）。
// 判定は結果で見る（タブを開いたことは見ない）
const L0_MOVE_TURN = 'move(10)\nturn_right(15)\n';
const L0_FLAG_MOVE_TURN = 'when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n';
// 0-6 は「数を変える」ブロック（15 度回す）と「▼ を変える」ブロック（マウスのポインターへ行く）を最初から置いておく。
// 「歩動かす」には ▼ で選ぶ相手のブロックが無く、ヒント 2 が置いていないブロックを指していたため（#2146）
const L0_FLAG_TURN_GOTO = 'when_flag_clicked do\n  turn_right(15)\n  go_to("_mouse_")\nend\n';
const L0_FLAG_TURN_GOTO_CHANGED = 'when_flag_clicked do\n  turn_right(90)\n  go_to("_random_")\nend\n';
// 0-7 はシマラビが旗で動くブロックから始める。ルビータブを開くと、そのブロックが Ruby の文で見える（#3288）。
// 2 つめの絵をえらぶ判定とぶつかるので、絵を変えるブロックは入れない。跳ね返ったときに逆さにならないよう、左右だけ向きを変える
const L0_TABS_CODE =
    'when_flag_clicked do\n  self.rotation_style = "left-right"\n  loop do\n    move(10)\n    bounce_if_on_edge\n  end\nend\n';
// ヒントが指す 1 つのもの（hint-targets.js の HINT_FOCUS）。ステージのネコと、パレットの「10 歩動かす」
const L0_CAT = Object.freeze({ kind: HINT_FOCUS.STAGE_SPRITE });
const L0_PALETTE_MOVE = Object.freeze({
    kind: HINT_FOCUS.PALETTE_BLOCK,
    opcode: 'motion_movesteps',
    category: 'motion',
});
// 「どこでしょう？」の 5 問（名前の札（「ガイド」）の名前・lib/lessons/part-names.js）。9 つの名前から、手で操作した場所をえらぶ
export const LESSON0_QUIZ_PARTS = Object.freeze(['palette', 'codeArea', 'soundsTab', 'greenFlag', 'spriteList']);

const blocksLesson0 = defineLesson({
    id: 'blocks-l0',
    warmup: true,
    showPartNames: true,
    // ヒントは押すもの 1 つを指し（`focus`）、そのページの操作ができたら自分で次のページへ進む（`advanceOn`）。
    // 授業で、子どもが「何を押すのか」をまちがえた・「タブ」がわからずコードタブを見つけられなかったため
    autoAdvanceHints: true,
    challenges: [
        // 0-1 どこでしょう？（画面の場所の名前を覚える・はじめに）: 画面の部分をクリックして答える 5 問に、全部正しく答えた。
        // まちがえると答えの場所が光るので、知らなくても答えながら覚えられる。1 回もまちがえずに全部答えられたら
        // （はじめてのとき）、「できた！」で次のレッスンへ進むこともえらべる（`offerLessonSkip`・lesson-progress.js の
        // lessonSkipOffer）。クイズのあいだは名前の札を出さない（答えが見えてしまう・containers/lesson-mode.jsx）
        {
            id: 'blocks-l0-where',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('blocks-l0-where', 'task'),
            partQuiz: { questions: LESSON0_QUIZ_PARTS, offerLessonSkip: true },
            steps: withTitles('blocks-l0-where', [{ target: HINT_TARGETS.PART_QUIZ }]),
            goal: [{ type: 'partQuiz', count: LESSON0_QUIZ_PARTS.length }],
        },
        // 0-2 ネコをつかんで動かそう（ステージ・スプライト）: ネコの位置が最初と変わった
        {
            id: 'blocks-l0-drag-cat',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l0-drag-cat', 'task'),
            steps: withTitles('blocks-l0-drag-cat', [{ target: HINT_TARGETS.STAGE, focus: L0_CAT, spotlight: true }]),
            debug: debugTips('blocks-l0-drag-cat', 1),
            goal: [{ type: 'moved' }],
        },
        // 0-3 ブロックを押してみよう（パレット）: ブロックを置かずに、パレットで押して動いた（コードエリアで押したものや、
        // ネコをつかんで動かしたものは数えない）
        {
            id: 'blocks-l0-click-block',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l0-click-block', 'task'),
            steps: withTitles('blocks-l0-click-block', [
                { target: HINT_TARGETS.PALETTE, focus: L0_PALETTE_MOVE, blocks: 'move(10)\n', spotlight: true },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('blocks-l0-click-block', 1),
            // 授業で、パレットのブロックをスクリプトエリアに置いてから押し、できたにならない理由がわからなかった
            wrongPlaceTip: {
                click: 'codeArea',
                blocks: ['motion_movesteps'],
                message: challengeMessage('blocks-l0-click-block', 'wrongPlace'),
            },
            taskParts: [
                {
                    words: {
                        ja: '「10 歩動かす」を押してみよう',
                        'ja-Hira': '「10 ほうごかす」を おしてみよう',
                        en: 'Click "move 10 steps"',
                    },
                    goal: [{ type: 'uses', trigger: { click: 'palette' }, blocks: ['motion_movesteps'] }],
                },
            ],
        },
        // 0-4 置いて、くっつけよう（コードエリア・ドラッグ・くっつける）: コードエリアで押した 1 つの実行で 2 つとも動いた
        // （= つながっている）
        {
            id: 'blocks-l0-snap',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l0-snap', 'task'),
            steps: withTitles('blocks-l0-snap', [
                {
                    target: HINT_TARGETS.PALETTE,
                    focus: L0_PALETTE_MOVE,
                    blocks: 'move(10)\n',
                    spotlight: true,
                    advanceOn: { placed: 'motion_movesteps' },
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    focus: { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'motion_turnright', category: 'motion' },
                    blocks: L0_MOVE_TURN,
                    spotlight: true,
                    advanceOn: { together: ['motion_movesteps', 'motion_turnright'] },
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    focus: { kind: HINT_FOCUS.CODE_BLOCK, opcode: 'motion_movesteps' },
                    spotlight: true,
                },
            ]),
            debug: debugTips('blocks-l0-snap', 2),
            taskParts: [
                {
                    words: { ja: '「10 歩動かす」', 'ja-Hira': '「10 ほうごかす」', en: '"move 10 steps"' },
                    goal: [{ type: 'uses', trigger: { click: 'codeArea' }, blocks: ['motion_movesteps'] }],
                },
                {
                    words: { ja: '「15 度回す」', 'ja-Hira': '「15 どまわす」', en: '"turn 15 degrees"' },
                    // 左回りの「15 度回す」でもよい（文に向きは無い）
                    goal: [{ type: 'uses', trigger: { click: 'codeArea' }, blocks: [{ opcode: TURN_OPCODES }] }],
                },
                {
                    words: {
                        ja: 'くっつけて押そう',
                        'ja-Hira': 'くっつけて おそう',
                        en: 'snap them together and click them',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { click: 'codeArea' },
                            blocks: ['motion_movesteps', { opcode: TURN_OPCODES }],
                            together: true,
                        },
                    ],
                },
            ],
            code: L0_MOVE_TURN,
        },
        // 0-5 旗で動かそう・止めよう（旗・止める）: 前の答え（くっつけた 2 つ）から始める。旗のスクリプトで動いた
        {
            id: 'blocks-l0-flag',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.EVENTS },
            task: challengeMessage('blocks-l0-flag', 'task'),
            setup: { code: L0_MOVE_TURN },
            steps: withTitles('blocks-l0-flag', [
                {
                    target: HINT_TARGETS.PALETTE,
                    // パレットの見えている範囲に無いときは、黄色い「イベント」のボタンを指す
                    focus: { kind: HINT_FOCUS.PALETTE_BLOCK, opcode: 'event_whenflagclicked', category: 'events' },
                    blocks: L0_FLAG_MOVE_TURN,
                    spotlight: true,
                    advanceOn: { together: ['event_whenflagclicked', 'motion_movesteps'] },
                },
                // 止めるボタンは、試すヒント（旗）より前（できたら吹き出しが閉じて見られない・#1576）。押してもしなくても
                // よいので、自分では進まない（「次へ」）
                { target: HINT_TARGETS.STOP_BUTTON, spotlight: true },
                { target: HINT_TARGETS.GREEN_FLAG, spotlight: true },
            ]),
            debug: debugTips('blocks-l0-flag', 1),
            // 「プログラムとは」の問い（書籍の第 1 章のたとえ・#2805）。旗でブロックが上から順に動くのを見たあとに聞く
            quiz: challengeQuiz('blocks-l0-flag', 0),
            taskParts: [
                {
                    words: {
                        ja: 'いちばん上にくっつけて',
                        'ja-Hira': 'いちばん うえに くっつけて',
                        en: 'Snap "when flag clicked" on top',
                    },
                    goal: [
                        // くっつけただけで、旗でなくスクリプトを押したときもできたことにする
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenflagclicked', click: 'any' },
                            blocks: [{ opcode: ['motion_movesteps', 'motion_turnright', 'motion_turnleft'] }],
                        },
                    ],
                },
                {
                    words: {
                        ja: '緑の旗（ステージの左上の旗）を押そう',
                        'ja-Hira': 'みどりのはた（ステージの ひだりうえの はた）を おそう',
                        en: 'click the Green Flag',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [{ opcode: ['motion_movesteps', 'motion_turnright', 'motion_turnleft'] }],
                        },
                    ],
                },
            ],
            code: L0_FLAG_MOVE_TURN,
        },
        // 0-6 数と ▼ を変えよう（白いところ・▼・消す）: 「15 度回す」と「マウスのポインターへ行く」の旗のスクリプトから
        // 始める。15 でない数の「度回す」と、▼ でマウスのポインター以外をえらんだ「へ行く」が動いた（旗でも、押してでも。
        // 別々の実行でもよい）
        {
            id: 'blocks-l0-change-number',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l0-change-number', 'task'),
            setup: { code: L0_FLAG_TURN_GOTO },
            steps: withTitles('blocks-l0-change-number', [
                {
                    target: HINT_TARGETS.CODE_AREA,
                    focus: { kind: HINT_FOCUS.CODE_FIELD, opcode: 'motion_turnright', shadow: 'math_number' },
                    blocks: 'turn_right(90)\n',
                    spotlight: true,
                    advanceOn: { field: { opcode: 'motion_turnright', input: 'DEGREES', ne: 15 } },
                },
                // ▼ とブロックの消し方は、試すヒントより前（#1576）
                {
                    target: HINT_TARGETS.CODE_AREA,
                    focus: { kind: HINT_FOCUS.CODE_FIELD, opcode: 'motion_goto', shadow: 'motion_goto_menu' },
                    blocks: 'go_to("_random_")\n',
                    spotlight: true,
                    advanceOn: { field: { opcode: 'motion_goto', input: 'TO', ne: '_mouse_' } },
                },
                // 知っておくとよいことで、いま消さなくてよいので、自分では進まない（「次へ」）
                { target: HINT_TARGETS.CODE_AREA, spotlight: true },
                { target: HINT_TARGETS.GREEN_FLAG, spotlight: true },
            ]),
            debug: debugTips('blocks-l0-change-number', 2),
            taskParts: [
                {
                    words: {
                        ja: '「15」を「90」に変えて',
                        'ja-Hira': '「15」を「90」に かえて',
                        en: 'Change "15" in "turn 15 degrees" to "90"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { click: 'any' },
                            blocks: [{ opcode: 'motion_turnright', args: { DEGREES: 90 } }],
                        },
                    ],
                },
                {
                    words: {
                        ja: '「どこかの場所」をえらぼう',
                        'ja-Hira': '「どこかのばしょ」を えらぼう',
                        en: 'Pick "random position"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { click: 'any' },
                            blocks: [{ opcode: 'motion_goto', args: { TO: { ne: '_mouse_' } } }],
                        },
                    ],
                },
                {
                    words: { ja: '緑の旗を押そう', 'ja-Hira': 'みどりのはたを おそう', en: 'Click the Green Flag' },
                    goal: [
                        // 変えたあとのプログラムを、旗で動かした
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [
                                { opcode: 'motion_turnright', args: { DEGREES: 90 } },
                                { opcode: 'motion_goto', args: { TO: { ne: '_mouse_' } } },
                            ],
                        },
                    ],
                },
            ],
            code: L0_FLAG_TURN_GOTO_CHANGED,
        },
        // 0-7 タブをめぐろう（タブ）: 絵（コスチューム）が 2 つあり、旗で動くブロックのあるシマラビで始める（スモウルビーのネコは絵が 1 つで、
        // 絵を足す操作が要った・#2146）。2 つめの絵をえらんでコスチュームが変わり、さいごにルビータブを開いた（音の再生は
        // 判定しない）。ルビータブは、プログラムの書き方がブロックと Ruby の 2 つあることを見せる（書籍の第 1 章・#2805。
        // 次のチャレンジはコースの既定でコードタブから始まる・challenge-setup.js）。シマラビはこのチャレンジだけ
        // （ほかのレッスン 0 と レッスン 1 の課題・ヒントはネコで書いている）
        {
            id: 'blocks-l0-tabs',
            card: { category: CATEGORIES.LOOKS, main: CATEGORIES.LOOKS },
            task: challengeMessage('blocks-l0-tabs', 'task'),
            // タブはコードのまま（ブロックのコースの既定）、ルビータブだけをふりがなにする。小学生がはじめて見る Ruby なので
            // 読み方を付ける（#3288）。ふりがなの設定はチャレンジのあとも残る（ルビーのコースは 'ruby' を当てなおす）
            setup: { sprites: ['Shimaraby'], code: L0_TABS_CODE, rubyMode: 'furigana' },
            steps: withTitles('blocks-l0-tabs', [
                // 1 ページで 1 つの操作（タブを押す → 絵を押す → タブを押す → ▶ を押す → タブを押す）
                { target: HINT_TARGETS.COSTUMES_TAB, spotlight: true, advanceOn: { tab: 'costumes' } },
                {
                    target: HINT_TARGETS.COSTUMES_TAB,
                    focus: { kind: HINT_FOCUS.COSTUME, number: 2 },
                    spotlight: true,
                    advanceOn: { costume: 2 },
                },
                { target: HINT_TARGETS.SOUNDS_TAB, spotlight: true, advanceOn: { tab: 'sounds' } },
                {
                    target: HINT_TARGETS.SOUNDS_TAB,
                    focus: { kind: HINT_FOCUS.SOUND_PLAY },
                    spotlight: true,
                    advanceOn: { focusClicked: true },
                },
                { target: HINT_TARGETS.CODE_TAB, spotlight: true, advanceOn: { tab: 'code' } },
                { target: HINT_TARGETS.RUBY_TAB, spotlight: true },
            ]),
            debug: debugTips('blocks-l0-tabs', 1),
            goal: [
                { type: 'currentCostume', number: 2 },
                { type: 'tab', tab: 'ruby' },
            ],
        },
        // 0-8 なかまと背景をふやそう（スプライトリスト・背景）: スプライトが 2 つ以上・背景が変わった
        {
            id: 'blocks-l0-sprite-backdrop',
            card: { category: CATEGORIES.LOOKS, main: CATEGORIES.LOOKS },
            task: challengeMessage('blocks-l0-sprite-backdrop', 'task'),
            steps: withTitles('blocks-l0-sprite-backdrop', [
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    focus: { kind: HINT_FOCUS.SPRITE_ADD },
                    spotlight: true,
                    advanceOn: { spriteAdded: true },
                },
                { target: HINT_TARGETS.BACKDROP, focus: { kind: HINT_FOCUS.BACKDROP_ADD }, spotlight: true },
            ]),
            debug: debugTips('blocks-l0-sprite-backdrop', 1),
            goal: [
                { type: 'sprites', min: 2 },
                { type: 'currentCostume', target: 'stage', changed: true },
            ],
        },
    ],
});

// チャレンジ id は記録（localStorage・クラスへの引き継ぎ）のキーなので、並びを
// 変えても変わらない名前にする（番号を入れない）。中身（仕様）は EPIC #1466 の sub-issue。
// レッスンの id（blocks-l1 / blocks-l2 / blocks-l3）とチャレンジ id は別のもの。チャレンジ id に
// 入っている「l1」は、11 のチャレンジが 1 つのレッスンだったころの名残で、記録のキーなので変えない（#1529）。
const blocksLesson1 = defineLesson({
    id: 'blocks-l1',
    challenges: [
        // 1 キーで音を鳴らそう（音）: スペースキーで「ニャー」が鳴る。はじめての操作を少なくするため、音タブで
        // 音を足す手順は入れない（docs/lessons/design.md の「はじめの一歩」）
        {
            id: 'blocks-l1-key-sound',
            card: { category: CATEGORIES.SOUND, main: CATEGORIES.SOUND },
            task: challengeMessage('blocks-l1-key-sound', 'task'),
            allowedBlocks: {
                event: [{ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'space' } }],
                // 音の ▼ はネコの音（作品を作った locale の名前）
                sound: [
                    {
                        opcode: 'sound_playuntildone',
                        inputs: { SOUND_MENU: { ja: 'ニャー', 'ja-Hira': 'Meow', en: 'Meow' } },
                    },
                ],
            },
            // イベントのブロックを置く → 音のブロックをくっつける → キーを押す
            steps: withTitles('blocks-l1-key-sound', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("space") do\nend\n', spotlight: true },
                // つなげる相手（その上のブロック）とつないだ並びで描く（docs/lessons/design.md の「ヒント」・#1582）
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: {
                        ja: 'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n',
                        'ja-Hira': 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
                        en: 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
                    },
                    spotlight: true,
                },
                { target: HINT_TARGETS.KEYBOARD, spotlight: true },
            ]),
            debug: debugTips('blocks-l1-key-sound', 2),
            // 見るのは「鳴いた」こと。「終わるまで鳴らす」でも「鳴らす」でもよい
            taskParts: [
                {
                    words: {
                        ja: 'スペースキーを押したら',
                        'ja-Hira': 'スペースキーをおしたら',
                        en: 'when the space key is pressed',
                    },
                    goal: [{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: [] }],
                },
                {
                    words: { ja: '「ニャー」と鳴く', 'ja-Hira': '「Meow」（ニャー）となく', en: 'Make the cat meow' },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: 'space' },
                            blocks: [{ opcode: ['sound_playuntildone', 'sound_play'] }],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('blocks-l1-key-sound', 0),
            // ネコの音の名前は作品を作ったときの locale で変わる（ja =「ニャー」、en = "Meow"。ja-Hira は
            // scratch-l10n に訳が無く "Meow"）。作品に合わないときは、ほかの locale の code を試す（lesson-hint.jsx）
            code: {
                ja: 'when_key_pressed("space") do\n  play_until_done("ニャー")\nend\n',
                'ja-Hira': 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
                en: 'when_key_pressed("space") do\n  play_until_done("Meow")\nend\n',
            },
        },
        // 2 矢印キーで動かそう（動き）: 上下の矢印キーで y 座標を変える
        {
            id: 'blocks-l1-arrow-move',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l1-arrow-move', 'task'),
            // 課題の全文に画像を出す例（どのキーでどちらへ動くか）
            image: { src: arrowKeysImage, alt: challengeMessage('blocks-l1-arrow-move', 'image') },
            allowedBlocks: {
                event: [{ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'up arrow' } }],
                motion: ['motion_changeyby'],
            },
            steps: withTitles('blocks-l1-arrow-move', [
                // 帽子のブロックを置いてから、その下にくっつける（docs/lessons/design.md の「ヒント」）
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("up arrow") do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("up arrow") do\n  self.y += 10\nend\n' },
                // 複製してできた 2 つめのかたまり → ▼ を変えたあと → 数を変えたあと
                {
                    target: HINT_TARGETS.CODE_AREA,
                    noPalette: true,
                    blocks: 'when_key_pressed("up arrow") do\n  self.y += 10\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    noPalette: true,
                    blocks: 'when_key_pressed("down arrow") do\n  self.y += 10\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    noPalette: true,
                    blocks: 'when_key_pressed("down arrow") do\n  self.y += -10\nend\n',
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-arrow-move', 2),
            taskParts: [
                {
                    words: {
                        ja: '上向き矢印キーで上へ',
                        'ja-Hira': 'うえむきやじるしキーでうえへ',
                        en: 'up with the up arrow key',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: 'up arrow' },
                            blocks: [{ opcode: 'motion_changeyby', args: { DY: { gt: 0 } } }],
                        },
                    ],
                },
                {
                    words: {
                        ja: '下向き矢印キーで下へ',
                        'ja-Hira': 'したむきやじるしキーでしたへ',
                        en: 'down with the down arrow key',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: 'down arrow' },
                            blocks: [{ opcode: 'motion_changeyby', args: { DY: { lt: 0 } } }],
                        },
                    ],
                },
            ],
            code: 'when_key_pressed("up arrow") do\n  self.y += 10\nend\n\nwhen_key_pressed("down arrow") do\n  self.y += -10\nend\n',
        },
        // 3 押したら話そう（見た目）: コスチュームを足して、押したらセリフと次のコスチューム
        {
            id: 'blocks-l1-click-say',
            card: { category: CATEGORIES.LOOKS, main: CATEGORIES.LOOKS },
            task: challengeMessage('blocks-l1-click-say', 'task'),
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: SAY_HELLO }, 'looks_nextcostume'],
            },
            steps: withTitles('blocks-l1-click-say', [
                { target: HINT_TARGETS.COSTUMES_TAB },
                { target: HINT_TARGETS.COSTUMES_TAB, focus: { kind: HINT_FOCUS.COSTUME_ADD } },
                { target: HINT_TARGETS.CODE_TAB },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n', spotlight: true },
                // つなげる相手（その上のブロック）とつないだ並びで描く（#1582）
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: {
                        ja: 'when_clicked do\n  say("こんにちは！", 2)\nend\n',
                        'ja-Hira': 'when_clicked do\n  say("こんにちは！", 2)\nend\n',
                        en: 'when_clicked do\n  say("Hello!", 2)\nend\n',
                    },
                    spotlight: true,
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: {
                        ja: 'say("こんにちは！", 2)\nnext_costume\n',
                        'ja-Hira': 'say("こんにちは！", 2)\nnext_costume\n',
                        en: 'say("Hello!", 2)\nnext_costume\n',
                    },
                },
                // ブロックの消し方は、押して試すヒントより前（できたら吹き出しが閉じて見られない・#1576）
                { target: HINT_TARGETS.CODE_AREA, spotlight: true },
                { target: HINT_TARGETS.STAGE, spotlight: true },
            ]),
            debug: debugTips('blocks-l1-click-say', 2),
            // 「言う」は秒のあり・なし、見た目は「次のコスチュームにする」「コスチュームを〜にする」のどちらでもよい（文に無い）
            taskParts: [
                {
                    words: {
                        ja: '好きなコスチュームを足して',
                        'ja-Hira': 'すきなコスチュームをたして',
                        en: 'Add a costume you like',
                    },
                    goal: [COSTUME_ADDED],
                },
                {
                    words: { ja: '押したら', 'ja-Hira': 'おしたら', en: 'when it is clicked' },
                    goal: [{ type: 'uses', trigger: { hat: 'event_whenthisspriteclicked' }, blocks: [] }],
                },
                {
                    words: {
                        ja: '「こんにちは！」と言って',
                        'ja-Hira': '「こんにちは！」といって',
                        en: 'say "Hello!"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenthisspriteclicked' },
                            blocks: [{ opcode: SAY_OPCODES }],
                        },
                    ],
                },
                {
                    words: { ja: '見た目がかわる', 'ja-Hira': 'みためがかわる', en: 'change its look' },
                    // コスチュームが 1 つだけなら、ブロックが動いても見た目はかわらない
                    goal: [
                        COSTUME_ADDED,
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenthisspriteclicked' },
                            blocks: [{ opcode: ['looks_nextcostume', 'looks_switchcostumeto'] }],
                        },
                    ],
                },
            ],
            // セリフは課題の文言に合わせる（en の課題は "Hello!"）
            code: {
                ja: 'when_clicked do\n  say("こんにちは！", 2)\n  next_costume\nend\n',
                'ja-Hira': 'when_clicked do\n  say("こんにちは！", 2)\n  next_costume\nend\n',
                en: 'when_clicked do\n  say("Hello!", 2)\n  next_costume\nend\n',
            },
        },
        // 4 くり返そう（制御）: ステージのプログラム。1 のキーで背景が 3 回（6 回）かわる
        {
            id: 'blocks-l1-repeat',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('blocks-l1-repeat', 'task'),
            allowedBlocks: {
                event: [{ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: '1' } }],
                control: [{ opcode: 'control_repeat', inputs: { TIMES: 3 } }, 'control_wait'],
                // 背景の名前はライブラリの名前（locale で変わらない）。足す前は ▼ に無いので、ツールボックスの初期値になる
                looks: [{ opcode: 'looks_switchbackdropto', inputs: { BACKDROP: 'Canyon' } }],
            },
            steps: withTitles('blocks-l1-repeat', [
                { target: HINT_TARGETS.BACKDROP, focus: { kind: HINT_FOCUS.BACKDROP_ADD } },
                { target: HINT_TARGETS.BACKDROP, focus: { kind: HINT_FOCUS.BACKDROP_ADD } },
                // ステージの列（スプライトペインの右）。中サイズのステージでは見出し「ステージ」が無いので、文は「背景」の字で言う
                { target: HINT_TARGETS.BACKDROP },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("1") do\nend\n' },
                // 帽子のブロックの下につないだ、中身の無い「繰り返す」（`3.times`。do...end は中身が無いと変換できない）
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("1") do\n  3.times\nend\n' },
                // 「繰り返す」の中に入れるものを、「繰り返す」に入れた並びのまま描く（「2 組」と「中に」が見てわかるように）
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\n  switch_backdrop("Canyon")\n  sleep(1)\nend\n',
                },
                // 置いてあるブロックの ▼ を変えるだけ
                {
                    target: HINT_TARGETS.CODE_AREA,
                    noPalette: true,
                    blocks: '3.times do\n  switch_backdrop("Canyon")\n  sleep(1)\n  switch_backdrop("Arctic")\n  sleep(1)\nend\n',
                },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('blocks-l1-repeat', 2),
            taskParts: [
                {
                    words: {
                        ja: '1 のキーを押したら',
                        'ja-Hira': '1 のキーをおしたら',
                        en: 'when the 1 key is pressed',
                    },
                    goal: [{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: '1' }, blocks: [] }],
                },
                {
                    words: {
                        ja: '「Canyon」という名前の背景',
                        'ja-Hira': '「Canyon」というなまえのはいけい',
                        en: '"Canyon"',
                    },
                    goal: [
                        // 背景を 2 回足すと「Canyon2」になる。同じ絵なので通す
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: '1' },
                            blocks: [{ opcode: SWITCH_BACKDROP_OPCODES, args: { BACKDROP: /^Canyon\d*$/ } }],
                        },
                    ],
                },
                {
                    words: {
                        ja: '「Arctic」という名前の背景',
                        'ja-Hira': '「Arctic」というなまえのはいけい',
                        en: '"Arctic"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: '1' },
                            blocks: [{ opcode: SWITCH_BACKDROP_OPCODES, args: { BACKDROP: /^Arctic\d*$/ } }],
                        },
                    ],
                },
                {
                    words: { ja: '3 回かわる', 'ja-Hira': '3 かいかわる', en: '3 times' },
                    goal: [
                        // 2 つの背景に 3 回ずつで、合わせて 6 回
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: '1' },
                            blocks: [{ opcode: SWITCH_BACKDROP_OPCODES, count: 6 }],
                        },
                    ],
                },
            ],
            // ステージのプログラムなので、「プログラムを入れる」はステージに入れる
            codeTarget: 'stage',
            quiz: challengeQuiz('blocks-l1-repeat', 2),
            code:
                'when_key_pressed("1") do\n  3.times do\n    switch_backdrop("Canyon")\n    sleep(1)\n' +
                '    switch_backdrop("Arctic")\n    sleep(1)\n  end\nend\n',
        },
    ],
});

// 「おいかけよう」「つかまえよう」（書籍の第 1 章の「ネコがマウスを追いかけ、つかまえる」・#2805）。追いかける = 相手へ
// 向ける + 進む を「ずっと」。つかまえる相手は、ライブラリのネズミ（Mouse1）
const CHASE_CODE = 'when_flag_clicked do\n  loop do\n    point_towards("_mouse_")\n    move(10)\n  end\nend\n';
const CATCH_MOUSE = 'Mouse1';
const CATCH_MOUSE_CODE = 'when_flag_clicked do\n  loop do\n    go_to("_mouse_")\n  end\nend\n';
// 「にふれた」の相手はスプライト（マウスのポインターでも端でもない）
const TOUCHING_SPRITE = /^(?!_mouse_$|_edge_$)/;
// 足したスプライト（ネズミ）が、マウスのポインターについていき続ける。作り方は 3 通り: 「へ行く」・「へ向ける」と「動かす」・
// 「x座標（y座標）を (マウスのx座標（y座標）) にする」
const followsMouse = (...blocks) => [
    {
        type: 'uses',
        trigger: { addedSprite: true },
        blocks: blocks.map((block) => ({ ...block, count: KEEPS_RUNNING })),
        together: true,
    },
];
const ADDED_SPRITE_FOLLOWS_MOUSE = {
    type: 'anyOf',
    options: [
        followsMouse({ opcode: 'motion_goto', args: { TO: '_mouse_' } }),
        followsMouse({ opcode: 'motion_pointtowards', args: { TOWARDS: '_mouse_' } }, { opcode: 'motion_movesteps' }),
        followsMouse(
            { opcode: 'sensing_mousex' },
            { opcode: 'motion_setx' },
            { opcode: 'sensing_mousey' },
            { opcode: 'motion_sety' },
        ),
    ],
};
// ほかのスプライトにふれたあとで、それまで言っていない言葉を言った（言う文字は何でもよい）。始めに「まて！」などと
// 言ってもよい。「言う」が「もし」の外にあり、ふれる前から言っているものは通さない
const TOUCHED = whenTrue('sensing_touchingobject');
const SAYS_AFTER_TOUCHING = {
    type: 'uses',
    blocks: [
        { opcode: TOUCHED, args: { TOUCHINGOBJECTMENU: TOUCHING_SPRITE } },
        { opcode: SAY_OPCODES, args: { MESSAGE: /\S/ }, after: TOUCHED },
    ],
    together: true,
};
const CATCH_SAY = { ja: 'つかまえた！', 'ja-Hira': 'つかまえた！', en: 'Caught you!' };
// locale ごとの言葉の表から、locale ごとの Ruby を作る
const perLocale = (words, make) => Object.fromEntries(Object.entries(words).map(([locale, w]) => [locale, make(w)]));
const catchCode = (make) => perLocale(CATCH_SAY, make);
const CATCH_CAT_LOOP = (said) =>
    `loop do\n  point_towards("${CATCH_MOUSE}")\n  move(10)\n  if touching?("${CATCH_MOUSE}")\n    say("${said}")\n  end\nend\n`;
// ネコのプログラム（旗で、ずっとネズミへ向けて動き、ふれたら言う）。Ruby のコース R1 のレッスン 4 も同じものを使う
const catchCatCode = (said) =>
    `when_flag_clicked do\n  loop do\n    point_towards("${CATCH_MOUSE}")\n    move(10)\n` +
    `    if touching?("${CATCH_MOUSE}")\n      say("${said}")\n    end\n  end\nend\n`;
const CATCH_CODE = catchCode(catchCatCode);

// レッスン 2・3 のヒントの絵で使う、locale で変わる言葉（セリフ・質問・子どもが作る名前）。答えのプログラム（code）と同じ言葉
const IF_WORDS = {
    ja: { tickles: 'くすぐったい！', touch: 'さわってみて' },
    'ja-Hira': { tickles: 'くすぐったい！', touch: 'さわってみて' },
    en: { tickles: 'That tickles!', touch: 'Touch me' },
};
const ASK_WORDS = {
    ja: { ask: 'なまえは？', hello: 'こんにちは！', seconds: '秒でした' },
    'ja-Hira': { ask: 'なまえは？', hello: 'こんにちは！', seconds: 'びょうでした' },
    en: { ask: "What's your name?", hello: 'Hello!', seconds: ' seconds' },
};
const QUIZ_WORDS = {
    ja: { correct: '正解です', wrong: 'ちがいます' },
    'ja-Hira': { correct: 'せいかいです', wrong: 'ちがいます' },
    en: { correct: 'Correct', wrong: 'Wrong' },
};
const COUNT_WORDS = {
    ja: { count: '回数', hello: 'こんにちは！' },
    'ja-Hira': { count: 'かいすう', hello: 'こんにちは！' },
    en: { count: 'count', hello: 'Hello!' },
};
const BROADCAST_WORDS = {
    ja: { message: 'あいさつ', hi: 'やあ！' },
    'ja-Hira': { message: 'あいさつ', hi: 'やあ！' },
    en: { message: 'hello', hi: 'Hi!' },
};
// 3-2 の、押したら送る
const CLICK_SENDS = {
    type: 'uses',
    trigger: CLICK_TRIGGER,
    blocks: [{ opcode: ['event_broadcast', 'event_broadcastandwait'] }],
};
const SPEAK_WORDS = {
    ja: { words: 'ボタンが押されました' },
    'ja-Hira': { words: 'ボタンがおされました' },
    en: { words: 'The button was clicked' },
};
const TALK_WORDS = {
    ja: { list: 'トーク', ask: 'メッセージは？', item: 'なにか' },
    'ja-Hira': { list: 'トーク', ask: 'メッセージは？', item: 'なにか' },
    en: { list: 'talk', ask: 'Message?', item: 'thing' },
};

const blocksLesson2 = defineLesson({
    id: 'blocks-l2',
    challenges: [
        // おいかけよう（動き）: 旗で、ずっと「マウスのポインターへ向ける」と「10 歩動かす」。ネコがマウスを追いかける
        {
            id: 'blocks-l2-chase',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l2-chase', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever'],
                motion: ['motion_pointtowards', 'motion_movesteps'],
            },
            steps: withTitles('blocks-l2-chase', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                // 「ずっと」の中に入れた並びで描く（#1582）
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  point_towards("_mouse_")\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  point_towards("_mouse_")\n  move(10)\nend\n' },
                // マウスをステージの上で動かすので、ネコをふさがないようにステージを指す（旗を指すと、吹き出しがネコにかかる・#4927）
                { target: HINT_TARGETS.STAGE, spotlight: true },
            ]),
            debug: debugTips('blocks-l2-chase', 2),
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたをおしたら',
                        en: 'When the green flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: 'ネコがマウスのポインターを',
                        'ja-Hira': 'ネコがマウスのポインターを',
                        en: 'chase the mouse pointer',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [{ opcode: 'motion_pointtowards', args: { TOWARDS: '_mouse_' } }],
                        },
                    ],
                },
                {
                    words: { ja: 'ずっと追いかける', 'ja-Hira': 'ずっとおいかける', en: 'forever' },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [
                                { opcode: 'motion_pointtowards', args: { TOWARDS: '_mouse_' }, count: KEEPS_RUNNING },
                                { opcode: 'motion_movesteps', count: KEEPS_RUNNING },
                            ],
                        },
                        { type: 'moved' },
                    ],
                },
            ],
            code: CHASE_CODE,
        },
        // 5 もし〜なら（制御）: マウスがさわっているか・いないかでセリフを変える
        {
            id: 'blocks-l1-if',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('blocks-l1-if', 'task'),
            // パレットは仕様の「もし <> なら」と、ヒント 3 の「もし〜なら でなければ」の両方を出す
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if', 'control_if_else'],
                sensing: ['sensing_touchingobject'],
                looks: [
                    {
                        opcode: 'looks_say',
                        inputs: {
                            MESSAGE: { ja: 'くすぐったい！', 'ja-Hira': 'くすぐったい！', en: 'That tickles!' },
                        },
                    },
                ],
            },
            steps: withTitles('blocks-l1-if', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                // 「ずっと」の中に入れた並びで描く（#1582）。`false` は空の穴として描く（Ruby → ブロック変換が
                // 条件の穴の `false` を空の穴にする）。中身の無い `else` も「でなければ」のまま描く（変換は空の `else` を残す）
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  if false\n  else\n  end\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'if touching?("_mouse_")\nelse\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(IF_WORDS, (w) => `if touching?("_mouse_")\n  say("${w.tickles}")\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        IF_WORDS,
                        (w) => `if touching?("_mouse_")\n  say("${w.tickles}")\nelse\n  say("${w.tickles}")\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: perLocale(
                        IF_WORDS,
                        (w) => `if touching?("_mouse_")\n  say("${w.tickles}")\nelse\n  say("${w.touch}")\nend\n`,
                    ),
                },
                // マウスをネコに重ねるので、ネコをふさがないようにステージを指す（旗を指すと、吹き出しがネコにかかる・#4927）
                { target: HINT_TARGETS.STAGE, spotlight: true },
            ]),
            debug: debugTips('blocks-l1-if', 3),
            // then と else の両方の「言う」が動いた = ちがうセリフを 2 種類言った（分けたスクリプトなら、言い分けた）
            taskParts: [
                {
                    words: {
                        ja: 'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」と言う',
                        'ja-Hira':
                            'マウスでネコにさわったら「くすぐったい！」、\nさわっていないときは「さわってみて」という',
                        en: 'say "That tickles!" when the mouse touches it,\nand "Touch me" when it does not',
                    },
                    goal: [
                        // 何で始めるかは文に無いので、きっかけは問わない
                        // スクリプトを 2 本に分けて、さわったときと、さわっていないときに言ってもよい
                        eitherOf(
                            [
                                {
                                    type: 'uses',
                                    blocks: [
                                        'sensing_touchingobject',
                                        { opcode: SAY_OPCODES, distinct: 'MESSAGE', count: 2 },
                                    ],
                                },
                            ],
                            [{ type: 'splitSaid', check: 'sensing_touchingobject' }],
                        ),
                    ],
                },
            ],
            quiz: challengeQuiz('blocks-l1-if', 1),
            code: {
                ja:
                    'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("くすぐったい！")\n' +
                    '    else\n      say("さわってみて")\n    end\n  end\nend\n',
                'ja-Hira':
                    'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("くすぐったい！")\n' +
                    '    else\n      say("さわってみて")\n    end\n  end\nend\n',
                en:
                    'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("That tickles!")\n' +
                    '    else\n      say("Touch me")\n    end\n  end\nend\n',
            },
        },
        // 6 聞いて答えよう（調べる）: 名前を聞いて、かかった秒数と、答えを言う
        {
            id: 'blocks-l1-ask-answer',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('blocks-l1-ask-answer', 'task'),
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                sensing: [
                    'sensing_resettimer',
                    {
                        opcode: 'sensing_askandwait',
                        inputs: { QUESTION: { ja: 'なまえは？', 'ja-Hira': 'なまえは？', en: "What's your name?" } },
                    },
                    'sensing_answer',
                    'sensing_timer',
                ],
                operators: ['operator_join'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: SAY_HELLO }],
            },
            steps: withTitles('blocks-l1-ask-answer', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\n  timer.reset\nend\n' },
                // つなげる相手（その上のブロック）とつないだ並びで描く（#1582）
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(ASK_WORDS, (w) => `timer.reset\nask("${w.ask}")\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(ASK_WORDS, (w) => `ask("${w.ask}")\nsay("${w.hello}", 2)\n`),
                },
                // 「と」の穴は、まだ何も入れていないので空で描く（パレットの初期値の言葉は、次の 2 ページで置きかわる）
                { target: HINT_TARGETS.PALETTE, blocks: 'say("" + "", 2)\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'say(timer.value + "", 2)\n' },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: perLocale(ASK_WORDS, (w) => `say(timer.value + "${w.seconds}", 2)\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        ASK_WORDS,
                        (w) => `say(timer.value + "${w.seconds}", 2)\nsay("${w.hello}", 2)\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(ASK_WORDS, (w) => `say(timer.value + "${w.seconds}", 2)\nsay(answer, 2)\n`),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-ask-answer', 3),
            // 秒数は 3.217 のような小数のまま言う（四捨五入は入れない）
            taskParts: [
                {
                    words: { ja: 'ネコを押したら', 'ja-Hira': 'ネコをおしたら', en: 'when it is clicked' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: { ja: '名前を聞いて', 'ja-Hira': 'なまえをきいて', en: 'ask your name' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: { ja: '答えた名前', 'ja-Hira': 'こたえたなまえ', en: 'say the name' },
                    goal: [{ type: 'said', includesAnswer: true }],
                },
                {
                    words: {
                        ja: '答えるまでにかかった秒数を言う',
                        'ja-Hira': 'こたえるまでにかかったびょうすうをいう',
                        en: 'how many seconds you took to answer',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: CLICK_TRIGGER,
                            blocks: [
                                'sensing_resettimer',
                                'sensing_askandwait',
                                'sensing_timer',
                                { opcode: SAY_OPCODES },
                            ],
                            order: ['sensing_resettimer', 'sensing_askandwait', 'sensing_timer'],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('blocks-l1-ask-answer', 0),
            // 秒数を先に、名前をあとに言う。名前を言う 2 秒が、答えるまでの秒数に入らないようにするため
            // 仕様の Ruby は `timer.value.to_s + "秒でした"` だが、`.to_s` も「(タイマー) と ()」の「と」に
            // なり、入れると子どもが作るのとちがう入れ子の「と」2 つになる。子どもが作ったブロックから
            // 生成される Ruby と同じ `timer.value + "秒でした"`（「と」1 つ）にする
            code: perLocale(
                ASK_WORDS,
                (w) =>
                    `when_clicked do\n  timer.reset\n  ask("${w.ask}")\n` +
                    `  say(timer.value + "${w.seconds}", 2)\n  say(answer, 2)\nend\n`,
            ),
        },
        // 7 クイズを作ろう（演算）: 答えが 7 なら「正解です」、ちがえば「ちがいます」
        {
            id: 'blocks-l1-quiz',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('blocks-l1-quiz', 'task'),
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: '4+3=?' } }, 'sensing_answer'],
                control: ['control_if', 'control_if_else'],
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: 7 } }],
                looks: [
                    {
                        opcode: 'looks_sayforsecs',
                        inputs: { MESSAGE: { ja: '正解です', 'ja-Hira': 'せいかいです', en: 'Correct' } },
                    },
                ],
            },
            steps: withTitles('blocks-l1-quiz', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                // つなげる相手（その上のブロック）とつないだ並びで描く（#1582）
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\n  ask("4+3=?")\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'ask("4+3=?")\nif false\nelse\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(QUIZ_WORDS, (w) => `if false\n  say("${w.correct}", 2)\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        QUIZ_WORDS,
                        (w) => `if false\n  say("${w.correct}", 2)\nelse\n  say("${w.correct}", 2)\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: perLocale(
                        QUIZ_WORDS,
                        (w) => `if false\n  say("${w.correct}", 2)\nelse\n  say("${w.wrong}", 2)\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        QUIZ_WORDS,
                        (w) => `if "" == 7\n  say("${w.correct}", 2)\nelse\n  say("${w.wrong}", 2)\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        QUIZ_WORDS,
                        (w) => `if answer == 7\n  say("${w.correct}", 2)\nelse\n  say("${w.wrong}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-quiz', 1),
            // 比べ方は Scratch と同じなので、全角の「７」は 7 と等しくない（「ちがいます」の側に入る）
            // ja-Hira の課題は「せいかいです」、en の課題は "Correct" / "Wrong" と書くので、どれで言っても数える
            taskParts: [
                {
                    words: { ja: 'ネコを押したら', 'ja-Hira': 'ネコをおしたら', en: 'when it is clicked' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: { ja: '「4＋3＝？」と聞いて', 'ja-Hira': '「4＋3＝？」ときいて', en: 'ask "4+3=?"' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: { ja: '7 なら「正解です」', 'ja-Hira': '7 なら「せいかいです」', en: '"Correct" for 7' },
                    goal: [
                        {
                            type: 'said',
                            trigger: CLICK_TRIGGER,
                            text: /^(正解です|せいかいです|correct)$/i,
                            answer: { eq: 7 },
                        },
                    ],
                },
                {
                    words: {
                        ja: 'ちがえば「ちがいます」と言う',
                        'ja-Hira': 'ちがえば「ちがいます」という',
                        en: '"Wrong" for anything else',
                    },
                    goal: [
                        { type: 'said', trigger: CLICK_TRIGGER, text: /^(ちがいます|wrong)$/i, answer: { ne: 7 } },
                    ],
                },
            ],
            code: {
                ja:
                    'when_clicked do\n  ask("4+3=?")\n  if answer == 7\n    say("正解です", 2)\n  else\n' +
                    '    say("ちがいます", 2)\n  end\nend\n',
                'ja-Hira':
                    'when_clicked do\n  ask("4+3=?")\n  if answer == 7\n    say("せいかいです", 2)\n  else\n' +
                    '    say("ちがいます", 2)\n  end\nend\n',
                en:
                    'when_clicked do\n  ask("4+3=?")\n  if answer == 7\n    say("Correct", 2)\n  else\n' +
                    '    say("Wrong", 2)\n  end\nend\n',
            },
        },
    ],
});

const blocksLesson3 = defineLesson({
    id: 'blocks-l3',
    challenges: [
        // 8 数えよう（変数）: 押した回数を変数「回数」（en は count）で数えて言う
        {
            id: 'blocks-l1-count',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('blocks-l1-count', 'task'),
            // 変数のカテゴリと中のブロックもこの allowedBlocks で絞る（lesson-dynamic-categories.js）。
            // 「変数を作る」と変数のレポーター（モニターのチェックボックス）は、変数のブロックがあれば出る
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_whenthisspriteclicked'],
                data: ['data_setvariableto', 'data_changevariableby', 'data_variable'],
                looks: [{ opcode: 'looks_say', inputs: SAY_HELLO }],
            },
            steps: withTitles('blocks-l1-count', [
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(COUNT_WORDS, (w) => `when_flag_clicked do\n  $${w.count} = 0\nend\n`),
                },
                // 2 つめのプログラムの帽子のブロック
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(COUNT_WORDS, (w) => `when_clicked do\n  $${w.count} += 1\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(COUNT_WORDS, (w) => `$${w.count} += 1\nsay("${w.hello}")\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(COUNT_WORDS, (w) => `$${w.count} += 1\nsay($${w.count})\n`),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-count', 1),
            // `$回数` はステージの変数 =「変数を作る」の既定（すべてのスプライト用）と同じ
            // ja-Hira のヒントは「かいすう」、en は「count」という変数を作ろうと書く。locale を途中で
            // 変えた作品（ja で作って en で開く等）でも通るよう、判定はどの名前でもよい
            taskParts: [
                {
                    words: {
                        ja: 'ネコを押した回数を数えて',
                        'ja-Hira': 'ネコをおしたかいすうをかぞえて',
                        en: 'Count how many times the cat is clicked',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: CLICK_TRIGGER,
                            blocks: [{ opcode: ['data_changevariableby', 'data_setvariableto'] }],
                        },
                    ],
                },
                {
                    words: { ja: 'その数を言う', 'ja-Hira': 'そのかずをいう', en: 'make it say the number' },
                    goal: [
                        // 変数の名前は問わない
                        { type: 'said', text: { gte: 1, matches: /^\d+$/ }, equalsAnyVariable: true },
                    ],
                },
                {
                    words: { ja: '3 回押してみよう', 'ja-Hira': '3 かいおしてみよう', en: 'Try clicking it 3 times' },
                    goal: [{ type: 'said', text: { gte: 3, matches: /^\d+$/ }, equalsAnyVariable: true }],
                },
            ],
            quiz: challengeQuiz('blocks-l1-count', 1),
            code: {
                ja: 'when_flag_clicked do\n  $回数 = 0\nend\n\nwhen_clicked do\n  $回数 += 1\n  say($回数)\nend\n',
                'ja-Hira':
                    'when_flag_clicked do\n  $かいすう = 0\nend\n\nwhen_clicked do\n  $かいすう += 1\n  say($かいすう)\nend\n',
                en: 'when_flag_clicked do\n  $count = 0\nend\n\nwhen_clicked do\n  $count += 1\n  say($count)\nend\n',
            },
        },
        // 9 なかまに合図しよう（イベント）: ネコを押したら合図を送り、受け取ったペンギンが言う
        {
            id: 'blocks-l1-broadcast',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('blocks-l1-broadcast', 'task'),
            allowedBlocks: {
                // メッセージの ▼（あいさつ）は、子どもが「新しいメッセージ」で作るのでツールボックスの初期値のまま
                event: ['event_whenthisspriteclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: perLocale(BROADCAST_WORDS, (w) => w.hi) } }],
            },
            steps: withTitles('blocks-l1-broadcast', [
                { target: HINT_TARGETS.SPRITE_LIST, spotlight: true },
                { target: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                // パレットのメッセージは初期値なので、▼ で「あいさつ」を作ったあとの形で描く
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(BROADCAST_WORDS, (w) => `when_clicked do\n  broadcast("${w.message}")\nend\n`),
                },
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(BROADCAST_WORDS, (w) => `when_receive("${w.message}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        BROADCAST_WORDS,
                        (w) => `when_receive("${w.message}") do\n  say("${w.hi}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-broadcast', 2),
            taskParts: [
                {
                    words: { ja: 'ペンギンを足して', 'ja-Hira': 'ペンギンをたして', en: 'Add a penguin' },
                    goal: [{ type: 'sprites', min: 2 }],
                },
                {
                    words: { ja: 'ネコを押したら', 'ja-Hira': 'ネコをおしたら', en: 'when the cat is clicked' },
                    // 押して始まればよい。足したスプライト（ペンギン）を押しただけのものは数えない（ネコを足し直した
                    // 作品もあるので、送っていれば、どのスプライトでもよい）
                    goal: [
                        eitherOf(
                            [{ type: 'uses', trigger: { ...CLICK_TRIGGER, addedSprite: false }, blocks: [] }],
                            [CLICK_SENDS],
                        ),
                    ],
                },
                {
                    words: {
                        ja: 'ペンギンが「やあ！」と言う',
                        'ja-Hira': 'ペンギンが「やあ！」という',
                        en: 'make the penguin say "Hi!"',
                    },
                    // 押したときに送ったことも、ここで見る（送り忘れは、ペンギンが言わないことで分かる）
                    goal: [
                        CLICK_SENDS,
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                            blocks: [{ opcode: SAY_OPCODES }],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('blocks-l1-broadcast', 2),
            // code はネコのプログラム。ペンギンのプログラムは spriteCodes で入れる（ペンギンがいなければ
            // ライブラリから足す。insert-sprite-code.js）。メッセージとセリフは ja / ja-Hira が「あいさつ」「やあ！」、
            // en が "hello" / "Hi!"（#1514）。キーの無い locale は en に戻るので、ja と同じ ja-Hira も書く
            code: {
                ja: 'when_clicked do\n  broadcast("あいさつ")\nend\n',
                'ja-Hira': 'when_clicked do\n  broadcast("あいさつ")\nend\n',
                en: 'when_clicked do\n  broadcast("hello")\nend\n',
            },
            spriteCodes: [
                {
                    sprite: 'Penguin',
                    code: {
                        ja: 'when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n',
                        'ja-Hira': 'when_receive("あいさつ") do\n  say("やあ！", 2)\nend\n',
                        en: 'when_receive("hello") do\n  say("Hi!", 2)\nend\n',
                    },
                },
            ],
        },
        // つかまえよう（調べる）: ネズミを足して、ずっとマウスのポインターへ行かせる。ネコはずっとネズミへ向けて動き、
        // ネズミにふれたら言う。言う文字は何でもよい（ローマ字をまだ習っていない子のため）
        {
            id: 'blocks-l3-catch',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('blocks-l3-catch', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if'],
                motion: ['motion_goto', 'motion_pointtowards', 'motion_movesteps'],
                sensing: ['sensing_touchingobject'],
                looks: [{ opcode: 'looks_say', inputs: { MESSAGE: CATCH_SAY } }],
            },
            steps: withTitles('blocks-l3-catch', [
                { target: HINT_TARGETS.SPRITE_LIST, spotlight: true },
                // 足したばかりのネズミがえらばれているので、そのままネズミのプログラムを作る
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  go_to("_mouse_")\nend\n' },
                { target: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: `loop do\n  point_towards("${CATCH_MOUSE}")\nend\n` },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: `loop do\n  point_towards("${CATCH_MOUSE}")\n  move(10)\nend\n`,
                },
                // 「もし」の口と穴はまだ空（`false` は空の穴として描く）
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: `loop do\n  point_towards("${CATCH_MOUSE}")\n  move(10)\n  if false\n  end\nend\n`,
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: `loop do\n  point_towards("${CATCH_MOUSE}")\n  move(10)\n  if touching?("${CATCH_MOUSE}")\n  end\nend\n`,
                },
                { target: HINT_TARGETS.PALETTE, blocks: catchCode(CATCH_CAT_LOOP) },
                { target: HINT_TARGETS.GREEN_FLAG, spotlight: true },
            ]),
            debug: debugTips('blocks-l3-catch', 2),
            taskParts: [
                {
                    words: { ja: 'ネズミを足して', 'ja-Hira': 'ネズミをたして', en: 'Add a mouse' },
                    goal: [{ type: 'sprites', min: 2 }],
                },
                {
                    words: {
                        ja: 'ネズミがマウスのポインターについていく',
                        'ja-Hira': 'ネズミがマウスのポインターについていく',
                        en: 'follows the mouse pointer',
                    },
                    goal: [ADDED_SPRITE_FOLLOWS_MOUSE],
                },
                {
                    words: {
                        ja: 'ネコはネズミを追いかけて',
                        'ja-Hira': 'ネコはネズミをおいかけて',
                        en: 'chase the mouse',
                    },
                    goal: [
                        {
                            type: 'uses',
                            blocks: [
                                { opcode: 'motion_pointtowards', args: { TOWARDS: { ne: '_mouse_' } } },
                                'motion_movesteps',
                            ],
                            // 動いたのがネズミだけのものは数えない
                            sameTarget: true,
                        },
                    ],
                },
                {
                    words: {
                        ja: 'つかまえたら「つかまえた！」と言う',
                        'ja-Hira': 'つかまえたら「つかまえた！」という',
                        en: 'say "Caught you!" when it catches it',
                    },
                    goal: [SAYS_AFTER_TOUCHING],
                },
            ],
            // code はネコのプログラム。ネズミのプログラムは spriteCodes で入れる（いなければライブラリから足す）
            code: CATCH_CODE,
            spriteCodes: [{ sprite: CATCH_MOUSE, code: CATCH_MOUSE_CODE }],
        },
        // 10 しゃべらせよう（拡張機能）: 音声合成を足して、ネコを押したらしゃべる
        {
            id: 'blocks-l1-speak',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('blocks-l1-speak', 'task'),
            // 拡張機能のカテゴリはパレットを絞っても全部出る（make-toolbox-xml）。ここは使うブロックの記録。
            // 拡張機能は子どもがヒント 1 で足す（setup.extensions では入れない）
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                text2speech: [
                    {
                        opcode: 'text2speech_speakAndWait',
                        inputs: {
                            WORDS: {
                                ja: 'ボタンが押されました',
                                'ja-Hira': 'ボタンがおされました',
                                en: 'The button was clicked',
                            },
                        },
                    },
                ],
            },
            steps: withTitles('blocks-l1-speak', [
                { target: HINT_TARGETS.EXTENSION_BUTTON, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(
                        SPEAK_WORDS,
                        (w) => `when_clicked do\n  text2speech.speak("${w.words}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-speak', 1),
            taskParts: [
                {
                    words: {
                        ja: '拡張機能「音声合成」を足して',
                        'ja-Hira': 'かくちょうきのう「おんせいごうせい」をたして',
                        en: 'Add the "Text to Speech" extension',
                    },
                    goal: [{ type: 'extension', id: 'text2speech' }],
                },
                {
                    words: { ja: 'ネコを押したら', 'ja-Hira': 'ネコをおしたら', en: 'when it is clicked' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「ボタンが押されました」としゃべる',
                        'ja-Hira': '「ボタンがおされました」としゃべる',
                        en: 'speak "The button was clicked"',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: ['text2speech_speakAndWait'] }],
                },
            ],
            // 拡張機能を足す前に入れても、変換が音声合成を読み込む（target-applier）
            code: {
                ja: 'when_clicked do\n  text2speech.speak("ボタンが押されました")\nend\n',
                'ja-Hira': 'when_clicked do\n  text2speech.speak("ボタンがおされました")\nend\n',
                en: 'when_clicked do\n  text2speech.speak("The button was clicked")\nend\n',
            },
        },
        // 11 メッセージをためよう（リスト）: 聞いた答えをリスト「トーク」（en は talk）にためる
        {
            id: 'blocks-l1-message-list',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('blocks-l1-message-list', 'task'),
            // 変数のカテゴリと中のブロックもこの allowedBlocks で絞る（lesson-dynamic-categories.js）。
            // 「リストを作る」とリストのレポーター（作ったリストをステージに出すチェックボックス）は、
            // リストのブロックがあれば出る
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_whenthisspriteclicked'],
                data: ['data_deletealloflist', 'data_addtolist'],
                sensing: [
                    { opcode: 'sensing_askandwait', inputs: { QUESTION: perLocale(TALK_WORDS, (w) => w.ask) } },
                    'sensing_answer',
                ],
            },
            steps: withTitles('blocks-l1-message-list', [
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(TALK_WORDS, (w) => `when_flag_clicked do\n  $${w.list}.clear\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(TALK_WORDS, (w) => `when_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(TALK_WORDS, (w) => `ask("${w.ask}")\n$${w.list}.push("${w.item}")\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: perLocale(TALK_WORDS, (w) => `ask("${w.ask}")\n$${w.list}.push(answer)\n`),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('blocks-l1-message-list', 3),
            // `$トーク` はステージのリスト =「リストを作る」の既定（すべてのスプライト用）と同じ。
            // en の課題はリスト "talk"・質問 "Message?" と書く（#1514）。判定はどちらのリストの名前でもよい
            taskParts: [
                {
                    words: { ja: 'ネコを押したら', 'ja-Hira': 'ネコをおしたら', en: 'When the cat is clicked' },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「メッセージは？」と聞いて',
                        'ja-Hira': '「メッセージは？」ときいて',
                        en: 'ask "Message?"',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: {
                        ja: '答えをリスト「トーク」にためよう',
                        'ja-Hira': 'こたえをリスト「トーク」にためよう',
                        en: 'keep the answers in the list "talk"',
                    },
                    goal: [
                        // リストの名前は問わない
                        { type: 'list', length: { gte: 1 }, itemsFromAnswers: true },
                    ],
                },
                {
                    words: { ja: '3 つためてみよう', 'ja-Hira': '3 つためてみよう', en: 'Try keeping 3' },
                    goal: [{ type: 'list', length: { gte: 3 }, itemsFromAnswers: true }],
                },
            ],
            quiz: challengeQuiz('blocks-l1-message-list', 1),
            code: {
                ja:
                    'when_flag_clicked do\n  $トーク.clear\nend\n\nwhen_clicked do\n  ask("メッセージは？")\n' +
                    '  $トーク.push(answer)\nend\n',
                'ja-Hira':
                    'when_flag_clicked do\n  $トーク.clear\nend\n\nwhen_clicked do\n  ask("メッセージは？")\n' +
                    '  $トーク.push(answer)\nend\n',
                en:
                    'when_flag_clicked do\n  $talk.clear\nend\n\nwhen_clicked do\n  ask("Message?")\n' +
                    '  $talk.push(answer)\nend\n',
            },
        },
    ],
});

// ===== コース「チャットをつくろう」（中学 2 年・EPIC #1616）=====
// 中身はレッスンごとに人間と詰めたもの（#1641〜#1645 のコメント）。どのチャレンジも、新しい作品のネコを
// シマラビ（Shimaraby）に置きかえて始める（setup.sprites・#1936）。変数は「すべてのスプライト用」（Ruby の `$`）。
// 子どもが作る名前（変数）は ja / ja-Hira が「シマラビのメッセージ」（カタカナなので ja-Hira も同じ。画面の
// キャラクターの名前もカタカナのシマラビ）、en が `shimaraby_message`（英語の生徒に日本語を入力させない）。
// 判定はどの locale の名前でも通す（locale をまたいだ作品のため）
const CHAT_START = { sprites: ['Shimaraby'] };
// 「聞いて待つ」の質問（ja-Hira は漢字を使わない）
const CHAT_ASK = { ja: 'メッセージを入力', 'ja-Hira': 'メッセージを にゅうりょく', en: 'Enter a message' };
// 課題の文の言葉（taskParts）のうち、3-1 と 4-1 で同じもの
const CHAT_ASK_WORDS = {
    ja: 'シマラビが「メッセージを入力」と聞き',
    'ja-Hira': 'シマラビが「メッセージを にゅうりょく」ときき',
    en: 'Shimaraby asks "Enter a message"',
};
const CHAT_SET_WORDS = {
    ja: '答えを変数「シマラビのメッセージ」に入れて',
    'ja-Hira': 'こたえを へんすう「シマラビのメッセージ」にいれて',
    en: 'puts the answer into the variable "shimaraby_message"',
};
// 旗のスクリプトで聞いた答えを変数に入れ、それを言った（taskParts の条件）。1 台の中で使う変数なので、名前は問わない
const SETS_AFTER_ASKING = asksThenSets(FLAG_TRIGGER, { blocks: ['data_setvariableto'] });
const ANSWER_IN_VARIABLE = { type: 'variable', fromAnswer: true };
const SAYS_ANSWER_IN_VARIABLE = { type: 'said', equalsAnswer: true, equalsAnyVariable: true };
// 1-4 の終わりの言葉と、そのほかの言葉
const CHAT_END = /^(おわり|end)$/i;
const NOT_CHAT_END = /^(?!(おわり|end)$)/i;
const LOOP_OPCODES = ['control_repeat_until', 'control_while', 'control_forever'];
// locale ごとの Ruby を、名前（変数・質問・セリフ）の差しかえで作る
const CHAT_WORDS = {
    // hello は「言う」の、パレットの初期値（置いたばかりのブロックの絵）
    ja: {
        v: '$シマラビのメッセージ',
        ask: CHAT_ASK.ja,
        hello: 'こんにちは!',
        empty: '何か書いてね',
        end: 'おわり',
        bye: 'またね',
    },
    'ja-Hira': {
        v: '$シマラビのメッセージ',
        ask: CHAT_ASK['ja-Hira'],
        hello: 'こんにちは!',
        empty: 'なにか かいてね',
        end: 'おわり',
        bye: 'またね',
    },
    en: {
        v: '$shimaraby_message',
        ask: CHAT_ASK.en,
        hello: 'Hello!',
        empty: 'Write something',
        end: 'end',
        bye: 'Bye!',
    },
};
const chatCode = (make) =>
    Object.fromEntries(Object.entries(CHAT_WORDS).map(([locale, words]) => [locale, make(words)]));

// じゅんびチェックで、いくつかのコースが同じ形で聞く問いのプログラム（土台のチャレンジの答えと同じネコ・ステージのプログラム）
// くり返そう（1-4・ステージのプログラム）: 「3 回繰り返す」の中で背景を 2 回かえるので、6 回かわる
const READINESS_REPEAT_BLOCKS =
    'when_key_pressed("1") do\n  3.times do\n    switch_backdrop("Canyon")\n    sleep(1)\n' +
    '    switch_backdrop("Arctic")\n    sleep(1)\n  end\nend\n';
// もし〜なら（2-1）: ずっと調べて、マウスがさわっているときは「もし」の中を言う
const READINESS_IF_BLOCKS = Object.freeze({
    ja:
        'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("くすぐったい！")\n' +
        '    else\n      say("さわってみて")\n    end\n  end\nend\n',
    'ja-Hira':
        'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("くすぐったい！")\n' +
        '    else\n      say("さわってみて")\n    end\n  end\nend\n',
    en:
        'when_flag_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("That tickles!")\n' +
        '    else\n      say("Touch me")\n    end\n  end\nend\n',
});
// 数えよう（3-1・変数）: 旗で 0 にもどし、押すたびに 1 ずつふやして言う
const READINESS_COUNT_BLOCKS = Object.freeze({
    ja: 'when_flag_clicked do\n  $回数 = 0\nend\n\nwhen_clicked do\n  $回数 += 1\n  say($回数)\nend\n',
    'ja-Hira':
        'when_flag_clicked do\n  $かいすう = 0\nend\n\nwhen_clicked do\n  $かいすう += 1\n  say($かいすう)\nend\n',
    en: 'when_flag_clicked do\n  $count = 0\nend\n\nwhen_clicked do\n  $count += 1\n  say($count)\nend\n',
});

// レッスン 0「始める前に」（#2299）: じゅんびチェック。「きょうからプログラマー」で覚えた、このコースの土台
// （コースの `baseChallenges`）を 1 つ 1 問の 3 択で確かめる。まちがえた問いのチャレンジは「おすすめ」になる（やるかは生徒が
// 決める）。コースの数には入れない（`warmup`）。チャットのコースはシマラビで始めるが、ここの問いは土台のチャレンジと同じ
// ネコのプログラムで聞く（そのチャレンジをやると同じプログラムを作る）
const CHAT_READINESS = 'chat-l0-readiness';
const chatLesson0 = defineLesson({
    id: 'chat-l0',
    warmup: true,
    challenges: [
        {
            id: CHAT_READINESS,
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage(CHAT_READINESS, 'task'),
            readinessCheck: {
                questions: [
                    // どこでしょう？（画面の場所の名前）: 旗のプログラムを動かすには、緑の旗を押す
                    readinessQuestion(
                        CHAT_READINESS,
                        'blocks-l0-where',
                        0,
                        'when_flag_clicked do\n  move(10)\nend\n',
                    ),
                    // 聞いて答えよう（入力と「答え」）: 入れたことばが「答え」に入り、「と」でつないで言う
                    readinessQuestion(CHAT_READINESS, 'blocks-l1-ask-answer', 1, {
                        ja: 'when_clicked do\n  ask("名前は？")\n  say("こんにちは" + answer, 2)\nend\n',
                        'ja-Hira': 'when_clicked do\n  ask("なまえは？")\n  say("こんにちは" + answer, 2)\nend\n',
                        en: 'when_clicked do\n  ask("What\'s your name?")\n  say("Hello " + answer, 2)\nend\n',
                    }),
                    // 数えよう（変数）: 旗で 0 にもどし、押すたびに 1 ずつふやして言う（3-1 の答えと同じ）
                    readinessQuestion(CHAT_READINESS, 'blocks-l1-count', 2, READINESS_COUNT_BLOCKS),
                    // なかまに合図しよう（メッセージ）: 左はネコ、右はペンギンのプログラム（3-2 の答えと同じ。絵はスクリプトごとに横に並べる）
                    readinessQuestion(CHAT_READINESS, 'blocks-l1-broadcast', 0, {
                        ja: 'when_clicked do\n  broadcast("あいさつ")\nend\n\nwhen_receive("あいさつ") do\n  say("やあ！", 2)\nend\n',
                        'ja-Hira':
                            'when_clicked do\n  broadcast("あいさつ")\nend\n\nwhen_receive("あいさつ") do\n  say("やあ！", 2)\nend\n',
                        en: 'when_clicked do\n  broadcast("hello")\nend\n\nwhen_receive("hello") do\n  say("Hi!", 2)\nend\n',
                    }),
                ],
            },
            goal: [{ type: 'readinessCheck', count: 4 }],
        },
    ],
});

const chatLesson1 = defineLesson({
    id: 'chat-l1',
    challenges: [
        // 1 入力して表示しよう（順次処理）: 聞く → 変数に入れる → 言う
        {
            id: 'chat-l1-sequence',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('chat-l1-sequence', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
                looks: ['looks_sayforsecs'],
            },
            steps: withDiagramFirst('chat-l1-sequence', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `when_flag_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `ask("${w.ask}")\n${w.v} = 0\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\nsay("${w.hello}", 2)\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\nsay(${w.v}, 2)\n`) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l1-sequence', 1),
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたをおしたら',
                        en: 'When the Green Flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「メッセージを入力」と聞き',
                        'ja-Hira': '「メッセージを にゅうりょく」ときき',
                        en: 'ask "Enter a message"',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: {
                        ja: '入力した文字を変数「シマラビのメッセージ」に入れて',
                        'ja-Hira': 'にゅうりょくしたもじを へんすう「シマラビのメッセージ」にいれて',
                        en: 'put what was typed into the variable "shimaraby_message"',
                    },
                    goal: [SETS_AFTER_ASKING, ANSWER_IN_VARIABLE],
                },
                {
                    words: {
                        ja: 'その変数を 2 秒言う',
                        'ja-Hira': 'そのへんすうを 2 びょう いう',
                        en: 'say that variable for 2 seconds',
                    },
                    goal: [
                        // 始めに変数を 0 にしたり、先に「こんにちは」と言ったりしてもよい。そのときは、変数に入れた
                        // あとに言ったことまで見る
                        eitherOf(
                            [
                                {
                                    type: 'uses',
                                    trigger: FLAG_TRIGGER,
                                    blocks: [{ opcode: SAY_OPCODES }],
                                    order: ['sensing_askandwait', 'data_setvariableto', SAY_OPCODES],
                                },
                                SAYS_ANSWER_IN_VARIABLE,
                            ],
                            [
                                afterAnswer(FLAG_TRIGGER, 'data_setvariableto', SAY_OPCODES),
                                {
                                    ...SAYS_ANSWER_IN_VARIABLE,
                                    trigger: FLAG_TRIGGER,
                                    sequence: ['sensing_answer', 'data_setvariableto'],
                                    sequenceFrom: 'sensing_askandwait',
                                },
                            ],
                        ),
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l1-sequence', 1),
            code: chatCode(
                (w) => `when_flag_clicked do\n  ask("${w.ask}")\n  ${w.v} = answer\n  say(${w.v}, 2)\nend\n`,
            ),
        },
        // 2 入力を待ち続けよう（反復処理）: 「聞いて待つ」の質問に変数を入れて、ずっと入力を待つ。
        // レッスン 4 で「送る」を足すと教科書のチャットの送る側になる
        {
            id: 'chat-l1-repeat',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.CONTROL },
            task: challengeMessage('chat-l1-repeat', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                control: ['control_forever'],
                data: ['data_setvariableto', 'data_variable'],
            },
            steps: withDiagramFirst('chat-l1-repeat', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `when_flag_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `ask("${w.ask}")\nloop do\nend\n`) },
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `loop do\n  ${w.v} = 0\nend\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `loop do\n  ${w.v} = answer\nend\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `loop do\n  ${w.v} = answer\n  ask("${w.ask}")\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `loop do\n  ${w.v} = answer\n  ask(${w.v})\nend\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l1-repeat', 1),
            // 「聞いて待つ」が 3 回動いた = 最初の 1 回 + くり返しの中で 2 回（2 回以上入力した）。
            // 「(変数) と聞いて待つ」の質問は吹き出し（SAY）に出るので、答えを入れた変数を質問にしたことを said で見る
            // （作っただけの変数は 0 なので、変数の値だけを見ると変数に入れないプログラムでも通ってしまう）
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたをおしたら',
                        en: 'When the Green Flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「メッセージを入力」と聞く',
                        'ja-Hira': '「メッセージを にゅうりょく」ときく',
                        en: 'ask "Enter a message"',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: {
                        ja: '変数「シマラビのメッセージ」を (答え) にして',
                        'ja-Hira': 'へんすう「シマラビのメッセージ」を (こたえ) にして',
                        en: 'set the variable shimaraby_message to (answer)',
                    },
                    goal: [SETS_AFTER_ASKING, ANSWER_IN_VARIABLE],
                },
                {
                    words: {
                        ja: '(シマラビのメッセージ) と聞いて待つ',
                        'ja-Hira': '(シマラビのメッセージ) と きいてまつ',
                        en: 'ask (shimaraby_message) and wait',
                    },
                    // 「聞いて待つ」の質問は、吹き出しに出る
                    goal: [SAYS_ANSWER_IN_VARIABLE],
                },
                {
                    words: { ja: 'をくり返そう', 'ja-Hira': 'をくりかえそう', en: 'forever repeat' },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: ['control_forever', { opcode: 'sensing_askandwait', count: 3 }],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l1-repeat', 2),
            code: chatCode(
                (w) =>
                    `when_flag_clicked do\n  ask("${w.ask}")\n  loop do\n    ${w.v} = answer\n` +
                    `    ask(${w.v})\n  end\nend\n`,
            ),
        },
        // 3 空のメッセージは表示しない（分岐処理）: 何も入力しなければ「何か書いてね」
        {
            id: 'chat-l1-branch',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.CONTROL },
            task: challengeMessage('chat-l1-branch', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                control: ['control_if_else'],
                // 右は空（何も入力しなかった = 空の文字と等しい）
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: '' } }],
                data: ['data_setvariableto', 'data_variable'],
                looks: [
                    {
                        opcode: 'looks_sayforsecs',
                        inputs: {
                            MESSAGE: { ja: '何か書いてね', 'ja-Hira': 'なにか かいてね', en: 'Write something' },
                        },
                    },
                ],
            },
            steps: withDiagramFirst('chat-l1-branch', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `when_flag_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                // `false` は空の穴、中身の無い `else` も「でなければ」のまま描く（blocks-l1-if と同じ）
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `ask("${w.ask}")\nif false\nelse\nend\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: 'if "" == ""\nelse\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'if answer == ""\nelse\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `if answer == ""\n  say("${w.empty}", 2)\nelse\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatCode((w) => `if answer == ""\n  say("${w.empty}", 2)\nelse\n  ${w.v} = 0\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\nsay("${w.empty}", 2)\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatCode((w) => `${w.v} = answer\nsay(${w.v}, 2)\n`) },
                { target: HINT_TARGETS.GREEN_FLAG },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l1-branch', 1),
            // 何も入れずに試すのと、何か入れて試すのの両方（2 回試す）。分岐で言い分けたことを見るため、
            // 「何か書いてね」は答えが空のとき、答えは変数に入れて言ったとき、旗のスクリプトで「もし〜なら でなければ」が動いた
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたをおしたら',
                        en: 'When the Green Flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「メッセージを入力」と聞いて',
                        'ja-Hira': '「メッセージを にゅうりょく」ときいて',
                        en: 'ask "Enter a message"',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: {
                        ja: '何も入力しなかったら「何か書いてね」と言い',
                        'ja-Hira': 'なにも にゅうりょくしなかったら「なにか かいてね」といい',
                        en: 'If nothing was typed, say "Write something"',
                    },
                    goal: [
                        branches(FLAG_TRIGGER),
                        { type: 'said', text: /^(何か書いてね|なにか かいてね|write something)/i, answer: '' },
                    ],
                },
                {
                    words: {
                        ja: '書いたら変数「シマラビのメッセージ」に入れて',
                        'ja-Hira': 'かいたら へんすう「シマラビのメッセージ」にいれて',
                        en: 'otherwise put it into the variable "shimaraby_message"',
                    },
                    // 書いたあとで空も試すと、変数が空になる作り方もある。言えていれば、入れたことも分かっている
                    goal: [
                        {
                            type: 'anyOf',
                            options: [[SETS_AFTER_ASKING, ANSWER_IN_VARIABLE], [SAYS_ANSWER_IN_VARIABLE]],
                        },
                    ],
                },
                {
                    words: { ja: '2 秒言う', 'ja-Hira': '2 びょう いう', en: 'say it for 2 seconds' },
                    goal: [SAYS_ANSWER_IN_VARIABLE],
                },
            ],
            quiz: challengeQuiz('chat-l1-branch', 0),
            code: chatCode(
                (w) =>
                    `when_flag_clicked do\n  ask("${w.ask}")\n  if answer == ""\n    say("${w.empty}", 2)\n` +
                    `  else\n    ${w.v} = answer\n    say(${w.v}, 2)\n  end\nend\n`,
            ),
        },
        // 4 図を読んで作ろう（読んで作る）: 「おわり」と入力するまで聞いて言うをくり返し、最後に「またね」。
        // くり返しの前に 1 回聞く（教科書のチャットの送る側と同じ「聞く → くり返し〔… → 聞く〕」の形）。旗を押すたびに
        // 最初に聞くので、前の実行の「答え」（「おわり」）が残っていても、すぐ「またね」にならない
        {
            id: 'chat-l1-read-diagram',
            mode: 'readDiagram',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.CONTROL },
            task: challengeMessage('chat-l1-read-diagram', 'task'),
            explanation: challengeMessage('chat-l1-read-diagram', 'explanation'),
            setup: CHAT_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_repeat_until'],
                operators: [
                    {
                        opcode: 'operator_equals',
                        inputs: { OPERAND2: { ja: 'おわり', 'ja-Hira': 'おわり', en: 'end' } },
                    },
                ],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                looks: [
                    { opcode: 'looks_sayforsecs', inputs: { SECS: 1 } },
                    { opcode: 'looks_say', inputs: { MESSAGE: { ja: 'またね', 'ja-Hira': 'またね', en: 'Bye!' } } },
                ],
            },
            taskParts: [
                // 何で始めるかは文に無いので、きっかけは問わない
                {
                    words: {
                        ja: '「おわり」と入力するまで',
                        'ja-Hira': '「おわり」と にゅうりょくするまで',
                        en: 'until "end" is typed',
                    },
                    goal: [{ type: 'answered', value: CHAT_END }],
                },
                {
                    words: {
                        ja: '聞いて言うをくり返し',
                        'ja-Hira': 'きいて いうを くりかえし',
                        en: 'repeats asking and saying',
                    },
                    goal: [
                        // 「聞いて待つ」が 2 回 = くり返しの前の 1 回と、くり返しの中の 1 回
                        {
                            type: 'uses',
                            blocks: [{ opcode: LOOP_OPCODES }, { opcode: 'sensing_askandwait', count: 2 }],
                        },
                        // くり返しの中で言った（前に 1 回だけ言う・終わってから「おわり」と言うプログラムを通さない）
                        { type: 'said', equalsAnswer: true, answer: NOT_CHAT_END, after: LOOP_OPCODES },
                    ],
                },
                {
                    words: {
                        ja: '最後に「またね」と言う',
                        'ja-Hira': 'さいごに「またね」という',
                        en: 'says "Bye!" at the end',
                    },
                    // 「おわり」と答えたあとに言った（入力した「またね」を「答えと 1 秒言う」で言っても通さない）
                    goal: [{ type: 'said', text: /^(またね|bye)/i, answer: CHAT_END }],
                },
            ],
            quiz: challengeQuiz('chat-l1-read-diagram', 1),
            code: chatCode(
                (w) =>
                    `when_flag_clicked do\n  ask("${w.ask}")\n  until answer == "${w.end}"\n` +
                    `    say(answer, 1)\n    ask("${w.ask}")\n  end\n  say("${w.bye}")\nend\n`,
            ),
        },
    ],
});

// レッスン 2「データとイベント」（#1642）: 変数・乱数・タイマーと「〜したとき」で、働きかけ（入力）に応答（出力）する。
// 変数の名前は locale ごと（ja-Hira は漢字を使わない・en は英語）。判定はどの locale の名前でも通す
const CHAT_L2_WORDS = {
    ja: {
        kuji: '$くじ',
        great: '大吉',
        small: '小吉',
        timeUp: '10秒たったよ',
        janken: '0:グー 1:チョキ 2:パー',
        te: '$手',
        tie: 'あいこ',
        noTie: '勝負あり',
    },
    'ja-Hira': {
        kuji: '$くじ',
        great: 'だいきち',
        small: 'しょうきち',
        timeUp: '10びょう たったよ',
        janken: '0:グー 1:チョキ 2:パー',
        te: '$て',
        tie: 'あいこ',
        noTie: 'しょうぶあり',
    },
    en: {
        kuji: '$fortune',
        great: 'Great luck',
        small: 'Small luck',
        timeUp: '10 seconds passed',
        janken: '0:rock 1:scissors 2:paper',
        te: '$hand',
        tie: 'Tie',
        noTie: 'No tie',
    },
};
const chatL2Code = (make) =>
    Object.fromEntries(Object.entries(CHAT_L2_WORDS).map(([locale, words]) => [locale, make(words)]));
// locale ごとの文字（パレットの初期値）
const chatL2Text = (key) =>
    Object.fromEntries(Object.entries(CHAT_L2_WORDS).map(([locale, words]) => [locale, words[key]]));
// タイマーで知らせる秒数。本当に使いすぎを知らせるなら 600 秒（10 分）だが、授業で試せるように 10 秒にする
const CHAT_TIMER_SECS = 10;

// 2-2 の、時間がたったときの言葉
const CHAT_TIME_UP = /^(10秒たったよ|10びょう たったよ|10 seconds)/i;

const chatLesson2 = defineLesson({
    id: 'chat-l2',
    challenges: [
        // 1 おみくじを作ろう（乱数）: 押したら 1〜3 の乱数を「くじ」に入れて、1 なら大吉、それ以外は小吉
        {
            id: 'chat-l2-omikuji',
            card: { category: CATEGORIES.OPERATORS, main: CATEGORIES.OPERATORS },
            task: challengeMessage('chat-l2-omikuji', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                data: ['data_setvariableto', 'data_variable'],
                operators: [
                    { opcode: 'operator_random', inputs: { FROM: 1, TO: 3 } },
                    { opcode: 'operator_equals', inputs: { OPERAND2: 1 } },
                ],
                control: ['control_if_else'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL2Text('great') } }],
            },
            steps: withDiagramFirst('chat-l2-omikuji', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `when_clicked do\n  ${w.kuji} = 0\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL2Code((w) => `${w.kuji} = rand(1..3)\n`) },
                // `false` は空の穴として描く
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `${w.kuji} = rand(1..3)\nif false\nelse\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'if "" == 1\nelse\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: chatL2Code((w) => `if ${w.kuji} == 1\nelse\nend\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `if ${w.kuji} == 1\n  say("${w.great}", 2)\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code(
                        (w) => `if ${w.kuji} == 1\n  say("${w.great}", 2)\nelse\n  say("${w.small}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l2-omikuji', 1),
            // 乱数を「くじ」に入れて、分岐で言い分けた: 大吉は「くじ」が 1 のとき、小吉は 1 でないときに言った
            // （分岐を使わずに両方を言うプログラムは通らない。くじを見ずに別の乱数で分けるプログラムは、乱数の出方しだいで
            // 何回か押すうちに通ることがある。判定は動いた結果を見るので、そこまでは見分けない）
            taskParts: [
                {
                    words: {
                        ja: 'シマラビを押したら',
                        'ja-Hira': 'シマラビをおしたら',
                        en: 'When Shimaraby is clicked',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '1 から 3 の乱数を変数「くじ」に入れて',
                        'ja-Hira': '1 から 3 の らんすうを へんすう「くじ」にいれて',
                        en: 'put a random number from 1 to 3 into the variable "fortune"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: CLICK_TRIGGER,
                            blocks: [{ opcode: 'operator_random', args: { FROM: 1, TO: 3 } }, 'data_setvariableto'],
                            sequence: ['operator_random', 'data_setvariableto'],
                        },
                    ],
                },
                // 変数の名前は問わない（言ったスクリプトが値を入れた変数を見る）
                {
                    words: {
                        ja: 'くじが 1 なら「大吉」',
                        'ja-Hira': 'くじが 1 なら「だいきち」',
                        en: 'If fortune is 1, say "Great luck"',
                    },
                    goal: [
                        branches(CLICK_TRIGGER),
                        { type: 'said', text: /^(大吉|だいきち|great)/i, variable: { value: 1 } },
                    ],
                },
                {
                    words: {
                        ja: 'それ以外は「小吉」',
                        'ja-Hira': 'それいがいは「しょうきち」',
                        en: 'otherwise say "Small luck"',
                    },
                    goal: [{ type: 'said', text: /^(小吉|しょうきち|small)/i, variable: { value: { ne: 1 } } }],
                },
            ],
            quiz: challengeQuiz('chat-l2-omikuji', 0),
            code: chatL2Code(
                (w) =>
                    `when_clicked do\n  ${w.kuji} = rand(1..3)\n  if ${w.kuji} == 1\n    say("${w.great}", 2)\n` +
                    `  else\n    say("${w.small}", 2)\n  end\nend\n`,
            ),
        },
        // 2 タイマーで知らせよう: 旗でタイマーをリセットし、10 秒より大きくなるまで待ってから知らせる
        // （使いすぎを知らせる機能のもと。課題の全文に、本当なら 600 秒と書く）
        {
            id: 'chat-l2-timer',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('chat-l2-timer', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                sensing: ['sensing_resettimer', 'sensing_timer'],
                control: ['control_wait_until'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: CHAT_TIMER_SECS } }],
                looks: [{ opcode: 'looks_say', inputs: { MESSAGE: chatL2Text('timeUp') } }],
            },
            steps: withDiagramFirst('chat-l2-timer', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  timer.reset\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'timer.reset\nwait until false\n' },
                { target: HINT_TARGETS.PALETTE, blocks: `wait until "" > ${CHAT_TIMER_SECS}\n` },
                { target: HINT_TARGETS.PALETTE, blocks: `wait until timer.value > ${CHAT_TIMER_SECS}\n` },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `wait until timer.value > ${CHAT_TIMER_SECS}\nsay("${w.timeUp}")\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l2-timer', 1),
            // リセット → 待つ → 言う の順に動き、待つの条件が「(タイマー) > 10」（本当の 600 でもよい）だった。
            // 同じスレッドの「言う」は待つが終わってから動くので、order で「待ったあとに言った」ことになる
            // （order は、それぞれのブロックが最初に動いた順だけを見る。先にほかのことを言ったときは sequence で見る）。「> 0」「> 1」のように早く終わる条件、
            // 待つ前に言うプログラムは通らない。右は数に限る（「10秒」のような文字だと Scratch は文字として比べ、
            // 2 秒ほどで成り立ってしまう）。左の値（タイマー）は毎回ちがい、記録する引数の種類に上限があるので
            // （goal.js の MAX_ARGS_SEEN）条件にしない
            // 10 秒待つ課題なので、待っているあいだに［どこがまだ？］を出さない
            notYetSeconds: 15,
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したらタイマーをリセットして',
                        'ja-Hira': 'みどりのはたをおしたら タイマーをリセットして',
                        en: 'When the Green Flag is clicked, reset the timer',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenflagclicked' },
                            blocks: ['sensing_resettimer'],
                        },
                    ],
                },
                {
                    words: {
                        ja: 'タイマーが 10 より大きくなるまで待ってから',
                        'ja-Hira': 'タイマーが 10 より おおきくなるまで まってから',
                        en: 'wait until the timer is greater than 10',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenflagclicked' },
                            blocks: [
                                'control_wait_until',
                                'sensing_timer',
                                {
                                    opcode: 'operator_gt',
                                    args: { OPERAND2: { gte: CHAT_TIMER_SECS, matches: /^\s*\d+(\.\d+)?\s*$/ } },
                                },
                            ],
                            order: ['sensing_resettimer', 'control_wait_until'],
                        },
                    ],
                },
                {
                    words: {
                        ja: '「10秒たったよ」と言う',
                        'ja-Hira': '「10びょう たったよ」と いう',
                        en: 'say "10 seconds passed"',
                    },
                    goal: [
                        // 待つ前に「はじめるよ」などと言ってもよい。そのときは、待ったあとにこの言葉を言ったことまで見る
                        eitherOf(
                            [
                                {
                                    type: 'uses',
                                    trigger: { hat: 'event_whenflagclicked' },
                                    blocks: [{ opcode: SAY_OPCODES }],
                                    order: ['sensing_resettimer', 'control_wait_until', SAY_OPCODES],
                                },
                                { type: 'said', text: CHAT_TIME_UP },
                            ],
                            [
                                {
                                    type: 'uses',
                                    trigger: { hat: 'event_whenflagclicked' },
                                    blocks: [{ opcode: SAY_OPCODES }],
                                    order: ['sensing_resettimer', 'control_wait_until'],
                                    sequence: [
                                        'control_wait_until',
                                        { opcode: SAY_OPCODES, args: { MESSAGE: CHAT_TIME_UP } },
                                    ],
                                    together: true,
                                },
                            ],
                        ),
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l2-timer', 0),
            code: chatL2Code(
                (w) =>
                    `when_flag_clicked do\n  timer.reset\n  wait until timer.value > ${CHAT_TIMER_SECS}\n` +
                    `  say("${w.timeUp}")\nend\n`,
            ),
        },
        // 3 じゃんけんであいこを見つけよう: 手を聞き、コンピューターの手を 0〜2 の乱数で「手」に入れて、
        // 答えと同じなら「あいこ」、ちがえば「勝負あり」
        {
            id: 'chat-l2-janken',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('chat-l2-janken', 'task'),
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenthisspriteclicked'],
                sensing: [
                    { opcode: 'sensing_askandwait', inputs: { QUESTION: chatL2Text('janken') } },
                    'sensing_answer',
                ],
                data: ['data_setvariableto', 'data_variable'],
                operators: [{ opcode: 'operator_random', inputs: { FROM: 0, TO: 2 } }, 'operator_equals'],
                control: ['control_if_else'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL2Text('tie') } }],
            },
            steps: withDiagramFirst('chat-l2-janken', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `when_clicked do\n  ask("${w.janken}")\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: chatL2Code((w) => `ask("${w.janken}")\n${w.te} = 0\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatL2Code((w) => `${w.te} = rand(0..2)\n`) },
                // `false` は空の穴として描く
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `${w.te} = rand(0..2)\nif false\nelse\nend\n`),
                },
                // 右の 50 は、パレットの初期値
                { target: HINT_TARGETS.PALETTE, blocks: 'if "" == 50\nelse\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'if answer == 50\nelse\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: chatL2Code((w) => `if answer == ${w.te}\nelse\nend\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code((w) => `if answer == ${w.te}\n  say("${w.tie}", 2)\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL2Code(
                        (w) => `if answer == ${w.te}\n  say("${w.tie}", 2)\nelse\n  say("${w.noTie}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l2-janken', 1),
            // 乱数を「手」に入れて、答えと比べて言い分けた: あいこは「手」と答えが同じとき、勝負ありはちがうときに
            // 言った（分岐を使わずに両方を言うプログラムは通らない。答えを決まった数と比べるプログラムは、乱数の出方しだいで
            // 何回か試すうちに通ることがある。判定は動いた結果を見るので、そこまでは見分けない）
            taskParts: [
                {
                    words: {
                        ja: 'シマラビを押したら',
                        'ja-Hira': 'シマラビをおしたら',
                        en: 'When Shimaraby is clicked',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '「0:グー 1:チョキ 2:パー」と聞こう',
                        'ja-Hira': '「0:グー 1:チョキ 2:パー」と きこう',
                        en: 'ask "0:rock 1:scissors 2:paper"',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: ['sensing_askandwait'] }],
                },
                {
                    words: {
                        ja: 'コンピューターの手を 0 から 2 の乱数で決めて変数「手」に入れ',
                        'ja-Hira': 'コンピューターの てを 0 から 2 の らんすうで きめて へんすう「て」にいれ',
                        en: 'Pick the computer\'s hand with a random number from 0 to 2 and put it into the variable "hand"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: CLICK_TRIGGER,
                            blocks: [{ opcode: 'operator_random', args: { FROM: 0, TO: 2 } }, 'data_setvariableto'],
                            sequence: ['operator_random', 'data_setvariableto'],
                        },
                    ],
                },
                {
                    words: {
                        ja: '答えと手が同じなら「あいこ」',
                        'ja-Hira': 'こたえと てが おなじなら「あいこ」',
                        en: 'If the answer and hand are the same, say "Tie"',
                    },
                    goal: [
                        branches(CLICK_TRIGGER),
                        { type: 'said', text: /^(あいこ|tie)/i, variable: { equalsAnswer: true } },
                    ],
                },
                {
                    words: {
                        ja: 'ちがえば「勝負あり」',
                        'ja-Hira': 'ちがえば「しょうぶあり」',
                        en: 'if not, say "No tie"',
                    },
                    goal: [
                        { type: 'said', text: /^(勝負あり|しょうぶあり|no tie)/i, variable: { equalsAnswer: false } },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l2-janken', 1),
            code: chatL2Code(
                (w) =>
                    `when_clicked do\n  ask("${w.janken}")\n  ${w.te} = rand(0..2)\n  if answer == ${w.te}\n` +
                    `    say("${w.tie}", 2)\n  else\n    say("${w.noTie}", 2)\n  end\nend\n`,
            ),
        },
    ],
});

// レッスン 3「メッシュでつながろう」（#1643）: メッセージ（知らせ）と変数（中身）を分けて送るしくみを、同じ
// コンピューターの中 → メッシュのメッセージ → メッシュの共有する変数、の順に学ぶ。ペアが基本で、ひとりのときは
// 練習相手の「シマネコ」とやる（partner。ペアでシマネコの役の人はシマラビとシマネコを入れかえて作るので、判定は
// 両方の名前を通す）。変数とメッセージは同じ名前にする（教科書の形）。拡張機能「メッシュ」は 3-2 で生徒が足し、
// 3-3 は setup で読み込んでおく。メッシュで相手に届く名前（メッセージ・共有する変数）は ja と ja-Hira で同じにする
// （漢字を使わない形。ja と ja-Hira の生徒がペアになっても届くように）。en は別の名前（en と ja のペアは考えない）
const CHAT_PAIR_START = { sprites: ['Shimaraby', 'Shimacat'] };
const CHAT_L3_WORDS = {
    ja: {
        v: '$シマラビのメッセージ',
        message: 'シマラビのメッセージ',
        ask: CHAT_ASK.ja,
        wave: 'てをふる',
        hi: 'やあ！',
        myMood: '$シマラビのきぶん',
        myMoodName: 'シマラビのきぶん',
        partnerMood: 'シマネコのきぶん',
        happy: 'うれしい',
        sleepy: 'ねむい',
        partner: 'シマネコ',
        // パレットの初期値（置いたばかりのブロックの絵）
        hello: 'こんにちは!',
        newMessage: 'メッセージ1',
    },
    'ja-Hira': {
        v: '$シマラビのメッセージ',
        message: 'シマラビのメッセージ',
        ask: CHAT_ASK['ja-Hira'],
        wave: 'てをふる',
        hi: 'やあ！',
        myMood: '$シマラビのきぶん',
        myMoodName: 'シマラビのきぶん',
        partnerMood: 'シマネコのきぶん',
        happy: 'うれしい',
        sleepy: 'ねむい',
        partner: 'シマネコ',
        // パレットの初期値（置いたばかりのブロックの絵）
        hello: 'こんにちは!',
        newMessage: 'メッセージ1',
    },
    en: {
        v: '$shimaraby_message',
        message: 'shimaraby_message',
        ask: CHAT_ASK.en,
        wave: 'wave',
        hi: 'Hi!',
        myMood: '$shimaraby_mood',
        myMoodName: 'shimaraby_mood',
        partnerMood: 'shimacat_mood',
        happy: 'happy',
        sleepy: 'sleepy',
        partner: 'Shimacat',
        // パレットの初期値（置いたばかりのブロックの絵）
        hello: 'Hello!',
        newMessage: 'message1',
    },
};
const chatL3Code = (make) =>
    Object.fromEntries(Object.entries(CHAT_L3_WORDS).map(([locale, words]) => [locale, make(words)]));
const chatL3Text = (key) =>
    Object.fromEntries(Object.entries(CHAT_L3_WORDS).map(([locale, words]) => [locale, words[key]]));
const CHAT_WAVE_MESSAGE = ['てをふる', 'wave'];
// メッセージの名前のどれかに合う（Scratch と同じく大文字小文字を区別しない）
const messageMatcher = (names) => new RegExp(`^(${names.join('|')})$`, 'i');
// 気分の変数（シマラビの役・シマネコの役のどちらの名前も、どの locale の名前も）
const CHAT_MOOD_VARIABLE = ['シマラビのきぶん', 'シマネコのきぶん', 'shimaraby_mood', 'shimacat_mood'];
// 合図を送るブロック（「送る」「送って待つ」「値つきで送る」のどれで送ってもよい）
const CHAT_SEND_OPCODES = ['event_broadcast', 'event_broadcastandwait', 'meshV2_broadcastWithValue'];
const CHAT_MOOD_NAME = new RegExp(`^(${CHAT_MOOD_VARIABLE.join('|')})$`);
const CHAT_HAPPY = /^(うれしい|happy)$/i;
const CHAT_SLEEPY = /^(ねむい|sleepy)$/i;
const CHAT_MOOD = /^(うれしい|ねむい|happy|sleepy)$/i;

// ペア・グループでやるチャレンジの 2 ページ目「メッシュにつなごう」（#2060）。つながっていれば、このページは
// 出さない（hint-pages.js。前のチャレンジからつながったままのことが多い）。
// 文はどのチャレンジでも同じなので共通の文言（クラスの中は出席番号でつながる）。kind = 'pair'（2 人）/ 'group'（3 人以上）
const connectStep = (kind = 'pair') => ({
    kind: CONNECT_STEP_KIND,
    target: HINT_TARGETS.PRACTICE_PARTNER,
    title: message(`gui.lessons.chat.connect.${kind}`),
    classroomTitle: message(`gui.lessons.chat.connect.${kind}.inClass`),
});

// 役のあるチャレンジの「役を決めよう」のページ（つなぐページの次）。役を決めるのがどの操作かわかるよう、つなぐページから
// 分け、吹き出しで課題バーの役のボタンを指す。文はどのチャレンジでも同じ共通の文言（シマネコの役でも入れかえない
// `.asShimacat`）。つながっていない（ひとりの）ときは出さない（hint-pages.js）。役を選ぶと、このページに「〜の役を選んだよ」が出る（lesson-role.js の roleStepNote）
const roleStep = () => ({
    kind: ROLE_STEP_KIND,
    target: HINT_TARGETS.ROLE_PICKER,
    title: message('gui.lessons.chat.role'),
});

const chatLesson3 = defineLesson({
    id: 'chat-l3',
    challenges: [
        // 1 メッセージと変数を分けて送ろう（同じコンピューターの中）: シマラビが聞いた答えを変数に入れてメッセージを送り、
        // 受け取ったシマネコがその変数を言う。メッセージは「送ったよ」の知らせだけで、中身は変数に入れておく
        {
            id: 'chat-l3-local-message',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('chat-l3-local-message', 'task'),
            // シマネコは生徒がライブラリから足す
            setup: CHAT_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { SECS: 3 } }],
            },
            steps: withDiagramFirst('chat-l3-local-message', [
                { target: HINT_TARGETS.SPRITE_LIST, spotlight: true },
                {
                    target: HINT_TARGETS.PALETTE,
                    alsoTarget: HINT_TARGETS.SPRITE_LIST,
                    blocks: 'when_flag_clicked do\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_flag_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: chatL3Code((w) => `ask("${w.ask}")\n${w.v} = 0\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatL3Code((w) => `${w.v} = answer\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `${w.v} = answer\nbroadcast("${w.newMessage}")\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL3Code((w) => `${w.v} = answer\nbroadcast("${w.message}")\n`),
                },
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_receive("${w.message}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_receive("${w.message}") do\n  say("${w.hello}", 3)\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_receive("${w.message}") do\n  say(${w.v}, 3)\nend\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l3-local-message', 2),
            // シマラビの旗のスクリプトで 聞く → 変数に入れる → 送る の順に動き、ほかのスプライト（シマネコ）が受け取った
            // スクリプトで、答えを入れた変数を言った（said の trigger で「受け取ったスクリプトで言った」ことを見る。
            // シマラビが自分で言うだけ・受け取った側が別のことを言うプログラムは通らない）。1 台の中で送るので、変数の
            // 名前がちがっても正しく動く。名前と「言う」の秒数は見ない
            taskParts: [
                {
                    words: {
                        ja: 'ライブラリからシマネコを足そう',
                        'ja-Hira': 'ライブラリから シマネコを たそう',
                        en: 'Add Shimacat from the library',
                    },
                    goal: [{ type: 'sprites', min: 2 }],
                },
                {
                    words: CHAT_ASK_WORDS,
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenflagclicked' },
                            blocks: ['sensing_askandwait'],
                        },
                    ],
                },
                {
                    words: CHAT_SET_WORDS,
                    goal: [SETS_AFTER_ASKING, { type: 'variable', fromAnswer: true }],
                },
                {
                    words: {
                        ja: 'メッセージ「シマラビのメッセージ」を送る',
                        'ja-Hira': 'メッセージ「シマラビのメッセージ」をおくる',
                        en: 'broadcasts the message "shimaraby_message"',
                    },
                    goal: [
                        asksThenSets(FLAG_TRIGGER, {
                            blocks: [{ opcode: CHAT_SEND_OPCODES }],
                            then: [CHAT_SEND_OPCODES],
                        }),
                    ],
                },
                {
                    words: {
                        ja: 'シマネコは、そのメッセージを受け取ったら',
                        'ja-Hira': 'シマネコは、そのメッセージを うけとったら',
                        en: 'When Shimacat receives that message',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                            blocks: [],
                        },
                    ],
                },
                {
                    words: {
                        ja: '変数「シマラビのメッセージ」を 3 秒言う',
                        'ja-Hira': 'へんすう「シマラビのメッセージ」を 3 びょう いう',
                        en: 'it says the variable "shimaraby_message" for 3 seconds',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                            // 受け取ったスクリプトで変数を読んで言った（(答え) を言うだけでは通さない）
                            blocks: [{ opcode: SAY_OPCODES }, 'data_variable'],
                        },
                        {
                            type: 'said',
                            trigger: { hat: 'event_whenbroadcastreceived', sentBy: 'other' },
                            equalsAnswer: true,
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l3-local-message', 0),
            code: chatL3Code(
                (w) =>
                    `when_flag_clicked do\n  ask("${w.ask}")\n  ${w.v} = answer\n  broadcast("${w.message}")\nend\n`,
            ),
            spriteCodes: [
                {
                    sprite: 'Shimacat',
                    code: chatL3Code((w) => `when_receive("${w.message}") do\n  say(${w.v}, 3)\nend\n`),
                },
            ],
        },
        // 2 メッシュでメッセージを送り合おう: 拡張機能「メッシュ」を足し、ペアならホストがグループを作って相手が参加する
        // （ひとりなら練習相手）。スペースキーでシマラビが「手をふる」を送り、受け取ったらシマネコが「やあ！」と言う
        {
            id: 'chat-l3-mesh-signal',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('chat-l3-mesh-signal', 'task'),
            // 拡張機能は子どもがヒント 1 で足す（setup.extensions では入れない）
            setup: CHAT_PAIR_START,
            activityDiagram: true,
            allowedBlocks: {
                event: [
                    { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'space' } },
                    'event_broadcast',
                    'event_whenbroadcastreceived',
                ],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL3Text('hi'), SECS: 2 } }],
            },
            partner: {
                name: chatL3Text('partner'),
                buttons: [{ label: chatL3Text('wave'), broadcast: chatL3Text('wave') }],
                replies: [],
            },
            steps: withDiagramFirst('chat-l3-mesh-signal', [
                { target: HINT_TARGETS.EXTENSION_BUTTON, spotlight: true },
                connectStep(),
                {
                    target: HINT_TARGETS.PALETTE,
                    alsoTarget: HINT_TARGETS.SPRITE_LIST,
                    blocks: 'when_key_pressed("space") do\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_key_pressed("space") do\n  broadcast("${w.newMessage}")\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL3Code((w) => `when_key_pressed("space") do\n  broadcast("${w.wave}")\nend\n`),
                },
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_receive("${w.wave}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_receive("${w.wave}") do\n  say("${w.hi}", 2)\nend\n`),
                },
                // 「できた！」が出るとパネルが隠れるので、パネルで試すページを先にする
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('chat-l3-mesh-signal', 2),
            // メッシュを読み込み、スペースキーのスクリプトで「手をふる」を送り、「手をふる」を受け取ったスクリプトで言った。
            // 自分の送ったメッセージも自分に届くので、ひとりでも「できた」になる。メッシュで届いた合図は送り手を記録しない
            // ので sentBy は使わない（docs/lessons/README.md の「メッシュの練習相手」）
            taskParts: [
                {
                    words: {
                        ja: '拡張機能「メッシュ」を足そう',
                        'ja-Hira': 'かくちょうきのう「メッシュ」を たそう',
                        en: 'Add the extension "Mesh"',
                    },
                    goal: [{ type: 'extension', id: 'meshV2' }],
                },
                {
                    words: {
                        ja: 'スペースキーを押したら',
                        'ja-Hira': 'スペースキーを おしたら',
                        en: 'When the space key is pressed',
                    },
                    goal: [{ type: 'uses', trigger: { hat: 'event_whenkeypressed', key: 'space' }, blocks: [] }],
                },
                {
                    words: {
                        ja: 'メッセージ「てをふる」を送る',
                        'ja-Hira': 'メッセージ「てをふる」を おくる',
                        en: 'broadcasts the message "wave"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: 'space' },
                            blocks: [
                                {
                                    opcode: CHAT_SEND_OPCODES,
                                    args: { BROADCAST_OPTION: messageMatcher(CHAT_WAVE_MESSAGE) },
                                },
                            ],
                        },
                    ],
                },
                // 自分の送ったメッセージも自分に届くので、相手を待たなくても進む
                {
                    words: {
                        ja: '「てをふる」を受け取ったら',
                        'ja-Hira': '「てをふる」を うけとったら',
                        en: 'When Shimacat receives "wave"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', message: CHAT_WAVE_MESSAGE },
                            blocks: [],
                        },
                    ],
                },
                {
                    words: {
                        ja: '「やあ！」と 2 秒言う',
                        'ja-Hira': '「やあ！」と 2 びょう いう',
                        en: 'it says "Hi!" for 2 seconds',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', message: CHAT_WAVE_MESSAGE },
                            blocks: [{ opcode: SAY_OPCODES }],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l3-mesh-signal', 2),
            code: chatL3Code((w) => `when_key_pressed("space") do\n  broadcast("${w.wave}")\nend\n`),
            spriteCodes: [
                {
                    sprite: 'Shimacat',
                    code: chatL3Code((w) => `when_receive("${w.wave}") do\n  say("${w.hi}", 2)\nend\n`),
                },
            ],
        },
        // 3 変数を共有しよう: 1・2 のキーで変数「シマラビの気分」を変え（メッシュの共有する変数）、シマネコを押したら
        // 相手の気分（「シマネコの気分」のセンサーの値）を言う。自分の気分は練習相手のパネルの「届いた」に出る（watch）
        {
            id: 'chat-l3-mesh-variable',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('chat-l3-mesh-variable', 'task'),
            setup: { ...CHAT_PAIR_START, extensions: ['meshV2'] },
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: [
                    { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: '1' } },
                    'event_whenthisspriteclicked',
                ],
                data: [{ opcode: 'data_setvariableto', inputs: { VALUE: chatL3Text('happy') } }, 'data_variable'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { SECS: 2 } }],
                // 拡張機能のカテゴリはパレットを絞っても全部出る（make-toolbox-xml）。ここは使うブロックの記録
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: {
                name: chatL3Text('partner'),
                buttons: [
                    {
                        label: chatL3Text('happy'),
                        set: { variable: chatL3Text('partnerMood'), value: chatL3Text('happy') },
                    },
                    {
                        label: chatL3Text('sleepy'),
                        set: { variable: chatL3Text('partnerMood'), value: chatL3Text('sleepy') },
                    },
                ],
                replies: [],
                // 相手は読まないが、1・2 のキーで変えた自分の気分を、ひとりのときもパネルの「届いた」に出す
                watch: [chatL3Text('myMoodName')],
            },
            steps: withDiagramFirst('chat-l3-mesh-variable', [
                connectStep(),
                roleStep(),
                { target: HINT_TARGETS.PALETTE, alsoTarget: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("1") do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_key_pressed("1") do\n  ${w.myMood} = "${w.happy}"\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("2") do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_key_pressed("2") do\n  ${w.myMood} = "${w.sleepy}"\nend\n`),
                },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: 'when_clicked do\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code((w) => `when_clicked do\n  say("${w.hello}", 2)\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL3Code(
                        (w) => `when_clicked do\n  say(mesh.sensor_value("${w.partnerMood}"), 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.STAGE },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l3-mesh-variable', 3),
            // 1 のキーで気分の変数を「うれしい」、2 のキーで「ねむい」にし（ステージの変数 = メッシュで共有される変数）、
            // 押したスクリプトで気分のセンサーの値を読んで、届いた気分を言った（センサーに値が届いていないと何も言わない
            // ので、相手が気分を変えてから押したことになる）。作っただけの変数（0）では通らない
            taskParts: [
                {
                    words: {
                        ja: '1 のキーで変数「シマラビのきぶん」を「うれしい」',
                        'ja-Hira': '1 のキーで へんすう「シマラビのきぶん」を「うれしい」',
                        en: 'With the 1 key, set the variable "shimaraby_mood" to "happy"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: '1' },
                            blocks: [
                                {
                                    opcode: 'data_setvariableto',
                                    args: { VARIABLE: CHAT_MOOD_NAME, VALUE: CHAT_HAPPY },
                                },
                            ],
                        },
                        // すべてのスプライト用の変数だけが、相手に届く
                        { type: 'variable', name: CHAT_MOOD_VARIABLE, target: 'stage', value: CHAT_MOOD },
                    ],
                },
                {
                    words: {
                        ja: '2 のキーで「ねむい」',
                        'ja-Hira': '2 のキーで「ねむい」',
                        en: 'with the 2 key to "sleepy"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenkeypressed', key: '2' },
                            blocks: [
                                {
                                    opcode: 'data_setvariableto',
                                    args: { VARIABLE: CHAT_MOOD_NAME, VALUE: CHAT_SLEEPY },
                                },
                            ],
                        },
                    ],
                },
                {
                    words: {
                        ja: 'シマネコを押したら',
                        'ja-Hira': 'シマネコを おしたら',
                        en: 'When Shimacat is clicked',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: 'シマネコの気分（「シマネコのきぶん」のセンサーの値）を 2 秒言う',
                        'ja-Hira': 'シマネコの きぶん（「シマネコのきぶん」の センサーの あたい）を 2 びょう いう',
                        en: 'it says the mood of Shimacat (the sensor value of "shimacat_mood") for 2 seconds',
                    },
                    waitsForPartner: true,
                    goal: [
                        {
                            type: 'uses',
                            trigger: CLICK_TRIGGER,
                            blocks: [
                                { opcode: 'meshV2_getSensorValue', args: { NAME: CHAT_MOOD_NAME } },
                                { opcode: SAY_OPCODES },
                            ],
                        },
                        // 言ったのは、ほかのノード（練習相手・ペアの相手）から届いた値（自分の気分のセンサーの値では通さない）
                        { type: 'said', trigger: CLICK_TRIGGER, text: CHAT_MOOD, remoteValue: true },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l3-mesh-variable', 1),
            code: chatL3Code(
                (w) =>
                    `when_key_pressed("1") do\n  ${w.myMood} = "${w.happy}"\nend\n\n` +
                    `when_key_pressed("2") do\n  ${w.myMood} = "${w.sleepy}"\nend\n`,
            ),
            spriteCodes: [
                {
                    sprite: 'Shimacat',
                    code: chatL3Code(
                        (w) => `when_clicked do\n  say(mesh.sensor_value("${w.partnerMood}"), 2)\nend\n`,
                    ),
                },
            ],
        },
    ],
});

// レッスン 4「チャットを作ろう」（#1644）: 1 回送る → くり返し送る → おたがいに → グループ → ダイレクトメッセージ、と
// 育てて、教科書の形のチャットを作る。どの段も前の段の答えを setup（code / spriteCodes）で入れて始め、足すのは 3〜6
// ブロック。4-1〜4-3 はシマラビの役（練習相手 = シマネコの役。ペアでシマネコの役の人は名前と受け持ちを入れかえる）、
// 4-4 からは「みんなで 1 つ」の変数・メッセージ「メッセージ」に切りかえる（シマネコはみんなの発言を言う役）。
// メッシュで相手に届く名前（メッセージ・共有する変数）は ja と ja-Hira で同じ（漢字を使わない形）。「なまえ」
// 「あてさき」も、すべてのスプライト用の変数なのでメッシュで共有されるから、同じ決まりにする。en は別の名前
const CHAT_L4_WORDS = {
    ja: {
        v: '$シマラビのメッセージ',
        message: 'シマラビのメッセージ',
        partnerMessage: 'シマネコのメッセージ',
        ask: CHAT_ASK.ja,
        hello: 'こんにちは',
        howAreYou: '元気？',
        gotIt: 'とどいたよ',
        group: 'メッセージ',
        gv: '$メッセージ',
        nv: '$なまえ',
        askName: '名前は？',
        colon: '：',
        tv: '$あてさき',
        to: 'あてさき',
        askTo: 'だれに送る？',
        asShimacat: 'シマネコとして送る',
        asMimi: 'ミミとして送る',
        shimacatHello: 'シマネコ：こんにちは',
        mimiHello: 'ミミ：よろしくね',
        dmYou: 'あなたに DM',
        dmMimi: 'ミミに DM',
        mimi: 'ミミ',
        secret: 'シマネコ：ないしょだよ',
        mimiOnly: 'シマネコ：ミミにだけ',
        nameVar: 'なまえ',
        partner: 'シマネコ',
        // パレットの初期値（置いたばかりのブロックの絵）
        sayHello: 'こんにちは!',
        newMessage: 'メッセージ1',
        apple: 'りんご',
    },
    'ja-Hira': {
        v: '$シマラビのメッセージ',
        message: 'シマラビのメッセージ',
        partnerMessage: 'シマネコのメッセージ',
        ask: CHAT_ASK['ja-Hira'],
        hello: 'こんにちは',
        howAreYou: 'げんき？',
        gotIt: 'とどいたよ',
        group: 'メッセージ',
        gv: '$メッセージ',
        nv: '$なまえ',
        askName: 'なまえは？',
        colon: '：',
        tv: '$あてさき',
        to: 'あてさき',
        askTo: 'だれに おくる？',
        asShimacat: 'シマネコとして おくる',
        asMimi: 'ミミとして おくる',
        shimacatHello: 'シマネコ：こんにちは',
        mimiHello: 'ミミ：よろしくね',
        dmYou: 'あなたに DM',
        dmMimi: 'ミミに DM',
        mimi: 'ミミ',
        secret: 'シマネコ：ないしょだよ',
        mimiOnly: 'シマネコ：ミミにだけ',
        nameVar: 'なまえ',
        partner: 'シマネコ',
        // パレットの初期値（置いたばかりのブロックの絵）
        sayHello: 'こんにちは!',
        newMessage: 'メッセージ1',
        apple: 'りんご',
    },
    en: {
        v: '$shimaraby_message',
        message: 'shimaraby_message',
        partnerMessage: 'shimacat_message',
        ask: CHAT_ASK.en,
        hello: 'Hello',
        howAreYou: 'How are you?',
        gotIt: 'Got it',
        group: 'message',
        gv: '$message',
        nv: '$name',
        askName: 'What is your name?',
        colon: ': ',
        tv: '$to',
        to: 'to',
        askTo: 'Send to whom?',
        asShimacat: 'Send as Shimacat',
        asMimi: 'Send as Mimi',
        shimacatHello: 'Shimacat: Hello',
        mimiHello: 'Mimi: Nice to meet you',
        dmYou: 'DM to you',
        dmMimi: 'DM to Mimi',
        mimi: 'Mimi',
        secret: 'Shimacat: It is a secret',
        mimiOnly: 'Shimacat: Only for Mimi',
        nameVar: 'name',
        partner: 'Shimacat',
        // パレットの初期値（置いたばかりのブロックの絵）
        sayHello: 'Hello!',
        newMessage: 'message1',
        apple: 'apple',
    },
};
const chatL4Code = (make) =>
    Object.fromEntries(Object.entries(CHAT_L4_WORDS).map(([locale, words]) => [locale, make(words)]));
const chatL4Text = (key) =>
    Object.fromEntries(Object.entries(CHAT_L4_WORDS).map(([locale, words]) => [locale, words[key]]));

// 各段の答え（Ruby）。次の段の setup にもそのまま使う
const chatL4SendOnce = chatL4Code(
    (w) => `when_flag_clicked do\n  ask("${w.ask}")\n  ${w.v} = answer\n  broadcast("${w.message}")\nend\n`,
);
const chatL4SendRepeat = chatL4Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.ask}")\n  loop do\n    ${w.v} = answer\n    broadcast("${w.message}")\n` +
        `    ask(${w.v})\n  end\nend\n`,
);
const chatL4ReceiveSay = chatL4Code(
    (w) => `when_receive("${w.partnerMessage}") do\n  say(mesh.sensor_value("${w.partnerMessage}"))\nend\n`,
);
// 4-4 の始め: 4-3 を「みんなで 1 つ」の変数・メッセージに置きかえた形
const chatL4GroupStart = chatL4Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.ask}")\n  loop do\n    ${w.gv} = answer\n    broadcast("${w.group}")\n` +
        `    ask(${w.gv})\n  end\nend\n`,
);
const chatL4GroupReceive = chatL4Code(
    (w) => `when_receive("${w.group}") do\n  say(mesh.sensor_value("${w.group}"))\nend\n`,
);
const chatL4Group = chatL4Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.askName}")\n  ${w.nv} = answer\n  ask("${w.ask}")\n  loop do\n` +
        `    ${w.gv} = ${w.nv} + "${w.colon}" + answer\n    broadcast("${w.group}")\n    ask(${w.gv})\n  end\nend\n`,
);
const chatL4Dm = chatL4Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.askName}")\n  ${w.nv} = answer\n  ask("${w.ask}")\n  loop do\n` +
        `    ${w.gv} = ${w.nv} + "${w.colon}" + answer\n    ask("${w.askTo}")\n    ${w.tv} = answer\n` +
        `    broadcast("${w.group}")\n    ask(${w.gv})\n  end\nend\n`,
);
const chatL4DmReceive = chatL4Code(
    (w) =>
        `when_receive("${w.group}") do\n  if mesh.sensor_value("${w.to}") == ${w.nv}\n` +
        `    say(mesh.sensor_value("${w.group}"))\n  end\nend\n`,
);

const CHAT_L4_START = { sprites: ['Shimaraby', 'Shimacat'], extensions: ['meshV2'] };
// 自分のメッセージの変数・メッセージ（シマラビの役・シマネコの役のどちらの名前も、どの locale の名前も）
const CHAT_PAIR_MESSAGE = ['シマラビのメッセージ', 'シマネコのメッセージ', 'shimaraby_message', 'shimacat_message'];
const CHAT_PAIR_MESSAGE_NAME = messageMatcher(CHAT_PAIR_MESSAGE);
// 「みんなで 1 つ」の変数・メッセージ、名前・あて先の変数（ja は漢字で書いた名前も通す）
const CHAT_GROUP_MESSAGE = ['メッセージ', 'message'];
const CHAT_GROUP_MESSAGE_NAME = messageMatcher(CHAT_GROUP_MESSAGE);
const CHAT_NAME_VARIABLE = ['なまえ', '名前', 'name'];
const CHAT_NAME_VARIABLE_NAME = new RegExp(`^(${CHAT_NAME_VARIABLE.join('|')})$`);
const CHAT_TO_VARIABLE = ['あてさき', 'あて先', 'to'];
const CHAT_TO_VARIABLE_NAME = new RegExp(`^(${CHAT_TO_VARIABLE.join('|')})$`);
// 「〜にする」「送る」（自分のメッセージの名前で）
const chatL4SetBlock = (count) => ({
    opcode: 'data_setvariableto',
    args: { VARIABLE: CHAT_PAIR_MESSAGE_NAME },
    count,
});
const chatL4SendBlock = (count) => ({
    opcode: CHAT_SEND_OPCODES,
    args: { BROADCAST_OPTION: CHAT_PAIR_MESSAGE_NAME },
    count,
});
// 自分のメッセージの変数が、すべてのスプライト用（メッシュで共有される）で、入力した答えが入っている
const CHAT_L4_SENT_ANSWER = { type: 'variable', name: CHAT_PAIR_MESSAGE, target: 'stage', fromAnswer: true };
// 相手（シマネコの役）のメッセージを受け取ったスクリプト。この作品のスクリプトが送った合図では動いたことにしない
// （`sentBy: 'remote'`。受け取る ▼ を自分のメッセージにしたプログラム・自分で相手の名前を送るプログラムを通さない）
const fromPartner = (names) => ({ hat: 'event_whenbroadcastreceived', message: names, sentBy: 'remote' });
// 4-1〜4-3 の練習相手: ボタンでシマネコのメッセージを変えて送り、シマラビのメッセージを受け取ったら「とどいたよ」を返す
const chatL4PairPartner = () => ({
    name: chatL4Text('partner'),
    buttons: ['hello', 'howAreYou'].map((key) => ({
        label: chatL4Text(key),
        set: { variable: chatL4Text('partnerMessage'), value: chatL4Text(key) },
        broadcast: chatL4Text('partnerMessage'),
    })),
    replies: [
        {
            onBroadcast: chatL4Text('message'),
            set: { variable: chatL4Text('partnerMessage'), value: chatL4Text('gotIt') },
            broadcast: chatL4Text('partnerMessage'),
        },
    ],
});
const chatL4AskBlock = (key) => ({ opcode: 'sensing_askandwait', inputs: { QUESTION: chatL4Text(key) } });

const chatLesson4 = defineLesson({
    id: 'chat-l4',
    challenges: [
        // 1 1 回送ろう: 旗でシマラビが聞いた答えを変数「シマラビのメッセージ」に入れ、メッセージ「シマラビのメッセージ」を
        // メッシュで送る（3-1 と同じ形で、相手が別のコンピューターになった）
        {
            id: 'chat-l4-send-once',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('chat-l4-send-once', 'task'),
            setup: CHAT_L4_START,
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
            },
            partner: chatL4PairPartner(),
            steps: withDiagramFirst('chat-l4-send-once', [
                connectStep(),
                roleStep(),
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `when_flag_clicked do\n  ask("${w.ask}")\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `ask("${w.ask}")\n${w.v} = 0\n`) },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `${w.v} = answer\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `${w.v} = answer\nbroadcast("${w.newMessage}")\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL4Code((w) => `${w.v} = answer\nbroadcast("${w.message}")\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l4-send-once', 2),
            // 旗のスクリプトで 聞く → 変数に入れる → 送る の順に動き（変数とメッセージは自分のメッセージの名前）、
            // その変数がすべてのスプライト用（メッシュで共有される）で、入力した答えが入っている。作っただけの変数（0）・
            // 決まった文字を入れた変数・このスプライトのみの変数では通らない
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたを おしたら',
                        en: 'When the Green Flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: [] }],
                },
                {
                    words: CHAT_ASK_WORDS,
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenflagclicked' },
                            blocks: ['sensing_askandwait'],
                        },
                    ],
                },
                {
                    words: CHAT_SET_WORDS,
                    goal: [
                        asksThenSets(FLAG_TRIGGER, { blocks: [chatL4SetBlock(1)], set: chatL4SetBlock(1) }),
                        CHAT_L4_SENT_ANSWER,
                    ],
                },
                {
                    words: {
                        ja: 'メッセージ「シマラビのメッセージ」を送る',
                        'ja-Hira': 'メッセージ「シマラビのメッセージ」を おくる',
                        en: 'broadcasts the message "shimaraby_message"',
                    },
                    goal: [
                        asksThenSets(FLAG_TRIGGER, {
                            blocks: ['sensing_askandwait', chatL4SetBlock(1), chatL4SendBlock(1)],
                            set: chatL4SetBlock(1),
                            then: [chatL4SendBlock(1)],
                        }),
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l4-send-once', 1),
            code: chatL4SendOnce,
        },
        // 2 くり返し送ろう: 「〜にする」と「送る」をずっとの中に入れ、その下に「(シマラビのメッセージ) と聞いて待つ」を
        // 足す（レッスン 1-2 の形。教科書の送る側と同じ）
        {
            id: 'chat-l4-send-repeat',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.CONTROL },
            task: challengeMessage('chat-l4-send-repeat', 'task'),
            setup: { ...CHAT_L4_START, code: chatL4SendOnce },
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast'],
                control: ['control_forever'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
            },
            partner: chatL4PairPartner(),
            steps: withDiagramFirst('chat-l4-send-repeat', [
                connectStep(),
                roleStep(),
                { target: HINT_TARGETS.SPRITE_LIST },
                // すぐ下に入れると、下の 2 つが「ずっと」の口に入る
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) =>
                            `when_flag_clicked do\n  ask("${w.ask}")\n  loop do\n    ${w.v} = answer\n    broadcast("${w.message}")\n  end\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) => `loop do\n  ${w.v} = answer\n  broadcast("${w.message}")\n  ask("${w.ask}")\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) => `loop do\n  ${w.v} = answer\n  broadcast("${w.message}")\n  ask(${w.v})\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l4-send-repeat', 2),
            // 旗のスクリプトで「ずっと」が動き、聞いて待つ・自分のメッセージの変数に入れる・送る が 2 回以上ずつ動いた
            // （2 回以上入力して送った）＋ 変数に入力した答えが入っている。くり返さずに 2 つ並べるプログラム、ずっとの中で
            // 聞かずに送り続けるプログラムは通らない
            taskParts: [
                // 1 回送っただけなら、ここが「まだ」になる
                {
                    words: {
                        ja: '何回でも送れるようにしよう',
                        'ja-Hira': 'なんかいでも おくれるように しよう',
                        en: 'Make it send any number of times',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: ['control_forever', chatL4SendBlock(2)] }],
                },
                {
                    words: {
                        ja: '「シマラビのメッセージを (答え) にする」と「送る」を「ずっと」の中に入れ',
                        'ja-Hira': '「シマラビのメッセージを (こたえ) にする」と「おくる」を「ずっと」の なかに いれ',
                        en: 'Put "set shimaraby_message to (answer)" and "broadcast" inside "forever"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [chatL4SetBlock(2), chatL4SendBlock(2)],
                        },
                        CHAT_L4_SENT_ANSWER,
                    ],
                },
                {
                    words: {
                        ja: '「(シマラビのメッセージ) と聞いて待つ」を足す',
                        'ja-Hira': '「(シマラビのメッセージ) と きいてまつ」を たす',
                        en: 'add "ask (shimaraby_message) and wait"',
                    },
                    goal: [
                        { type: 'uses', trigger: FLAG_TRIGGER, blocks: [{ opcode: 'sensing_askandwait', count: 2 }] },
                        {
                            type: 'said',
                            trigger: FLAG_TRIGGER,
                            equalsAnswer: true,
                            equalsVariable: CHAT_PAIR_MESSAGE,
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l4-send-repeat', 1),
            code: chatL4SendRepeat,
        },
        // 3 おたがいに送ろう: シマネコが、メッセージ「シマネコのメッセージ」を受け取ったら「シマネコのメッセージ」の
        // センサーの値を言う（3-1 の「(変数) を言う」が「(センサーの値) を言う」になる）
        {
            id: 'chat-l4-both-ways',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('chat-l4-both-ways', 'task'),
            setup: { ...CHAT_L4_START, code: chatL4SendRepeat },
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                control: ['control_forever'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
                looks: ['looks_say'],
                // 拡張機能のカテゴリはパレットを絞っても全部出る（make-toolbox-xml）。ここは使うブロックの記録
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: chatL4PairPartner(),
            steps: withDiagramFirst('chat-l4-both-ways', [
                connectStep(),
                roleStep(),
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `when_receive("${w.newMessage}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL4Code((w) => `when_receive("${w.partnerMessage}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) => `when_receive("${w.partnerMessage}") do\n  say("${w.sayHello}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4ReceiveSay },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l4-both-ways', 2),
            // 旗のスクリプトで自分のメッセージを送った（4-2 の答えのまま）＋ 相手のメッセージを受け取ったスクリプトで、
            // 相手のメッセージの名前の `meshV2_getSensorValue` と「言う」が動いた ＋ そのスクリプトで言った文字が、
            // ほかのノード（練習相手・ペアの相手）から届いた値だった（remoteValue）。自分のメッセージのセンサーの値・
            // 自分の変数を言うプログラムは、相手と同じ文字でない限り通らない
            taskParts: [
                // 自分から送ることは文に無いので、求めない
                {
                    words: {
                        ja: 'メッセージ「シマネコのメッセージ」を受け取ったら',
                        'ja-Hira': 'メッセージ「シマネコのメッセージ」を うけとったら',
                        en: 'When it receives the message "shimacat_message"',
                    },
                    waitsForPartner: true,
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_PAIR_MESSAGE), blocks: [] }],
                },
                {
                    words: {
                        ja: '「シマネコのメッセージ」のセンサーの値を言う',
                        'ja-Hira': '「シマネコのメッセージ」の センサーの あたいを いう',
                        en: 'it says the sensor value of "shimacat_message"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: fromPartner(CHAT_PAIR_MESSAGE),
                            blocks: [
                                { opcode: 'meshV2_getSensorValue', args: { NAME: CHAT_PAIR_MESSAGE_NAME } },
                                { opcode: SAY_OPCODES },
                            ],
                        },
                        { type: 'said', trigger: fromPartner(CHAT_PAIR_MESSAGE), text: /\S/, remoteValue: true },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l4-both-ways', 1),
            code: chatL4SendRepeat,
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4ReceiveSay }],
        },
        // 4 グループチャットにしよう: みんなで 1 つの変数・メッセージ「メッセージ」を使う形（最初から入っている）に、
        // はじめに名前を聞いて変数「なまえ」に入れ、「なまえ：メッセージ」の形で送るようにする
        {
            id: 'chat-l4-group',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.OPERATORS },
            task: challengeMessage('chat-l4-group', 'task'),
            setup: {
                ...CHAT_L4_START,
                code: chatL4GroupStart,
                spriteCodes: [{ sprite: 'Shimacat', code: chatL4GroupReceive }],
            },
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                control: ['control_forever'],
                sensing: [chatL4AskBlock('askName'), 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
                operators: [{ opcode: 'operator_join', inputs: { STRING2: chatL4Text('colon') } }],
                looks: ['looks_say'],
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: {
                name: chatL4Text('partner'),
                buttons: [
                    ['asShimacat', 'shimacatHello'],
                    ['asMimi', 'mimiHello'],
                ].map(([label, value]) => ({
                    label: chatL4Text(label),
                    set: { variable: chatL4Text('group'), value: chatL4Text(value) },
                    broadcast: chatL4Text('group'),
                })),
                replies: [],
            },
            steps: withDiagramFirst('chat-l4-group', [
                connectStep('group'),
                // 最初から入っているプログラムを、1 つずつ見る（スプライトをえらぶと、スクリプトエリアに出る）
                { target: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) => `when_flag_clicked do\n  ask("${w.askName}")\n  ask("${w.ask}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PALETTE },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `ask("${w.askName}")\n${w.nv} = 0\nask("${w.ask}")\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `${w.nv} = answer\n`) },
                // 「なまえ」が文字の変数だと分からないと「+」が足し算の絵になるので、中に入れる形は `#{}` で書く
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `${w.nv} + "${w.colon}"\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `"#{${w.nv}}#{"${w.apple}" + "${w.colon}"}"\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `"#{${w.nv}}${w.colon}#{answer}"\n`) },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL4Code((w) => `${w.gv} = "#{${w.nv}}${w.colon}#{answer}"\n`),
                },
                // 「できた！」が出るとパネルが隠れるので、パネルで試すページを先にする
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('chat-l4-group', 3),
            // 旗のスクリプトで、変数「なまえ」に入れ、つなぐが 2 回動き、メッセージ「メッセージ」を送った ＋ 「なまえ」に
            // 入力した答えが入っている ＋ 変数「メッセージ」（すべてのスプライト用）が「：」を含み、「なまえ」の値を含む。
            // 名前を聞かずに決まった名前をつなぐ・「：」を入れないプログラムは通らない
            taskParts: [
                // 名前の変数は相手に届かなくてよいので、名前を問わない（送る変数「メッセージ」のほかの、答えの入った変数）
                {
                    words: {
                        ja: '「名前は？」と聞いて変数「なまえ」に入れ',
                        'ja-Hira': '「なまえは？」と きいて へんすう「なまえ」に いれ',
                        en: 'ask "What is your name?", put the answer into the variable "name"',
                    },
                    goal: [SETS_AFTER_ASKING, { type: 'variable', fromAnswer: true, except: CHAT_GROUP_MESSAGE }],
                },
                {
                    words: {
                        ja: '「なまえ：メッセージ」の形で送ろう',
                        'ja-Hira': '「なまえ：メッセージ」の かたちで おくろう',
                        en: 'send in the form "name: message"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [
                                { opcode: 'operator_join', count: 2 },
                                { opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: CHAT_GROUP_MESSAGE_NAME } },
                            ],
                        },
                        {
                            type: 'variable',
                            name: CHAT_GROUP_MESSAGE,
                            target: 'stage',
                            // 「：」のあとに文字がある（名前と「：」だけを送るプログラムを通さない）
                            value: /[：:]\s*\S/,
                            includesVariable: true,
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l4-group', 1),
            code: chatL4Group,
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4GroupReceive }],
        },
        // 5 ダイレクトメッセージを送ろう: メッセージを入れたあと「だれに送る？」と聞いて変数「あてさき」に入れてから送る。
        // シマネコは、あてさき（センサーの値）が自分の名前と同じときだけ言う
        {
            id: 'chat-l4-dm',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.CONTROL },
            task: challengeMessage('chat-l4-dm', 'task'),
            setup: {
                ...CHAT_L4_START,
                code: chatL4Group,
                spriteCodes: [{ sprite: 'Shimacat', code: chatL4GroupReceive }],
            },
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                control: ['control_forever', 'control_if'],
                sensing: [chatL4AskBlock('askTo'), 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
                operators: ['operator_join', 'operator_equals'],
                looks: ['looks_say'],
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: {
                name: chatL4Text('partner'),
                buttons: [
                    {
                        label: chatL4Text('dmYou'),
                        set: [
                            // 押したときの生徒の名前（変数「なまえ」。判定が通す「名前」「name」でもよい）。まだ名前を
                            // 入れていなければ送らず、パネルに「先に入れよう」と出す（空のあて先で送ると、押しても何も
                            // 起きないように見える）
                            {
                                variable: chatL4Text('to'),
                                value: {
                                    fromVariable: chatL4Text('nameVar'),
                                    orVariables: {
                                        ja: ['名前', 'name'],
                                        'ja-Hira': ['name'],
                                        en: ['なまえ', '名前'],
                                    },
                                    required: true,
                                },
                            },
                            { variable: chatL4Text('group'), value: chatL4Text('secret') },
                        ],
                        broadcast: chatL4Text('group'),
                    },
                    {
                        label: chatL4Text('dmMimi'),
                        set: [
                            { variable: chatL4Text('to'), value: chatL4Text('mimi') },
                            { variable: chatL4Text('group'), value: chatL4Text('mimiOnly') },
                        ],
                        broadcast: chatL4Text('group'),
                    },
                ],
                replies: [],
            },
            steps: withDiagramFirst('chat-l4-dm', [
                connectStep('group'),
                // 最初から入っている 4-4 の答え。2 つのスプライトのプログラムの話なので、絵は描かずに文で書く
                { target: HINT_TARGETS.SPRITE_LIST },
                // 置く先のプログラムを大きな吹き出しが隠さないよう、えらぶことと置くことを分ける
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `${w.gv} = ${w.nv} + "${w.colon}" + answer\nask("${w.askTo}")\n`),
                },
                { target: HINT_TARGETS.PALETTE },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `ask("${w.askTo}")\n${w.tv} = 0\nbroadcast("${w.group}")\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL4Code((w) => `${w.tv} = answer\n`) },
                // すぐ下に入れると、「言う」が「もし」の口に入る。条件の `false` は空の穴として描く
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code(
                        (w) =>
                            `when_receive("${w.group}") do\n  if false\n    say(mesh.sensor_value("${w.group}"))\n  end\nend\n`,
                    ),
                },
                // 右の 50 は、パレットの初期値
                { target: HINT_TARGETS.PALETTE, blocks: 'if "" == 50\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `if mesh.sensor_value("${w.to}") == 50\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL4Code((w) => `if mesh.sensor_value("${w.to}") == ${w.nv}\nend\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
                { target: HINT_TARGETS.STAGE },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
            ]),
            debug: debugTips('chat-l4-dm', 2),
            // 旗のスクリプトで変数「あてさき」に入れて「メッセージ」を送った ＋ 「あてさき」がすべてのスプライト用で、
            // 入力した答えが入っている ＋ 「メッセージ」を受け取ったスクリプトで、もし・=・「あてさき」のセンサーの値・
            // 変数「なまえ」・言う が動いた ＋ そのスクリプトで、ほかのノードから届いたメッセージを言った（自分あての DM が
            // 届いて表示した）。あてさきを見ずに全部言うプログラム（もし が無い）、自分の「あてさき」の変数と比べる
            // プログラム、ほかの人あての DM だけでは通らない
            taskParts: [
                {
                    words: {
                        ja: '「だれに送る？」と聞いて、答えを変数「あてさき」に入れてから送る',
                        'ja-Hira': '「だれに おくる？」と きいて、こたえを へんすう「あてさき」に いれてから おくる',
                        en: 'ask "Send to whom?" and put the answer into the variable "to" before broadcasting',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [
                                { opcode: 'data_setvariableto', args: { VARIABLE: CHAT_TO_VARIABLE_NAME } },
                                { opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: CHAT_GROUP_MESSAGE_NAME } },
                            ],
                        },
                        { type: 'variable', name: CHAT_TO_VARIABLE, target: 'stage', fromAnswer: true },
                    ],
                },
                {
                    words: {
                        ja: '「あてさき」のセンサーの値が自分の名前（変数「なまえ」）と同じときだけ言う',
                        'ja-Hira':
                            '「あてさき」の センサーの あたいが じぶんの なまえ（へんすう「なまえ」）と おなじ ときだけ いう',
                        en: 'says it only when the sensor value of "to" is the same as its own name (the variable "name")',
                    },
                    waitsForPartner: true,
                    goal: [
                        {
                            type: 'uses',
                            trigger: { hat: 'event_whenbroadcastreceived', message: CHAT_GROUP_MESSAGE },
                            blocks: [
                                { opcode: IF_OPCODES },
                                'operator_equals',
                                { opcode: 'meshV2_getSensorValue', args: { NAME: CHAT_TO_VARIABLE_NAME } },
                                // 名前は、練習相手が「あなたに DM」のあて先に使う
                                { opcode: 'data_variable', args: { VARIABLE: CHAT_NAME_VARIABLE_NAME } },
                                { opcode: SAY_OPCODES },
                            ],
                        },
                        {
                            type: 'said',
                            trigger: { hat: 'event_whenbroadcastreceived', message: CHAT_GROUP_MESSAGE },
                            text: /[：:]/,
                            remoteValue: true,
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l4-dm', 0),
            code: chatL4Dm,
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4DmReceive }],
        },
    ],
});

// レッスン 5「チャットを改良しよう」（#1645）: 改良のテーマを 1 つずつチャレンジにする（通知と既読・NG ワード・時間で
// 自動返信・合言葉・スタンプ）。どのテーマも 4-3 の答え（シマラビの役の 2 人のチャット）を setup で入れて始め、
// 最低限の機能を足すところまでを「できた」にする（その先の工夫は判定せず、提出した作品で先生が見る）。レッスンの ✓ は
// テーマを 1 つ「できた」にすればつく（checkCount: 1・#1616 の Q17）。メッシュで相手に届く名前は、レッスン 4 と
// 同じく ja と ja-Hira で同じ（漢字を使わない形）。en は別の名前
const CHAT_L5_WORDS = {
    ja: {
        ...CHAT_L4_WORDS.ja,
        talk: '発言する',
        question: '明日の持ち物は？',
        myRead: 'シマラビがよんだ',
        partnerRead: 'シマネコがよんだ',
        markRead: '既読にする',
        read: '既読',
        meow: 'Meow',
        ng: '$NGワード',
        ngWords: ['ばか', 'きらい'],
        cannotSend: 'その言葉は送れません',
        autoReply: 'もう寝ています。朝に返事します',
        askPassword: '合言葉は？',
        password: 'もみじ',
        wrongPassword: '合言葉がちがいます',
        myStamp: 'シマラビのスタンプ',
        partnerStamp: 'シマネコのスタンプ',
        sendStamp: 'スタンプを送る',
        // 「〜が含まれる」のパレットの初期値（置いたばかりのブロックの絵）
        thing: 'なにか',
    },
    'ja-Hira': {
        ...CHAT_L4_WORDS['ja-Hira'],
        talk: 'はつげんする',
        question: 'あしたの もちものは？',
        myRead: 'シマラビがよんだ',
        partnerRead: 'シマネコがよんだ',
        markRead: 'きどくにする',
        read: 'きどく',
        meow: 'Meow',
        ng: '$NGワード',
        ngWords: ['ばか', 'きらい'],
        cannotSend: 'その ことばは おくれません',
        autoReply: 'もう ねています。あさに へんじします',
        askPassword: 'あいことばは？',
        password: 'もみじ',
        wrongPassword: 'あいことばが ちがいます',
        myStamp: 'シマラビのスタンプ',
        partnerStamp: 'シマネコのスタンプ',
        sendStamp: 'スタンプを おくる',
        // 「〜が含まれる」のパレットの初期値（置いたばかりのブロックの絵）
        thing: 'なにか',
    },
    en: {
        ...CHAT_L4_WORDS.en,
        talk: 'Say something',
        question: 'What should I bring tomorrow?',
        myRead: 'shimaraby_read',
        partnerRead: 'shimacat_read',
        markRead: 'Mark as read',
        read: 'Read',
        meow: 'Meow',
        ng: '$ng_words',
        ngWords: ['stupid', 'idiot'],
        cannotSend: "You can't send that word",
        autoReply: 'I am sleeping now. I will reply in the morning',
        askPassword: 'Password?',
        password: 'maple',
        wrongPassword: 'Wrong password',
        myStamp: 'shimaraby_stamp',
        partnerStamp: 'shimacat_stamp',
        sendStamp: 'Send a stamp',
        // 「〜が含まれる」のパレットの初期値（置いたばかりのブロックの絵）
        thing: 'thing',
    },
};
const chatL5Code = (make) =>
    Object.fromEntries(Object.entries(CHAT_L5_WORDS).map(([locale, words]) => [locale, make(words)]));
const chatL5Text = (key) =>
    Object.fromEntries(Object.entries(CHAT_L5_WORDS).map(([locale, words]) => [locale, words[key]]));
const chatL5AskBlock = (key) => ({ opcode: 'sensing_askandwait', inputs: { QUESTION: chatL5Text(key) } });
// どの locale の値でも（判定の名前・文字は、locale をまたいだ作品のためにどれでも通す）
const chatL5Values = (key) => [...new Set(Object.values(CHAT_L5_WORDS).flatMap((words) => [].concat(words[key])))];
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anyOf = (values) => values.map(escapeRegExp).join('|');

// 土台（4-3 の答え）: シマラビが聞いて送り、シマネコが相手のメッセージを言う
const CHAT_L5_BASE = {
    ...CHAT_L4_START,
    code: chatL4SendRepeat,
    spriteCodes: [{ sprite: 'Shimacat', code: chatL4ReceiveSay }],
};
// 練習相手は 4-1〜4-3 と同じ（テーマで書きかえるものだけ変える）
const chatL5Partner = (change = {}) => ({ ...chatL4PairPartner(), ...change });
const CHAT_READ_MESSAGE = chatL5Values('myRead').concat(chatL5Values('partnerRead'));
const CHAT_STAMP_MESSAGE = chatL5Values('myStamp').concat(chatL5Values('partnerStamp'));
// 5-1・5-5 の、押したスクリプトで自分の合図を送った。役の自分の名前か、相手の名前でも、それを自分の作品で受け取って
// いなければよい（役を選ばずに、名前を入れかえて作った作品）。自分の名前を送ったあとで、相手の名前を送って自分で受け取る
// 形に変えたら「まだ」に戻す。相手の合図がもう届いていれば、どちらの名前でもよい（#5934）
const sendsMine = (mine, theirs) => {
    const goalFor = (own, other) => {
        const names = [...chatL5Values(own), ...chatL5Values(other)];
        const sends = (values) => ({
            type: 'uses',
            trigger: CLICK_TRIGGER,
            blocks: [{ opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: messageMatcher(values) } }],
        });
        const notEchoed = { type: 'notEchoed', message: chatL5Values(other), from: names };
        return [
            {
                type: 'anyOf',
                options: [
                    [sends(chatL5Values(own)), { ...notEchoed, sending: true }],
                    [sends(names), notEchoed],
                ],
            },
        ];
    };
    return { goal: goalFor(mine, theirs), goalAsShimacat: goalFor(theirs, mine) };
};
// 5-2・5-4 で、送ったメッセージが NG ワード・合言葉ではない（入力したふつうの言葉が届いた）
const notOneOf = (values) => new RegExp(`^(?!(${anyOf(values)})$)`, 'i');
const oneOf = (values) => new RegExp(`^(${anyOf(values)})$`, 'i');

// いちばん新しい旗のスクリプトの実行で、自分のメッセージの変数をこの値にしていない（`uses` の `not`。
// 直して旗を押し直せば通る）
const neverSets = (value) => ({
    type: 'uses',
    not: true,
    trigger: { hat: 'event_whenflagclicked' },
    blocks: [{ opcode: 'data_setvariableto', args: { VARIABLE: CHAT_PAIR_MESSAGE_NAME, VALUE: value } }],
});

// 5-4 の、合言葉がちがうときの言葉
const CHAT_WRONG_PASSWORD = /ちがいます|wrong/i;
// 5-4 を「もし」1 つで作った（チャットの下に注意を置く・注意して止める）。1 つだけでは、確かめずに注意する作品と区別が
// つかないので、両方の合言葉を試した結果で見る:
// 正しい合言葉では、注意せずに送って次を聞いた ＋ ちがう合言葉では、注意して、送らずに終わった
const ONE_IF_CHECKS_PASSWORD = [
    {
        type: 'uses',
        trigger: FLAG_TRIGGER,
        blocks: ['control_if'],
        firstAnswer: oneOf(chatL5Values('password')),
        sequence: [chatL4SendBlock(1), 'sensing_askandwait'],
        without: [{ opcode: SAY_OPCODES, args: { MESSAGE: CHAT_WRONG_PASSWORD } }],
    },
    {
        type: 'uses',
        trigger: FLAG_TRIGGER,
        blocks: ['control_if', { opcode: SAY_OPCODES, args: { MESSAGE: CHAT_WRONG_PASSWORD } }],
        together: true,
        firstAnswer: notOneOf(chatL5Values('password')),
        without: [chatL4SendBlock(1)],
        ended: true,
    },
];

// 5-1 の答え（足す分）
const chatL5ReadReceive = chatL5Code(
    (w) =>
        `when_receive("${w.partnerMessage}") do\n  say(mesh.sensor_value("${w.partnerMessage}"))\n` +
        `  play("${w.meow}")\nend\n\nwhen_clicked do\n  broadcast("${w.myRead}")\nend\n`,
);
const chatL5ReadSay = chatL5Code((w) => `when_receive("${w.partnerRead}") do\n  say("${w.read}", 2)\nend\n`);
// 5-2 の答え（シマラビの「ずっと」の中を、もし〜なら でなければ にする）
const chatL5Ng = chatL5Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.ask}")\n  loop do\n    if ${w.ng}.include?(answer)\n` +
        `      say("${w.cannotSend}", 2)\n    else\n      ${w.v} = answer\n      broadcast("${w.message}")\n` +
        `    end\n    ask(${w.v})\n  end\nend\n`,
);
// 5-2 の準備: ステージの旗で、リスト「NGワード」を空にして 2 つの言葉を入れる
const chatL5NgStage = chatL5Code(
    (w) =>
        `when_flag_clicked do\n  ${w.ng}.clear\n${w.ngWords.map((word) => `  ${w.ng}.push("${word}")\n`).join('')}end\n`,
);
// 5-3 の答え（シマラビに足す）
const chatL5AutoReply = chatL5Code(
    (w) =>
        `when_receive("${w.partnerMessage}") do\n  if Time.now.hour > 21\n    ${w.v} = "${w.autoReply}"\n` +
        `    broadcast("${w.message}")\n  end\nend\n`,
);
// 5-4 の答え（シマラビ）
const chatL5Password = chatL5Code(
    (w) =>
        `when_flag_clicked do\n  ask("${w.askPassword}")\n  if answer == "${w.password}"\n    ask("${w.ask}")\n` +
        `    loop do\n      ${w.v} = answer\n      broadcast("${w.message}")\n      ask(${w.v})\n    end\n` +
        `  else\n    say("${w.wrongPassword}", 2)\n  end\nend\n`,
);
// 5-5 の答え（足す分）
const chatL5StampSend = chatL5Code((w) => `when_clicked do\n  broadcast("${w.myStamp}")\nend\n`);
const chatL5StampReceive = chatL5Code(
    (w) =>
        `when_receive("${w.partnerStamp}") do\n  switch_costume("shimacat-b")\n  sleep(2)\n` +
        `  switch_costume("shimacat-a")\nend\n`,
);
// 土台のプログラムに足したもの（locale ごとに 2 つの Ruby をつなぐ）
const joinCode = (...codes) =>
    Object.fromEntries(Object.keys(CHAT_L5_WORDS).map((locale) => [locale, codes.map((c) => c[locale]).join('\n')]));

const chatLesson5 = defineLesson({
    id: 'chat-l5',
    // テーマは生徒が選ぶので、1 つ「できた」でレッスンの ✓（#1616 の Q17）
    checkCount: 1,
    challenges: [
        // 1 通知と既読: 相手のメッセージが届いたらシマネコが音を鳴らし、シマネコを押すと「シマラビがよんだ」を送る。
        // シマラビは「シマネコがよんだ」を受け取ったら「既読」と言う
        {
            id: 'chat-l5-read-receipt',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.SOUND },
            task: challengeMessage('chat-l5-read-receipt', 'task'),
            setup: CHAT_L5_BASE,
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: [
                    'event_whenflagclicked',
                    'event_whenbroadcastreceived',
                    'event_whenthisspriteclicked',
                    'event_broadcast',
                ],
                sound: ['sound_play'],
                // 変数のカテゴリはこの絞りで出す（最初から入っている 4-3 のプログラムが使う）
                data: ['data_setvariableto', 'data_variable'],
                looks: [
                    'looks_say',
                    { opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL5Text('read'), SECS: 2 } },
                ],
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: chatL5Partner({
                buttons: [
                    {
                        label: chatL5Text('talk'),
                        set: { variable: chatL5Text('partnerMessage'), value: chatL5Text('question') },
                        broadcast: chatL5Text('partnerMessage'),
                    },
                    { label: chatL5Text('markRead'), broadcast: chatL5Text('partnerRead') },
                ],
            }),
            steps: withDiagramFirst('chat-l5-read-receipt', [
                connectStep(),
                roleStep(),
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) =>
                            `when_receive("${w.partnerMessage}") do\n  say(mesh.sensor_value("${w.partnerMessage}"))\n  play("${w.meow}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_clicked do\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `when_clicked do\n  broadcast("${w.myRead}")\nend\n`),
                },
                // 置いたときの ▼ は、もうある「シマネコのメッセージ」（名前は次のページで作る）
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerMessage}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerRead}") do\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL5ReadSay },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
                // 押したことも判定（goal）に要るので、「既読」の前に 1 ページにする
                { target: HINT_TARGETS.STAGE },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
            ]),
            debug: debugTips('chat-l5-read-receipt', 2),
            // 相手のメッセージを受け取ったスクリプトで音を鳴らした ＋ 押したスクリプトで既読の合図を送った ＋ 相手から届いた
            // 既読の合図を受け取ったスクリプトで「既読」と言った。押して送る名前と受け取る名前を同じにする（自分の画面だけで
            // 既読になる）プログラムは、自分で送った合図なので通らない
            taskParts: [
                {
                    words: {
                        ja: '相手のメッセージを言ったあと「Meow の音を鳴らす」',
                        'ja-Hira': 'あいての メッセージを いった あと「Meow の おとを ならす」',
                        en: 'plays the sound "Meow" after saying the message of the other side',
                    },
                    waitsForPartner: true,
                    goal: [
                        {
                            type: 'uses',
                            trigger: fromPartner(CHAT_PAIR_MESSAGE),
                            blocks: [{ opcode: ['sound_play', 'sound_playuntildone'] }],
                        },
                    ],
                },
                {
                    words: {
                        ja: 'シマネコを押したら',
                        'ja-Hira': 'シマネコを おしたら',
                        en: 'When Shimacat is clicked',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: 'メッセージ「シマラビがよんだ」を送り',
                        'ja-Hira': 'メッセージ「シマラビがよんだ」を おくり',
                        en: 'broadcasts the message "shimaraby_read"',
                    },
                    ...sendsMine('myRead', 'partnerRead'),
                },
                {
                    words: {
                        ja: '「シマネコがよんだ」を受け取ったら',
                        'ja-Hira': '「シマネコがよんだ」を うけとったら',
                        en: 'When Shimaraby receives "shimacat_read"',
                    },
                    waitsForPartner: true,
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_READ_MESSAGE), blocks: [] }],
                },
                {
                    words: {
                        ja: '「既読」と 2 秒言う',
                        'ja-Hira': '「きどく」と 2 びょう いう',
                        en: 'it says "Read" for 2 seconds',
                    },
                    goal: [
                        {
                            type: 'said',
                            trigger: fromPartner(CHAT_READ_MESSAGE),
                            text: new RegExp(anyOf(chatL5Values('read')), 'i'),
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l5-read-receipt', 0),
            code: joinCode(chatL4SendRepeat, chatL5ReadSay),
            spriteCodes: [{ sprite: 'Shimacat', code: chatL5ReadReceive }],
        },
        // 2 わるい言葉を送らせない（NG ワード）: 入力した言葉がリスト「NGワード」（ステージのプログラムで用意する）に
        // 入っていたら、送らずに注意する
        {
            id: 'chat-l5-ng-word',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.LISTS },
            task: challengeMessage('chat-l5-ng-word', 'task'),
            setup: { ...CHAT_L5_BASE, stageCode: chatL5NgStage },
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast'],
                control: ['control_forever', 'control_if_else'],
                sensing: [{ opcode: 'sensing_askandwait', inputs: { QUESTION: CHAT_ASK } }, 'sensing_answer'],
                // ステージのリストの準備（空にする・足す）も、変数のカテゴリに出す
                data: [
                    'data_setvariableto',
                    'data_variable',
                    'data_deletealloflist',
                    'data_addtolist',
                    'data_listcontainsitem',
                ],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL5Text('cannotSend'), SECS: 2 } }],
            },
            partner: chatL5Partner(),
            steps: withDiagramFirst('chat-l5-ng-word', [
                connectStep(),
                roleStep(),
                // 最初から入っている 4-3 の答え（シマラビが聞いて送り、シマネコが相手のメッセージを言う）。2 つの
                // スプライトのプログラムの話なので、絵は描かずに文で書く（1 つの吹き出しに 2 つは収まらない）
                { target: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.BACKDROP, blocks: chatL5NgStage },
                // 置く先のプログラムを大きな吹き出しが隠さないよう、えらぶことと置くことを分ける
                { target: HINT_TARGETS.SPRITE_LIST },
                // 「ずっと」の中のいちばん上に入れると、下の 3 つが「もし」の口に入る。次の 2 ページで、できあがりの形に動かす。
                // 条件の `false` は空の穴として描く
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) =>
                            `loop do\n  if false\n    ${w.v} = answer\n    broadcast("${w.message}")\n    ask(${w.v})\n  else\n  end\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL5Code(
                        (w) =>
                            `loop do\n  if false\n  else\n    ${w.v} = answer\n    broadcast("${w.message}")\n    ask(${w.v})\n  end\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL5Code(
                        (w) =>
                            `loop do\n  if false\n  else\n    ${w.v} = answer\n    broadcast("${w.message}")\n  end\n  ask(${w.v})\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `if ${w.ng}.include?("${w.thing}")\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `if ${w.ng}.include?(answer)\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) => `if ${w.ng}.include?(answer)\n  say("${w.cannotSend}", 2)\nelse\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l5-ng-word', 2),
            // 旗のスクリプトで「(NGワード) に (答え) が含まれる」「もし〜なら でなければ」「送る」が動いた ＋ NG ワードを入力
            // したときに旗のスクリプトで注意を言った ＋ 自分のメッセージの変数（ステージの変数）に、入力したふつうの言葉が
            // 入っている。「もし」の外で送る（注意してから送ってしまう）プログラムは「でなければ」が無いので通らない
            taskParts: [
                {
                    words: {
                        ja: '入力した言葉がリスト「NGワード」に入っていたら',
                        'ja-Hira': 'にゅうりょくした ことばが リスト「NGワード」に はいっていたら',
                        en: 'If the word you typed is in the list "ng_words"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: ['data_listcontainsitem'],
                        },
                    ],
                },
                {
                    words: {
                        ja: '送らずに「その言葉は送れません」と言おう',
                        'ja-Hira': 'おくらずに「その ことばは おくれません」と いおう',
                        en: 'do not send it and say "You can\'t send that word"',
                    },
                    goal: [
                        {
                            type: 'said',
                            trigger: FLAG_TRIGGER,
                            text: /送れません|おくれません|can't send|cannot send/i,
                            answer: oneOf(chatL5Values('ngWords')),
                        },
                        // 注意のあとに、また聞いた（注意を言っている途中では、このあと送ってしまうかが分からない）
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [{ opcode: 'sensing_askandwait', lastAfter: SAY_OPCODES }],
                        },
                        // いちばん新しい旗の実行で、NG ワードを自分のメッセージの変数に入れていない（注意したあとに
                        // 送ってしまうプログラムを通さない）
                        neverSets(oneOf(chatL5Values('ngWords'))),
                    ],
                },
                {
                    words: {
                        ja: '入っていなければ、今までどおり送る',
                        'ja-Hira': 'はいっていなければ、いままで どおり おくる',
                        en: 'If it is not, send it as before',
                    },
                    goal: [
                        // 「でなければ」の無い「もし」1 つだと、わるい言葉も送ってしまう
                        {
                            type: 'anyOf',
                            options: [
                                [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: ['control_if_else'] }],
                                [
                                    {
                                        type: 'uses',
                                        trigger: FLAG_TRIGGER,
                                        blocks: [{ opcode: 'control_if', count: 2 }, 'operator_not'],
                                    },
                                ],
                            ],
                        },
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: [
                                { opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: CHAT_PAIR_MESSAGE_NAME } },
                            ],
                        },
                        { ...CHAT_L4_SENT_ANSWER, value: notOneOf(chatL5Values('ngWords')) },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l5-ng-word', 0),
            code: chatL5Ng,
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4ReceiveSay }],
        },
        // 3 時間で自動返信する: 夜（現在の時が 21 より大きい）に相手のメッセージが届いたら、決まった文を自動で送り返す。
        // 昼に試すときは 21 を小さい数にして確かめる
        {
            id: 'chat-l5-auto-reply',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.SENSING },
            task: challengeMessage('chat-l5-auto-reply', 'task'),
            setup: CHAT_L5_BASE,
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_whenbroadcastreceived', 'event_broadcast'],
                control: ['control_if'],
                sensing: [{ opcode: 'sensing_current', fields: { CURRENTMENU: 'HOUR' } }],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 21 } }],
                data: [{ opcode: 'data_setvariableto', inputs: { VALUE: chatL5Text('autoReply') } }, 'data_variable'],
            },
            // 自動の返事（「とどいたよ」）は持たない。自動返信どうしが行き来し続けないように
            partner: chatL5Partner({ replies: [] }),
            steps: withDiagramFirst('chat-l5-auto-reply', [
                connectStep(),
                roleStep(),
                // 最初から入っている 4-3 の答え（シマラビが聞いて送り、シマネコが相手のメッセージを言う）。2 つの
                // スプライトのプログラムの話なので、絵は描かずに文で書く（1 つの吹き出しに 2 つは収まらない）
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerMessage}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerMessage}") do\n  if false\n  end\nend\n`),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'if "" > 21\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'if Time.now.hour > 21\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `if Time.now.hour > 21\n  ${w.v} = "${w.autoReply}"\nend\n`),
                },
                // 置いたときの ▼ は「シマネコのメッセージ」。次のページで自分のメッセージをえらぶ
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) =>
                            `if Time.now.hour > 21\n  ${w.v} = "${w.autoReply}"\n  broadcast("${w.partnerMessage}")\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL5Code(
                        (w) =>
                            `if Time.now.hour > 21\n  ${w.v} = "${w.autoReply}"\n  broadcast("${w.message}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: 'if Time.now.hour > 0\nend\n' },
                { target: HINT_TARGETS.PRACTICE_PARTNER },
            ]),
            debug: debugTips('chat-l5-auto-reply', 2),
            // 相手から届いたメッセージを受け取ったスクリプトで、もし・「現在の時」・比べる が動き、もしの中で自分のメッセージの
            // 変数に入れて送った（自動返信が送られた。昼は 21 を小さい数にして確かめる）。自分の送ったメッセージを受け取る
            // プログラムは、自分で送った合図なので通らない
            taskParts: [
                {
                    words: {
                        ja: '「シマネコのメッセージ」を受け取ったとき',
                        'ja-Hira': '「シマネコのメッセージ」を うけとったとき',
                        en: 'When Shimaraby receives "shimacat_message"',
                    },
                    waitsForPartner: true,
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_PAIR_MESSAGE), blocks: [] }],
                },
                {
                    words: {
                        ja: '現在の時が 21 より大きければ',
                        'ja-Hira': 'げんざいの じが 21 より おおきければ',
                        en: 'the current hour is greater than 21',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: fromPartner(CHAT_PAIR_MESSAGE),
                            blocks: [
                                { opcode: IF_OPCODES },
                                { opcode: 'sensing_current', args: { CURRENTMENU: 'HOUR' } },
                                { opcode: ['operator_gt', 'operator_lt'] },
                            ],
                        },
                    ],
                },
                {
                    words: {
                        ja: '変数「シマラビのメッセージ」を「もう寝ています。朝に返事します」にして',
                        'ja-Hira': 'へんすう「シマラビのメッセージ」を「もう ねています。あさに へんじします」にして',
                        en: 'set the variable "shimaraby_message" to "I am sleeping now. I will reply in the morning"',
                    },
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_PAIR_MESSAGE), blocks: [chatL4SetBlock(1)] }],
                },
                {
                    words: {
                        ja: 'メッセージ「シマラビのメッセージ」を送る',
                        'ja-Hira': 'メッセージ「シマラビのメッセージ」を おくる',
                        en: 'broadcast the message "shimaraby_message"',
                    },
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_PAIR_MESSAGE), blocks: [chatL4SendBlock(1)] }],
                },
            ],
            quiz: challengeQuiz('chat-l5-auto-reply', 0),
            code: joinCode(chatL4SendRepeat, chatL5AutoReply),
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4ReceiveSay }],
        },
        // 4 合言葉で入る（パスワード）: はじめに合言葉を聞き、合っていればチャットを始め、ちがえば注意する
        {
            id: 'chat-l5-password',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.OPERATORS },
            task: challengeMessage('chat-l5-password', 'task'),
            setup: CHAT_L5_BASE,
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast'],
                control: ['control_forever', 'control_if_else'],
                sensing: [chatL5AskBlock('askPassword'), 'sensing_answer'],
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: chatL5Text('password') } }],
                data: ['data_setvariableto', 'data_variable'],
                looks: [{ opcode: 'looks_sayforsecs', inputs: { MESSAGE: chatL5Text('wrongPassword'), SECS: 2 } }],
            },
            partner: chatL5Partner(),
            steps: withDiagramFirst('chat-l5-password', [
                connectStep(),
                roleStep(),
                // 最初から入っている 4-3 の答え（シマラビが聞いて送り、シマネコが相手のメッセージを言う）。2 つの
                // スプライトのプログラムの話なので、絵は描かずに文で書く（1 つの吹き出しに 2 つは収まらない）
                { target: HINT_TARGETS.SPRITE_LIST },
                // 置く先のプログラムを大きな吹き出しが隠さないよう、えらぶことと置くことを分ける
                { target: HINT_TARGETS.SPRITE_LIST },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) => `when_flag_clicked do\n  ask("${w.askPassword}")\n  ask("${w.ask}")\nend\n`,
                    ),
                },
                // すぐ下に入れると、下の 2 つが「もし」の口に入る。条件の `false` は空の穴として描く
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) =>
                            `ask("${w.askPassword}")\nif false\n  ask("${w.ask}")\n  loop do\n    ${w.v} = answer\n    broadcast("${w.message}")\n    ask(${w.v})\n  end\nelse\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL5Code((w) => `if "" == "${w.password}"\nelse\nend\n`) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `if answer == "${w.password}"\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) => `if answer == "${w.password}"\nelse\n  say("${w.wrongPassword}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
                { target: HINT_TARGETS.GREEN_FLAG },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l5-password', 2),
            // 旗のスクリプトで =・もし〜なら でなければ（か もし 2 つ。もし 1 つなら、両方の合言葉を試した結果）・送る が動いた ＋ 合言葉でない答えのときに旗のスクリプトで「ちがいます」
            // と言った ＋ 自分のメッセージの変数（ステージの変数）に、合言葉のあとに入力したメッセージ（合言葉ではない）が入って
            // いる。合言葉を確かめないプログラム、合言葉をそのまま送ってしまうプログラムは通らない
            taskParts: [
                {
                    words: {
                        ja: '緑の旗を押したら',
                        'ja-Hira': 'みどりのはたを おしたら',
                        en: 'When the Green Flag is clicked',
                    },
                    goal: [{ type: 'uses', trigger: FLAG_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: '答えが「もみじ」なら、これまでのチャットを始め',
                        'ja-Hira': 'こたえが「もみじ」なら、これまでの チャットを はじめ',
                        en: 'If the answer is "maple", start the chat as before',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: FLAG_TRIGGER,
                            blocks: ['operator_equals', chatL4SendBlock(1)],
                        },
                        { ...CHAT_L4_SENT_ANSWER, value: notOneOf(chatL5Values('password')) },
                        // いちばん新しい旗の実行で、合言葉を自分のメッセージの変数に入れていない（合言葉をそのまま
                        // 送ってしまうプログラムを通さない）
                        neverSets(oneOf(chatL5Values('password'))),
                    ],
                },
                {
                    words: {
                        ja: 'ちがえば「合言葉がちがいます」と言う',
                        'ja-Hira': 'ちがえば「あいことばが ちがいます」と いう',
                        en: 'If not, say "Wrong password"',
                    },
                    goal: [
                        eitherOf([branches(FLAG_TRIGGER)], ONE_IF_CHECKS_PASSWORD),
                        {
                            type: 'said',
                            trigger: FLAG_TRIGGER,
                            text: CHAT_WRONG_PASSWORD,
                            answer: notOneOf(chatL5Values('password')),
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l5-password', 0),
            code: chatL5Password,
            spriteCodes: [{ sprite: 'Shimacat', code: chatL4ReceiveSay }],
        },
        // 5 スタンプを送る（静止画）: シマラビを押すとメッセージ「シマラビのスタンプ」を送り、「シマネコのスタンプ」を
        // 受け取ったらシマネコのコスチュームを 2 秒かえる。変数は使わず、メッセージだけで送れる
        {
            id: 'chat-l5-stamp',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.LOOKS },
            task: challengeMessage('chat-l5-stamp', 'task'),
            setup: CHAT_L5_BASE,
            activityDiagram: true,
            roles: true,
            allowedBlocks: {
                event: [
                    'event_whenflagclicked',
                    'event_whenthisspriteclicked',
                    'event_broadcast',
                    'event_whenbroadcastreceived',
                ],
                control: [{ opcode: 'control_wait', inputs: { DURATION: 2 } }],
                looks: ['looks_switchcostumeto'],
                data: ['data_setvariableto', 'data_variable'],
            },
            partner: chatL5Partner({
                buttons: [{ label: chatL5Text('sendStamp'), broadcast: chatL5Text('partnerStamp') }],
                // 「とどいたよ」の返事も残す（相手からメッセージが届かないと、最初から入っている「シマネコのメッセージを
                // 受け取ったとき」が動かず、図でも送り手のいない受信になる）
                replies: [
                    ...chatL4PairPartner().replies,
                    { onBroadcast: chatL5Text('myStamp'), broadcast: chatL5Text('partnerStamp') },
                ],
            }),
            steps: withDiagramFirst('chat-l5-stamp', [
                connectStep(),
                roleStep(),
                {
                    target: HINT_TARGETS.PALETTE,
                    alsoTarget: HINT_TARGETS.SPRITE_LIST,
                    blocks: 'when_clicked do\nend\n',
                },
                { target: HINT_TARGETS.PALETTE, blocks: chatL5StampSend },
                // 置いたときの ▼ は、もうある「シマネコのメッセージ」（名前は次のページで作る）
                {
                    target: HINT_TARGETS.SPRITE_LIST,
                    alsoTarget: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerMessage}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: chatL5Code((w) => `when_receive("${w.partnerStamp}") do\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: chatL5Code(
                        (w) => `when_receive("${w.partnerStamp}") do\n  switch_costume("shimacat-b")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'switch_costume("shimacat-b")\nsleep(2)\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'switch_costume("shimacat-b")\nsleep(2)\nswitch_costume("shimacat-a")\n',
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('chat-l5-stamp', 2),
            // 押したスクリプトでスタンプのメッセージを送った ＋ 相手から届いたスタンプのメッセージを受け取ったスクリプトで、
            // ちがう 2 つのコスチュームにかえて、待った。押して送る名前と受け取る名前を同じにするプログラムは、自分で送った
            // 合図なので通らない
            taskParts: [
                {
                    words: {
                        ja: 'シマラビを押したら',
                        'ja-Hira': 'シマラビを おしたら',
                        en: 'When Shimaraby is clicked',
                    },
                    goal: [{ type: 'uses', trigger: CLICK_TRIGGER, blocks: [] }],
                },
                {
                    words: {
                        ja: 'メッセージ「シマラビのスタンプ」を送る',
                        'ja-Hira': 'メッセージ「シマラビのスタンプ」を おくる',
                        en: 'broadcast the message "shimaraby_stamp"',
                    },
                    ...sendsMine('myStamp', 'partnerStamp'),
                },
                {
                    words: {
                        ja: '「シマネコのスタンプ」を受け取ったら',
                        'ja-Hira': '「シマネコのスタンプ」を うけとったら',
                        en: 'When "shimacat_stamp" is received',
                    },
                    waitsForPartner: true,
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_STAMP_MESSAGE), blocks: [] }],
                },
                {
                    words: {
                        ja: 'シマネコのコスチュームを「shimacat-b」にして',
                        'ja-Hira': 'シマネコの コスチュームを「shimacat-b」に して',
                        en: 'switch the costume of Shimacat to "shimacat-b"',
                    },
                    goal: [
                        {
                            type: 'uses',
                            trigger: fromPartner(CHAT_STAMP_MESSAGE),
                            blocks: [{ opcode: CHANGE_COSTUME_OPCODES }],
                        },
                    ],
                },
                {
                    words: { ja: '2 秒待ち', 'ja-Hira': '2 びょう まち', en: 'wait 2 seconds' },
                    goal: [{ type: 'uses', trigger: fromPartner(CHAT_STAMP_MESSAGE), blocks: ['control_wait'] }],
                },
                {
                    words: {
                        ja: '「shimacat-a」にもどす',
                        'ja-Hira': '「shimacat-a」に もどす',
                        en: 'switch it back to "shimacat-a"',
                    },
                    // ちがう 2 つのコスチュームにかえた。「次のコスチュームにする」でもよい
                    goal: [
                        {
                            type: 'anyOf',
                            options: [
                                [
                                    {
                                        type: 'uses',
                                        trigger: fromPartner(CHAT_STAMP_MESSAGE),
                                        blocks: [{ opcode: 'looks_switchcostumeto', count: 2, distinct: 'COSTUME' }],
                                    },
                                ],
                                [
                                    {
                                        type: 'uses',
                                        trigger: fromPartner(CHAT_STAMP_MESSAGE),
                                        blocks: ['looks_nextcostume', { opcode: CHANGE_COSTUME_OPCODES, count: 2 }],
                                    },
                                ],
                            ],
                        },
                    ],
                },
            ],
            quiz: challengeQuiz('chat-l5-stamp', 1),
            code: joinCode(chatL4SendRepeat, chatL5StampSend),
            spriteCodes: [{ sprite: 'Shimacat', code: joinCode(chatL4ReceiveSay, chatL5StampReceive) }],
        },
    ],
});

// ===== コース「自動でセンサーとモーターでうごかそう」（中学 3 年・EPIC #2158）=====
// 計測・制御（D(3)）。アーテックロボの拡張機能（`smalrubotS1`。表示は「アーテックロボ」、Ruby は `studuino.`）の
// センサーの値を読み、LED・モーターを自動で動かす（docs/lessons/design.md の「中 3 のコース」）。実機が無ければ
// 拡張機能が練習用の基板を使う（パネルのスライダー・ボタンでセンサーの値を変える）。判定は拡張機能が出した命令と
// 読んだセンサーの値の記録（goal の boardCommand / sensorRead）で見て、実機でも練習用の基板でも同じに通す。
// 手元に無いセンサーの代わりにほかのセンサーを使ってもよいので、`whenSensor` にはセンサーの種類を書かない（#2158 Q7）。
// どのチャレンジも新しい作品から始め、ネコをロボット（ライブラリの Retro Robot）に置きかえる（setup.sprites・#2685）。
// 1-1 だけは生徒が拡張機能を足す（つなぎ方を覚える）
const CTRL_EXTENSION = 'smalrubotS1';
const CTRL_SPRITES = ['Retro Robot'];
const CTRL_START = { sprites: CTRL_SPRITES, extensions: [CTRL_EXTENSION] };
// 基準のセンサーは赤外線センサー（フォトリフレクタ）(A4)。授業では天井に向けて明るさセンサーとしても使い、明るいと
// 小さく（30 くらい）、暗いと大きい（300 くらい）。光センサー (A6) を入れている学校が少ないので、光センサーは代わりに
// 使ってよいセンサーにまわす（#2674）。拡張機能の値は基板の生の値（0〜1023）のまま
// 判定は、答えのさかい目（しきい値）250 より大きい／小さいで見る。練習用の基板でスライダーを 250 の前後に動かせば
// 通る。教室で決めたさかい目でも、それより十分小さい値と大きい値で試せば通る（判定は「そうした命令が 1 度でもあった」を見る）
// 明るさは向きがセンサーで逆になる: 赤外線センサー（とほかのアナログのセンサー）は暗い＝大きい、光センサーは暗い＝
// 小さい。どちらで試しても通すので、`whenSensor` はポートで分けた 2 つのどれかに合えばよい（#2158 Q7）
const CTRL_LIGHT_PORT = 'A6';
const CTRL_ANALOG_PORTS = ['A4', 'A5', 'A7'];
const CTRL_DARK = [
    { port: CTRL_ANALOG_PORTS, value: { gt: 250 } },
    { port: CTRL_LIGHT_PORT, value: { lt: 250 } },
];
const CTRL_BRIGHT = [
    { port: CTRL_ANALOG_PORTS, value: { lte: 250 } },
    { port: CTRL_LIGHT_PORT, value: { gte: 250 } },
];
// 近さ（赤外線センサーの値が大きい＝近い）。代わりのセンサーでも同じ向き（光センサーなら明るくするとつく）
const CTRL_NEAR = { value: { gt: 250 } };
const CTRL_FAR = { value: { lte: 250 } };
// locale ごとの名前。変数の名前は ja-Hira が漢字を使わない・en は英語。判定はどの名前でも通す
const CTRL_WORDS = {
    ja: { v: '$明るさ', dark: '暗い', bright: '明るい' },
    'ja-Hira': { v: '$あかるさ', dark: 'くらい', bright: 'あかるい' },
    en: { v: '$brightness', dark: 'dark', bright: 'bright' },
};
const ctrlCode = (make) =>
    Object.fromEntries(Object.entries(CTRL_WORDS).map(([locale, words]) => [locale, make(words)]));
const ctrlText = (key) =>
    Object.fromEntries(Object.entries(CTRL_WORDS).map(([locale, words]) => [locale, words[key]]));
const CTRL_BRIGHTNESS_VARIABLE = ['明るさ', 'あかるさ', 'brightness'];
const CTRL_BRIGHTNESS_NAME = new RegExp(`^(${CTRL_BRIGHTNESS_VARIABLE.join('|')})$`);
const CTRL_DARK_TEXT = /^(暗い|くらい|dark)$/i;
const CTRL_BRIGHT_TEXT = /^(明るい|あかるい|bright)$/i;
// 拡張機能のブロックの opcode（拡張機能の id が前に付く）
const studuinoOpcode = (name) => `${CTRL_EXTENSION}_${name}`;
const CTRL_SENSOR = studuinoOpcode('getSensorValue');
const CTRL_LED_ON = studuinoOpcode('turnLedOn');
const CTRL_LED_OFF = studuinoOpcode('turnLedOff');

// レッスン 0「始める前に」（#2359・決定ページ C6）: じゅんびチェック。計測と制御だけをやる学校もあるので、このコースにも
// 付ける（チャットのコースと同じ作り・#2299）。土台（コースの `baseChallenges`）は「きょうからプログラマー」のうち、このコースで
// いつも使う 4 つ: 旗で動かす（どこでしょう？）・くり返し（1-4）・もし（2-1）・変数（3-1）。問いのプログラムは土台のチャレンジの
// 答えと同じネコ（ステージ）のプログラム。コースの数には入れない（`warmup`）
const CTRL_READINESS = 'ctrl-l0-readiness';
const ctrlLesson0 = defineLesson({
    id: 'ctrl-l0',
    warmup: true,
    challenges: [
        {
            id: CTRL_READINESS,
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage(CTRL_READINESS, 'task'),
            readinessCheck: {
                questions: [
                    // どこでしょう？（画面の場所の名前）: 旗のプログラムを動かすには、緑の旗を押す
                    readinessQuestion(
                        CTRL_READINESS,
                        'blocks-l0-where',
                        0,
                        'when_flag_clicked do\n  move(10)\nend\n',
                    ),
                    // くり返そう（1-4・ステージのプログラム）: 「3 回繰り返す」の中で背景を 2 回かえるので、6 回かわる
                    readinessQuestion(CTRL_READINESS, 'blocks-l1-repeat', 1, READINESS_REPEAT_BLOCKS),
                    // もし〜なら（2-1）: ずっと調べて、マウスがさわっているときは「もし」の中を言う
                    readinessQuestion(CTRL_READINESS, 'blocks-l1-if', 2, READINESS_IF_BLOCKS),
                    // 数えよう（3-1・変数）: 旗で 0 にもどし、押すたびに 1 ずつふやして言う
                    readinessQuestion(CTRL_READINESS, 'blocks-l1-count', 0, READINESS_COUNT_BLOCKS),
                ],
            },
            goal: [{ type: 'readinessCheck', count: 4 }],
        },
    ],
});

const ctrlLesson1 = defineLesson({
    id: 'ctrl-l1',
    challenges: [
        // 1 明るさをはかろう（第 2 時・課題②）: 拡張機能を足して基板とつなぎ（無ければ練習用の基板）、天井に向けた
        // 赤外線センサー (A4) の値を変数「明るさ」に入れて言い続ける。センサーの値が数になって画面に出る＝インタフェースが変えた
        {
            id: 'ctrl-l1-measure',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l1-measure', 'task'),
            // 拡張機能は子どもが足すので、ロボットへの置きかえだけ
            setup: { sprites: CTRL_SPRITES },
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever'],
                data: ['data_setvariableto', 'data_variable'],
                looks: ['looks_say'],
                // 拡張機能のカテゴリはパレットを絞っても全部出る（make-toolbox-xml）。ここは使うブロックの記録
                [CTRL_EXTENSION]: [CTRL_SENSOR],
            },
            steps: withDiagramFirst('ctrl-l1-measure', [
                // 拡張機能は子どもが足す（setup.extensions では入れない）。基板が無ければ接続の画面を閉じる
                { target: HINT_TARGETS.EXTENSION_BUTTON, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlCode((w) => `loop do\n  ${w.v} = studuino.sensor_value(:ir_a4)\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlCode((w) => `${w.v} = studuino.sensor_value(:ir_a4)\nsay(${w.v})\n`),
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l1-measure', 2),
            // 旗のスクリプトで、ずっと・センサーの値を変数に入れる・言うが動き、言った値が 2 種類以上（手をかざす・
            // スライダーを動かすと値が変わる）。センサーの種類はしばらない（赤外線センサーが無ければほかのセンサーでよい）
            goal: [
                { type: 'extension', id: CTRL_EXTENSION },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        { opcode: 'data_setvariableto', args: { VARIABLE: CTRL_BRIGHTNESS_NAME } },
                        CTRL_SENSOR,
                        { opcode: 'looks_say', distinct: 'MESSAGE', count: 2 },
                    ],
                },
                { type: 'sensorRead' },
            ],
            quiz: challengeQuiz('ctrl-l1-measure', 1),
            code: ctrlCode(
                (w) =>
                    `when_flag_clicked do\n  loop do\n    ${w.v} = studuino.sensor_value(:ir_a4)\n` +
                    `    say(${w.v})\n  end\nend\n`,
            ),
        },
        // 2 LED を点滅させよう（課題③）: LED (A0) を 1 秒ごとにつけたり消したりする。LED は仕事を行う部分
        {
            id: 'ctrl-l1-blink',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l1-blink', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', { opcode: 'control_wait', inputs: { DURATION: 1 } }],
                [CTRL_EXTENSION]: [CTRL_LED_ON, CTRL_LED_OFF],
            },
            steps: withDiagramFirst('ctrl-l1-blink', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'loop do\n  studuino.turn_led_on(:left)\n  sleep(1)\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'studuino.turn_led_on(:left)\nsleep(1)\nstuduino.turn_led_off(:left)\nsleep(1)\n',
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ctrl-l1-blink', 2),
            // 旗のスクリプトの「ずっと」の中で、LED をつける・消すが 2 回ずつ動いた（点滅を 2 回見た）
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    together: true,
                    blocks: [
                        'control_forever',
                        'control_wait',
                        { opcode: CTRL_LED_ON, count: 2 },
                        { opcode: CTRL_LED_OFF, count: 2 },
                    ],
                },
                { type: 'boardCommand', kind: 'led', value: 'on' },
                { type: 'boardCommand', kind: 'led', value: 'off' },
            ],
            quiz: challengeQuiz('ctrl-l1-blink', 1),
            code:
                'when_flag_clicked do\n  loop do\n    studuino.turn_led_on(:left)\n    sleep(1)\n' +
                '    studuino.turn_led_off(:left)\n    sleep(1)\n  end\nend\n',
        },
        // 3 タッチセンサーで LED をつけよう: 押しているあいだだけ LED をつける。タッチセンサーは押すと 0、
        // はなすと 1（とびとびの値＝デジタル）
        {
            id: 'ctrl-l1-touch-led',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l1-touch-led', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: 0 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            steps: withDiagramFirst('ctrl-l1-touch-led', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                // `false` は空の穴、中身の無い `else` も「でなければ」のまま描く（blocks-l1-if と同じ）
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  if false\n  else\n  end\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:touch) == 0\nelse\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:touch) == 0\n  studuino.turn_led_on(:left)\n' +
                        'else\n  studuino.turn_led_off(:left)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l1-touch-led', 2),
            // センサーの値が 0（押した）のときに LED をつけ、1 以上（はなした）のときに消した。どのセンサーで
            // 試してもよい（スライダーを 0 にしても「押した」と同じ）
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', 'control_if_else', CTRL_SENSOR],
                },
                { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: { value: 0 } },
                { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: { value: { gte: 1 } } },
            ],
            quiz: challengeQuiz('ctrl-l1-touch-led', 1),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:touch) == 0\n' +
                '      studuino.turn_led_on(:left)\n    else\n      studuino.turn_led_off(:left)\n    end\n' +
                '  end\nend\n',
        },
        // 4 さかい目を決めよう: 赤外線センサー (A4) の値がさかい目（250）より大きければ「暗い」、そうでなければ「明るい」と
        // 言う。さかい目は教室で測って決める（判定は言い分けたことを見る。値そのものは見ない）
        {
            id: 'ctrl-l1-threshold',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('ctrl-l1-threshold', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                looks: [
                    { opcode: 'looks_say', inputs: { MESSAGE: ctrlText('dark') } },
                    { opcode: 'looks_say', inputs: { MESSAGE: ctrlText('bright') } },
                ],
                [CTRL_EXTENSION]: [CTRL_SENSOR],
            },
            steps: withDiagramFirst('ctrl-l1-threshold', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  loop do\n  end\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'loop do\n  if false\n  else\n  end\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:ir_a4) > 250\nelse\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: ctrlCode(
                        (w) =>
                            `if studuino.sensor_value(:ir_a4) > 250\n  say("${w.dark}")\n` +
                            `else\n  say("${w.bright}")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l1-threshold', 2),
            // 旗のスクリプトで、センサーの値を比べて（「<」か「>」）分岐し、「暗い」と「明るい」の両方を言った
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if_else',
                        CTRL_SENSOR,
                        { opcode: ['operator_lt', 'operator_gt'] },
                    ],
                },
                { type: 'said', text: CTRL_DARK_TEXT },
                { type: 'said', text: CTRL_BRIGHT_TEXT },
            ],
            quiz: challengeQuiz('ctrl-l1-threshold', 0),
            code: ctrlCode(
                (w) =>
                    `when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 250\n` +
                    `      say("${w.dark}")\n    else\n      say("${w.bright}")\n    end\n  end\nend\n`,
            ),
        },
    ],
});

// レッスン 2「自動で動かそう」（#2171・ワークシート第 3 時）: 計測 → 判断 → 仕事 をずっとくり返す、計測・制御の基本形。
// 2-1 が自動点灯 LED ライト、2-2 はセンサーを替えて別のシステムにする、2-3 は読んで作る（2 つの条件の「かつ」）
const ctrlLesson2 = defineLesson({
    id: 'ctrl-l2',
    challenges: [
        // 1 自動点灯 LED ライト（課題④）: 明るさを計測して変数に入れ、さかい目より大きい（暗い）ときに LED をつける
        {
            id: 'ctrl-l2-auto-light',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('ctrl-l2-auto-light', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                data: ['data_setvariableto', 'data_variable'],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            steps: withDiagramFirst('ctrl-l2-auto-light', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlCode(
                        (w) =>
                            `when_flag_clicked do\n  loop do\n    ${w.v} = studuino.sensor_value(:ir_a4)\n  end\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlCode((w) => `${w.v} = studuino.sensor_value(:ir_a4)\nif ${w.v} > 250\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: ctrlCode(
                        (w) =>
                            `if ${w.v} > 250\n  studuino.turn_led_on(:left)\nelse\n` +
                            '  studuino.turn_led_off(:left)\nend\n',
                    ),
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l2-auto-light', 2),
            // 旗のスクリプトで、明るさを計測して変数に入れ、分岐した ＋ 暗いとき（赤外線センサーなら値が大きいとき）につけ、明るいときに消した
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if_else',
                        CTRL_SENSOR,
                        { opcode: 'data_setvariableto', args: { VARIABLE: CTRL_BRIGHTNESS_NAME } },
                    ],
                },
                { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: CTRL_DARK },
                { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: CTRL_BRIGHT },
            ],
            quiz: challengeQuiz('ctrl-l2-auto-light', 0),
            code: ctrlCode(
                (w) =>
                    `when_flag_clicked do\n  loop do\n    ${w.v} = studuino.sensor_value(:ir_a4)\n` +
                    `    if ${w.v} > 250\n      studuino.turn_led_on(:left)\n    else\n` +
                    '      studuino.turn_led_off(:left)\n    end\n  end\nend\n',
            ),
        },
        // 2 近づいたらつけよう: センサーを赤外線センサー（フォトリフレクタ）に替え、近づいた（値が大きい）ときに LED を
        // つける。計測したいものに合わせてセンサーを選ぶ（教科書の「センサーの選択」）
        {
            id: 'ctrl-l2-near-light',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l2-near-light', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            steps: withDiagramFirst('ctrl-l2-near-light', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if false\n    else\n    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:ir_a4) > 250\nelse\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:ir_a4) > 250\n  studuino.turn_led_on(:left)\nelse\n' +
                        '  studuino.turn_led_off(:left)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l2-near-light', 2),
            // 近づいたとき（値が大きいとき）につけ、はなれたとき（値が小さいとき）に消した
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', 'control_if_else', CTRL_SENSOR],
                },
                { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: CTRL_NEAR },
                { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: CTRL_FAR },
            ],
            quiz: challengeQuiz('ctrl-l2-near-light', 0),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 250\n' +
                '      studuino.turn_led_on(:left)\n    else\n      studuino.turn_led_off(:left)\n    end\n' +
                '  end\nend\n',
        },
        // 3 図から作ろう：夜だけ押しボタン式（読んで作る）: 暗い「かつ」タッチセンサーを押している ときだけ LED をつける
        {
            id: 'ctrl-l2-read-diagram',
            mode: 'readDiagram',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.OPERATORS },
            task: challengeMessage('ctrl-l2-read-diagram', 'task'),
            explanation: challengeMessage('ctrl-l2-read-diagram', 'explanation'),
            setup: CTRL_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [
                    'operator_and',
                    { opcode: 'operator_gt', inputs: { OPERAND2: 250 } },
                    { opcode: 'operator_equals', inputs: { OPERAND2: 0 } },
                ],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            // 1 回の実行で 2 つのセンサーを読んで「かつ」で分岐し、条件に合うとき（暗い・タッチセンサーを押した）につけ、
            // 合わないとき（明るい）に消した
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', 'control_if_else', 'operator_and', { opcode: CTRL_SENSOR, count: 2 }],
                },
                { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: CTRL_DARK },
                { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: CTRL_BRIGHT },
            ],
            quiz: challengeQuiz('ctrl-l2-read-diagram', 0),
            code:
                'when_flag_clicked do\n  loop do\n' +
                '    if studuino.sensor_value(:ir_a4) > 250 && studuino.sensor_value(:touch) == 0\n' +
                '      studuino.turn_led_on(:left)\n    else\n      studuino.turn_led_off(:left)\n    end\n' +
                '  end\nend\n',
        },
    ],
});

// レッスン 3「モーターで動かそう」（#2172・ワークシート第 4 時）: DC モーター（回り続ける・向きを変える）とサーボモーター
// （角度を決めて止まる）のちがいを知り、センサーの値でモーターを動かす。トルク・ギヤ比・てこはワークシートと実物でやり、
// ここではクイズで少しふれる（#2158 Q13）
const CTRL_MOTOR_SECS = studuinoOpcode('controlMotorAndStopAfter');
const CTRL_ARM = studuinoOpcode('bendArm');
const CTRL_ACTION = studuinoOpcode('action');
// サーボの角度は生徒がスイッチに合わせて変えるので、判定は小さい角度（30 度まで）と大きい角度（60 度から）で見る
const CTRL_ARM_DOWN = { lte: 30 };
const CTRL_ARM_UP = { gte: 60 };
const ctrlLesson3 = defineLesson({
    id: 'ctrl-l3',
    challenges: [
        // 1 DC モーターを動かそう（課題⑤A）: M1 を 0.5 秒正転 → 1 秒待つ → 0.5 秒逆転。回り続ける・向きを変えられる
        {
            id: 'ctrl-l3-dc-motor',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l3-dc-motor', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: [{ opcode: 'control_wait', inputs: { DURATION: 1 } }],
                [CTRL_EXTENSION]: [CTRL_MOTOR_SECS],
            },
            steps: withDiagramFirst('ctrl-l3-dc-motor', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  studuino.control_motor(:M1, :normal, 0.5)\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'studuino.control_motor(:M1, :normal, 0.5)\nsleep(1)\nstuduino.control_motor(:M1, :reverse, 0.5)\n',
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ctrl-l3-dc-motor', 2),
            // 旗のスクリプトで、DC モーターを正転させ、逆転させた（どちらのモーター・どのブロックでもよい）
            goal: [
                { type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['control_wait'] },
                { type: 'boardCommand', kind: 'motor', value: 'normal' },
                { type: 'boardCommand', kind: 'motor', value: 'reverse' },
            ],
            quiz: challengeQuiz('ctrl-l3-dc-motor', 0),
            code:
                'when_flag_clicked do\n  studuino.control_motor(:M1, :normal, 0.5)\n  sleep(1)\n' +
                '  studuino.control_motor(:M1, :reverse, 0.5)\nend\n',
        },
        // 2 サーボで角度を決めよう（課題⑤B）: 1 秒でアームを 0 度 → 1 秒待つ → 1 秒で 90 度。決めた角度で止まる
        {
            id: 'ctrl-l3-servo',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l3-servo', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: [{ opcode: 'control_wait', inputs: { DURATION: 1 } }],
                [CTRL_EXTENSION]: [CTRL_ARM],
            },
            steps: withDiagramFirst('ctrl-l3-servo', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\n  studuino.bend_arm(0, 1)\nend\n' },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'studuino.bend_arm(0, 1)\nsleep(1)\nstuduino.bend_arm(90, 1)\n',
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ctrl-l3-servo', 2),
            // 旗のスクリプトでアームを 2 回動かし、小さい角度と大きい角度の両方にした
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [{ opcode: CTRL_ARM, count: 2 }],
                },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_DOWN },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_UP },
            ],
            quiz: challengeQuiz('ctrl-l3-servo', 0),
            code: 'when_flag_clicked do\n  studuino.bend_arm(0, 1)\n  sleep(1)\n  studuino.bend_arm(90, 1)\nend\n',
        },
        // 3 自動スイッチを作ろう（見本 s6）: 暗いときはアームを 90 度にしてスイッチを押し、明るいときは 0 度にもどす
        {
            id: 'ctrl-l3-auto-switch',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l3-auto-switch', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_ARM],
            },
            steps: withDiagramFirst('ctrl-l3-auto-switch', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if false\n    else\n    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:ir_a4) > 250\nelse\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:ir_a4) > 250\n  studuino.bend_arm(90, 1)\nelse\n' +
                        '  studuino.bend_arm(0, 1)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l3-auto-switch', 2),
            // 暗いときにアームを大きい角度へ、明るいときに小さい角度へ動かした
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', 'control_if_else', CTRL_SENSOR, CTRL_ARM],
                },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_UP, whenSensor: CTRL_DARK },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_DOWN, whenSensor: CTRL_BRIGHT },
            ],
            quiz: challengeQuiz('ctrl-l3-auto-switch', 0),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 250\n' +
                '      studuino.bend_arm(90, 1)\n    else\n      studuino.bend_arm(0, 1)\n    end\n  end\nend\n',
        },
        // 4 ぶつかったら止まる車: タッチセンサーを押したら（ぶつかったら）車を止め、そうでなければ前に進める
        {
            id: 'ctrl-l3-bumper-car',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l3-bumper-car', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: 0 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_ACTION],
            },
            steps: withDiagramFirst('ctrl-l3-bumper-car', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if false\n    else\n    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:touch) == 0\nelse\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:touch) == 0\n  studuino.action(:stop)\nelse\n' +
                        '  studuino.action(:forward)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l3-bumper-car', 2),
            // センサーが 1 以上（はなした）のときにモーターを正転させ、0（押した・ぶつかった）のときに止めた
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', 'control_if_else', CTRL_SENSOR, CTRL_ACTION],
                },
                { type: 'boardCommand', kind: 'motor', value: 'normal', whenSensor: { value: { gte: 1 } } },
                { type: 'boardCommand', kind: 'motor', value: 'stop', whenSensor: { value: 0 } },
            ],
            quiz: challengeQuiz('ctrl-l3-bumper-car', 0),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:touch) == 0\n' +
                '      studuino.action(:stop)\n    else\n      studuino.action(:forward)\n    end\n  end\nend\n',
        },
    ],
});

// レッスン 4「はなれた場所から計測・制御しよう（IoT）」（#2173・ワークシート第 5 時）: メッシュで、計測する側（4-1）と
// 仕事をする側（4-2）に分かれ、合図でもモーターを動かす（4-3）。ペアなら 1 人が 4-1、もう 1 人が 4-2 を同時にやって
// 交代する。ひとりのときはチャットのコースと同じ練習相手（シマネコ）。メッシュのつなぎ方のページはチャットのコースの
// 共通の文（connectStep）。メッシュで相手に届く名前は ja と ja-Hira で同じ（漢字を使わない）、en は別の名前
const CTRL_MESH_START = { sprites: CTRL_SPRITES, extensions: [CTRL_EXTENSION, 'meshV2'] };
const CTRL_L4_WORDS = {
    ja: {
        v: '$あかるさ',
        name: 'あかるさ',
        go: 'うごけ',
        partner: 'シマネコ',
        bright: '明るくする',
        dark: '暗くする',
    },
    'ja-Hira': {
        v: '$あかるさ',
        name: 'あかるさ',
        go: 'うごけ',
        partner: 'シマネコ',
        bright: 'あかるくする',
        dark: 'くらくする',
    },
    en: { v: '$brightness', name: 'brightness', go: 'move', partner: 'Shimacat', bright: 'Brighten', dark: 'Darken' },
};
const ctrlL4Code = (make) =>
    Object.fromEntries(Object.entries(CTRL_L4_WORDS).map(([locale, words]) => [locale, make(words)]));
const ctrlL4Text = (key) =>
    Object.fromEntries(Object.entries(CTRL_L4_WORDS).map(([locale, words]) => [locale, words[key]]));
const CTRL_MESH_BRIGHTNESS = ['あかるさ', 'brightness'];
const CTRL_MESH_BRIGHTNESS_NAME = new RegExp(`^(${CTRL_MESH_BRIGHTNESS.join('|')})$`);
const CTRL_GO_MESSAGE = ['うごけ', 'move'];
// モーターを動かすブロック（どれで動かしてもよい）
const CTRL_MOTOR_OPCODES = ['controlMotorAndStopAfter', 'controlMotor', 'action', 'actionAndStopAfter'].map(
    studuinoOpcode,
);
const ctrlLesson4 = defineLesson({
    id: 'ctrl-l4',
    challenges: [
        // 1 明るさを届けよう（計測する側）: 赤外線センサー (A4) の値を、メッシュで共有する変数「あかるさ」に入れ続ける。届いた値は
        // 練習相手のパネルの「〈相手〉に届いた」に出る（watch だけの練習相手）
        {
            id: 'ctrl-l4-send',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l4-send', 'task'),
            setup: CTRL_MESH_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever'],
                data: ['data_setvariableto', 'data_variable'],
                [CTRL_EXTENSION]: [CTRL_SENSOR],
            },
            partner: { name: ctrlL4Text('partner'), buttons: [], replies: [], watch: [ctrlL4Text('name')] },
            steps: withDiagramFirst('ctrl-l4-send', [
                connectStep(),
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlL4Code(
                        (w) =>
                            `when_flag_clicked do\n  loop do\n    ${w.v} = studuino.sensor_value(:ir_a4)\n  end\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l4-send', 2),
            // 旗のスクリプトで、センサーの値をすべてのスプライト用の変数「あかるさ」に入れ続け、2 種類以上の値を入れた
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        CTRL_SENSOR,
                        {
                            opcode: 'data_setvariableto',
                            args: { VARIABLE: CTRL_MESH_BRIGHTNESS_NAME },
                            distinct: 'VALUE',
                            count: 2,
                        },
                    ],
                },
                { type: 'variable', name: CTRL_MESH_BRIGHTNESS, target: 'stage', value: { gte: 0 } },
            ],
            quiz: challengeQuiz('ctrl-l4-send', 0),
            code: ctrlL4Code(
                (w) => `when_flag_clicked do\n  loop do\n    ${w.v} = studuino.sensor_value(:ir_a4)\n  end\nend\n`,
            ),
        },
        // 2 届いた明るさで LED（仕事をする側）: 相手から届いた「あかるさ」（メッシュのセンサーの値）が 250 より大きければ
        // （暗い）LED をつける。ひとりなら練習相手の「明るくする」（30）「暗くする」（300）ボタンで値を変える
        {
            id: 'ctrl-l4-receive-led',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l4-receive-led', 'task'),
            setup: CTRL_MESH_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_LED_ON, CTRL_LED_OFF],
                meshV2: ['meshV2_getSensorValue'],
            },
            partner: {
                name: ctrlL4Text('partner'),
                buttons: [
                    { label: ctrlL4Text('bright'), set: { variable: ctrlL4Text('name'), value: '30' } },
                    { label: ctrlL4Text('dark'), set: { variable: ctrlL4Text('name'), value: '300' } },
                ],
                replies: [],
            },
            steps: withDiagramFirst('ctrl-l4-receive-led', [
                connectStep(),
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if false\n    else\n    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlL4Code((w) => `if mesh.sensor_value("${w.name}") > 250\nelse\nend\n`),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: ctrlL4Code(
                        (w) =>
                            `if mesh.sensor_value("${w.name}") > 250\n  studuino.turn_led_on(:left)\nelse\n` +
                            '  studuino.turn_led_off(:left)\nend\n',
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ctrl-l4-receive-led', 2),
            // 旗のスクリプトで、メッシュで届いた「あかるさ」を読んで分岐し、LED をつけたり消したりした
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if_else',
                        { opcode: 'meshV2_getSensorValue', args: { NAME: CTRL_MESH_BRIGHTNESS_NAME } },
                        CTRL_LED_ON,
                        CTRL_LED_OFF,
                    ],
                },
                { type: 'boardCommand', kind: 'led', value: 'on' },
                { type: 'boardCommand', kind: 'led', value: 'off' },
            ],
            quiz: challengeQuiz('ctrl-l4-receive-led', 0),
            code: ctrlL4Code(
                (w) =>
                    `when_flag_clicked do\n  loop do\n    if mesh.sensor_value("${w.name}") > 250\n` +
                    '      studuino.turn_led_on(:left)\n    else\n      studuino.turn_led_off(:left)\n    end\n' +
                    '  end\nend\n',
            ),
        },
        // 3 合図でモーターを動かそう: スペースキーで合図「うごけ」を送り、「うごけ」を受け取ったら DC モーター (M1) を
        // 1 秒正転させる。自分の送った合図も自分に届くので、ひとりでもできる（練習相手のボタンでも送れる）
        {
            id: 'ctrl-l4-signal-motor',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('ctrl-l4-signal-motor', 'task'),
            setup: CTRL_MESH_START,
            activityDiagram: true,
            allowedBlocks: {
                event: [
                    { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'space' } },
                    'event_broadcast',
                    'event_whenbroadcastreceived',
                ],
                [CTRL_EXTENSION]: [CTRL_MOTOR_SECS],
            },
            partner: {
                name: ctrlL4Text('partner'),
                buttons: [{ label: ctrlL4Text('go'), broadcast: ctrlL4Text('go') }],
                replies: [],
            },
            steps: withDiagramFirst('ctrl-l4-signal-motor', [
                connectStep(),
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlL4Code((w) => `when_key_pressed("space") do\n  broadcast("${w.go}")\nend\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlL4Code(
                        (w) => `when_receive("${w.go}") do\n  studuino.control_motor(:M1, :normal, 1)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('ctrl-l4-signal-motor', 2),
            // スペースキーのスクリプトで「うごけ」を送り、「うごけ」を受け取ったスクリプトでモーターを動かした（メッシュで
            // 届いた合図は送り手を記録しないので sentBy は使わない）
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'space' },
                    blocks: [
                        { opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: messageMatcher(CTRL_GO_MESSAGE) } },
                    ],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', message: CTRL_GO_MESSAGE },
                    blocks: [{ opcode: CTRL_MOTOR_OPCODES }],
                },
                { type: 'boardCommand', kind: 'motor', value: 'normal' },
            ],
            quiz: challengeQuiz('ctrl-l4-signal-motor', 0),
            code: ctrlL4Code(
                (w) =>
                    `when_key_pressed("space") do\n  broadcast("${w.go}")\nend\n\n` +
                    `when_receive("${w.go}") do\n  studuino.control_motor(:M1, :normal, 1)\nend\n`,
            ),
        },
    ],
});

// レッスン 5「計測・制御システムを作ろう」（#2174・ワークシート第 6〜10 時）: 身のまわりの問題を解決するシステムのテーマを
// 1 つ以上選んで、最低限のシステムを作る。その先の工夫は判定せず、クラスの課題の「作品の提出もする」で提出した作品を
// 先生が見る（チャットのコースのレッスン 5 と同じ）。テーマは生徒が選ぶので、1 つ「できた」でレッスンの ✓（checkCount: 1）。
// 教科書の例の部品（超音波センサーなど）は Studuino の部品に置きかえる（#2158 Q8）。5-1 は読んで作る。5-4・5-5 は
// 前のレッスンのプログラム（setup の code）を土台にして、3〜5 ブロックを足す
const CTRL_SET_SPEED = studuinoOpcode('setMotorSpeed');
// 5-4 の土台: 近づいたら止まり、そうでなければ進む車（3-4 のタッチセンサーを赤外線センサーにしたもの）
const CTRL_L5_CAR_BASE =
    'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 700\n      studuino.action(:stop)\n' +
    '    else\n      studuino.action(:forward)\n    end\n  end\nend\n';
const CTRL_L5_CAR =
    'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 700\n      studuino.action(:stop)\n' +
    '    else\n      if studuino.sensor_value(:ir_a4) > 300\n        studuino.set_motor_speed(:left, 20)\n' +
    '        studuino.set_motor_speed(:right, 20)\n      else\n        studuino.set_motor_speed(:left, 60)\n' +
    '        studuino.set_motor_speed(:right, 60)\n      end\n      studuino.action(:forward)\n    end\n  end\nend\n';
const CTRL_L5_WORDS = { ja: { call: 'よびだし' }, 'ja-Hira': { call: 'よびだし' }, en: { call: 'call' } };
const ctrlL5Code = (make) =>
    Object.fromEntries(Object.entries(CTRL_L5_WORDS).map(([locale, words]) => [locale, make(words)]));
const CTRL_CALL_MESSAGE = ['よびだし', 'call'];
// 5-5 の土台: 合図「よびだし」を受け取ったら LED を 3 回点滅させる（仕事をする側）
const ctrlL5Receiver = (w) =>
    `when_receive("${w.call}") do\n  3.times do\n    studuino.turn_led_on(:left)\n    sleep(0.3)\n` +
    '    studuino.turn_led_off(:left)\n    sleep(0.3)\n  end\nend\n';
const ctrlL5Sender = (w) =>
    `when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:touch) == 0\n      broadcast("${w.call}")\n` +
    '      sleep(1)\n    end\n  end\nend\n';
const ctrlLesson5 = defineLesson({
    id: 'ctrl-l5',
    checkCount: 1,
    challenges: [
        // 1 暗いろうかを自動で照らす（読んで作る）: 人が近づいた（赤外線センサー (A5)）「かつ」暗い（天井に向けた赤外線センサー
        // (A4)）ときに LED を 3 秒つける。どちらも「250 より大きい」
        {
            id: 'ctrl-l5-hallway',
            mode: 'readDiagram',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.OPERATORS },
            task: challengeMessage('ctrl-l5-hallway', 'task'),
            explanation: challengeMessage('ctrl-l5-hallway', 'explanation'),
            setup: CTRL_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else', { opcode: 'control_wait', inputs: { DURATION: 3 } }],
                operators: ['operator_and', { opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if_else',
                        'operator_and',
                        'control_wait',
                        { opcode: CTRL_SENSOR, count: 2 },
                    ],
                },
                { type: 'boardCommand', kind: 'led', value: 'on' },
                { type: 'boardCommand', kind: 'led', value: 'off' },
            ],
            quiz: challengeQuiz('ctrl-l5-hallway', 0),
            code:
                'when_flag_clicked do\n  loop do\n' +
                '    if studuino.sensor_value(:ir_a5) > 250 && studuino.sensor_value(:ir_a4) > 250\n' +
                '      studuino.turn_led_on(:left)\n      sleep(3)\n    else\n      studuino.turn_led_off(:left)\n' +
                '    end\n  end\nend\n',
        },
        // 2 冷蔵庫の開けっぱなしを知らせる: 冷蔵庫の中の赤外線センサーが明るい（値が小さい・とびらが開いている）あいだ、LED を
        // 点滅させる
        {
            id: 'ctrl-l5-fridge',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l5-fridge', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: [
                    'control_forever',
                    'control_if_else',
                    { opcode: 'control_wait', inputs: { DURATION: 0.5 } },
                ],
                operators: [{ opcode: 'operator_lt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_LED_ON, CTRL_LED_OFF],
            },
            steps: withDiagramFirst('ctrl-l5-fridge', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks:
                        'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) < 250\n    else\n' +
                        '    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:ir_a4) < 250\n  studuino.turn_led_on(:left)\n  sleep(0.5)\n' +
                        '  studuino.turn_led_off(:left)\n  sleep(0.5)\nelse\n  studuino.turn_led_off(:left)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l5-fridge', 2),
            // 明るい（開いている）あいだ LED を点滅させ（オンを 2 回）、暗い（閉じている）ときに消した
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if_else',
                        CTRL_SENSOR,
                        'control_wait',
                        { opcode: CTRL_LED_ON, count: 2 },
                    ],
                },
                { type: 'boardCommand', kind: 'led', value: 'on', whenSensor: CTRL_BRIGHT },
                { type: 'boardCommand', kind: 'led', value: 'off', whenSensor: CTRL_DARK },
            ],
            quiz: challengeQuiz('ctrl-l5-fridge', 0),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) < 250\n' +
                '      studuino.turn_led_on(:left)\n      sleep(0.5)\n      studuino.turn_led_off(:left)\n      sleep(0.5)\n' +
                '    else\n      studuino.turn_led_off(:left)\n    end\n  end\nend\n',
        },
        // 3 自動で開くごみ箱: 手を近づけたら（赤外線センサーの値が大きい）アームでふたを開け、2 秒待って閉める
        {
            id: 'ctrl-l5-trash-can',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l5-trash-can', 'task'),
            setup: CTRL_START,
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if', { opcode: 'control_wait', inputs: { DURATION: 2 } }],
                operators: [{ opcode: 'operator_gt', inputs: { OPERAND2: 250 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_ARM],
            },
            steps: withDiagramFirst('ctrl-l5-trash-can', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 250\n    end\n  end\nend\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:ir_a4) > 250\n  studuino.bend_arm(90, 0.5)\n  sleep(2)\n' +
                        '  studuino.bend_arm(0, 0.5)\nend\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l5-trash-can', 2),
            // 近づいた（値が大きい）ときにアームを大きい角度へ動かし、そのあと小さい角度にもどした
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        'control_if',
                        CTRL_SENSOR,
                        'control_wait',
                        { opcode: CTRL_ARM, count: 2 },
                    ],
                },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_UP, whenSensor: CTRL_NEAR },
                { type: 'boardCommand', kind: 'servo', value: CTRL_ARM_DOWN },
            ],
            quiz: challengeQuiz('ctrl-l5-trash-can', 0),
            code:
                'when_flag_clicked do\n  loop do\n    if studuino.sensor_value(:ir_a4) > 250\n' +
                '      studuino.bend_arm(90, 0.5)\n      sleep(2)\n      studuino.bend_arm(0, 0.5)\n    end\n  end\nend\n',
        },
        // 4 ぶつかる前にゆっくり止まる車: 近づいたら止まる車（土台）に、少し近いときはゆっくり（速さ 20）、遠いときは
        // ふつう（速さ 60）で進む分岐を足す。教科書の超音波センサーの例を赤外線センサーにしたもの
        {
            id: 'ctrl-l5-slow-car',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ctrl-l5-slow-car', 'task'),
            setup: { ...CTRL_START, code: CTRL_L5_CAR_BASE },
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if_else'],
                operators: [
                    { opcode: 'operator_gt', inputs: { OPERAND2: 700 } },
                    { opcode: 'operator_gt', inputs: { OPERAND2: 300 } },
                ],
                [CTRL_EXTENSION]: [CTRL_SENSOR, CTRL_ACTION, CTRL_SET_SPEED],
            },
            steps: withDiagramFirst('ctrl-l5-slow-car', [
                // 最初から入っているプログラム（土台）をそのまま描く（帽子のブロックをどこかのヒントに描く決まり）
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: CTRL_L5_CAR_BASE },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'if studuino.sensor_value(:ir_a4) > 300\nelse\nend\nstuduino.action(:forward)\n',
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks:
                        'if studuino.sensor_value(:ir_a4) > 300\n  studuino.set_motor_speed(:left, 20)\n' +
                        '  studuino.set_motor_speed(:right, 20)\nelse\n  studuino.set_motor_speed(:left, 60)\n' +
                        '  studuino.set_motor_speed(:right, 60)\nend\nstuduino.action(:forward)\n',
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l5-slow-car', 2),
            // 遅い速さ（30 まで）と速い速さ（50 から）の両方で進み、止まった（速さを決めるブロックが動いた）
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_forever', CTRL_SENSOR, CTRL_SET_SPEED, CTRL_ACTION],
                },
                { type: 'boardCommand', kind: 'motor', value: 'normal', speed: { lte: 30 } },
                { type: 'boardCommand', kind: 'motor', value: 'normal', speed: { gte: 50 } },
                { type: 'boardCommand', kind: 'motor', value: 'stop' },
            ],
            quiz: challengeQuiz('ctrl-l5-slow-car', 0),
            code: CTRL_L5_CAR,
        },
        // 5 はなれた場所に知らせる（IoT）: タッチセンサー（よびだしボタン）を押したら、メッシュで合図「よびだし」を送る。
        // 受け取る側（LED を 3 回点滅）は土台に入れておく。自分の合図も自分に届くので、ひとりでもできる
        {
            id: 'ctrl-l5-doorbell',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.EVENTS },
            task: challengeMessage('ctrl-l5-doorbell', 'task'),
            setup: { ...CTRL_MESH_START, code: ctrlL5Code(ctrlL5Receiver) },
            activityDiagram: true,
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_broadcast', 'event_whenbroadcastreceived'],
                control: ['control_forever', 'control_if', { opcode: 'control_wait', inputs: { DURATION: 1 } }],
                operators: [{ opcode: 'operator_equals', inputs: { OPERAND2: 0 } }],
                [CTRL_EXTENSION]: [CTRL_SENSOR],
            },
            partner: {
                name: ctrlL4Text('partner'),
                buttons: [{ label: ctrlL5Code((w) => w.call), broadcast: ctrlL5Code((w) => w.call) }],
                replies: [],
            },
            steps: withDiagramFirst('ctrl-l5-doorbell', [
                connectStep(),
                // 最初から入っている受け取る側のプログラム（帽子のブロックをどこかのヒントに描く決まり）
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: ctrlL5Code(ctrlL5Receiver) },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: ctrlL5Code(ctrlL5Sender),
                },
                { target: HINT_TARGETS.PRACTICE_BOARD },
            ]),
            debug: debugTips('ctrl-l5-doorbell', 2),
            // 旗のスクリプトでセンサーの値を見て「よびだし」を送り、受け取ったスクリプトで LED をつけた
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        'control_forever',
                        CTRL_SENSOR,
                        { opcode: CHAT_SEND_OPCODES, args: { BROADCAST_OPTION: messageMatcher(CTRL_CALL_MESSAGE) } },
                    ],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenbroadcastreceived', message: CTRL_CALL_MESSAGE },
                    blocks: [CTRL_LED_ON],
                },
                { type: 'boardCommand', kind: 'led', value: 'on' },
            ],
            quiz: challengeQuiz('ctrl-l5-doorbell', 0),
            code: ctrlL5Code((w) => `${ctrlL5Sender(w)}\n${ctrlL5Receiver(w)}`),
        },
    ],
});

// コース「正多角形をかこう」（算数・小学 5 年・書籍の第 5 章「幾何学模様をかいてみよう！」への入り口・#1635）。
// 必須の 3 つは、文部科学省の指導案（算数 5 年「正多角形と円」）と同じ流れ（書籍とほぼ同じ）: 正三角形で「回るのは内側の
// 角ではなく 180 − 角」に気づき、くり返しで正方形・正六角形、内角のきまり 180 ×（角の数 − 2）÷ 角の数 で正七角形。
// 変数は使わない（角の数は 7 などを直接書く。辺の数を変数にして正 n 角形にするのは書籍に任せる）。発展の 2 つは書籍と変える。
// どれも緑の旗でかき、ペンは始めるときに読み込む。左に回す（形がステージの真ん中から上にかける）。
// 判定は回る角度と回数で見る（「図形が閉じた」「線を描いた」は見られないので、その代わり）
const POLYGON_START = Object.freeze({ extensions: ['pen'] });
const POLYGON_FLAG = Object.freeze({ hat: 'event_whenflagclicked' });
const POLYGON_TURNS = ['motion_turnright', 'motion_turnleft'];
// 右に回しても左に回しても、同じ正多角形（向きが逆になるだけ）。degrees を書かなければ角度は問わない
const polygonTurns = (count, degrees = null) => ({
    opcode: POLYGON_TURNS,
    count,
    ...(degrees === null ? {} : { args: { DEGREES: degrees } }),
});
const POLYGON_PEN = 'when_flag_clicked do\n  pen.clear\n  pen.down\n';
// 旗 → 全部消す → ペンを下ろす のあとに body（2 つ下げた行）をつなげたスクリプト
const polygonCode = (body) => `${POLYGON_PEN}${body.replace(/^/gm, '  ')}end\n`;
const polygonRepeat = (times, steps, degrees) =>
    `${times}.times do\n  move(${steps})\n  turn_left(${degrees})\nend\n`;
// 内角のきまりで、回る角度を 180 − 180 ×（角の数 − 2）÷ 角の数 と演算のブロックで書く
const polygonAngle = (n) => `180 - 180 * (${n} - 2) / ${n}`;
const POLYGON_TRIANGLE_60 = polygonCode('move(100)\nturn_left(60)\n'.repeat(3));
const POLYGON_TRIANGLE = polygonCode('move(100)\nturn_left(120)\n'.repeat(3));
const POLYGON_SQUARE = polygonCode(polygonRepeat(4, 100, 90));
const POLYGON_SQUARE_HEXAGON = polygonCode(polygonRepeat(4, 100, 90) + polygonRepeat(6, 100, 60));
const POLYGON_HEPTAGON = polygonCode(polygonRepeat(7, 70, polygonAngle(7)));
const POLYGON_PENTAGON = polygonCode(polygonRepeat(5, 100, 72));
const POLYGON_STAR = polygonCode(polygonRepeat(5, 100, 144));
const POLYGON_CIRCLE = polygonCode(polygonRepeat(36, 10, polygonAngle(36)));
const POLYGON_EVENT = { event: ['event_whenflagclicked'] };
const POLYGON_PEN_BLOCKS = { pen: ['pen_clear', 'pen_penDown'] };
const polygonMotion = (degrees) => ({
    motion: [
        { opcode: 'motion_movesteps', inputs: { STEPS: 100 } },
        { opcode: 'motion_turnleft', inputs: { DEGREES: degrees } },
        { opcode: 'motion_turnright', inputs: { DEGREES: degrees } },
    ],
});
const POLYGON_REPEAT = { control: ['control_repeat'] };
const POLYGON_OPERATORS = { operators: ['operator_subtract', 'operator_multiply', 'operator_divide'] };

const polygonLesson1 = defineLesson({
    id: 'polygon-l1',
    challenges: [
        // 1 正三角形をかこう: 正三角形の角（60 度）で回すと閉じない。回るのは 180 − 60 = 120 度（課題の絵）
        {
            id: 'polygon-l1-triangle',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('polygon-l1-triangle', 'task'),
            image: { src: turnAngleImage, alt: challengeMessage('polygon-l1-triangle', 'image') },
            setup: POLYGON_START,
            allowedBlocks: { ...POLYGON_EVENT, ...POLYGON_PEN_BLOCKS, ...polygonMotion(60) },
            steps: withTitles('polygon-l1-triangle', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n', spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: POLYGON_PEN.concat('end\n') },
                { target: HINT_TARGETS.PALETTE, blocks: POLYGON_TRIANGLE_60 },
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: POLYGON_TRIANGLE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('polygon-l1-triangle', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    blocks: ['pen_penDown', { opcode: 'motion_movesteps', count: 3 }, polygonTurns(3, 120)],
                },
            ],
            quiz: challengeQuiz('polygon-l1-triangle', 1),
            code: POLYGON_TRIANGLE,
        },
        // 2 くり返しで正多角形: 同じ組を「繰り返す」でまとめ、正方形（90 度 × 4）と正六角形（60 度 × 6）。1 つの角は
        // 角の大きさの和から求める。2 つは同じ実行でなくてよい
        {
            id: 'polygon-l1-repeat',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.CONTROL },
            task: challengeMessage('polygon-l1-repeat', 'task'),
            setup: POLYGON_START,
            allowedBlocks: { ...POLYGON_EVENT, ...POLYGON_REPEAT, ...POLYGON_PEN_BLOCKS, ...polygonMotion(90) },
            steps: withTitles('polygon-l1-repeat', [
                { target: HINT_TARGETS.PALETTE, blocks: POLYGON_PEN.concat('end\n'), spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: POLYGON_SQUARE },
                { target: HINT_TARGETS.CODE_AREA, blocks: POLYGON_SQUARE_HEXAGON },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('polygon-l1-repeat', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    blocks: ['control_repeat', polygonTurns(4, 90), polygonTurns(6, 60)],
                },
            ],
            code: POLYGON_SQUARE_HEXAGON,
        },
        // 3 計算して正七角形: 1 つの角 180 ×（7 − 2）÷ 7 は割り切れないので、演算のブロックで計算して、回る角度
        // 180 − 1 つの角 に使う（7 は直接書く）
        {
            id: 'polygon-l1-heptagon',
            card: { category: CATEGORIES.OPERATORS, main: CATEGORIES.OPERATORS },
            task: challengeMessage('polygon-l1-heptagon', 'task'),
            setup: POLYGON_START,
            allowedBlocks: {
                ...POLYGON_EVENT,
                control: [{ opcode: 'control_repeat', inputs: { TIMES: 7 } }],
                ...POLYGON_OPERATORS,
                ...POLYGON_PEN_BLOCKS,
                ...polygonMotion(15),
            },
            steps: withTitles('polygon-l1-heptagon', [
                { target: HINT_TARGETS.PALETTE, blocks: polygonCode(polygonRepeat(7, 70, 15)), spotlight: true },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: polygonCode(polygonRepeat(7, 70, '180 * (7 - 2) / 7')),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: POLYGON_HEPTAGON },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('polygon-l1-heptagon', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    // 計算と回転は 1 回の実行の中で（別のスクリプトで演算のブロックだけ動かしても通さない）
                    together: true,
                    // 回る角度 180 − 900 ÷ 7 = 51.428…（計算した値で見る）
                    blocks: [
                        'control_repeat',
                        'operator_multiply',
                        'operator_divide',
                        polygonTurns(7, { gt: 51.42, lt: 51.44 }),
                    ],
                },
            ],
            quiz: challengeQuiz('polygon-l1-heptagon', 1),
            code: POLYGON_HEPTAGON,
        },
        // 4（発展）星をかこう: 同じ長さ・同じ角度をくり返して、とがりが 5 つの星（144 度 × 5）。正五角形（72 度）の 2 倍
        {
            id: 'polygon-l1-star',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('polygon-l1-star', 'task'),
            setup: POLYGON_START,
            allowedBlocks: { ...POLYGON_EVENT, ...POLYGON_REPEAT, ...POLYGON_PEN_BLOCKS, ...polygonMotion(72) },
            steps: withTitles('polygon-l1-star', [
                { target: HINT_TARGETS.PALETTE, blocks: POLYGON_PENTAGON, spotlight: true },
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: POLYGON_STAR },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('polygon-l1-star', 2),
            goal: [{ type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(5, 144)] }],
            code: POLYGON_STAR,
        },
        // 5（発展）円に近づけよう: 角の数を増やすと円に近づく（正三十六角形。回る角度は 3 と同じきまり）
        {
            id: 'polygon-l1-circle',
            advanced: true,
            card: { category: CATEGORIES.OPERATORS, main: CATEGORIES.CONTROL },
            task: challengeMessage('polygon-l1-circle', 'task'),
            setup: POLYGON_START,
            allowedBlocks: {
                ...POLYGON_EVENT,
                ...POLYGON_REPEAT,
                ...POLYGON_OPERATORS,
                ...POLYGON_PEN_BLOCKS,
                ...polygonMotion(15),
            },
            steps: withTitles('polygon-l1-circle', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: polygonCode(polygonRepeat(12, 30, polygonAngle(12))),
                    spotlight: true,
                },
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: POLYGON_CIRCLE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('polygon-l1-circle', 2),
            goal: [{ type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(36)] }],
            code: POLYGON_CIRCLE,
        },
    ],
});

// コース「マイクロビットで万歩計をつくろう」（理科・小学 6 年・書籍の第 6 章「マイクロビットを使ってみよう！」への入り口・
// #2799）。micro:bit More の拡張機能（専用のファームウェアが要る）で、LED の模様と加速度センサー（ふる・かたむける）を使う。
// 必須の 3 つは、決められた模様（ハート）・好きな絵・ふって数える万歩計。発展の 2 つ（ふってサイコロ・かたむけてネコを
// 動かす）は、授業中に早く終わった子が進める。拡張機能は始めるときに読み込む（つなぐのは子ども）。
// 判定はブロックの記録で見る（micro:bit の LED に何が出たかは見られない）。模様は 25 マスの 0 / 1 の文字（MATRIX）で比べる。
// ハット（ふった・かたむけた）とセンサーは micro:bit をつながないと動かないので、3〜5 は実機が要る
const MBIT_EXTENSION = 'microbitMore';
const MBIT_START = Object.freeze({ extensions: [MBIT_EXTENSION] });
const mbitOpcode = (name) => `${MBIT_EXTENSION}_${name}`;
const MBIT_MATRIX = mbitOpcode('displayMatrix');
const MBIT_GESTURE = mbitOpcode('whenGesture');
// 「[ ] を表示する」と「文字 [ ] を [ ] ミリ秒間隔で流す」のどちらで出してもよい
const MBIT_TEXT = [mbitOpcode('display'), mbitOpcode('displayText')];
const MBIT_TILT = [mbitOpcode('isTilted'), mbitOpcode('getTiltAngle'), mbitOpcode('getRoll')];
// ハートの模様（上の段から 5 マスずつ。1 が光る）
const MBIT_HEART = '0101011111111110111000100';
// 1 と違う、どこか 1 マスでも光る模様（数として比べると 25 けたが丸まるので、文字の正規表現で見る）
const MBIT_OWN_PICTURE = new RegExp(`^(?!${MBIT_HEART}$)[01]*1[01]*$`);
const MBIT_FLAG = { hat: 'event_whenflagclicked' };
// 左（右）に傾いたときのハット: 「[左] に傾いたとき」（DIRECTION）と、ジェスチャーの「[左に傾いた] とき」（GESTURE）
const mbitTiltHats = (direction) => [
    { hat: mbitOpcode('whenTilted'), fields: { DIRECTION: direction } },
    { hat: MBIT_GESTURE, fields: { GESTURE: `TILT_${direction}` } },
];
// Ruby の display_pattern は 5 段の文字（1〜9 が光る・それ以外は消える）
const mbitPattern = (matrix) =>
    `microbit.display_pattern(\n${matrix
        .match(/.{5}/g)
        .map((row) => `  "${row.replace(/0/g, '.')}"`)
        .join(',\n')}\n)\n`;
const MBIT_HEART_CODE = `when_flag_clicked do\n${mbitPattern(MBIT_HEART).replace(/^/gm, '  ')}end\n`;
// 好きな絵の例（にこにこの顔）
const MBIT_SMILE = '0000001010000001000101110';
const MBIT_SMILE_CODE = `when_flag_clicked do\n${mbitPattern(MBIT_SMILE).replace(/^/gm, '  ')}end\n`;
// 変数「歩数」の名前（ja-Hira は漢字を使わない・en は英語）。判定はどの名前でも通す
const MBIT_STEPS = { ja: '$歩数', 'ja-Hira': '$ほすう', en: '$steps' };
const MBIT_STEPS_NAMES = ['歩数', 'ほすう', 'steps'];
const mbitCode = (make) => Object.fromEntries(Object.entries(MBIT_STEPS).map(([locale, v]) => [locale, make(v)]));
const MBIT_SHAKE = 'microbit.when("shake") do\n';
const mbitCountUp = (v) => `${MBIT_SHAKE}  ${v} += 1\n  microbit.display_text(${v})\nend\n`;
const MBIT_PEDOMETER = mbitCode(
    (v) => `when_flag_clicked do\n  ${v} = 0\n  microbit.display_text(${v})\nend\n\n${mbitCountUp(v)}`,
);
const MBIT_DICE = `${MBIT_SHAKE}  microbit.display_text(rand(1..6))\nend\n`;
const MBIT_TILT_CODE =
    'when_flag_clicked do\n  loop do\n    if microbit.tilted?("left")\n      self.x -= 10\n    end\n' +
    '    if microbit.tilted?("right")\n      self.x += 10\n    end\n  end\nend\n';

const mbitLesson1 = defineLesson({
    id: 'mbit-l1',
    challenges: [
        // 1 LED に模様を出そう: 決められた模様（ハート）を 5×5 の LED に出す。最初に micro:bit をつなぐ
        {
            id: 'mbit-l1-heart',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('mbit-l1-heart', 'task'),
            setup: MBIT_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                // 拡張機能のカテゴリはパレットを絞っても全部出る（make-toolbox-xml）。ここは使うブロックの記録
                [MBIT_EXTENSION]: [MBIT_MATRIX],
            },
            steps: withTitles('mbit-l1-heart', [
                { target: HINT_TARGETS.PALETTE, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: MBIT_HEART_CODE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('mbit-l1-heart', 2),
            // どのきっかけで出してもよい（旗でも、A ボタンでも）
            goal: [
                { type: 'uses', blocks: [{ opcode: MBIT_MATRIX, args: { MATRIX: { matches: `^${MBIT_HEART}$` } } }] },
            ],
            code: MBIT_HEART_CODE,
        },
        // 2 好きな絵をかこう: マス目を押して好きな絵柄をかき、LED に出す。1 のハートと違い、どこか光る模様
        {
            id: 'mbit-l1-draw',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('mbit-l1-draw', 'task'),
            setup: MBIT_START,
            allowedBlocks: { event: ['event_whenflagclicked'], [MBIT_EXTENSION]: [MBIT_MATRIX] },
            steps: withTitles('mbit-l1-draw', [
                { target: HINT_TARGETS.PALETTE, blocks: MBIT_HEART_CODE, spotlight: true },
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: MBIT_SMILE_CODE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('mbit-l1-draw', 2),
            goal: [{ type: 'uses', blocks: [{ opcode: MBIT_MATRIX, args: { MATRIX: MBIT_OWN_PICTURE } }] }],
            quiz: challengeQuiz('mbit-l1-draw', 1),
            code: MBIT_SMILE_CODE,
        },
        // 3 ふって万歩計: ふったら（加速度センサー）変数「歩数」を 1 ふやし、LED に出す。3 歩以上ふって確かめる
        {
            id: 'mbit-l1-pedometer',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('mbit-l1-pedometer', 'task'),
            setup: MBIT_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                data: ['data_setvariableto', 'data_changevariableby', 'data_variable'],
                [MBIT_EXTENSION]: [MBIT_GESTURE, ...MBIT_TEXT],
            },
            steps: withTitles('mbit-l1-pedometer', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: mbitCode((v) => `when_flag_clicked do\n  ${v} = 0\nend\n`),
                    spotlight: true,
                },
                { target: HINT_TARGETS.PALETTE, blocks: `${MBIT_SHAKE}end\n` },
                // ふったときのハットの下につなげる 2 つ（文言が「その下に」なので、ハットとつないだ 1 つのかたまり）
                { target: HINT_TARGETS.CODE_AREA, blocks: mbitCode(mbitCountUp) },
                // 旗で 0 にもどしてから、micro:bit をふる
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('mbit-l1-pedometer', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: MBIT_GESTURE },
                    together: true,
                    blocks: [
                        {
                            opcode: 'data_changevariableby',
                            args: { VARIABLE: new RegExp(`^(${MBIT_STEPS_NAMES.join('|')})$`) },
                        },
                        { opcode: MBIT_TEXT },
                    ],
                },
                { type: 'variable', name: MBIT_STEPS_NAMES, value: { gte: 3 } },
            ],
            quiz: challengeQuiz('mbit-l1-pedometer', 0),
            code: MBIT_PEDOMETER,
        },
        // 4（発展）ふってサイコロ: ふったら 1〜6 のどれかを LED に出す
        {
            id: 'mbit-l1-dice',
            advanced: true,
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('mbit-l1-dice', 'task'),
            setup: MBIT_START,
            allowedBlocks: {
                operators: [{ opcode: 'operator_random', inputs: { FROM: 1, TO: 6 } }],
                [MBIT_EXTENSION]: [MBIT_GESTURE, ...MBIT_TEXT],
            },
            steps: withTitles('mbit-l1-dice', [
                { target: HINT_TARGETS.PALETTE, blocks: `${MBIT_SHAKE}end\n`, spotlight: true },
                { target: HINT_TARGETS.CODE_AREA, blocks: MBIT_DICE },
                // micro:bit をふって確かめる（試す操作のヒントは最後。旗は使わないので、ステージを指す）
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('mbit-l1-dice', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: MBIT_GESTURE },
                    together: true,
                    blocks: [{ opcode: 'operator_random', args: { FROM: 1, TO: 6 } }, { opcode: MBIT_TEXT }],
                },
            ],
            code: MBIT_DICE,
        },
        // 5（発展）かたむけてネコを動かそう: 旗で、ずっと傾きを調べ、左なら x を減らし、右なら x を増やす
        {
            id: 'mbit-l1-tilt',
            advanced: true,
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('mbit-l1-tilt', 'task'),
            setup: MBIT_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever', 'control_if'],
                motion: [{ opcode: 'motion_changexby', inputs: { DX: 10 } }],
                [MBIT_EXTENSION]: MBIT_TILT,
            },
            steps: withTitles('mbit-l1-tilt', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'when_flag_clicked do\n  loop do\n    if microbit.tilted?("left")\n    end\n  end\nend\n',
                    spotlight: true,
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: MBIT_TILT_CODE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('mbit-l1-tilt', 2),
            // 傾きを調べるブロックと、x を減らす・増やすの両方（左にも右にも動いた）。パレットには傾いたときのハットも
            // 出るので、「左に傾いたら x を減らす」「右に傾いたら x を増やす」をハットで作ってもよい（#2852）
            goal: [
                {
                    type: 'anyOf',
                    options: [
                        [
                            {
                                type: 'uses',
                                trigger: MBIT_FLAG,
                                together: true,
                                blocks: [
                                    'control_forever',
                                    { opcode: MBIT_TILT },
                                    { opcode: 'motion_changexby', args: { DX: { lt: 0 } } },
                                    { opcode: 'motion_changexby', args: { DX: { gt: 0 } } },
                                ],
                            },
                        ],
                        [
                            {
                                type: 'uses',
                                trigger: mbitTiltHats('LEFT'),
                                blocks: [{ opcode: 'motion_changexby', args: { DX: { lt: 0 } } }],
                            },
                            {
                                type: 'uses',
                                trigger: mbitTiltHats('RIGHT'),
                                blocks: [{ opcode: 'motion_changexby', args: { DX: { gt: 0 } } }],
                            },
                        ],
                    ],
                },
            ],
            code: MBIT_TILT_CODE,
        },
    ],
});

// コース「リズムをつくろう」（音楽・小学 3 年・書籍の第 2 章「音楽をつくろう！」への入り口・#2796）。
// 書籍とは題材を変える: 書籍はメロディ（電子オルガン）から入るが、ここはドラムのリズムから入り、メロディは発展の 5 だけ。
// 拍は Scratch の数え方のまま（4 分音符 = 1 拍・8 分音符 = 0.5 拍）。書籍の Ruby は 4 分音符を 0.25 と書くので、
// そのちがいはヒント（1 の 2 ページ目）とクイズ（3）で触れる（人間の答え・2026-12-02）。
// 音楽（拡張機能）は始めるときに読み込む。判定は鳴らしたドラム・音符と拍の数で見る（「1 小節の拍の合計がそろっている」は
// 見られない）。鳴らした回数は、拍を待つあいだの呼び直しを数えない（goal-monitor.js の MUSIC_TIMED_OPCODES）
const RHYTHM_START = Object.freeze({ extensions: ['music'] });
const RHYTHM_FLAG = Object.freeze({ hat: 'event_whenflagclicked' });
// ドラムの番号（音楽の拡張機能の ▼ の番号）: 1 スネアドラム・2 バスドラム・5 オープンハイハット・6 クローズハイハット
const RHYTHM_SNARE = 1;
const RHYTHM_BASS = 2;
const RHYTHM_HI_HAT = 6;
const rhythmDrum = (drum, beats) => `music.play_drum(drum: ${drum}, beats: ${beats})\n`;
const rhythmRest = (beats) => `music.rest(${beats})\n`;
const rhythmScript = (body) => `when_flag_clicked do\n${body.replace(/^/gm, '  ')}end\n`;
const rhythmRepeat = (times, body) => `${times}.times do\n${body.replace(/^/gm, '  ')}end\n`;
// 1 小節「タン・タン・タン・ウン」（4 分音符 3 つと 4 分休符）
const RHYTHM_MEASURE = rhythmDrum(RHYTHM_SNARE, 1).repeat(3) + rhythmRest(1);
// 最後の小節「タン・タタ・タン・ウン」（2 拍目を 8 分音符 2 つに）
const RHYTHM_LAST_MEASURE =
    rhythmDrum(RHYTHM_SNARE, 1) +
    rhythmDrum(RHYTHM_SNARE, 0.5).repeat(2) +
    rhythmDrum(RHYTHM_SNARE, 1) +
    rhythmRest(1);
const RHYTHM_ONE = rhythmScript(RHYTHM_MEASURE);
const RHYTHM_FOUR = rhythmScript(rhythmRepeat(4, RHYTHM_MEASURE));
const RHYTHM_ENDING = rhythmScript(rhythmRepeat(3, RHYTHM_MEASURE) + RHYTHM_LAST_MEASURE);
// 旗のスクリプトを 2 本: バスドラムは 1 拍ずつ、ハイハットは 8 分音符で刻む（どちらも 4 小節）
const RHYTHM_BASS_SCRIPT = rhythmScript(rhythmRepeat(16, rhythmDrum(RHYTHM_BASS, 1)));
const RHYTHM_TWO_DRUMS = RHYTHM_BASS_SCRIPT + rhythmScript(rhythmRepeat(32, rhythmDrum(RHYTHM_HI_HAT, 0.5)));
// キーの 1・2・3 でド・レ・ミ（音符の番号 60・62・64）。楽器は旗でえらぶ
const RHYTHM_KEYS = [
    ['1', 60],
    ['2', 62],
    ['3', 64],
];
const rhythmKeyScript = (key, note) =>
    `when_key_pressed("${key}") do\n  music.play_note(note: ${note}, beats: 1)\nend\n`;
const RHYTHM_INSTRUMENT = 'when_flag_clicked do\n  music.instrument = 1\nend\n';
const RHYTHM_KEY_SCRIPTS = RHYTHM_KEYS.map(([key, note]) => rhythmKeyScript(key, note)).join('');
const RHYTHM_MELODY = `when_flag_clicked do\n  music.instrument = 3\nend\n${RHYTHM_KEY_SCRIPTS}`;
const RHYTHM_EVENT = { event: ['event_whenflagclicked'] };
const RHYTHM_DRUMS = {
    music: [
        { opcode: 'music_playDrumForBeats', inputs: { DRUM: RHYTHM_SNARE, BEATS: 1 } },
        { opcode: 'music_restForBeats', inputs: { BEATS: 1 } },
    ],
};
const RHYTHM_REPEAT = { control: ['control_repeat'] };
const rhythmDrumBlock = (beats, extra = {}) => ({
    opcode: 'music_playDrumForBeats',
    args: { BEATS: beats },
    ...extra,
});

const rhythmLesson1 = defineLesson({
    id: 'rhythm-l1',
    challenges: [
        // 1 4 拍のリズム: 旗で「タン・タン・タン・ウン」（ドラム 3 つと休み 1 つ）
        {
            id: 'rhythm-l1-beat',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('rhythm-l1-beat', 'task'),
            setup: RHYTHM_START,
            allowedBlocks: { ...RHYTHM_EVENT, ...RHYTHM_DRUMS },
            steps: withTitles('rhythm-l1-beat', [
                { target: HINT_TARGETS.PALETTE, blocks: 'when_flag_clicked do\nend\n', spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: rhythmScript(rhythmDrum(RHYTHM_SNARE, 1)) },
                { target: HINT_TARGETS.CODE_AREA, blocks: RHYTHM_ONE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('rhythm-l1-beat', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: RHYTHM_FLAG,
                    together: true,
                    blocks: [rhythmDrumBlock({ gte: 1 }, { count: 3 }), 'music_restForBeats'],
                },
            ],
            quiz: challengeQuiz('rhythm-l1-beat', 1),
            code: RHYTHM_ONE,
        },
        // 2 くり返して 4 小節: 1 の小節を「繰り返す」で 4 回（ドラムは 12 回鳴る）
        {
            id: 'rhythm-l1-repeat',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('rhythm-l1-repeat', 'task'),
            setup: RHYTHM_START,
            allowedBlocks: { ...RHYTHM_EVENT, ...RHYTHM_REPEAT, ...RHYTHM_DRUMS },
            steps: withTitles('rhythm-l1-repeat', [
                { target: HINT_TARGETS.PALETTE, blocks: RHYTHM_ONE, spotlight: true },
                { target: HINT_TARGETS.CODE_AREA, blocks: RHYTHM_FOUR },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('rhythm-l1-repeat', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: RHYTHM_FLAG,
                    together: true,
                    blocks: ['control_repeat', { opcode: 'music_playDrumForBeats', count: 12 }],
                },
            ],
            code: RHYTHM_FOUR,
        },
        // 3 最後だけ変える: 3 回くり返したあと、最後の小節に 8 分音符（0.5 拍）を入れて終わる
        {
            id: 'rhythm-l1-ending',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('rhythm-l1-ending', 'task'),
            setup: RHYTHM_START,
            allowedBlocks: { ...RHYTHM_EVENT, ...RHYTHM_REPEAT, ...RHYTHM_DRUMS },
            steps: withTitles('rhythm-l1-ending', [
                { target: HINT_TARGETS.PALETTE, blocks: RHYTHM_FOUR, spotlight: true },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: rhythmScript(rhythmRepeat(3, RHYTHM_MEASURE) + RHYTHM_MEASURE),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: RHYTHM_ENDING },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('rhythm-l1-ending', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: RHYTHM_FLAG,
                    together: true,
                    blocks: ['control_repeat', rhythmDrumBlock({ gt: 0, lt: 1 })],
                },
            ],
            quiz: challengeQuiz('rhythm-l1-ending', 1),
            code: RHYTHM_ENDING,
        },
        // 4（発展）2 つの楽器をいっしょに: 旗のスクリプトを 2 本にして、バスドラムとハイハットを同時に鳴らす
        {
            id: 'rhythm-l1-together',
            advanced: true,
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('rhythm-l1-together', 'task'),
            setup: RHYTHM_START,
            allowedBlocks: { ...RHYTHM_EVENT, ...RHYTHM_REPEAT, ...RHYTHM_DRUMS },
            steps: withTitles('rhythm-l1-together', [
                { target: HINT_TARGETS.PALETTE, blocks: RHYTHM_BASS_SCRIPT, spotlight: true },
                { target: HINT_TARGETS.CODE_AREA, blocks: RHYTHM_TWO_DRUMS },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('rhythm-l1-together', 2),
            // 2 本の旗のスクリプトで、バスドラムとハイハット（オープンでもクローズでもよい）が鳴った。同時に鳴ったかは見ない
            goal: [
                {
                    type: 'uses',
                    trigger: RHYTHM_FLAG,
                    blocks: [
                        { opcode: 'music_playDrumForBeats', args: { DRUM: RHYTHM_BASS } },
                        { opcode: 'music_playDrumForBeats', args: { DRUM: /^[56]$/ } },
                    ],
                },
            ],
            code: RHYTHM_TWO_DRUMS,
        },
        // 5（発展）キーでメロディ: 1・2・3 のキーでド・レ・ミを、えらんだ楽器で鳴らす
        {
            id: 'rhythm-l1-melody',
            advanced: true,
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('rhythm-l1-melody', 'task'),
            setup: RHYTHM_START,
            allowedBlocks: {
                event: ['event_whenflagclicked', { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: '1' } }],
                music: [
                    { opcode: 'music_setInstrument', inputs: { INSTRUMENT: 1 } },
                    { opcode: 'music_playNoteForBeats', inputs: { NOTE: 60, BEATS: 1 } },
                ],
            },
            steps: withTitles('rhythm-l1-melody', [
                { target: HINT_TARGETS.PALETTE, blocks: rhythmKeyScript('1', 60), spotlight: true },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: RHYTHM_KEY_SCRIPTS,
                },
                // 旗の下に「楽器を…にする」をつなげる（絵はそのスクリプトだけ）
                { target: HINT_TARGETS.CODE_AREA, blocks: RHYTHM_INSTRUMENT },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('rhythm-l1-melody', 2),
            goal: [
                ...RHYTHM_KEYS.map(([key, note]) => ({
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key },
                    blocks: [{ opcode: 'music_playNoteForBeats', args: { NOTE: note } }],
                })),
                { type: 'uses', blocks: ['music_setInstrument'] },
            ],
            code: RHYTHM_MELODY,
        },
    ],
});

// コース「ちほうクイズをつくろう」（社会・小学 4 年・書籍の第 3 章「なぞなぞゲームをつくろう！」への入り口・#2797）。
// 書籍とは題材を変え、県の名前から地方（8 地方区分）を当てるクイズにする。聞いて答える → 点数（変数）→ リストから順に出す
// まで必須、まちがえた県をためる（リストに追加）・ふるさとの紹介（スプライトを押したとき）は発展。どれもブロックだけで作る。
// 答えはひらがなで入力する（かな入力で時間がかかるので、県の名前は課題とリストに入れておく）。
// 判定は言った文字・変数・リストの中身で見る（プログラムの形は見ない）
const REGION_WORDS = {
    ja: {
        score: '$得点',
        number: '$番号',
        prefectures: '$県名',
        regions: '$地方',
        weak: '$にがて',
        quiz: [
            ['鳥取', 'ちゅうごく'],
            ['宮城', 'とうほく'],
            ['香川', 'しこく'],
        ],
        question: (name) => `${name}県は何地方？`,
        questionSuffix: '県は何地方？',
        correct: 'せいかい！',
        wrong: 'ざんねん！ ちゅうごく地方だよ',
        answerIs: 'こたえは ',
        review: 'にがて: ',
        introGuide: '町の 建物を おしてね',
        intro: [
            'ここは わたしの すんでいる 町だよ',
            'おいしい くだものが とれるよ',
            '夏には 大きな おまつりが あるよ',
        ],
    },
    'ja-Hira': {
        score: '$とくてん',
        number: '$ばんごう',
        prefectures: '$けんめい',
        regions: '$ちほう',
        weak: '$にがて',
        quiz: [
            ['とっとり', 'ちゅうごく'],
            ['みやぎ', 'とうほく'],
            ['かがわ', 'しこく'],
        ],
        question: (name) => `${name}けんは なにちほう？`,
        questionSuffix: 'けんは なにちほう？',
        correct: 'せいかい！',
        wrong: 'ざんねん！ ちゅうごくちほうだよ',
        answerIs: 'こたえは ',
        review: 'にがて: ',
        introGuide: 'まちの たてものを おしてね',
        intro: [
            'ここは わたしの すんでいる まちだよ',
            'おいしい くだものが とれるよ',
            'なつには おおきな おまつりが あるよ',
        ],
    },
    en: {
        score: '$score',
        number: '$number',
        prefectures: '$prefectures',
        regions: '$regions',
        weak: '$review',
        quiz: [
            ['Tottori', 'Chugoku'],
            ['Miyagi', 'Tohoku'],
            ['Kagawa', 'Shikoku'],
        ],
        question: (name) => `Which region is ${name} in?`,
        questionSuffix: null,
        correct: 'Correct!',
        wrong: 'Sorry! It is Chugoku.',
        answerIs: 'The answer is ',
        review: 'Review: ',
        introGuide: 'Click the building',
        intro: ['This is the town I live in', 'We grow tasty fruit', 'We have a big festival in summer'],
    },
};
const regionCode = (make) =>
    Object.fromEntries(Object.entries(REGION_WORDS).map(([locale, words]) => [locale, make(words)]));
// どの locale の名前でも（判定は、locale をまたいだ作品のためにどれでも通す）。変数・リストの名前は `$` を外す
const regionNames = (key) => [...new Set(Object.values(REGION_WORDS).map((words) => words[key].replace(/^\$/, '')))];
const REGION_FLAG = Object.freeze({ hat: 'event_whenflagclicked' });
// 1 の答え（鳥取県 → 中国地方）。表記のゆれ（ちゅうごく／ちゅうごくちほう／中国地方／Chugoku）はどれも正解
const REGION_CORRECT_ANSWER = /^\s*(中国|ちゅうごく|chugoku)(地方|ちほう)?\s*$/i;
const REGION_WRONG_ANSWER = /^(?!\s*(中国|ちゅうごく|chugoku)(地方|ちほう)?\s*$)/i;
// 1 のセリフ。正しいときは「せいかい」（「不正解」「Incorrect」はふくめない）、まちがえたときは「せいかい」を言わずに
// 地方の名前を言う（分けずにいつも「せいかい！ ちゅうごく地方だよ」と言うプログラムを通さない）
const REGION_CORRECT_TEXT = /(?<![ふ不])(せいかい|正解)|\bcorrect/i;
const REGION_WRONG_TEXT = new RegExp(
    `^(?![\\s\\S]*(${REGION_CORRECT_TEXT.source}))[\\s\\S]*(中国|ちゅうごく|chugoku)`,
    'i',
);
// 2〜4 の問題の文（locale ごと）と、リストから作る問題の文（「(県名) と (県は何地方？)」。en は前に置く）
const regionQuestion = (w, i) => w.question(w.quiz[i][0]);
const regionListQuestion = (w) =>
    w.questionSuffix === null
        ? `"Which region is " + ${w.prefectures}[${w.number} - 1] + " in?"`
        : `${w.prefectures}[${w.number} - 1] + "${w.questionSuffix}"`;
const indent = (text, depth) => text.replace(/^(?=.)/gm, '  '.repeat(depth));

// 1 の答え: 旗で 1 問聞いて、あっていれば「せいかい！」、ちがえば答えを言う
const regionAskBody = (w) =>
    `ask("${regionQuestion(w, 0)}")\nif answer == "${w.quiz[0][1]}"\n  say("${w.correct}", 2)\nelse\n` +
    `  say("${w.wrong}", 2)\nend\n`;
const REGION_ASK = regionCode((w) => `when_flag_clicked do\n${indent(regionAskBody(w), 1)}end\n`);
// 2 の答え: 得点を 0 にして 3 問を順に出し、あっていたら得点を 1 ふやし、最後に得点を言う
const regionScoreQuestion = (w, i) =>
    `ask("${regionQuestion(w, i)}")\nif answer == "${w.quiz[i][1]}"\n  ${w.score} += 1\nend\n`;
const REGION_SCORE = regionCode(
    (w) =>
        `when_flag_clicked do\n  ${w.score} = 0\n` +
        `${indent([0, 1, 2].map((i) => regionScoreQuestion(w, i)).join(''), 1)}  say(${w.score}, 2)\nend\n`,
);
// 3 の答え: 2 つのリストに 3 つずつ入れ、番号を 1 から 1 ずつふやして、リストの順に全部出す
const regionFillLists = (w) =>
    `${w.prefectures}.clear\n${w.quiz.map(([name]) => `${w.prefectures}.push("${name}")\n`).join('')}` +
    `${w.regions}.clear\n${w.quiz.map(([, region]) => `${w.regions}.push("${region}")\n`).join('')}`;
const regionListLoop = (w, onWrong = '') =>
    `${w.number} = 1\n3.times do\n  ask(${regionListQuestion(w)})\n` +
    `  if answer == ${w.regions}[${w.number} - 1]\n    say("${w.correct}", 2)\n  else\n` +
    `    say("${w.answerIs}" + ${w.regions}[${w.number} - 1], 2)\n${indent(onWrong, 2)}  end\n` +
    `  ${w.number} += 1\nend\n`;
const REGION_LIST = regionCode(
    (w) => `when_flag_clicked do\n${indent(regionFillLists(w) + regionListLoop(w), 1)}end\n`,
);
// 4 の答え: まちがえた県を「にがて」にため、最後に「にがて」を言う
const regionWeakBody = (w) => {
    const loop = regionListLoop(w, `${w.weak}.push(${w.prefectures}[${w.number} - 1])\n`);
    return `${regionFillLists(w)}${w.weak}.clear\n${loop}say("${w.review}" + ${w.weak}, 2)\n`;
};
const REGION_WEAK = regionCode((w) => `when_flag_clicked do\n${indent(regionWeakBody(w), 1)}end\n`);
// 5 の答え（足したスプライトの「Buildings」に入れる）: 押したら紹介の文を 3 つ順に言う
const REGION_INTRO_SPRITE = 'Buildings';
const REGION_INTRO = regionCode(
    (w) => `when_clicked do\n${w.intro.map((text) => `  say("${text}", 2)\n`).join('')}end\n`,
);
// 5 の答えのネコ: 旗で、建物を押すよう言う（「プログラムを入れる」は code が要るので、紹介とは別に入れる）
const REGION_INTRO_GUIDE = regionCode((w) => `when_flag_clicked do\n  say("${w.introGuide}", 2)\nend\n`);
const REGION_ASK_BLOCK = {
    opcode: 'sensing_askandwait',
    inputs: { QUESTION: regionCode((w) => regionQuestion(w, 0)) },
};
const REGION_SAY = (key) => ({
    opcode: 'looks_sayforsecs',
    inputs: { MESSAGE: regionCode((w) => w[key]) },
});
const REGION_EVENT = { event: ['event_whenflagclicked'] };
const REGION_SENSING = { sensing: [REGION_ASK_BLOCK, 'sensing_answer'] };
const REGION_IF = { control: ['control_if', 'control_if_else'] };
const REGION_OPERATORS = { operators: ['operator_equals'] };
const REGION_LOOKS = { looks: [REGION_SAY('correct'), REGION_SAY('wrong')] };

const regionLesson1 = defineLesson({
    id: 'region-l1',
    challenges: [
        // 1 ちほうクイズを出そう: 旗で 1 問聞き、あっていれば「せいかい！」、ちがえば答えを言う。判定は、正しい答えの
        // ときにせいかいと言い、まちがった答えのときに地方の名前を言ったこと（表記のゆれは正規表現で通す）
        {
            id: 'region-l1-ask',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('region-l1-ask', 'task'),
            allowedBlocks: { ...REGION_EVENT, ...REGION_SENSING, ...REGION_IF, ...REGION_OPERATORS, ...REGION_LOOKS },
            steps: withTitles('region-l1-ask', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode((w) => `when_flag_clicked do\n  ask("${regionQuestion(w, 0)}")\nend\n`),
                    spotlight: true,
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode(
                        (w) =>
                            `ask("${regionQuestion(w, 0)}")\nif false\n  say("${w.correct}", 2)\nelse\n` +
                            `  say("${w.wrong}", 2)\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: regionCode((w) => `answer == "${w.quiz[0][1]}"\n`) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('region-l1-ask', 2),
            goal: [
                { type: 'said', trigger: REGION_FLAG, text: REGION_CORRECT_TEXT, answer: REGION_CORRECT_ANSWER },
                { type: 'said', trigger: REGION_FLAG, text: REGION_WRONG_TEXT, answer: REGION_WRONG_ANSWER },
            ],
            quiz: challengeQuiz('region-l1-ask', 1),
            code: REGION_ASK,
        },
        // 2 3 問出して点数をつけよう: 変数「得点」を 0 にし、3 つのちがう問題を順に出して、あっていたら 1 ふやし、
        // 最後に得点を言う
        {
            id: 'region-l1-score',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.VARIABLES },
            task: challengeMessage('region-l1-score', 'task'),
            allowedBlocks: {
                ...REGION_EVENT,
                ...REGION_SENSING,
                control: ['control_if'],
                ...REGION_OPERATORS,
                data: ['data_setvariableto', 'data_changevariableby', 'data_variable'],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('region-l1-score', [
                { target: HINT_TARGETS.PALETTE, spotlight: true },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode(
                        (w) => `when_flag_clicked do\n  ${w.score} = 0\n${indent(regionScoreQuestion(w, 0), 1)}end\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode((w) => regionScoreQuestion(w, 1) + regionScoreQuestion(w, 2)),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: REGION_SCORE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('region-l1-score', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: REGION_FLAG,
                    together: true,
                    blocks: [
                        'data_setvariableto',
                        { opcode: 'sensing_askandwait', distinct: 'QUESTION', count: 3 },
                        'data_changevariableby',
                    ],
                },
                { type: 'said', trigger: REGION_FLAG, equalsVariable: regionNames('score') },
            ],
            code: REGION_SCORE,
        },
        // 3 リストから順番に出そう: リスト「県名」「地方」に 3 つずつ入れ、番号を 1 から 1 ずつふやして、
        // 「(番号) 番目」の県を聞き、同じ番号の地方と比べる
        {
            id: 'region-l1-list',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('region-l1-list', 'task'),
            allowedBlocks: {
                ...REGION_EVENT,
                ...REGION_SENSING,
                control: ['control_repeat', 'control_if_else'],
                operators: ['operator_equals', 'operator_join'],
                data: [
                    'data_setvariableto',
                    'data_changevariableby',
                    'data_variable',
                    'data_deletealloflist',
                    'data_addtolist',
                    'data_itemoflist',
                ],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('region-l1-list', [
                { target: HINT_TARGETS.PALETTE, spotlight: true },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode((w) => `when_flag_clicked do\n${indent(regionFillLists(w), 1)}end\n`),
                },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode((w) => `${w.number} = 1\n3.times do\n  ask(${regionListQuestion(w)})\nend\n`),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: REGION_LIST },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('region-l1-list', 2),
            goal: [
                { type: 'list', name: regionNames('prefectures'), length: { gte: 3 } },
                { type: 'list', name: regionNames('regions'), length: { gte: 3 } },
                {
                    type: 'uses',
                    trigger: REGION_FLAG,
                    together: true,
                    blocks: [
                        'control_repeat',
                        { opcode: 'data_itemoflist', count: 3 },
                        { opcode: 'sensing_askandwait', distinct: 'QUESTION', count: 3 },
                    ],
                },
            ],
            quiz: challengeQuiz('region-l1-list', 2),
            code: REGION_LIST,
        },
        // 4（発展）にがてをおぼえよう: まちがえた県をリスト「にがて」にためて、最後に「にがて」を言う
        {
            id: 'region-l1-weak',
            advanced: true,
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('region-l1-weak', 'task'),
            allowedBlocks: {
                ...REGION_EVENT,
                ...REGION_SENSING,
                control: ['control_repeat', 'control_if_else'],
                operators: ['operator_equals', 'operator_join'],
                data: [
                    'data_setvariableto',
                    'data_changevariableby',
                    'data_variable',
                    'data_listcontents',
                    'data_deletealloflist',
                    'data_addtolist',
                    'data_itemoflist',
                ],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('region-l1-weak', [
                { target: HINT_TARGETS.PALETTE, spotlight: true },
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: regionCode(
                        (w) =>
                            `if answer == ${w.regions}[${w.number} - 1]\n  say("${w.correct}", 2)\nelse\n` +
                            `  say("${w.answerIs}" + ${w.regions}[${w.number} - 1], 2)\n` +
                            `  ${w.weak}.push(${w.prefectures}[${w.number} - 1])\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: REGION_WEAK },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('region-l1-weak', 2),
            goal: [
                // まちがえた県だけ（全部の県を入れるプログラムを通さない・#2849）
                {
                    type: 'list',
                    name: regionNames('weak'),
                    length: { gte: 1 },
                    wrongAnswers: { questions: regionNames('prefectures'), answers: regionNames('regions') },
                },
                {
                    type: 'uses',
                    trigger: REGION_FLAG,
                    together: true,
                    blocks: ['data_addtolist', 'data_listcontents'],
                },
            ],
            code: REGION_WEAK,
        },
        // 5（発展）ふるさとを紹介しよう: スプライトを 1 つ足し、押したら紹介の文を 3 つ順に言う
        {
            id: 'region-l1-intro',
            advanced: true,
            card: { category: CATEGORIES.LOOKS, main: CATEGORIES.EVENTS },
            task: challengeMessage('region-l1-intro', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked', 'event_whenthisspriteclicked'],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('region-l1-intro', [
                { target: HINT_TARGETS.SPRITE_LIST, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: REGION_INTRO },
                // ネコ（遊ぶ人への案内）。判定には入れない
                { target: HINT_TARGETS.SPRITE_LIST },
                { target: HINT_TARGETS.PALETTE, blocks: REGION_INTRO_GUIDE },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('region-l1-intro', 2),
            goal: [
                { type: 'sprites', min: 2 },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: ['looks_sayforsecs', 'looks_say'], distinct: 'MESSAGE', count: 3 }],
                },
            ],
            // 紹介のプログラムは足したスプライト（いなければライブラリから足す）に入れ、code はネコに入れる
            code: REGION_INTRO_GUIDE,
            spriteCodes: [{ sprite: REGION_INTRO_SPRITE, code: REGION_INTRO }],
        },
    ],
});

// コース「キャッチゲームをつくろう」（学級活動・総合・小学 5 年生〜・書籍の第 4 章「シューティングゲームをつくろう！」への
// 入り口・#2798）。書籍とは題材を変え（撃つのではなく、上から落ちるリンゴをボウルで受ける）、考え方（キーで動かす・座標・
// 〜まで繰り返す・当たり判定・得点の変数・乱数・クローン）を章とそろえる。必須の 3 つでゲームの形（動かす・落とす・
// 当たる）、発展の 2 つ（授業中に早く終わった子）で得点とクローン。どれも新しい作品で、ネコをライブラリの Bowl と Apple に
// 置きかえて始める（1 はボウル、2 からはリンゴを編集する。ボウルを下に置くプログラムは始めから入れておく）。
// 判定は動いた結果で見る（キーのスクリプトで x が増えた・減った、旗のスクリプトで「〜まで繰り返す」と y を減らす、など）
const CATCH_BOWL = 'Bowl';
const CATCH_APPLE = 'Apple';
// 言語ごとの言葉（言うこと・得点の変数）。en は英語の UI で作った作品の名前
const CATCH_WORDS = Object.freeze({
    ja: Object.freeze({ say: 'キャッチ！', score: '得点' }),
    'ja-Hira': Object.freeze({ say: 'キャッチ！', score: 'とくてん' }),
    en: Object.freeze({ say: 'Caught!', score: 'score' }),
});
const catchLocalized = (make) => perLocale(CATCH_WORDS, make);
const CATCH_SCORE_VARIABLE = Object.values(CATCH_WORDS).map((w) => w.score);
const CATCH_SAID = /^(キャッチ|caught)/i;
// ボウルを下に置く（始めから入れておく）と、左右の矢印キーで動かす（1 の答え）
const CATCH_BOWL_START = 'when_flag_clicked do\n  go_to([0, -130])\nend\n';
const CATCH_BOWL_RIGHT = 'when_key_pressed("right arrow") do\n  self.x += 10\nend\n';
const CATCH_BOWL_CODE = `${CATCH_BOWL_START}\n${CATCH_BOWL_RIGHT}\nwhen_key_pressed("left arrow") do\n  self.x += -10\nend\n`;
// 2 からはリンゴを編集する。ボウルは 1 の答えを入れておく（矢印キーで動かせる）
const CATCH_APPLE_START = Object.freeze({
    sprites: [CATCH_APPLE, CATCH_BOWL],
    spriteCodes: [{ sprite: CATCH_BOWL, code: CATCH_BOWL_CODE }],
});
const CATCH_SPRITE_CODES = [{ sprite: CATCH_BOWL, code: CATCH_BOWL_CODE }];
const CATCH_FLAG = Object.freeze({ hat: 'event_whenflagclicked' });
// 行を 2 つ下げる（空の行と、最後の改行のあとは下げない）
const catchIndent = (code) => code.replace(/^(?=.)/gm, '  ');
// 端に触れるまで、y を 5 ずつ減らす（落ちる）。inner は「y を変える」の下に入れるもの
const catchFall = (inner = '') => `until touching?("_edge_")\n  self.y += -5\n${catchIndent(inner)}end\n`;
const catchFlag = (body) => `when_flag_clicked do\n${catchIndent(body)}end\n`;
const catchTouch = (inside) => `if touching?("${CATCH_BOWL}")\n${catchIndent(inside)}end\n`;
const catchCatchInside = (words) => `say("${words.say}", 1)\nhide\n`;
const CATCH_L2_CODE = catchFlag(`go_to([0, 140])\nshow\n${catchFall()}hide\n`);
const CATCH_L3_CODE = catchLocalized((w) =>
    catchFlag(`go_to([0, 140])\nshow\n${catchFall(catchTouch(catchCatchInside(w)))}hide\n`),
);
// 4: 得点を 0 にして、ずっと「どこかの x の上から落とす」。キャッチしたら得点を 1 ふやして隠れる（言うと、そのあいだ
// リンゴが止まるので、答えでは言わない）
const catchScoreInside = (words) => `$${words.score} += 1\nhide\n`;
const catchRandomDrop = (words) =>
    `go_to([rand(-200..200), 140])\nshow\n${catchFall(catchTouch(catchScoreInside(words)))}hide\n`;
const CATCH_L4_CODE = catchLocalized((w) =>
    catchFlag(`$${w.score} = 0\nloop do\n${catchIndent(catchRandomDrop(w))}end\n`),
);
// 5: もとのリンゴは隠れて、1 秒ごとに自分のクローンを作る。クローンが落ちて、端に触れたら消える
const catchCloneMaker = (words) =>
    catchFlag(`$${words.score} = 0\nhide\nloop do\n  create_clone("_myself_")\n  sleep(1)\nend\n`);
const catchCloneFall = (words) =>
    `when_start_as_a_clone do\n${catchIndent(catchRandomDrop(words))}  delete_this_clone\nend\n`;
const CATCH_L5_CODE = catchLocalized((w) => `${catchCloneMaker(w)}\n${catchCloneFall(w)}`);
const CATCH_FALL_BLOCKS = {
    event: ['event_whenflagclicked'],
    control: ['control_repeat_until'],
    motion: [
        { opcode: 'motion_gotoxy', inputs: { X: 0, Y: 140 } },
        { opcode: 'motion_changeyby', inputs: { DY: -5 } },
    ],
    looks: ['looks_show', 'looks_hide'],
    // 「[端 ▼] に触れた」のメニューは入力の影なので inputs に書く（block-defaults.js）
    sensing: [{ opcode: 'sensing_touchingobject', inputs: { TOUCHINGOBJECTMENU: '_edge_' } }],
};
const catchFallingY = { opcode: 'motion_changeyby', args: { DY: { lt: 0 } } };

const catchLesson1 = defineLesson({
    id: 'catch-l1',
    challenges: [
        // 1 ボウルを左右に動かそう: 右と左の矢印キーで x 座標を変える（ボウルを下に置くプログラムは入れてある）
        {
            id: 'catch-l1-bowl',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('catch-l1-bowl', 'task'),
            setup: { sprites: [CATCH_BOWL, CATCH_APPLE], code: CATCH_BOWL_START },
            allowedBlocks: {
                event: [
                    'event_whenflagclicked',
                    { opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'right arrow' } },
                ],
                motion: ['motion_gotoxy', { opcode: 'motion_changexby', inputs: { DX: 10 } }],
            },
            steps: withTitles('catch-l1-bowl', [
                { target: HINT_TARGETS.CODE_AREA, noPalette: true, blocks: CATCH_BOWL_START, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: 'when_key_pressed("right arrow") do\nend\n' },
                { target: HINT_TARGETS.PALETTE, blocks: CATCH_BOWL_RIGHT },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: 'when_key_pressed("left arrow") do\n  self.x += -10\nend\n',
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('catch-l1-bowl', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'right arrow' },
                    blocks: [{ opcode: 'motion_changexby', args: { DX: { gt: 0 } } }],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'left arrow' },
                    blocks: [{ opcode: 'motion_changexby', args: { DX: { lt: 0 } } }],
                },
            ],
            code: CATCH_BOWL_CODE,
        },
        // 2 リンゴを落とそう: 旗で上へ行き、端に触れるまで y を減らして、下まで来たら隠れる
        {
            id: 'catch-l1-fall',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.CONTROL },
            task: challengeMessage('catch-l1-fall', 'task'),
            setup: CATCH_APPLE_START,
            allowedBlocks: CATCH_FALL_BLOCKS,
            steps: withTitles('catch-l1-fall', [
                { target: HINT_TARGETS.SPRITE_LIST, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: catchFlag('go_to([0, 140])\nshow\n') },
                { target: HINT_TARGETS.PALETTE, blocks: catchFlag(`go_to([0, 140])\nshow\n${catchFall()}`) },
                { target: HINT_TARGETS.CODE_AREA, blocks: CATCH_L2_CODE },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('catch-l1-fall', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: CATCH_FLAG,
                    together: true,
                    blocks: ['control_repeat_until', catchFallingY, 'looks_hide'],
                },
            ],
            quiz: challengeQuiz('catch-l1-fall', 1),
            code: CATCH_L2_CODE,
            spriteCodes: CATCH_SPRITE_CODES,
        },
        // 3 キャッチしよう: 落ちるあいだに、ボウルに触れたら「キャッチ！」と言って隠れる
        {
            id: 'catch-l1-catch',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.SENSING },
            task: challengeMessage('catch-l1-catch', 'task'),
            setup: { ...CATCH_APPLE_START, code: CATCH_L2_CODE },
            allowedBlocks: {
                ...CATCH_FALL_BLOCKS,
                control: ['control_repeat_until', 'control_if'],
                looks: [
                    { opcode: 'looks_sayforsecs', inputs: { MESSAGE: catchLocalized((w) => w.say), SECS: 1 } },
                    'looks_show',
                    'looks_hide',
                ],
                // パレットの初期値は opcode ごとに 1 つ。「端に触れた」は始めのプログラムに入っているので、Bowl にする
                sensing: [{ opcode: 'sensing_touchingobject', inputs: { TOUCHINGOBJECTMENU: CATCH_BOWL } }],
            },
            steps: withTitles('catch-l1-catch', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: catchLocalized((w) => catchTouch(catchCatchInside(w))),
                    spotlight: true,
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: CATCH_L3_CODE },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('catch-l1-catch', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: CATCH_FLAG,
                    together: true,
                    blocks: [
                        'control_repeat_until',
                        { opcode: 'sensing_touchingobject', args: { TOUCHINGOBJECTMENU: CATCH_BOWL } },
                    ],
                },
                { type: 'said', text: CATCH_SAID },
            ],
            quiz: challengeQuiz('catch-l1-catch', 0),
            code: CATCH_L3_CODE,
            spriteCodes: CATCH_SPRITE_CODES,
        },
        // 4（発展）点数をつけよう: 得点を 0 にして、ずっと「どこかの x の上から落とす」。キャッチしたら得点を 1 ふやす
        {
            id: 'catch-l1-score',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.VARIABLES },
            task: challengeMessage('catch-l1-score', 'task'),
            setup: { ...CATCH_APPLE_START, code: CATCH_L3_CODE },
            steps: withTitles('catch-l1-score', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: catchLocalized((w) => `$${w.score} += 1\n`),
                    spotlight: true,
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'go_to([rand(-200..200), 140])\n' },
                { target: HINT_TARGETS.CODE_AREA, blocks: CATCH_L4_CODE },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('catch-l1-score', 2),
            goal: [
                { type: 'variable', name: CATCH_SCORE_VARIABLE, value: { gte: 3 } },
                {
                    type: 'uses',
                    trigger: CATCH_FLAG,
                    together: true,
                    blocks: ['control_forever', 'operator_random', 'data_changevariableby'],
                },
            ],
            code: CATCH_L4_CODE,
            spriteCodes: CATCH_SPRITE_CODES,
        },
        // 5（発展）たくさん落とそう: もとのリンゴは隠れて 1 秒ごとにクローンを作り、クローンが落ちて端で消える
        {
            id: 'catch-l1-clone',
            advanced: true,
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('catch-l1-clone', 'task'),
            setup: { ...CATCH_APPLE_START, code: CATCH_L4_CODE },
            steps: withTitles('catch-l1-clone', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: catchLocalized(catchCloneMaker),
                    spotlight: true,
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: catchLocalized(catchCloneFall) },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('catch-l1-clone', 2),
            goal: [
                { type: 'uses', trigger: CATCH_FLAG, blocks: [{ opcode: 'control_create_clone_of', count: 3 }] },
                {
                    type: 'uses',
                    trigger: { hat: 'control_start_as_clone' },
                    together: true,
                    blocks: [catchFallingY, 'control_delete_this_clone'],
                },
            ],
            code: CATCH_L5_CODE,
            spriteCodes: CATCH_SPRITE_CODES,
        },
    ],
});

// コース「きょうからプログラマー（Ruby）」（R1・Ruby のコース・EPIC #2806）。ブロックのコース「きょうからプログラマー」を
// 終えた子（小学 5 年生〜）が、同じプログラムを Ruby（version 2）で読み・書きかえ・書く。ルビータブで始め、小学生向けなので
// ふりがなモードを既定にする（コースの setup）。レッスン 0「ルビータブをたんけんしよう」（#3045）は、ルビータブ・Ruby の
// エディタ・ツールバー（▶・命令一覧）を、1 ページで 1 つの操作を指すヒント（ブロックの絵と Ruby を並べる）で案内する。
// コースの数には入れない（`warmup`）。判定は結果で見る（ルビータブで動いた・書きかえて動いた）
const R1_FLAG_MOVE = 'when_flag_clicked do\n  move(10)\nend\n';
const R1_FLAG_MOVE_TURN = 'when_flag_clicked do\n  move(10)\n  turn_right(15)\nend\n';
const R1_FLAG_MOVE_TURN_CHANGED = 'when_flag_clicked do\n  move(10)\n  turn_right(90)\nend\n';
const R1_MOVE_LINE = 2;
const R1_TURN_LINE = 3;
const r1RubyLine = (line) => ({ kind: HINT_FOCUS.RUBY_LINE, line });

const rubyLesson0 = defineLesson({
    id: 'ruby1-l0',
    warmup: true,
    // 1 ページで 1 つの操作を指し、できたら自分で次のページへ進む（ブロックのコースのレッスン 0 と同じ）
    autoAdvanceHints: true,
    challenges: [
        // 0-1 ルビータブをひらこう（ルビータブ・エディタ・ふりがな）: コードタブのブロックで始め、ルビータブで同じプログラムが
        // Ruby の文で書かれているのを見比べ、ルビータブのまま緑の旗で動かした
        {
            id: 'ruby1-l0-open',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l0-open', 'task'),
            // ブロックと見比べるので、コードタブで始める（コースの既定はルビータブ）
            setup: { tab: 'code', code: R1_FLAG_MOVE },
            steps: withTitles('ruby1-l0-open', [
                { target: HINT_TARGETS.RUBY_TAB, spotlight: true, advanceOn: { tab: 'ruby' } },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(R1_MOVE_LINE),
                    blocks: R1_FLAG_MOVE,
                    ruby: R1_FLAG_MOVE,
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby1-l0-open', 1),
            goal: [
                { type: 'uses', trigger: { hat: 'event_whenflagclicked' }, blocks: ['motion_movesteps'] },
                { type: 'tab', tab: 'ruby' },
            ],
            code: R1_FLAG_MOVE,
        },
        // 0-2 ▶ で動かそう（ツールバーの ▶）: ▶ はカーソルのある行のスクリプトを押して動かす（`click: 'any'`）。旗で動かしても
        // 同じに数える
        {
            id: 'ruby1-l0-run',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l0-run', 'task'),
            setup: { code: R1_FLAG_MOVE_TURN },
            steps: withTitles('ruby1-l0-run', [
                {
                    target: HINT_TARGETS.RUBY_TOOLBAR,
                    focus: { kind: HINT_FOCUS.RUBY_RUN },
                    advanceOn: { focusClicked: true },
                },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('ruby1-l0-run', 1),
            goal: [
                { type: 'uses', trigger: { click: 'any' }, blocks: ['motion_movesteps', 'motion_turnright'] },
                { type: 'tab', tab: 'ruby' },
            ],
            code: R1_FLAG_MOVE_TURN,
        },
        // 0-3 数を書きかえよう（エディタで書きかえる）: turn_right(15) の 15 を書きかえて動かした（ルビータブで書きかえた
        // Ruby がブロックになってから動いた。数はいくつでもよい）
        {
            id: 'ruby1-l0-edit',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l0-edit', 'task'),
            setup: { code: R1_FLAG_MOVE_TURN },
            steps: withTitles('ruby1-l0-edit', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(R1_TURN_LINE),
                    blocks: 'turn_right(15)\n',
                    ruby: 'turn_right(15)\n',
                },
                { target: HINT_TARGETS.RUBY_TOOLBAR, focus: { kind: HINT_FOCUS.RUBY_RUN } },
            ]),
            debug: debugTips('ruby1-l0-edit', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { click: 'any' },
                    blocks: [{ opcode: 'motion_turnright', args: { DEGREES: { ne: 15 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R1_FLAG_MOVE_TURN_CHANGED,
        },
        // 0-4 命令一覧から入れよう（ツールバーの「命令一覧」）: 命令一覧は、このチャレンジで使う命令だけを出す
        // （allowedBlocks・#3041）。move(10) の下に turn_right を入れて動かした
        {
            id: 'ruby1-l0-command-list',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l0-command-list', 'task'),
            setup: { code: R1_FLAG_MOVE },
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                motion: ['motion_movesteps', 'motion_turnright'],
            },
            steps: withTitles('ruby1-l0-command-list', [
                // 一覧ははじめから開いている（ブラウザが覚えた開閉）。スイッチを押すと閉じてしまうので、押させずに
                // 一覧が出ていることを見せ、「進める」で進む（出ていないときだけ押す・#3351）
                { target: HINT_TARGETS.RUBY_TOOLBAR, focus: { kind: HINT_FOCUS.RUBY_COMMAND_LIST } },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(R1_MOVE_LINE),
                    blocks: R1_FLAG_MOVE_TURN,
                    ruby: R1_FLAG_MOVE_TURN,
                },
                { target: HINT_TARGETS.RUBY_TOOLBAR, focus: { kind: HINT_FOCUS.RUBY_RUN } },
            ]),
            debug: debugTips('ruby1-l0-command-list', 2),
            goal: [
                { type: 'uses', trigger: { click: 'any' }, blocks: ['motion_movesteps', 'motion_turnright'] },
                { type: 'rubyEdited' },
            ],
            code: R1_FLAG_MOVE_TURN,
        },
    ],
});

// レッスン 1〜3（#3046）: ブロックのコース「きょうからプログラマー」の命令を、1 つのレッスンで「読む → 書きかえる → 書く」の
// 段で Ruby にする。読む: 答えのプログラムが入った状態で始め、「「10 歩動かす」は何行目？」にエディタの行を押して答える
// （partQuiz の行の問い・動きでは判定できないので問いで「できた」にする）。書きかえる: 同じプログラムの数・文字・▼ に当たる
// ところを書きかえて動かす（rubyEdited）。書く: 白紙のルビータブで書く。小学生向けのコースなので発展（advanced・#2806 の
// 人間の答え split）。ヒントは 3 段（ブロックの絵 → 穴あきの Ruby → ▶ で動かす）で、最後の手段は「正解のプログラムを確認する」。
// 作品の中の文字は locale で変える（ja と ja-Hira は同じひらがなの文字・en は英語）
const R1_WORDS = {
    ja: {
        hello: 'こんにちは！',
        touched: 'さわった！',
        notYet: 'まだだよ',
        ask: 'なにをはなす？',
        name: 'なまえは？',
        // 書きかえる段の答えのプログラムの、書きかえたあとの文字
        hey: 'やあ！',
        tickles: 'くすぐったい！',
        food: 'すきなたべものは？',
        caught: 'つかまえた！',
        yay: 'やったね！',
    },
    en: {
        hello: 'Hello!',
        touched: 'Touched!',
        notYet: 'Not yet',
        ask: 'What do you say?',
        name: 'What is your name?',
        hey: 'Hey!',
        tickles: 'That tickles!',
        food: 'What food do you like?',
        caught: 'Caught you!',
        yay: 'Yay!',
    },
};
const r1Code = (make) => ({ ja: make(R1_WORDS.ja), 'ja-Hira': make(R1_WORDS.ja), en: make(R1_WORDS.en) });
// 決まった文字（どの locale のものも）のままではない、空でない文字（「書きかえて動かした」の判定）
const r1Changed = (...keys) => {
    const words = keys.flatMap((key) => [R1_WORDS.ja[key], R1_WORDS.en[key]]);
    return new RegExp(`^(?!(${anyOf(words)})$)\\S`);
};
// 行を聞く問い（行の番号と、聞くブロックの名前 `quiz1`〜）
const r1LineQuiz = (challengeId, lines) => ({
    questions: lines.map((line, i) => ({ rubyLine: line, name: challengeMessage(challengeId, `quiz${i + 1}`) })),
});
// レッスンのプログラムの 1 つのスクリプト（書きかえる段のヒントの絵。帽子のブロックから描く）
const R1_L1_CLICK = r1Code((w) => `when_clicked do\n  say("${w.hello}", 2)\nend\n`);
const R1_L2_FLAG = 'when_flag_clicked do\n  4.times do\n    move(100)\n    turn_right(90)\n  end\nend\n';
const R1_L2_CLICK = r1Code(
    (w) =>
        `when_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("${w.touched}")\n    else\n` +
        `      say("${w.notYet}")\n    end\n  end\nend\n`,
);
const R1_L3_CLICK = r1Code(
    (w) => `when_clicked do\n  ask("${w.ask}")\n  $talk.push(answer)\n  $count += 1\n  broadcast("message1")\nend\n`,
);
const R1_RUN = { target: HINT_TARGETS.RUBY_TOOLBAR, focus: { kind: HINT_FOCUS.RUBY_RUN } };

// レッスン 1「キーとクリックで動かそう」: when_key_pressed・when_clicked・move・say（と、書く段の when_flag_clicked）
const R1_L1_CODE = r1Code(
    (w) => `when_key_pressed("right arrow") do\n  move(10)\nend\n\nwhen_clicked do\n  say("${w.hello}", 2)\nend\n`,
);
const R1_L1_WRITE = r1Code((w) => `when_flag_clicked do\n  move(10)\n  say("${w.hello}", 2)\nend\n`);
const rubyLesson1 = defineLesson({
    id: 'ruby1-l1',
    challenges: [
        {
            id: 'ruby1-l1-read',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('ruby1-l1-read', 'task'),
            setup: { code: R1_L1_CODE },
            partQuiz: r1LineQuiz('ruby1-l1-read', [2, 5, 6]),
            steps: withTitles('ruby1-l1-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L1_CODE, ruby: R1_L1_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby1-l1-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R1_L1_CODE,
        },
        {
            id: 'ruby1-l1-edit-say',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.LOOKS },
            task: challengeMessage('ruby1-l1-edit-say', 'task'),
            setup: { code: R1_L1_CODE },
            steps: withTitles('ruby1-l1-edit-say', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(6),
                    blocks: R1_L1_CLICK,
                    ruby: R1_L1_CLICK,
                },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('ruby1-l1-edit-say', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: 'looks_sayforsecs', args: { MESSAGE: r1Changed('hello') } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    `when_key_pressed("right arrow") do\n  move(10)\nend\n\nwhen_clicked do\n  say("${w.hey}", 2)\nend\n`,
            ),
        },
        {
            id: 'ruby1-l1-edit-key',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('ruby1-l1-edit-key', 'task'),
            setup: { code: R1_L1_CODE },
            steps: withTitles('ruby1-l1-edit-key', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(1),
                    // 書きかえたあとの形（スペースキー）を描く
                    blocks: 'when_key_pressed("space") do\n  move(10)\nend\n',
                    ruby: 'when_key_pressed("space") do\n  move(10)\nend\n',
                },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby1-l1-edit-key', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', fields: { KEY_OPTION: { ne: 'right arrow' } } },
                    blocks: ['motion_movesteps'],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    `when_key_pressed("space") do\n  move(10)\nend\n\nwhen_clicked do\n  say("${w.hello}", 2)\nend\n`,
            ),
        },
        {
            id: 'ruby1-l1-write',
            advanced: true,
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.EVENTS },
            task: challengeMessage('ruby1-l1-write', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                motion: ['motion_movesteps'],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('ruby1-l1-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L1_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: 'when_flag_clicked do\n  move(＿＿)\n  say("＿＿", 2)\nend\n',
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby1-l1-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['motion_movesteps', { opcode: ['looks_sayforsecs', 'looks_say'] }],
                },
                { type: 'rubyEdited' },
            ],
            code: R1_L1_WRITE,
        },
    ],
});

// レッスン 2「くり返しと、もし」: N.times・loop・if / else・touching?
const R1_L2_CODE = r1Code(
    (w) =>
        'when_flag_clicked do\n  4.times do\n    move(100)\n    turn_right(90)\n  end\nend\n\n' +
        `when_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("${w.touched}")\n    else\n` +
        `      say("${w.notYet}")\n    end\n  end\nend\n`,
);
const R1_L2_WRITE = 'when_flag_clicked do\n  10.times do\n    move(10)\n    turn_right(36)\n  end\nend\n';
const rubyLesson2 = defineLesson({
    id: 'ruby1-l2',
    challenges: [
        {
            id: 'ruby1-l2-read',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby1-l2-read', 'task'),
            setup: { code: R1_L2_CODE },
            partQuiz: r1LineQuiz('ruby1-l2-read', [2, 9, 12]),
            steps: withTitles('ruby1-l2-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L2_CODE, ruby: R1_L2_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(5) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby1-l2-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R1_L2_CODE,
        },
        {
            id: 'ruby1-l2-edit-times',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l2-edit-times', 'task'),
            setup: { code: R1_L2_CODE },
            steps: withTitles('ruby1-l2-edit-times', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(2),
                    blocks: R1_L2_FLAG,
                    ruby: R1_L2_FLAG,
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(4) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby1-l2-edit-times', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_repeat', { opcode: 'motion_turnright', args: { DEGREES: { ne: 90 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    'when_flag_clicked do\n  3.times do\n    move(100)\n    turn_right(120)\n  end\nend\n\n' +
                    `when_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("${w.touched}")\n    else\n` +
                    `      say("${w.notYet}")\n    end\n  end\nend\n`,
            ),
        },
        {
            id: 'ruby1-l2-edit-if',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby1-l2-edit-if', 'task'),
            setup: { code: R1_L2_CODE },
            steps: withTitles('ruby1-l2-edit-if', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(11),
                    blocks: R1_L2_CLICK,
                    ruby: R1_L2_CLICK,
                },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('ruby1-l2-edit-if', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [
                        'sensing_touchingobject',
                        {
                            opcode: 'looks_say',
                            args: { MESSAGE: r1Changed('touched', 'notYet') },
                        },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    'when_flag_clicked do\n  4.times do\n    move(100)\n    turn_right(90)\n  end\nend\n\n' +
                    `when_clicked do\n  loop do\n    if touching?("_mouse_")\n      say("${w.tickles}")\n    else\n` +
                    `      say("${w.notYet}")\n    end\n  end\nend\n`,
            ),
        },
        {
            id: 'ruby1-l2-write',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby1-l2-write', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                motion: ['motion_movesteps', 'motion_turnright'],
                control: ['control_repeat'],
            },
            steps: withTitles('ruby1-l2-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L2_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: 'when_flag_clicked do\n  ＿＿.times do\n    move(10)\n    turn_right(＿＿)\n  end\nend\n',
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby1-l2-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['control_repeat', 'motion_movesteps', 'motion_turnright'],
                },
                { type: 'rubyEdited' },
            ],
            code: R1_L2_WRITE,
        },
    ],
});

// レッスン 3「聞いて、覚えて、合図しよう」: ask / answer・$変数・リスト・broadcast / when_receive。変数とリストは
// 「すべてのスプライト用」（`$`）。名前は locale で変えない（Ruby の名前は英字で書く・命令一覧の `$score`・`$list` と同じ）
const R1_L3_CODE = r1Code(
    (w) =>
        'when_flag_clicked do\n  $count = 0\n  $talk.clear\nend\n\n' +
        `when_clicked do\n  ask("${w.ask}")\n  $talk.push(answer)\n  $count += 1\n  broadcast("message1")\nend\n\n` +
        'when_receive("message1") do\n  say(answer, 2)\nend\n',
);
const R1_L3_WRITE = r1Code(
    (w) => `when_flag_clicked do\n  ask("${w.name}")\n  $name = answer\n  say($name, 2)\nend\n`,
);
const rubyLesson3 = defineLesson({
    id: 'ruby1-l3',
    challenges: [
        {
            id: 'ruby1-l3-read',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby1-l3-read', 'task'),
            setup: { code: R1_L3_CODE },
            partQuiz: r1LineQuiz('ruby1-l3-read', [7, 8, 13]),
            steps: withTitles('ruby1-l3-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L3_CODE, ruby: R1_L3_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(10) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby1-l3-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R1_L3_CODE,
        },
        {
            id: 'ruby1-l3-edit-ask',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby1-l3-edit-ask', 'task'),
            setup: { code: R1_L3_CODE },
            steps: withTitles('ruby1-l3-edit-ask', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(7),
                    blocks: R1_L3_CLICK,
                    ruby: R1_L3_CLICK,
                },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('ruby1-l3-edit-ask', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: 'sensing_askandwait', args: { QUESTION: r1Changed('ask') } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    'when_flag_clicked do\n  $count = 0\n  $talk.clear\nend\n\n' +
                    `when_clicked do\n  ask("${w.food}")\n  $talk.push(answer)\n  $count += 1\n` +
                    '  broadcast("message1")\nend\n\nwhen_receive("message1") do\n  say(answer, 2)\nend\n',
            ),
        },
        {
            id: 'ruby1-l3-edit-count',
            card: { category: CATEGORIES.EVENTS, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby1-l3-edit-count', 'task'),
            setup: { code: R1_L3_CODE },
            steps: withTitles('ruby1-l3-edit-count', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(9),
                    blocks: R1_L3_CLICK,
                    ruby: R1_L3_CLICK,
                },
                { target: HINT_TARGETS.STAGE, focus: L0_CAT },
            ]),
            debug: debugTips('ruby1-l3-edit-count', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenthisspriteclicked' },
                    blocks: [{ opcode: 'data_changevariableby', args: { VALUE: { ne: 1 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code(
                (w) =>
                    'when_flag_clicked do\n  $count = 0\n  $talk.clear\nend\n\n' +
                    `when_clicked do\n  ask("${w.ask}")\n  $talk.push(answer)\n  $count += 10\n` +
                    '  broadcast("message1")\nend\n\nwhen_receive("message1") do\n  say(answer, 2)\nend\n',
            ),
        },
        {
            id: 'ruby1-l3-write',
            advanced: true,
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby1-l3-write', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                looks: ['looks_sayforsecs'],
                sensing: ['sensing_askandwait', 'sensing_answer'],
                data: ['data_setvariableto', 'data_variable'],
            },
            steps: withTitles('ruby1-l3-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L3_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: 'when_flag_clicked do\n  ask("＿＿")\n  $name = ＿＿\n  say(＿＿, 2)\nend\n',
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby1-l3-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: ['sensing_askandwait', 'data_setvariableto'],
                },
                { type: 'rubyEdited' },
            ],
            code: R1_L3_WRITE,
        },
    ],
});

// レッスン 4「おいかけっこ」（#3047）: ブロックのコースの「おいかけよう」「つかまえよう」（#2805・書籍の第 1 章の「ネコが
// マウスを追いかけ、つかまえる」）の Ruby。読む・書きかえる段は「つかまえよう」の答え（ネコがネズミを追いかけ、ふれたら言う。
// ネズミはマウスのポインターへ行く）で始め、書く段は「おいかけよう」（ネコがマウスのポインターを追いかける）を白紙から書く。
// ネズミのプログラムは spriteCodes で入れる（いなければライブラリから足す）。ルビータブに出るのはネコのプログラム
// （ブロックのコースの「つかまえよう」と同じ catchCatCode）
const R1_L4_CODE = r1Code((w) => catchCatCode(w.caught));
const R1_L4_MOUSE = [{ sprite: CATCH_MOUSE, code: CATCH_MOUSE_CODE }];
const R1_L4_SETUP = { code: R1_L4_CODE, spriteCodes: R1_L4_MOUSE };
// 書きかえる段の判定のきっかけ: 旗で、ネコがネズミ（マウスのポインターではない）へ向いた
const R1_L4_POINT_MOUSE = { opcode: 'motion_pointtowards', args: { TOWARDS: { ne: '_mouse_' } } };
const rubyLesson4 = defineLesson({
    id: 'ruby1-l4',
    challenges: [
        {
            id: 'ruby1-l4-read',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l4-read', 'task'),
            setup: R1_L4_SETUP,
            partQuiz: r1LineQuiz('ruby1-l4-read', [3, 5, 6]),
            steps: withTitles('ruby1-l4-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R1_L4_CODE, ruby: R1_L4_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby1-l4-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R1_L4_CODE,
            spriteCodes: R1_L4_MOUSE,
        },
        {
            id: 'ruby1-l4-edit-speed',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l4-edit-speed', 'task'),
            setup: R1_L4_SETUP,
            steps: withTitles('ruby1-l4-edit-speed', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: R1_L4_CODE,
                    ruby: R1_L4_CODE,
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby1-l4-edit-speed', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [R1_L4_POINT_MOUSE, { opcode: 'motion_movesteps', args: { STEPS: { ne: 10 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code((w) => catchCatCode(w.caught).replace('move(10)', 'move(5)')),
            spriteCodes: R1_L4_MOUSE,
        },
        {
            id: 'ruby1-l4-edit-say',
            // 答えはブロックのコースの「つかまえよう」と同じ形（動きと制御が 3 つずつ）なので、色も同じ動き
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l4-edit-say', 'task'),
            setup: R1_L4_SETUP,
            steps: withTitles('ruby1-l4-edit-say', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(6),
                    blocks: R1_L4_CODE,
                    ruby: R1_L4_CODE,
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby1-l4-edit-say', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [
                        R1_L4_POINT_MOUSE,
                        { opcode: 'sensing_touchingobject', args: { TOUCHINGOBJECTMENU: TOUCHING_SPRITE } },
                        { opcode: 'looks_say', args: { MESSAGE: r1Changed('caught') } },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: r1Code((w) => catchCatCode(w.yay)),
            spriteCodes: R1_L4_MOUSE,
        },
        {
            id: 'ruby1-l4-write',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby1-l4-write', 'task'),
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: ['control_forever'],
                motion: ['motion_pointtowards', 'motion_movesteps'],
            },
            steps: withTitles('ruby1-l4-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: CHASE_CODE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: 'when_flag_clicked do\n  ＿＿ do\n    point_towards("_mouse_")\n    move(＿＿)\n  end\nend\n',
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby1-l4-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenflagclicked' },
                    blocks: [{ opcode: 'motion_pointtowards', args: { TOWARDS: '_mouse_' } }, 'motion_movesteps'],
                },
                { type: 'rubyEdited' },
            ],
            code: CHASE_CODE,
        },
    ],
});

// コース「正多角形をかこう（Ruby）」（R2・Ruby のコース・#3048・EPIC #2806）。ブロックのコース「正多角形をかこう」（#1635）の
// Ruby 版。`pen.down`・`N.times`・`360 / n`・変数を、R1 と同じ「読む → 書きかえる ×2 → 書く（発展）」の段で学ぶ。
// 書きかえる段は**数だけを書きかえて図形を変える**（Ruby では数を変えるだけで形が変わる）。レッスン 1 は回る角度を直接書き、
// レッスン 2 は角度を 360 / 角の数 で計算し、レッスン 3 は角の数を変数 `$n` にして、1 か所を変えるだけで図形を変える。
// ペンはコースの setup で読み込む。答えのプログラムはブロックのコースと同じく左に回す（形がステージの真ん中から上にかける）。
// 判定はブロックのコースと同じく回る角度と回数で見て（右に回しても通す）、「ルビータブで書きかえて動かした」を足す。

// 旗 → 全部消す → ペンを下ろす のあとに body（2 つ下げた行）をつなげる。ルビータブに出る形と同じにするため、
// polygonCode と違って、body の最後の改行のあと（空の行）は字下げしない（最後の end の前に空白を残さない）
const r2Code = (body) => `${POLYGON_PEN}${body.replace(/^(?=.)/gm, '  ')}end\n`;
const R2_TIMES_TURN = (times, steps, degrees) => r2Code(polygonRepeat(times, steps, degrees));
// 角の数を変数 `$n` にした正多角形（turn は回る角度の式）
const r2Variable = (n, steps, turn = '360 / $n') =>
    r2Code(`$n = ${n}\n$n.times do\n  move(${steps})\n  turn_left(${turn})\nend\n`);
// 白紙から書く段の命令一覧（ペン・くり返す・歩動かす・回す）
const R2_WRITE_BLOCKS = {
    ...POLYGON_EVENT,
    ...POLYGON_PEN_BLOCKS,
    ...POLYGON_REPEAT,
    motion: ['motion_movesteps', 'motion_turnleft', 'motion_turnright'],
};
const R2_SET_N = 'data_setvariableto';

// レッスン 1「くり返しで正多角形をかこう」: pen.clear・pen.down・N.times・move・turn_left（角度は直接書く）
const R2_L1_CODE = R2_TIMES_TURN(4, 100, 90);
const R2_L1_WRITE = R2_TIMES_TURN(3, 100, 120);
const ruby2Lesson1 = defineLesson({
    id: 'ruby2-l1',
    challenges: [
        {
            id: 'ruby2-l1-read',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l1-read', 'task'),
            setup: { code: R2_L1_CODE },
            partQuiz: r1LineQuiz('ruby2-l1-read', [3, 4, 6]),
            steps: withTitles('ruby2-l1-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L1_CODE, ruby: R2_L1_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l1-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R2_L1_CODE,
        },
        // 1-2 正六角形にしよう: 4.times → 6.times、90 → 60
        {
            id: 'ruby2-l1-edit-hexagon',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l1-edit-hexagon', 'task'),
            setup: { code: R2_L1_CODE },
            steps: withTitles('ruby2-l1-edit-hexagon', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: R2_TIMES_TURN(6, 100, 60),
                    ruby: R2_TIMES_TURN(6, 100, 60),
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(6) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l1-edit-hexagon', 2),
            goal: [
                { type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(6, 60)] },
                { type: 'rubyEdited' },
            ],
            code: R2_TIMES_TURN(6, 100, 60),
        },
        // 1-3 大きさを変えよう: move(100) の数（1 辺の長さ）を書きかえる
        {
            id: 'ruby2-l1-edit-size',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l1-edit-size', 'task'),
            setup: { code: R2_L1_CODE },
            steps: withTitles('ruby2-l1-edit-size', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(5),
                    blocks: R2_TIMES_TURN(4, 50, 90),
                    ruby: R2_TIMES_TURN(4, 50, 90),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l1-edit-size', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    blocks: ['control_repeat', { opcode: 'motion_movesteps', args: { STEPS: { ne: 100 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R2_TIMES_TURN(4, 50, 90),
        },
        // 1-4（発展）正三角形を書こう: 白紙から（回るのは 180 − 60 = 120 度。ブロックのコースの 1 と同じ）
        {
            id: 'ruby2-l1-write',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l1-write', 'task'),
            allowedBlocks: R2_WRITE_BLOCKS,
            steps: withTitles('ruby2-l1-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L1_WRITE },
                { target: HINT_TARGETS.RUBY_EDITOR, ruby: R2_TIMES_TURN('＿＿', 100, '＿＿') },
                R1_RUN,
            ]),
            debug: debugTips('ruby2-l1-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    blocks: ['pen_penDown', 'control_repeat', polygonTurns(3, 120)],
                },
                { type: 'rubyEdited' },
            ],
            code: R2_L1_WRITE,
        },
    ],
});

// レッスン 2「角度を計算しよう」: 回る角度を 360 / 角の数 で書く（1 周 360 度を角の数で分ける）。式の形は見ない
// （45 と直接書いても通す）。360 を割り切れる角の数だけを使う（Ruby の整数の割り算で迷わないように）
const R2_L2_CODE = R2_TIMES_TURN(6, 60, '360 / 6');
const R2_L2_WRITE = R2_TIMES_TURN(10, 40, '360 / 10');
const ruby2Lesson2 = defineLesson({
    id: 'ruby2-l2',
    challenges: [
        {
            id: 'ruby2-l2-read',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l2-read', 'task'),
            setup: { code: R2_L2_CODE },
            partQuiz: r1LineQuiz('ruby2-l2-read', [2, 4, 6]),
            steps: withTitles('ruby2-l2-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L2_CODE, ruby: R2_L2_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l2-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R2_L2_CODE,
        },
        // 2-2 正八角形にしよう: 6 を 8 に（2 か所）
        {
            id: 'ruby2-l2-edit-octagon',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l2-edit-octagon', 'task'),
            setup: { code: R2_L2_CODE },
            steps: withTitles('ruby2-l2-edit-octagon', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: R2_TIMES_TURN(8, 60, '360 / 8'),
                    ruby: R2_TIMES_TURN(8, 60, '360 / 8'),
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(6) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l2-edit-octagon', 2),
            goal: [
                { type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(8, 45)] },
                { type: 'rubyEdited' },
            ],
            code: R2_TIMES_TURN(8, 60, '360 / 8'),
        },
        // 2-3 円に近づけよう: 角の数を 36 にして、1 辺を短く（move(10)）。ブロックのコースの 5 と同じ正三十六角形
        {
            id: 'ruby2-l2-edit-circle',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l2-edit-circle', 'task'),
            setup: { code: R2_L2_CODE },
            steps: withTitles('ruby2-l2-edit-circle', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: R2_TIMES_TURN(36, 10, '360 / 36'),
                    ruby: R2_TIMES_TURN(36, 10, '360 / 36'),
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(5) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l2-edit-circle', 2),
            goal: [
                { type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(36, 10)] },
                { type: 'rubyEdited' },
            ],
            code: R2_TIMES_TURN(36, 10, '360 / 36'),
        },
        // 2-4（発展）正十角形を書こう: 白紙から、角度を 360 / 10 で
        {
            id: 'ruby2-l2-write',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby2-l2-write', 'task'),
            allowedBlocks: { ...R2_WRITE_BLOCKS, operators: ['operator_divide'] },
            steps: withTitles('ruby2-l2-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L2_WRITE },
                { target: HINT_TARGETS.RUBY_EDITOR, ruby: R2_TIMES_TURN('＿＿', 40, '360 / ＿＿') },
                R1_RUN,
            ]),
            debug: debugTips('ruby2-l2-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    blocks: ['pen_penDown', 'control_repeat', polygonTurns(10, 36)],
                },
                { type: 'rubyEdited' },
            ],
            code: R2_L2_WRITE,
        },
    ],
});

// レッスン 3「変数で形を変えよう」: 角の数を変数 `$n`（すべてのスプライト用）にし、`$n.times` と `360 / $n` で使う。
// `$n = 6` の 1 か所を変えるだけで、どの正多角形もかける。星は 720 / $n（2 周して 5 つのとがり）。
// 星は辺を 150 にする（辺が 60 だと、中央のネコ（およそ 96 × 101）の下にほとんど隠れて、かけたことが見えない）
const R2_L3_CODE = r2Variable(6, 60);
const R2_L3_WRITE = r2Variable(5, 60);
const R2_L3_STAR = r2Variable(5, 150, '720 / $n');
const ruby2Lesson3 = defineLesson({
    id: 'ruby2-l3',
    challenges: [
        {
            id: 'ruby2-l3-read',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby2-l3-read', 'task'),
            setup: { code: R2_L3_CODE },
            partQuiz: r1LineQuiz('ruby2-l3-read', [4, 5, 7]),
            steps: withTitles('ruby2-l3-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L3_CODE, ruby: R2_L3_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l3-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R2_L3_CODE,
        },
        // 3-2 変数だけを変えよう: `$n = 6` の 6 をほかの数に（回る角度も 360 / $n で変わる）
        {
            id: 'ruby2-l3-edit-n',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby2-l3-edit-n', 'task'),
            setup: { code: R2_L3_CODE },
            steps: withTitles('ruby2-l3-edit-n', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: r2Variable(8, 60),
                    ruby: r2Variable(8, 60),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l3-edit-n', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    together: true,
                    blocks: [
                        { opcode: R2_SET_N, args: { VALUE: { ne: 6 } } },
                        'control_repeat',
                        { opcode: POLYGON_TURNS, args: { DEGREES: { ne: 60 } } },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: r2Variable(8, 60),
        },
        // 3-3 星をかこう: `$n = 5` にして、360 を 720 に（2 周して、とがりが 5 つの星・144 度）。
        // ネコに隠れないよう、move(60) を move(150) にして大きくする（判定は辺の長さによらない）
        {
            id: 'ruby2-l3-edit-star',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby2-l3-edit-star', 'task'),
            setup: { code: R2_L3_CODE },
            steps: withTitles('ruby2-l3-edit-star', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(4), blocks: R2_L3_STAR, ruby: R2_L3_STAR },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(7) },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(6) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby2-l3-edit-star', 2),
            goal: [
                { type: 'uses', trigger: POLYGON_FLAG, blocks: ['control_repeat', polygonTurns(5, 144)] },
                { type: 'rubyEdited' },
            ],
            code: R2_L3_STAR,
        },
        // 3-4（発展）変数で正五角形を書こう: 白紙から、`$n = 5` と `$n.times`・`360 / $n`
        {
            id: 'ruby2-l3-write',
            advanced: true,
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby2-l3-write', 'task'),
            allowedBlocks: {
                ...R2_WRITE_BLOCKS,
                operators: ['operator_divide'],
                data: [R2_SET_N, 'data_variable'],
            },
            steps: withTitles('ruby2-l3-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R2_L3_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: r2Code('$n = ＿＿\n＿＿.times do\n  move(60)\n  turn_left(360 / ＿＿)\nend\n'),
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby2-l3-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: POLYGON_FLAG,
                    together: true,
                    blocks: ['pen_penDown', R2_SET_N, 'control_repeat', polygonTurns(5, 72)],
                },
                { type: 'rubyEdited' },
            ],
            code: R2_L3_WRITE,
        },
    ],
});

// コース「ちほうクイズをつくろう（Ruby）」（R3・Ruby のコース・#3049・EPIC #2806）。ブロックのコース「ちほうクイズをつくろう」
// （#2797）の Ruby 版。`==`（くらべる）と配列（リスト）を、R1・R2 と同じ「読む → 書きかえる ×2 → 書く（発展）」の段で学ぶ。
// レッスン 1 は 1 問のクイズ（ask・if answer == "…"・else）、レッスン 2 はリストに入れた問題を順に出す（push・[番号 - 1]）。
// 答えのプログラムはブロックのコースと同じもの（REGION_WORDS の文字）で、変数とリストの名前だけを英字にする（R1 と同じ。
// Ruby の名前を日本語で打たなくてよい）。判定はブロックのコースと同じく言った文字・答え・リストの中身で見て、
// 「ルビータブで書きかえて動かした」を足す。Ruby の文の形は見ない
const R3_NAMES = {
    number: '$number',
    prefectures: '$prefectures',
    regions: '$regions',
};
// 書きかえる段・書く段の答えのプログラムの文字（locale ごと）
const R3_WORDS = {
    ja: {
        wrongTohoku: 'ざんねん！ とうほく地方だよ',
        wrongShikoku: 'ざんねん！ しこく地方だよ',
        great: 'やったね！ せいかい！',
        added: ['大分', 'きゅうしゅう'],
        swapped: ['長野', 'ちゅうぶ'],
    },
    'ja-Hira': {
        wrongTohoku: 'ざんねん！ とうほくちほうだよ',
        wrongShikoku: 'ざんねん！ しこくちほうだよ',
        great: 'やったね！ せいかい！',
        added: ['おおいた', 'きゅうしゅう'],
        swapped: ['ながの', 'ちゅうぶ'],
    },
    en: {
        wrongTohoku: 'Sorry! It is Tohoku.',
        wrongShikoku: 'Sorry! It is Shikoku.',
        great: 'Great! Correct!',
        added: ['Oita', 'Kyushu'],
        swapped: ['Nagano', 'Chubu'],
    },
};
const r3Code = (make) =>
    Object.fromEntries(
        Object.entries(REGION_WORDS).map(([locale, words]) => [
            locale,
            make({ ...words, ...R3_NAMES, ...R3_WORDS[locale] }),
        ]),
    );
// 1 問のクイズ（問いの県・くらべる答え・言う文字を変えられる）
const r3AskCode = (w, i, correct, wrong) =>
    `when_flag_clicked do\n  ask("${regionQuestion(w, i)}")\n  if answer == "${w.quiz[i][1]}"\n` +
    `    say("${correct}", 2)\n  else\n    say("${wrong}", 2)\n  end\nend\n`;
// リストから順に出すクイズ（問題の並びと、くり返す回数を変えられる）
const r3ListCode = (w, quiz = w.quiz) =>
    `when_flag_clicked do\n${indent(regionFillLists({ ...w, quiz }) + regionListLoop(w), 1)}end\n`.replace(
        '3.times do',
        `${quiz.length}.times do`,
    );
// 正しい答えのときにほめる（「せいかい」を言う）。答えはどれでも
const R3_ANY_ANSWER = /\S/;
// 「せいかい」を言わない（まちがえたときの言葉）
const R3_NOT_CORRECT_TEXT = new RegExp(`^(?![\\s\\S]*(${REGION_CORRECT_TEXT.source}))\\S`, 'i');
// 書きかえる前の問い（鳥取県）ではない問い
const R3_NOT_TOTTORI = /^(?![\s\S]*(鳥取|とっとり|tottori))\S/i;
// 書きかえる前の「せいかい！」のままではない、空でない文字（前後の空白だけを足したものは書きかえていない）
const R3_NOT_CORRECT_WORD = /^(?!\s*(せいかい！|Correct!)\s*$)\s*\S/;
// はじめのリストに無い地方（中国・東北・四国のどれでもない）の答え
const R3_NEW_REGION =
    /^(?!\s*(中国|ちゅうごく|chugoku|東北|とうほく|tohoku|四国|しこく|shikoku)(地方|ちほう)?\s*$)\s*\S/i;
const R3_FLAG = REGION_FLAG;

// レッスン 1「聞いてくらべよう」: ask・answer・if answer == "…"・else（ブロックのコースの 1 と同じプログラム）
const R3_L1_CODE = REGION_ASK;
const R3_L1_WRITE = r3Code((w) => r3AskCode(w, 2, w.correct, w.wrongShikoku));
const ruby3Lesson1 = defineLesson({
    id: 'ruby3-l1',
    challenges: [
        {
            id: 'ruby3-l1-read',
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby3-l1-read', 'task'),
            setup: { code: R3_L1_CODE },
            partQuiz: r1LineQuiz('ruby3-l1-read', [2, 3, 5]),
            steps: withTitles('ruby3-l1-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R3_L1_CODE, ruby: R3_L1_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l1-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R3_L1_CODE,
        },
        // 1-2 問題を変えよう: 鳥取県を宮城県に、くらべる答えを「とうほく」に（言う文字も合わせる）。判定は、鳥取県でない問いを
        // 聞き、「ちゅうごく」でない答えに「せいかい」と言ったこと（== の右を書きかえた）
        {
            id: 'ruby3-l1-edit-question',
            // 見た目 2・調べる 2 で同数なので、メインは書きかえる問い（ask）の調べる
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby3-l1-edit-question', 'task'),
            setup: { code: R3_L1_CODE },
            steps: withTitles('ruby3-l1-edit-question', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(2),
                    blocks: r3Code((w) => r3AskCode(w, 1, w.correct, w.wrongTohoku)),
                    ruby: r3Code((w) => r3AskCode(w, 1, w.correct, w.wrongTohoku)),
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(3) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l1-edit-question', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R3_FLAG,
                    blocks: [{ opcode: 'sensing_askandwait', args: { QUESTION: R3_NOT_TOTTORI } }],
                },
                { type: 'said', trigger: R3_FLAG, text: REGION_CORRECT_TEXT, answer: REGION_WRONG_ANSWER },
                { type: 'rubyEdited' },
            ],
            code: r3Code((w) => r3AskCode(w, 1, w.correct, w.wrongTohoku)),
        },
        // 1-3 ほめる言葉を変えよう: 「せいかい！」を書きかえる。判定は、正しい答えのときに「せいかい！」でない言葉を言ったこと
        {
            id: 'ruby3-l1-edit-say',
            // 見た目 2・調べる 2 で同数なので、書きかえる言葉（say）の見た目の色
            card: { category: CATEGORIES.LOOKS, main: CATEGORIES.LOOKS },
            task: challengeMessage('ruby3-l1-edit-say', 'task'),
            setup: { code: R3_L1_CODE },
            steps: withTitles('ruby3-l1-edit-say', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: r3Code((w) => r3AskCode(w, 0, w.great, w.wrong)),
                    ruby: r3Code((w) => r3AskCode(w, 0, w.great, w.wrong)),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l1-edit-say', 2),
            goal: [
                { type: 'said', trigger: R3_FLAG, text: R3_NOT_CORRECT_WORD, answer: REGION_CORRECT_ANSWER },
                { type: 'rubyEdited' },
            ],
            code: r3Code((w) => r3AskCode(w, 0, w.great, w.wrong)),
        },
        // 1-4（発展）クイズを書こう: 白紙から、香川県の 1 問のクイズを書く。判定は、もし〜なら でなければ を動かし、
        // 正しい答えに「せいかい」と言い、まちがった答えに「せいかい」でない言葉を言ったこと
        {
            id: 'ruby3-l1-write',
            advanced: true,
            card: { category: CATEGORIES.SENSING, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby3-l1-write', 'task'),
            allowedBlocks: {
                ...REGION_EVENT,
                sensing: ['sensing_askandwait', 'sensing_answer'],
                control: ['control_if_else'],
                ...REGION_OPERATORS,
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('ruby3-l1-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R3_L1_WRITE },
                { target: HINT_TARGETS.RUBY_EDITOR, ruby: r3Code((w) => r3AskCode(w, 2, w.correct, '＿＿')) },
                R1_RUN,
            ]),
            debug: debugTips('ruby3-l1-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R3_FLAG,
                    together: true,
                    blocks: ['sensing_askandwait', 'control_if_else'],
                },
                { type: 'said', trigger: R3_FLAG, text: REGION_CORRECT_TEXT, answer: R3_ANY_ANSWER },
                { type: 'said', trigger: R3_FLAG, text: R3_NOT_CORRECT_TEXT, answer: R3_ANY_ANSWER },
                { type: 'rubyEdited' },
            ],
            code: R3_L1_WRITE,
        },
    ],
});

// レッスン 2「リストから順に出そう」: リスト（Ruby の配列）に push で入れ、`[$number - 1]` で順に取り出して == でくらべる
// （ブロックのコースの 3 と同じプログラム）。Ruby の配列は 0 番から数えるので `$number - 1` 番目を取り出す
const R3_L2_CODE = r3Code((w) => r3ListCode(w));
const R3_L2_ADDED = r3Code((w) => r3ListCode(w, [...w.quiz, w.added]));
const R3_L2_SWAPPED = r3Code((w) => r3ListCode(w, [w.quiz[0], w.swapped, w.quiz[2]]));
const R3_L2_WRITE = r3Code(
    (w) =>
        `when_flag_clicked do\n  ${w.prefectures}.clear\n` +
        `${w.quiz.map(([name]) => `  ${w.prefectures}.push("${name}")\n`).join('')}` +
        `  ${w.number} = 1\n  3.times do\n    say(${w.prefectures}[${w.number} - 1], 2)\n` +
        `    ${w.number} += 1\n  end\nend\n`,
);
const ruby3Lesson2 = defineLesson({
    id: 'ruby3-l2',
    challenges: [
        {
            id: 'ruby3-l2-read',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('ruby3-l2-read', 'task'),
            setup: { code: R3_L2_CODE },
            partQuiz: r1LineQuiz('ruby3-l2-read', [3, 13, 18]),
            steps: withTitles('ruby3-l2-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R3_L2_CODE, ruby: R3_L2_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l2-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R3_L2_CODE,
        },
        // 2-2 問題を 1 つ増やそう: 2 つのリストに大分県・きゅうしゅうを足し、3.times を 4.times に。判定は、リストが 4 つずつで、
        // 4 つのちがう問いを聞いたこと
        {
            id: 'ruby3-l2-edit-add',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('ruby3-l2-edit-add', 'task'),
            setup: { code: R3_L2_CODE },
            steps: withTitles('ruby3-l2-edit-add', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(5), blocks: R3_L2_ADDED, ruby: R3_L2_ADDED },
                // 「〜の下に」と置く場所を言う段には、つないだ絵を出す（hint-pictures のテスト）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(9), blocks: R3_L2_ADDED },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(11) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l2-edit-add', 2),
            goal: [
                { type: 'list', name: regionNames('prefectures'), length: { gte: 4 } },
                { type: 'list', name: regionNames('regions'), length: { gte: 4 } },
                {
                    type: 'uses',
                    trigger: R3_FLAG,
                    together: true,
                    blocks: ['control_repeat', { opcode: 'sensing_askandwait', distinct: 'QUESTION', count: 4 }],
                },
                { type: 'rubyEdited' },
            ],
            code: R3_L2_ADDED,
        },
        // 2-3 問題を入れかえよう: 宮城県・とうほくを、長野県・ちゅうぶに。判定は、はじめのリストに無い地方の答えに
        // 「せいかい」と言ったこと（2 つのリストの同じ番目を書きかえた）
        {
            id: 'ruby3-l2-edit-item',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('ruby3-l2-edit-item', 'task'),
            setup: { code: R3_L2_CODE },
            steps: withTitles('ruby3-l2-edit-item', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(4),
                    blocks: R3_L2_SWAPPED,
                    ruby: R3_L2_SWAPPED,
                },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(8) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby3-l2-edit-item', 2),
            goal: [
                { type: 'said', trigger: R3_FLAG, text: REGION_CORRECT_TEXT, answer: R3_NEW_REGION },
                { type: 'rubyEdited' },
            ],
            code: R3_L2_SWAPPED,
        },
        // 2-4（発展）リストを順に言おう: 白紙から、リストに県を 3 つ入れ、番号を 1 ずつふやして順に言う
        {
            id: 'ruby3-l2-write',
            advanced: true,
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('ruby3-l2-write', 'task'),
            allowedBlocks: {
                ...REGION_EVENT,
                control: ['control_repeat'],
                operators: ['operator_subtract'],
                data: [
                    'data_setvariableto',
                    'data_changevariableby',
                    'data_variable',
                    'data_deletealloflist',
                    'data_addtolist',
                    'data_itemoflist',
                ],
                looks: ['looks_sayforsecs'],
            },
            steps: withTitles('ruby3-l2-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R3_L2_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: r3Code(
                        (w) =>
                            `when_flag_clicked do\n  ${w.prefectures}.clear\n  ${w.prefectures}.push("＿＿")\n` +
                            `  ${w.number} = 1\n  ＿＿.times do\n    say(${w.prefectures}[＿＿ - 1], 2)\n` +
                            `    ${w.number} += 1\n  end\nend\n`,
                    ),
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby3-l2-write', 2),
            goal: [
                { type: 'list', name: regionNames('prefectures'), length: { gte: 3 } },
                // リストから取り出して、ちがう県を 3 つ言った（$number をふやし忘れて同じ県ばかり言うのは通さない）
                {
                    type: 'uses',
                    trigger: R3_FLAG,
                    together: true,
                    blocks: [
                        'control_repeat',
                        { opcode: 'data_itemoflist', count: 3 },
                        { opcode: ['looks_sayforsecs', 'looks_say'], distinct: 'MESSAGE', count: 3 },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: R3_L2_WRITE,
        },
    ],
});

// コース「リズムをつくろう（Ruby）」（R4・Ruby のコース・#3050・EPIC #2806）。ブロックのコース「リズムをつくろう」（#2796）の
// Ruby 版。音楽の命令（music.play_drum・music.rest・music.instrument・music.play_note）とくり返しを、R1〜R3 と同じ
// 「読む → 書きかえる ×2 → 書く（発展）」の段で学ぶ。レッスン 1 はドラムと休みを N.times でくり返すリズム（ブロックのコースの 2）、
// レッスン 2 は楽器をえらび、キーで音符を鳴らすメロディ（ブロックのコースの 5）。音楽はコースの setup で読み込む。
// 拍はブロックのコースと同じ Scratch の数え方（4 分音符 = 1 拍）。判定はブロックのコースと同じく鳴らしたドラム・音符と
// 拍の数で見て、「ルビータブで書きかえて動かした」を足す。Ruby の文の形は見ない
const R4_FLAG = RHYTHM_FLAG;
// ルビータブに出る形と同じにするため、rhythmScript / rhythmRepeat と違って、body の最後の改行のあと（空の行）は字下げしない
// （r2Code と同じ。最後の end の前に空白を残さない）
const r4Indent = (body) => body.replace(/^(?=.)/gm, '  ');
const r4Script = (body) => `when_flag_clicked do\n${r4Indent(body)}end\n`;
const r4Repeat = (times, body) => `${times}.times do\n${r4Indent(body)}end\n`;
// ドラムの命令一覧（ドラムと休む）・くり返す
const R4_DRUM_BLOCKS = { ...RHYTHM_EVENT, ...RHYTHM_REPEAT, ...RHYTHM_DRUMS };
// 「タン・タン・タン・ウン」の 1 つ目のドラムだけを drum にしたもの（times 回くり返す）
const r4Measures = (times, drum = RHYTHM_SNARE) =>
    r4Script(r4Repeat(times, rhythmDrum(drum, 1) + rhythmDrum(RHYTHM_SNARE, 1).repeat(2) + rhythmRest(1)));
// キーで音符を鳴らすスクリプト（ルビータブに出る形と同じく、スクリプトのあいだは空の行）
const r4KeyScripts = (notes) => RHYTHM_KEYS.map(([key], i) => rhythmKeyScript(key, notes[i])).join('\n');
const r4Melody = (instrument, notes = RHYTHM_KEYS.map(([, n]) => n)) =>
    `when_flag_clicked do\n  music.instrument = ${instrument}\nend\n\n${r4KeyScripts(notes)}`;

// レッスン 1「くり返しでリズムをつくろう」: music.play_drum・music.rest・N.times（ブロックのコースの 2 と同じプログラム）
const R4_L1_CODE = r4Measures(4);
// 「ドン・タン」（バスドラムとスネアドラムを 1 拍ずつ）を 8 回
const R4_L1_WRITE = r4Script(r4Repeat(8, rhythmDrum(RHYTHM_BASS, 1) + rhythmDrum(RHYTHM_SNARE, 1)));
const ruby4Lesson1 = defineLesson({
    id: 'ruby4-l1',
    challenges: [
        // 1-1 読む: 「4 回繰り返す」「1 拍休む」と、くり返しのおわりの end（同じ文の行がほかに無いものだけを聞く）
        {
            id: 'ruby4-l1-read',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby4-l1-read', 'task'),
            setup: { code: R4_L1_CODE },
            partQuiz: r1LineQuiz('ruby4-l1-read', [2, 6, 7]),
            steps: withTitles('ruby4-l1-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R4_L1_CODE, ruby: R4_L1_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby4-l1-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R4_L1_CODE,
        },
        // 1-2 ドラムの音を変えよう: 1 つ目の drum: 1（スネアドラム）を drum: 2（バスドラム）に。判定は、スネアドラムでない
        // ドラムを鳴らしたこと（どのドラムでもよい）
        {
            id: 'ruby4-l1-edit-drum',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ruby4-l1-edit-drum', 'task'),
            setup: { code: R4_L1_CODE },
            steps: withTitles('ruby4-l1-edit-drum', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(3),
                    blocks: r4Measures(4, RHYTHM_BASS),
                    ruby: r4Measures(4, RHYTHM_BASS),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby4-l1-edit-drum', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R4_FLAG,
                    blocks: [{ opcode: 'music_playDrumForBeats', args: { DRUM: { ne: RHYTHM_SNARE } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: r4Measures(4, RHYTHM_BASS),
        },
        // 1-3 くり返す回数を変えよう: 4.times を 8.times に（8 小節）。判定は、4 回でないくり返しでドラムを鳴らしたこと
        {
            id: 'ruby4-l1-edit-times',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby4-l1-edit-times', 'task'),
            setup: { code: R4_L1_CODE },
            steps: withTitles('ruby4-l1-edit-times', [
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    focus: r1RubyLine(2),
                    blocks: r4Measures(8),
                    ruby: r4Measures(8),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby4-l1-edit-times', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R4_FLAG,
                    together: true,
                    blocks: [{ opcode: 'control_repeat', args: { TIMES: { ne: 4 } } }, 'music_playDrumForBeats'],
                },
                { type: 'rubyEdited' },
            ],
            code: r4Measures(8),
        },
        // 1-4（発展）「ドン・タン」を書こう: 白紙から、バスドラムとスネアドラムを交互に 8 回くり返す
        {
            id: 'ruby4-l1-write',
            advanced: true,
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby4-l1-write', 'task'),
            allowedBlocks: R4_DRUM_BLOCKS,
            steps: withTitles('ruby4-l1-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R4_L1_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: r4Script(r4Repeat('＿＿', 'music.play_drum(drum: ＿＿, beats: 1)\n'.repeat(2))),
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby4-l1-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R4_FLAG,
                    together: true,
                    blocks: [
                        'control_repeat',
                        { opcode: 'music_playDrumForBeats', args: { DRUM: RHYTHM_BASS } },
                        { opcode: 'music_playDrumForBeats', args: { DRUM: RHYTHM_SNARE } },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: R4_L1_WRITE,
        },
    ],
});

// レッスン 2「キーでメロディを鳴らそう」: music.instrument・when_key_pressed・music.play_note（ブロックのコースの 5 と同じ
// プログラム。楽器はピアノ（1）から始める）
const R4_L2_CODE = r4Melody(1);
const R4_L2_ORGAN = r4Melody(3);
// 3 のキーをミ（64）からソ（67）に
const R4_L2_SOL = r4Melody(1, [60, 62, 67]);
// 「ドレミ」（0.5 拍・0.5 拍・1 拍）を 2 回くり返すメロディ
const r4Note = (n, beats) => `music.play_note(note: ${n}, beats: ${beats})\n`;
const R4_L2_WRITE = r4Script(r4Repeat(2, r4Note(60, 0.5) + r4Note(62, 0.5) + r4Note(64, 1)));
const ruby4Lesson2 = defineLesson({
    id: 'ruby4-l2',
    challenges: [
        {
            id: 'ruby4-l2-read',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ruby4-l2-read', 'task'),
            setup: { code: R4_L2_CODE },
            partQuiz: r1LineQuiz('ruby4-l2-read', [2, 5, 10]),
            steps: withTitles('ruby4-l2-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R4_L2_CODE, ruby: R4_L2_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('ruby4-l2-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R4_L2_CODE,
        },
        // 2-2 楽器を変えよう: music.instrument = 1（ピアノ）を 3（オルガン）などに。判定は、ピアノでない楽器にしたこと
        {
            id: 'ruby4-l2-edit-instrument',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ruby4-l2-edit-instrument', 'task'),
            setup: { code: R4_L2_CODE },
            steps: withTitles('ruby4-l2-edit-instrument', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(2), blocks: R4_L2_ORGAN, ruby: R4_L2_ORGAN },
                // 旗で楽器を決めてから、キーで鳴らす（試すヒントは最後の 1 つだけ）
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('ruby4-l2-edit-instrument', 2),
            goal: [
                {
                    type: 'uses',
                    blocks: [{ opcode: 'music_setInstrument', args: { INSTRUMENT: { ne: 1 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R4_L2_ORGAN,
        },
        // 2-3 音を変えよう: 3 のキーのミ（64）をソ（67）に。判定は、3 のキーでミでない音符を鳴らしたこと（どの音でもよい）
        {
            id: 'ruby4-l2-edit-note',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('ruby4-l2-edit-note', 'task'),
            setup: { code: R4_L2_CODE },
            steps: withTitles('ruby4-l2-edit-note', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(14), blocks: R4_L2_SOL, ruby: R4_L2_SOL },
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('ruby4-l2-edit-note', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: '3' },
                    blocks: [{ opcode: 'music_playNoteForBeats', args: { NOTE: { ne: 64 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R4_L2_SOL,
        },
        // 2-4（発展）メロディをくり返そう: 白紙から、旗で「ドレミ」を 2 回くり返す。判定は、くり返しの中で 3 つのちがう音符を
        // 鳴らしたこと
        {
            id: 'ruby4-l2-write',
            advanced: true,
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby4-l2-write', 'task'),
            allowedBlocks: {
                ...RHYTHM_EVENT,
                ...RHYTHM_REPEAT,
                music: [{ opcode: 'music_playNoteForBeats', inputs: { NOTE: 60, BEATS: 1 } }],
            },
            steps: withTitles('ruby4-l2-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R4_L2_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: r4Script(r4Repeat(2, r4Note(60, 0.5) + r4Note('＿＿', 0.5) + r4Note('＿＿', 1))),
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby4-l2-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R4_FLAG,
                    together: true,
                    blocks: ['control_repeat', { opcode: 'music_playNoteForBeats', distinct: 'NOTE', count: 3 }],
                },
                { type: 'rubyEdited' },
            ],
            code: R4_L2_WRITE,
        },
    ],
});

// コース「キャッチゲームをつくろう（Ruby）」（R5・Ruby のコース・#3051・EPIC #2806）。ブロックのコース「キャッチゲームを
// つくろう」（#2798）の Ruby 版。イベント（旗・矢印キー・`until`・`if touching?`）とクローン（`create_clone`・
// `when_start_as_a_clone`・`delete_this_clone`）を、R1〜R4 と同じ「読む → 書きかえる ×2 → 書く（発展）」の段で学ぶ。
// レッスン 1 はリンゴを落としてボウルでキャッチする（ブロックのコースの 3 と同じプログラム）、レッスン 2 はクローンで
// たくさん落とす（ブロックのコースの 5）。どのチャレンジもネコを Apple と Bowl に置きかえて始め、ボウルの矢印キーの
// プログラム（ブロックのコースの 1 の答え）を入れておく（レッスン 1 の書く段だけは、ボウルのそのプログラムを白紙から書く）。
// 得点の変数は英字の `$score`（R1・R3 と同じ。Ruby の名前を日本語で打たなくてよい）。判定はブロックのコースと同じく
// 動いた結果（落ちる速さ・言った文字・クローンの数・得点のふやし方）で見て、「ルビータブで書きかえて動かした」を足す
const R5_FLAG = CATCH_FLAG;
// ルビータブは「〜ずつ変える」の負の数を `self.y -= 5` と書く（`self.y += -5` ではない）。読む段は行で聞き、書きかえる段は
// その行の数を書きかえるので、ルビータブに出る形と同じにする
const r5Ruby = (code) => code.replace(/\+= -(\d+)/g, '-= $1');
const R5_BOWL_CODE = r5Ruby(CATCH_BOWL_CODE);
const R5_SPRITE_CODES = [{ sprite: CATCH_BOWL, code: R5_BOWL_CODE }];
const R5_START = Object.freeze({ sprites: [CATCH_APPLE, CATCH_BOWL], spriteCodes: R5_SPRITE_CODES });
const r5Map = (code, change) =>
    Object.fromEntries(Object.entries(code).map(([locale, c]) => [locale, change(c, locale)]));

// レッスン 1「リンゴを落としてキャッチしよう」: until touching?・self.y +=・if touching?("Bowl")・say
const R5_L1_CODE = r5Map(CATCH_L3_CODE, r5Ruby);
const R5_L1_SETUP = { ...R5_START, code: R5_L1_CODE };
const R5_L1_FAST = r5Map(R5_L1_CODE, (code) => code.replace('self.y -= 5', 'self.y -= 10'));
// キャッチしたときに言う言葉を「やったね！」に（ja と ja-Hira は同じひらがな）
const R5_YAY = { ja: 'やったね！', 'ja-Hira': 'やったね！', en: 'Yay!' };
const R5_L1_YAY = r5Map(R5_L1_CODE, (code, locale) => code.replace(CATCH_WORDS[locale].say, R5_YAY[locale]));
// 書きかえる前の「キャッチ！」のままではない、空でない文字（前後の空白だけを足したものは書きかえていない）
const R5_NOT_CAUGHT = /^(?!\s*(キャッチ！|Caught!)\s*$)\s*\S/;
const R5_L1_WRITE = `${CATCH_BOWL_RIGHT}\nwhen_key_pressed("left arrow") do\n  self.x -= 10\nend\n`;
const ruby5Lesson1 = defineLesson({
    id: 'ruby5-l1',
    challenges: [
        // 1-1 読む: 「端に触れたまで繰り返す」「y座標を -5 ずつ変える」「もし Bowl に触れたなら」
        {
            id: 'ruby5-l1-read',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby5-l1-read', 'task'),
            setup: R5_L1_SETUP,
            partQuiz: r1LineQuiz('ruby5-l1-read', [4, 5, 6]),
            steps: withTitles('ruby5-l1-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R5_L1_CODE, ruby: R5_L1_CODE },
                // 答え方を指す行は、問いに出ない行（1 行目）にする（問いの答えを指さない）
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                // 読めたら、動かして確かめる（判定には入れない）
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby5-l1-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R5_L1_CODE,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 1-2 落ちる速さを変えよう: self.y -= 5 を -= 10 に。判定は、旗で「〜まで繰り返す」の中で 5 でない数だけ下へ動いた
        {
            id: 'ruby5-l1-edit-speed',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby5-l1-edit-speed', 'task'),
            setup: R5_L1_SETUP,
            steps: withTitles('ruby5-l1-edit-speed', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(5), blocks: R5_L1_FAST, ruby: R5_L1_FAST },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('ruby5-l1-edit-speed', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R5_FLAG,
                    together: true,
                    blocks: ['control_repeat_until', { opcode: 'motion_changeyby', args: { DY: { lt: 0, ne: -5 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L1_FAST,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 1-3 キャッチしたときの言葉を変えよう: say("キャッチ！", 1) の文字を変える。判定は、ボウルに触れて、
        // 「キャッチ！」でない言葉を言った
        {
            id: 'ruby5-l1-edit-say',
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.SENSING },
            task: challengeMessage('ruby5-l1-edit-say', 'task'),
            setup: R5_L1_SETUP,
            steps: withTitles('ruby5-l1-edit-say', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(7), blocks: R5_L1_YAY, ruby: R5_L1_YAY },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby5-l1-edit-say', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R5_FLAG,
                    together: true,
                    blocks: [
                        { opcode: 'sensing_touchingobject', args: { TOUCHINGOBJECTMENU: CATCH_BOWL } },
                        { opcode: 'looks_sayforsecs', args: { MESSAGE: R5_NOT_CAUGHT } },
                    ],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L1_YAY,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 1-4（発展）ボウルを動かそう: 白紙のボウルに、右と左の矢印キーで x 座標を変えるプログラムを書く。
        // リンゴは 1-1 のプログラムで落ちてくる（spriteCodes）
        {
            id: 'ruby5-l1-write',
            advanced: true,
            card: { category: CATEGORIES.MOTION, main: CATEGORIES.MOTION },
            task: challengeMessage('ruby5-l1-write', 'task'),
            setup: { sprites: [CATCH_BOWL, CATCH_APPLE], spriteCodes: [{ sprite: CATCH_APPLE, code: R5_L1_CODE }] },
            allowedBlocks: {
                event: [{ opcode: 'event_whenkeypressed', fields: { KEY_OPTION: 'right arrow' } }],
                motion: [{ opcode: 'motion_changexby', inputs: { DX: 10 } }],
            },
            steps: withTitles('ruby5-l1-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R5_L1_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby:
                        'when_key_pressed("right arrow") do\n  self.x += ＿＿\nend\n\n' +
                        'when_key_pressed("＿＿") do\n  self.x -= ＿＿\nend\n',
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby5-l1-write', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'right arrow' },
                    blocks: [{ opcode: 'motion_changexby', args: { DX: { gt: 0 } } }],
                },
                {
                    type: 'uses',
                    trigger: { hat: 'event_whenkeypressed', key: 'left arrow' },
                    blocks: [{ opcode: 'motion_changexby', args: { DX: { lt: 0 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L1_WRITE,
            spriteCodes: [{ sprite: CATCH_APPLE, code: R5_L1_CODE }],
        },
    ],
});

// レッスン 2「クローンでたくさん落とそう」: create_clone・when_start_as_a_clone・delete_this_clone（ブロックのコースの 5 と
// 同じプログラム。得点の変数だけ英字の $score）
const R5_WORDS = { score: 'score' };
const R5_L2_CODE = r5Ruby(`${catchCloneMaker(R5_WORDS)}\n${catchCloneFall(R5_WORDS)}`);
const R5_L2_SETUP = { ...R5_START, code: R5_L2_CODE };
const R5_L2_FAST = R5_L2_CODE.replace('sleep(1)', 'sleep(0.5)');
const R5_L2_TEN = R5_L2_CODE.replace('$score += 1', '$score += 10');
// 3 つのクローンを 1 秒ごとに作り、クローンはどこかの x の上から落ちて、端で消える
const R5_L2_WRITE = r5Ruby(
    'when_flag_clicked do\n  hide\n  3.times do\n    create_clone("_myself_")\n    sleep(1)\n  end\nend\n\n' +
        `when_start_as_a_clone do\n  go_to([rand(-200..200), 140])\n  show\n${catchIndent(catchFall())}  delete_this_clone\nend\n`,
);
const ruby5Lesson2 = defineLesson({
    id: 'ruby5-l2',
    challenges: [
        // 2-1 読む: 「自分自身のクローンを作る」「クローンされたとき」「このクローンを削除する」
        {
            id: 'ruby5-l2-read',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby5-l2-read', 'task'),
            setup: R5_L2_SETUP,
            partQuiz: r1LineQuiz('ruby5-l2-read', [5, 10, 21]),
            steps: withTitles('ruby5-l2-read', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R5_L2_CODE, ruby: R5_L2_CODE },
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(1) },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby5-l2-read', 1),
            goal: [{ type: 'partQuiz', count: 3 }],
            code: R5_L2_CODE,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 2-2 クローンを作る間を変えよう: sleep(1) を sleep(0.5) に。判定は、旗でクローンを作り、1 秒でない間を待った
        {
            id: 'ruby5-l2-edit-wait',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby5-l2-edit-wait', 'task'),
            setup: R5_L2_SETUP,
            steps: withTitles('ruby5-l2-edit-wait', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(6), blocks: R5_L2_FAST, ruby: R5_L2_FAST },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby5-l2-edit-wait', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: R5_FLAG,
                    together: true,
                    blocks: ['control_create_clone_of', { opcode: 'control_wait', args: { DURATION: { ne: 1 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L2_FAST,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 2-3 得点のふやし方を変えよう: $score += 1 を += 10 に。判定は、クローンがボウルに触れて、1 でない数だけ得点をふやした
        {
            id: 'ruby5-l2-edit-score',
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.VARIABLES },
            task: challengeMessage('ruby5-l2-edit-score', 'task'),
            setup: R5_L2_SETUP,
            steps: withTitles('ruby5-l2-edit-score', [
                { target: HINT_TARGETS.RUBY_EDITOR, focus: r1RubyLine(16), blocks: R5_L2_TEN, ruby: R5_L2_TEN },
                { target: HINT_TARGETS.STAGE },
            ]),
            debug: debugTips('ruby5-l2-edit-score', 2),
            goal: [
                {
                    type: 'uses',
                    trigger: { hat: 'control_start_as_clone' },
                    blocks: [{ opcode: 'data_changevariableby', args: { VALUE: { ne: 1 } } }],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L2_TEN,
            spriteCodes: R5_SPRITE_CODES,
        },
        // 2-4（発展）クローンを書こう: 白紙のリンゴに、3 つのクローンを作り、クローンが落ちて端で消えるプログラムを書く
        {
            id: 'ruby5-l2-write',
            advanced: true,
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage('ruby5-l2-write', 'task'),
            setup: R5_START,
            allowedBlocks: {
                event: ['event_whenflagclicked'],
                control: [
                    { opcode: 'control_repeat', inputs: { TIMES: 3 } },
                    'control_create_clone_of',
                    { opcode: 'control_wait', inputs: { DURATION: 1 } },
                    'control_start_as_clone',
                    'control_repeat_until',
                    'control_delete_this_clone',
                ],
                motion: [
                    { opcode: 'motion_gotoxy', inputs: { X: 0, Y: 140 } },
                    { opcode: 'motion_changeyby', inputs: { DY: -5 } },
                ],
                looks: ['looks_show', 'looks_hide'],
                sensing: [{ opcode: 'sensing_touchingobject', inputs: { TOUCHINGOBJECTMENU: '_edge_' } }],
                operator: [{ opcode: 'operator_random', inputs: { FROM: -200, TO: 200 } }],
            },
            steps: withTitles('ruby5-l2-write', [
                { target: HINT_TARGETS.RUBY_EDITOR, blocks: R5_L2_WRITE },
                {
                    target: HINT_TARGETS.RUBY_EDITOR,
                    ruby: R5_L2_WRITE.replace('3.times', '＿＿.times')
                        .replace('create_clone("_myself_")', '＿＿("_myself_")')
                        .replace('when_start_as_a_clone', '＿＿')
                        .replace('delete_this_clone', '＿＿'),
                },
                R1_RUN,
            ]),
            debug: debugTips('ruby5-l2-write', 2),
            goal: [
                { type: 'uses', trigger: R5_FLAG, blocks: [{ opcode: 'control_create_clone_of', count: 3 }] },
                {
                    type: 'uses',
                    trigger: { hat: 'control_start_as_clone' },
                    together: true,
                    blocks: [catchFallingY, 'control_delete_this_clone'],
                },
                { type: 'rubyEdited' },
            ],
            code: R5_L2_WRITE,
            spriteCodes: R5_SPRITE_CODES,
        },
    ],
});

// コース「スモウルビー甲子園にちょうせん」（ブロック・#2714 の前半・#3326）。公式のマニュアルの流れ（決まった道を歩く →
// 調べてゴールへ）に合わせ、甲子園の練習ゲーム（シミュレーター）で 1 ターンずつ確かめながら進める。判定は練習ゲームの状態
// （`koshien` の goal）で見て、ブロックの並びは決めつけない。チャレンジの準備で練習設定（マップ・相手の AI・ターン間隔）を入れる。
// 練習マップ「そうげん」の player1 は 3:2 から始まり、ゴールは 8:9（最短 12 歩。docs/extension-koshien/README.md の「練習マップ」）
const KOSHIEN_PLAYER = 'player1';
const KOSHIEN_CONNECT = Object.freeze({ hat: 'koshien_connectGame' });
// 入門: そうげん・自分は player1・相手の AI は止めておく（自分の動きだけを見る）・ターン間隔は 1 秒（目で追える）
const KOSHIEN_INTRO = Object.freeze({ koshien: { mapId: 'meadow', side: 1, rival: 'stop', turnInterval: 1 } });
const koshienConnect = (body = '') =>
    `koshien.when_connect_game(name: "${KOSHIEN_PLAYER}") do\n${indent(body, 1)}end\n`;
// そうげんの決まった道: 3:2 から右へ 8:2 まで、そこから下へ 8:9（ゴール）まで。どこも壁が無い
const KOSHIEN_MEADOW_ROUTE = Object.freeze([
    '4:2',
    '5:2',
    '6:2',
    '7:2',
    '8:2',
    '8:3',
    '8:4',
    '8:5',
    '8:6',
    '8:7',
    '8:8',
    '8:9',
]);
const koshienStep = (position) => `koshien.move_to("${position}")\nkoshien.turn_over\n`;
const KOSHIEN_WALK_CODE = koshienConnect(KOSHIEN_MEADOW_ROUTE.map(koshienStep).join(''));
const KOSHIEN_BY_HAND_CODE = koshienConnect(
    KOSHIEN_MEADOW_ROUTE.map((position) => `koshien.get_map_area(koshien.player)\n${koshienStep(position)}`).join(''),
);
const KOSHIEN_REACHED_GOAL = Object.freeze([{ type: 'koshien', goal: true }]);

// レッスン 0「始める前に」: じゅんびチェック。土台（コースの `baseChallenges`）は「きょうからプログラマー」のうち、甲子園の
// プログラムでいつも使う 4 つ: くり返し（1-4）・もし（2-1）・変数（3-1）・リスト（3-4）。コースの数には入れない（`warmup`）
const KOSHIEN_READINESS = 'koshien-l0-readiness';
const KOSHIEN_LIST_QUESTION = {
    ja: 'when_flag_clicked do\n  $トーク.clear\n  $トーク.push("こんにちは")\n  $トーク.push("やあ")\n  say($トーク.length)\nend\n',
    'ja-Hira':
        'when_flag_clicked do\n  $トーク.clear\n  $トーク.push("こんにちは")\n  $トーク.push("やあ")\n  say($トーク.length)\nend\n',
    en: 'when_flag_clicked do\n  $talk.clear\n  $talk.push("Hello")\n  $talk.push("Hi")\n  say($talk.length)\nend\n',
};
const koshienLesson0 = defineLesson({
    id: 'koshien-l0',
    warmup: true,
    challenges: [
        {
            id: KOSHIEN_READINESS,
            card: { category: CATEGORIES.CONTROL, main: CATEGORIES.CONTROL },
            task: challengeMessage(KOSHIEN_READINESS, 'task'),
            readinessCheck: {
                questions: [
                    // くり返そう（1-4）: 「3 回繰り返す」の中で背景を 2 回かえるので、6 回かわる
                    readinessQuestion(KOSHIEN_READINESS, 'blocks-l1-repeat', 1, READINESS_REPEAT_BLOCKS),
                    // もし〜なら（2-1）: さわっているときは「もし」の中を言う
                    readinessQuestion(KOSHIEN_READINESS, 'blocks-l1-if', 2, READINESS_IF_BLOCKS),
                    // 数えよう（3-1・変数）: 旗で 0 にもどし、押すたびに 1 ずつふやして言う
                    readinessQuestion(KOSHIEN_READINESS, 'blocks-l1-count', 0, READINESS_COUNT_BLOCKS),
                    // メッセージをためよう（3-4・リスト）: 空にしてから 2 つ足すので、長さは 2
                    readinessQuestion(KOSHIEN_READINESS, 'blocks-l1-message-list', 0, KOSHIEN_LIST_QUESTION),
                ],
            },
            goal: [{ type: 'readinessCheck', count: 4 }],
        },
    ],
});

// レッスン 1「ゲームにつなごう」: 拡張機能・使うブロックの種類と形・接続のブロック・ターンの終わり方と、右の列の練習ゲーム
// （ログ・ターン・緑の旗と停止・「すべて」と「じぶん」・マスのツールチップ・練習設定）の見方。決まった道を歩いてゴールする
const koshienLesson1 = defineLesson({
    id: 'koshien-l1',
    challenges: [
        // 1 ゲームにつなごう: 接続のブロックの下で「ターンを終了する」を 1 回動かす
        {
            id: 'koshien-l1-connect',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l1-connect', 'task'),
            setup: KOSHIEN_INTRO,
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l1-connect', [
                { target: HINT_TARGETS.EXTENSION_BUTTON, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: koshienConnect('koshien.turn_over\n') },
                // 練習ゲームの見方
                { target: HINT_TARGETS.PRACTICE_GAME },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l1-connect', 2),
            goal: [{ type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_turnOver'] }],
            code: koshienConnect('koshien.turn_over\n'),
        },
        // 2 決まった道を歩こう: 3:2 から 8:9 のゴールまで、1 ターンに 1 マスずつ（移動の予約 → ターンを終了する）
        {
            id: 'koshien-l1-walk',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l1-walk', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l1-walk', [
                { target: HINT_TARGETS.PRACTICE_GAME, spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: koshienConnect(koshienStep('4:2')) },
                { target: HINT_TARGETS.CODE_AREA, blocks: koshienConnect(koshienStep('4:2') + koshienStep('5:2')) },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l1-walk', 2),
            goal: KOSHIEN_REACHED_GOAL,
            code: KOSHIEN_WALK_CODE,
        },
    ],
});

// レッスン 2「手でゴールまで進めよう」: 命令のブロックを 1 つずつ押して（クリックで実行）ゴールまで進める。調べる → 移動の
// 予約 → ターンを終了する（確定）の順と、1 ターンの行動の回数（2 回・移動は 1 回）をログで確かめる
// （判定は練習ゲームの状態なので、手で動かしてもプログラムで動かしても同じ）
const koshienLesson2 = defineLesson({
    id: 'koshien-l2',
    challenges: [
        {
            id: 'koshien-l2-by-hand',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l2-by-hand', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            steps: withTitles('koshien-l2-by-hand', [
                { target: HINT_TARGETS.CODE_AREA, blocks: koshienConnect(), spotlight: true },
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.get_map_area(koshien.player)\n' },
                { target: HINT_TARGETS.CODE_AREA, blocks: 'koshien.move_to("4:2")\n' },
                { target: HINT_TARGETS.CODE_AREA, blocks: 'koshien.turn_over\n' },
                { target: HINT_TARGETS.PRACTICE_GAME },
            ]),
            debug: debugTips('koshien-l2-by-hand', 2),
            goal: KOSHIEN_REACHED_GOAL,
            // 手で押した順をプログラムにしたもの（最後の手段。次のレッスンから、この手順をプログラムにしていく）
            code: KOSHIEN_BY_HAND_CODE,
        },
    ],
});

// レッスン 3〜6 の答えの部品。座標は「x:y」の文字列で、`koshien.player_x` などは数。数を「つなぐ」に直に入れると、本番の
// Ruby と同じく練習ゲームも止まるので、数は「(x) と ( ) をつなぐ」（Ruby の `x.to_s`）で文字にしてからつなぐ
const koshienMoveTurn = (position) => `koshien.move_to(${position})\nkoshien.turn_over\n`;
const KOSHIEN_RIGHT_BY_JOIN = '(koshien.player_x + 1).to_s + ":" + koshien.player_y.to_s';
const KOSHIEN_DOWN_BY_JOIN = 'koshien.player_x.to_s + ":" + (koshien.player_y + 1).to_s';
// 3-1: 5 マス右（8:2）へ、そこから 7 マス下（8:9）へ
const KOSHIEN_JOIN_CODE = koshienConnect(
    `5.times do\n${indent(koshienMoveTurn(KOSHIEN_RIGHT_BY_JOIN), 1)}end\n` +
        `7.times do\n${indent(koshienMoveTurn(KOSHIEN_DOWN_BY_JOIN), 1)}end\n`,
);
// 3-2: ゴールの座標「8:9」の 1 番目の文字が x、3 番目の文字が y（1 けたの座標のとき）
const koshienUntil = (condition, body) => `until ${condition}\n${indent(body, 1)}end\n`;
const KOSHIEN_SPLIT_CODE = koshienConnect(
    koshienUntil('koshien.player_x.to_s == koshien.goal[0]', koshienMoveTurn(KOSHIEN_RIGHT_BY_JOIN)) +
        koshienUntil('koshien.player_y.to_s == koshien.goal[2]', koshienMoveTurn(KOSHIEN_DOWN_BY_JOIN)),
);
// 3-3: 「座標 (x) (y)」と「(座標) の (x座標)」なら、2 けたの座標でも文字を数えずに作れる・分けられる
const KOSHIEN_POSITION_CODE = koshienConnect(
    koshienUntil(
        'koshien.player_x == koshien.position_of_x(koshien.goal)',
        koshienMoveTurn('koshien.position(koshien.player_x + 1, koshien.player_y)'),
    ) +
        koshienUntil(
            'koshien.player_y == koshien.position_of_y(koshien.goal)',
            koshienMoveTurn('koshien.position(koshien.player_x, koshien.player_y + 1)'),
        ),
);
// 変数・リストの名前（locale ごと）
const KOSHIEN_NAMES = {
    ja: {
        goal: 'ゴール',
        route: '最短経路',
        items: 'アイテム',
        avoid: '通らない座標',
        target: '目指す座標',
        best: '一番近い距離',
        distance: '距離',
        number: '番号',
        turn: 'ターン',
    },
    'ja-Hira': {
        goal: 'ゴール',
        route: 'さいたんけいろ',
        items: 'アイテム',
        avoid: 'とおらないざひょう',
        target: 'めざすざひょう',
        best: 'いちばんちかいきょり',
        distance: 'きょり',
        number: 'ばんごう',
        turn: 'ターン',
    },
    en: {
        goal: 'goal',
        route: 'route',
        items: 'items',
        avoid: 'avoid',
        target: 'target',
        best: 'best',
        distance: 'distance',
        number: 'number',
        turn: 'turn',
    },
};
const koshienLocalized = (make) =>
    Object.fromEntries(Object.entries(KOSHIEN_NAMES).map(([locale, names]) => [locale, make(names)]));
// 4-1: ゴールを変数に覚え、x がゴールより小さいあいだは右へ、それからは下へ 1 マスずつ
const koshienChooseNext = (n) => `if $x < koshien.position_of_x($${n.goal})\n  $x += 1\nelse\n  $y += 1\nend\n`;
const koshienVariableBody = (n) =>
    `$x = koshien.player_x\n$y = koshien.player_y\n${koshienChooseNext(n)}${koshienMoveTurn('koshien.position($x, $y)')}`;
const KOSHIEN_VARIABLE_CODE = koshienLocalized((n) =>
    koshienConnect(
        `$${n.goal} = koshien.goal\n${koshienUntil(`koshien.player == $${n.goal}`, koshienVariableBody(n))}`,
    ),
);
// 5-1: ゴールまでの最短経路をリストに入れ、1 番目（いまいるマス）を消してから、1 番目へ移動して消す、をくり返す
const KOSHIEN_ROUTE_CODE = koshienLocalized((n) =>
    koshienConnect(
        `koshien.calc_route(result: $${n.route})\n$${n.route}.delete_at(0)\n${koshienUntil(
            `$${n.route}.length == 0`,
            `koshien.move_to($${n.route}[0])\n$${n.route}.delete_at(0)\nkoshien.turn_over\n`,
        )}`,
    ),
);
// 6-1: 毎ターン、まわりを調べて最短経路を作り直し、2 番目（となりのマス）へ移動する（行動は 2 回・移動は 1 回）
const koshienSearchBody = (n) =>
    `koshien.get_map_area(koshien.player)\nkoshien.calc_route(result: $${n.route})\n${koshienMoveTurn(
        `$${n.route}[1]`,
    )}`;
const KOSHIEN_SEARCH_CODE = koshienLocalized((n) =>
    koshienConnect(`loop do\n${indent(koshienSearchBody(n), 1)}end\n`),
);

// レッスン 3「座標は文字列」: 座標「x:y」を、文字列のブロック（つなぐ・何番目の文字・長さ・含む）で作る・分ける。数と文字列の
// ちがい（数を直につなぐと止まる）。そのあと「座標 (x) (y)」「(座標) の (x座標)」で同じことをする
const koshienLesson3 = defineLesson({
    id: 'koshien-l3',
    challenges: [
        // 1 座標をつないで作ろう: いまの x に 1 を足して文字にし、「:」と y をつないで、となりの座標を作る
        {
            id: 'koshien-l3-join',
            card: { category: CATEGORIES.OPERATORS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l3-join', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l3-join', [
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.player_x.to_s + ":" + koshien.player_y.to_s\n' },
                { target: HINT_TARGETS.PALETTE, blocks: `${KOSHIEN_RIGHT_BY_JOIN}\n` },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienConnect(`5.times do\n${indent(koshienMoveTurn(KOSHIEN_RIGHT_BY_JOIN), 1)}end\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l3-join', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['operator_join', 'koshien_moveTo'] },
            ],
            code: KOSHIEN_JOIN_CODE,
        },
        // 2 座標を分けよう: ゴールの座標の 1 番目の文字（x）と 3 番目の文字（y）まで進む
        {
            id: 'koshien-l3-split',
            card: { category: CATEGORIES.OPERATORS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l3-split', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l3-split', [
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.goal[0]\n' },
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.player_x.to_s == koshien.goal[0]\n' },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienConnect(
                        koshienUntil(
                            'koshien.player_x.to_s == koshien.goal[0]',
                            koshienMoveTurn(KOSHIEN_RIGHT_BY_JOIN),
                        ),
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l3-split', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['operator_letter_of', 'koshien_moveTo'] },
            ],
            code: KOSHIEN_SPLIT_CODE,
        },
        // 3 座標のブロックを使おう: 「座標 (x) (y)」で作り、「(座標) の (x座標)」で分ける
        {
            id: 'koshien-l3-position',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l3-position', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l3-position', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: 'koshien.position(koshien.player_x + 1, koshien.player_y)\n',
                },
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.position_of_x(koshien.goal)\n' },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienConnect(
                        koshienUntil(
                            'koshien.player_x == koshien.position_of_x(koshien.goal)',
                            koshienMoveTurn('koshien.position(koshien.player_x + 1, koshien.player_y)'),
                        ),
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l3-position', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_position', 'koshien_positionOf'] },
            ],
            code: KOSHIEN_POSITION_CODE,
        },
    ],
});

// レッスン 4「変数で覚えよう」: ゴールの座標と、次に行くマスの x・y を変数に覚え、となりの座標を計算して 1 マスずつ進む
const koshienLesson4 = defineLesson({
    id: 'koshien-l4',
    challenges: [
        {
            id: 'koshien-l4-variable',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l4-variable', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l4-variable', [
                { target: HINT_TARGETS.PALETTE, blocks: koshienLocalized((n) => `$${n.goal} = koshien.goal\n`) },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: '$x = koshien.player_x\n$y = koshien.player_y\n$x += 1\n',
                },
                // 答えは見せない（#2714）: 接続のブロックの下に、右か下かを選ぶ「もし〜なら・でなければ」の部分だけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => koshienConnect(koshienChooseNext(n))),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l4-variable', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                // 「ずつ変える」は決めつけない（「(x) を ((x) + 1) にする」でもよい・答えの形を決めつけない #2714）
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['data_setvariableto'] },
            ],
            code: KOSHIEN_VARIABLE_CODE,
        },
    ],
});

// レッスン 5「リストで道をたどろう」: 「ゴールまでの最短経路をリスト (最短経路) に保存する」で道をリストに入れ、何番目・長さ・
// 最初（1 番目）と最後（長さ 番目 = ゴール）を確かめながら、1 番目を消して進む
const koshienLesson5 = defineLesson({
    id: 'koshien-l5',
    challenges: [
        {
            id: 'koshien-l5-route',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            task: challengeMessage('koshien-l5-route', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l5-route', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: koshienLocalized((n) => koshienConnect(`koshien.calc_route(result: $${n.route})\n`)),
                },
                { target: HINT_TARGETS.CODE_AREA, blocks: koshienLocalized((n) => `$${n.route}.delete_at(0)\n`) },
                // 答えは見せない（#2714）: くり返しの中の最初のブロック（1 番目へ移動する）だけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => `koshien.move_to($${n.route}[0])\n`),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l5-route', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_calcGoalRoute', 'data_itemoflist'] },
            ],
            code: KOSHIEN_ROUTE_CODE,
        },
    ],
});

// レッスン 6「しらべてゴールへ」: 毎ターン、まわりを調べて（行動 1）、最短経路を作り直し、2 番目へ移動する（行動 2・移動は 1 回）。
// 行動の回数と、移動の予約と「ターンを終了する」の関係を、ログのエラーで確かめる
const koshienLesson6 = defineLesson({
    id: 'koshien-l6',
    challenges: [
        {
            id: 'koshien-l6-search',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l6-search', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l6-search', [
                { target: HINT_TARGETS.PALETTE, blocks: 'koshien.get_map_area(koshien.player)\n' },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => `koshien.move_to($${n.route}[1])\n`),
                },
                // 答えは見せない（#2714）: 接続のブロックの下に、経路を作るブロック（行動に数えない）だけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => koshienConnect(`koshien.calc_route(result: $${n.route})\n`)),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l6-search', 2),
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                {
                    type: 'uses',
                    trigger: KOSHIEN_CONNECT,
                    blocks: ['koshien_getMapArea', 'koshien_calcGoalRoute', 'koshien_moveTo', 'koshien_turnOver'],
                },
            ],
            code: KOSHIEN_SEARCH_CODE,
        },
    ],
});

// レッスン 7〜11 の練習設定（#3327）。マップと相手の AI は、そのレッスンで学ぶことが練習ゲームの結果に出るものを選ぶ
// （test/unit/lib/lessons/koshien-course.test.js で、答えと同じ動きを練習ゲームで動かして確かめている）。
// 7 そうげん: 近いアイテムを取ると、取らないとき（レッスン 6 の作り）より点が多い
// 8 めいろ: ゴールまでの最短経路の上に減点アイテム（B）がある
// 9 くら: アイテムを取り続けると 49 ターン目にやっとゴール（時間切れの 1 つ手前）。ターンを数えて切りかえる
// 10 すいろ・相手の AI「アイテム優先」: 相手がアイテムを取るので、自分のマップにアイテムが残って見える。水たまりもある
// 11 めいろ・相手の AI「アイテム優先」: まとめ
const koshienPractice = (mapId, rival = 'stop') =>
    Object.freeze({ koshien: { mapId, side: 1, rival, turnInterval: 1 } });
const KOSHIEN_ITEM_TURNS = 20;
// アイテムの座標のリストを 1 番目から順に見て、x の差と y の差（絶対値）の和が一番小さいものを「目指す座標」にする
const koshienDistanceOf = (n) =>
    `(koshien.position_of_x($${n.items}[$${n.number} - 1]) - koshien.player_x).abs + ` +
    `(koshien.position_of_y($${n.items}[$${n.number} - 1]) - koshien.player_y).abs`;
const koshienNearestItem = (n) =>
    `koshien.locate_objects(result: $${n.items}, sq_size: 5, cent: koshien.player, objects: "abcde")\n` +
    `$${n.best} = 100\n$${n.number} = 1\n$${n.items}.length.times do\n` +
    `  $${n.distance} = ${koshienDistanceOf(n)}\n` +
    `  if $${n.distance} < $${n.best}\n    $${n.best} = $${n.distance}\n` +
    `    $${n.target} = $${n.items}[$${n.number} - 1]\n  end\n  $${n.number} += 1\nend\n`;
const koshienRouteTo = (n) =>
    `koshien.calc_route(result: $${n.route}, src: koshien.player, dst: $${n.target}, except_cells: $${n.avoid})\n${koshienMoveTurn(
        `$${n.route}[1]`,
    )}`;
// 減点アイテム（ABCD）を、自分のマップ全体（中心 8:8・範囲 17）から「通らない座標」に集める
const koshienAvoid = (n) =>
    `koshien.locate_objects(result: $${n.avoid}, sq_size: 17, cent: "8:8", objects: "ABCD")\n`;
const koshienLoop = (before, body) => `${before}loop do\n${indent(body, 1)}end\n`;
// 7-1: 毎ターン、まわりを調べて近いアイテムを探し、あればそこへ、なければゴールへ（通らない座標はまだ空）
const koshienNearestBody = (n) =>
    `koshien.get_map_area(koshien.player)\n$${n.target} = koshien.goal\n${koshienNearestItem(n)}${koshienRouteTo(n)}`;
const KOSHIEN_NEAREST_CODE = koshienLocalized((n) =>
    koshienConnect(koshienLoop(`$${n.avoid}.clear\n`, koshienNearestBody(n))),
);
// 8-1: 毎ターン、まわりを調べて減点アイテムを「通らない座標」に集め、それを通らない最短経路でゴールへ
const koshienAvoidBody = (n) =>
    `koshien.get_map_area(koshien.player)\n${koshienAvoid(n)}$${n.target} = koshien.goal\n${koshienRouteTo(n)}`;
const KOSHIEN_AVOID_CODE = koshienLocalized((n) => koshienConnect(koshienLoop('', koshienAvoidBody(n))));
// 9-1: ターンを数え、決めたターン（20）より前は近いアイテム、それからはゴールへ（減点アイテムはよける）
const koshienPlanBody = (n) =>
    `${koshienAvoid(n)}$${n.target} = koshien.goal\n` +
    `if $${n.turn} < ${KOSHIEN_ITEM_TURNS}\n${indent(koshienNearestItem(n), 1)}end\n${koshienRouteTo(n)}`;
const koshienCountBody = (n) => `$${n.turn} += 1\nkoshien.get_map_area(koshien.player)\n${koshienPlanBody(n)}`;
const KOSHIEN_COUNT_CODE = koshienLocalized((n) =>
    koshienConnect(koshienLoop(`$${n.turn} = 0\n`, koshienCountBody(n))),
);
// 10-1: 奇数ターンは目指す座標（アイテムが残っているか）、偶数ターンは自分のまわりを調べる。調べ直したあとに
// リストを作り直すので、相手に取られたアイテムはリストから消える
const koshienAlternateScan = (n) =>
    `if $${n.turn} % 2 == 1\n  koshien.get_map_area($${n.target})\nelse\n  koshien.get_map_area(koshien.player)\nend\n`;
const koshienAlternateBody = (n) => `$${n.turn} += 1\n${koshienAlternateScan(n)}${koshienPlanBody(n)}`;
const KOSHIEN_ALTERNATE_CODE = koshienLocalized((n) =>
    koshienConnect(koshienLoop(`$${n.turn} = 0\n$${n.target} = koshien.goal\n`, koshienAlternateBody(n))),
);
const koshienUsesMod = Object.freeze({ type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['operator_mod'] });

// レッスン 7「近いアイテムを取りながら」: 見つけたアイテムの座標のリストを順に見て、x・y の差（絶対値）から一番近いものを
// 選ぶ（文字列の座標 → 数）。行き先が決まったら「最短経路 (始点・終点・通らない座標)」で、その座標までの道を作る
const koshienLesson7 = defineLesson({
    id: 'koshien-l7',
    challenges: [
        {
            id: 'koshien-l7-nearest',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l7-nearest', 'task'),
            setup: { ...koshienPractice('meadow'), code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l7-nearest', [
                {
                    target: HINT_TARGETS.PALETTE,
                    blocks: koshienLocalized(
                        (n) =>
                            `koshien.locate_objects(result: $${n.items}, sq_size: 5, cent: koshien.player, objects: "abcde")\n`,
                    ),
                },
                { target: HINT_TARGETS.PALETTE, blocks: koshienLocalized((n) => `${koshienDistanceOf(n)}\n`) },
                // 答えは見せない（#2714）: 一番近いかをくらべる「もし」の部分だけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized(
                        (n) =>
                            `if $${n.distance} < $${n.best}\n  $${n.best} = $${n.distance}\n` +
                            `  $${n.target} = $${n.items}[$${n.number} - 1]\nend\n`,
                    ),
                },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) =>
                        koshienConnect(
                            `koshien.calc_route(result: $${n.route}, src: koshien.player, dst: $${n.target}, except_cells: $${n.avoid})\n`,
                        ),
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l7-nearest', 2),
            goal: [
                { type: 'koshien', goal: true, itemCount: { gte: 1 } },
                {
                    type: 'uses',
                    trigger: KOSHIEN_CONNECT,
                    blocks: ['koshien_locateObjects', 'koshien_calcRoute', 'operator_mathop'],
                },
            ],
            code: KOSHIEN_NEAREST_CODE,
        },
    ],
});

// レッスン 8「減点アイテムをよけよう」: 減点アイテムの座標をリスト「通らない座標」に集め、それを通らない最短経路でゴールへ。
// めいろでは、ゴールまでの最短経路の上に減点アイテムがある
const koshienLesson8 = defineLesson({
    id: 'koshien-l8',
    challenges: [
        {
            id: 'koshien-l8-avoid',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l8-avoid', 'task'),
            setup: { ...koshienPractice('maze'), code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l8-avoid', [
                { target: HINT_TARGETS.CODE_AREA },
                { target: HINT_TARGETS.PALETTE, blocks: koshienLocalized(koshienAvoid) },
                // 答えは見せない（#2714）: 経路を作るブロックだけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) =>
                        koshienConnect(
                            `koshien.calc_route(result: $${n.route}, src: koshien.player, dst: koshien.goal, except_cells: $${n.avoid})\n`,
                        ),
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l8-avoid', 2),
            goal: [
                { type: 'koshien', goal: true, noPenaltyItems: true },
                {
                    type: 'uses',
                    trigger: KOSHIEN_CONNECT,
                    blocks: ['koshien_locateObjects', 'koshien_calcRoute'],
                },
            ],
            code: KOSHIEN_AVOID_CODE,
        },
    ],
});

// レッスン 9「ターンを数えよう」: 変数「ターン」でターンを数え、決めたターンまではアイテム、それからはゴールへ。
// くらでは、アイテムを取り続けると 49 ターン目にやっとゴールする（50 ターンでゴールできないと -70 点）
const koshienLesson9 = defineLesson({
    id: 'koshien-l9',
    challenges: [
        {
            id: 'koshien-l9-count',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l9-count', 'task'),
            setup: { ...koshienPractice('vault'), code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l9-count', [
                { target: HINT_TARGETS.CODE_AREA },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) =>
                        koshienConnect(koshienLoop(`$${n.turn} = 0\n`, `$${n.turn} += 1\n`)),
                    ),
                },
                // 答えは見せない（#2714）: 「もし」の条件と、中の最初のブロックだけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized(
                        (n) =>
                            `if $${n.turn} < ${KOSHIEN_ITEM_TURNS}\n` +
                            `  koshien.locate_objects(result: $${n.items}, sq_size: 5, cent: koshien.player, objects: "abcde")\nend\n`,
                    ),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l9-count', 2),
            goal: [
                // アイテムを 2 つ以上取って、45 ターンまでにゴール（取り続けると 49 ターン、取らないと 1 つだけ）
                { type: 'koshien', goal: true, goalTurn: { lte: 45 }, itemCount: { gte: 2 } },
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['data_setvariableto', 'koshien_locateObjects'] },
            ],
            code: KOSHIEN_COUNT_CODE,
        },
    ],
});

// レッスン 10「かわりばんこに調べよう」: 奇数ターンは目指すアイテムのまわり、偶数ターンは自分のまわりを調べる（余り）。
// 自分のマップは調べたときの値なので、相手に取られたアイテムが残って見える（「すべて」と「じぶん」のずれ）。調べ直して
// リストを作り直すと、取られたアイテムはリストから消える
const koshienLesson10 = defineLesson({
    id: 'koshien-l10',
    challenges: [
        {
            id: 'koshien-l10-alternate',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l10-alternate', 'task'),
            setup: { ...koshienPractice('canal', 'item'), code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l10-alternate', [
                { target: HINT_TARGETS.PRACTICE_GAME },
                { target: HINT_TARGETS.PALETTE, blocks: koshienLocalized((n) => `$${n.turn} % 2 == 1\n`) },
                // 答えは見せない（#2714）: 調べる場所を選ぶ「もし〜なら・でなければ」だけを描く
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => koshienConnect(koshienAlternateScan(n))),
                },
                { target: HINT_TARGETS.GREEN_FLAG },
            ]),
            debug: debugTips('koshien-l10-alternate', 2),
            goal: [
                { type: 'koshien', goal: true, itemCount: { gte: 1 } },
                koshienUsesMod,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_getMapArea', 'koshien_locateObjects'] },
            ],
            code: KOSHIEN_ALTERNATE_CODE,
        },
    ],
});

// レッスン 11「まとめ」: 減点アイテムを避け、アイテムを取りながら、最短の道でゴール。決めるターンやアイテムを探す範囲を
// 変えて点をくらべる（攻略の考え方）。「AI を試す」「AI を保存」（.rb）で、本物の甲子園へ
const koshienLesson11 = defineLesson({
    id: 'koshien-l11',
    challenges: [
        {
            id: 'koshien-l11-final',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            task: challengeMessage('koshien-l11-final', 'task'),
            setup: { ...koshienPractice('maze', 'item'), code: koshienConnect() },
            activityDiagram: true,
            steps: withDiagramFirst('koshien-l11-final', [
                { target: HINT_TARGETS.CODE_AREA },
                { target: HINT_TARGETS.PALETTE, blocks: koshienLocalized(koshienAvoid) },
                {
                    target: HINT_TARGETS.CODE_AREA,
                    blocks: koshienLocalized((n) => koshienConnect(koshienAlternateScan(n))),
                },
                // メニューの「AI を試す」「AI を保存」は場所の無い吹き出し（画面の真ん中）で案内する
                { target: HINT_TARGETS.KEYBOARD },
            ]),
            debug: debugTips('koshien-l11-final', 2),
            goal: [
                { type: 'koshien', goal: true, noPenaltyItems: true, itemCount: { gte: 2 } },
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_locateObjects', 'koshien_calcRoute'] },
            ],
            code: KOSHIEN_ALTERNATE_CODE,
        },
    ],
});

// コース「スモウルビー甲子園にちょうせん（Ruby）」（#2714・#3328）。ブロックのコース「スモウルビー甲子園にちょうせん」と同じ
// レッスン・同じチャレンジを、ルビータブで `koshien.*` を書いて進める（ブロックのコースを終えている前提）。判定はブロックのコースと
// 同じく練習ゲームの状態で見て、ルビータブで書いた Ruby がブロックになってから動いたこと（`rubyEdited`）も見る。
// 答えは見せず、ヒント（書く行の一部の Ruby）とアクティビティ図だけ。Ruby だけの書き方（文字列と数・`to_s` / `to_i`・0 から数える
// 配列・`length` / `push` / `delete_at` / `each`）はヒントの文で説明する。式展開（`"#{x}"`）と `split` はスモウルビーの Ruby では
// ブロックにできない（docs/smalruby-language-spec.ja.md の「サポートされていないRuby構文」）ので、答えには使わず、ヒントの文で
// 「本物の Ruby では書けるが、ルビータブではエラーになる」と伝える
const KOSHIEN_RUBY_EDITED = Object.freeze({ type: 'rubyEdited' });
// ヒントの Ruby と、同じプログラムのブロックの絵を並べる（Ruby のコースの見せ方）。値を説明するコメントのある Ruby は、
// コメントを外した絵を渡す
const krRuby = (ruby, blocks = ruby) => ({ target: HINT_TARGETS.RUBY_EDITOR, ruby, blocks });
// 練習ゲームの見方・盤面を見るページ
const KR_GAME = Object.freeze({ target: HINT_TARGETS.PRACTICE_GAME });
// 命令の図も Ruby の見本も出さない、文だけのページ
const KR_TEXT = Object.freeze({ target: HINT_TARGETS.RUBY_EDITOR });
const KR_RUN = Object.freeze({ target: HINT_TARGETS.GREEN_FLAG });
// アクティビティ図のあるチャレンジ（1 ページ目は課題とアクティビティ図・最後のページは緑の旗で動かす）
const koshienRubyChallenge = ({ id, card, setup = KOSHIEN_INTRO, steps, run = KR_RUN, goal, code }) => ({
    id,
    card,
    task: challengeMessage(id, 'task'),
    setup: { ...setup, code: koshienConnect() },
    activityDiagram: true,
    steps: withDiagramFirst(id, [...steps, run]),
    debug: debugTips(id, 2),
    goal: [...goal, KOSHIEN_RUBY_EDITED],
    code,
});
const KR_EXTENSIONS = Object.freeze({ category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS });

// レッスン 0「始める前に」: じゅんびチェック。土台はブロックのコース「スモウルビー甲子園にちょうせん」のうち、Ruby のコースで
// いつも使う 4 つ: 決まった道（1）・座標をつなぐ（3）・最短経路のリスト（5）・調べてゴールへ（6）
const KR_READINESS = 'koshien-ruby-l0-readiness';
const koshienRubyLesson0 = defineLesson({
    id: 'koshien-ruby-l0',
    warmup: true,
    challenges: [
        {
            id: KR_READINESS,
            card: KR_EXTENSIONS,
            task: challengeMessage(KR_READINESS, 'task'),
            // 問いの絵に甲子園のブロックを使う（読み込んでおかないと絵が出ない・#5054）。練習設定は変えない
            setup: { extensions: ['koshien'] },
            readinessCheck: {
                questions: [
                    // 3:2 から 2 ターン、右へ 1 マスずつ: 5:2
                    readinessQuestion(
                        KR_READINESS,
                        'koshien-l1-walk',
                        1,
                        koshienConnect(koshienStep('4:2') + koshienStep('5:2')),
                    ),
                    // 3:2 で、x に 1 を足して文字にしてつなぐ: 4:2
                    readinessQuestion(
                        KR_READINESS,
                        'koshien-l3-join',
                        1,
                        koshienConnect(koshienMoveTurn(KOSHIEN_RIGHT_BY_JOIN)),
                    ),
                    // 最短経路の 1 番目は、いまいるマス: 動かない
                    readinessQuestion(
                        KR_READINESS,
                        'koshien-l5-route',
                        2,
                        koshienLocalized((n) =>
                            koshienConnect(
                                `koshien.calc_route(result: $${n.route})\n${koshienMoveTurn(`$${n.route}[0]`)}`,
                            ),
                        ),
                    ),
                    // 調べる・移動するの 2 回（経路を作るのは行動に数えない）
                    readinessQuestion(KR_READINESS, 'koshien-l6-search', 1, KOSHIEN_SEARCH_CODE),
                ],
            },
            goal: [{ type: 'readinessCheck', count: 4 }],
        },
    ],
});

// レッスン 1「ゲームにつなごう」: `koshien.when_connect_game` の do 〜 end の中に書く・`koshien.turn_over` でターンを終える
const koshienRubyLesson1 = defineLesson({
    id: 'koshien-ruby-l1',
    challenges: [
        {
            ...koshienRubyChallenge({
                id: 'koshien-ruby-l1-connect',
                card: KR_EXTENSIONS,
                steps: [krRuby(koshienConnect()), krRuby('koshien.turn_over\n'), KR_GAME],
                goal: [{ type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_turnOver'] }],
                code: koshienConnect('koshien.turn_over\n'),
            }),
            // 接続の do 〜 end から自分で書く
            setup: KOSHIEN_INTRO,
        },
        koshienRubyChallenge({
            id: 'koshien-ruby-l1-walk',
            card: KR_EXTENSIONS,
            steps: [
                KR_GAME,
                krRuby(koshienConnect(koshienStep('4:2'))),
                krRuby(koshienStep('4:2') + koshienStep('5:2')),
            ],
            goal: KOSHIEN_REACHED_GOAL,
            code: KOSHIEN_WALK_CODE,
        }),
    ],
});

// レッスン 2「手でゴールまで進めよう」: 命令を 1 行だけ書いて ▶ で動かし、次の命令に書きかえて 1 つずつ確かめる。慣れたら
// 1 ターン分の 3 行をならべ、座標を書きかえながら ▶ で 1 ターンずつ進める。ルビータブでは、空の行をはさんでも、続けて書いた
// 命令は 1 つのスクリプトになって ▶ でまとめて動くので、「空の行で分ける」とは教えない（#4727）
const KR_LOOK_AROUND = 'koshien.get_map_area(koshien.player)\n';
// 1 行ずつ確かめたターンで 4:2 に着いているので、ならべる 3 行は次の 5:2 から
const KR_BY_HAND_TURN = `${KR_LOOK_AROUND}${koshienStep('5:2')}`;
const koshienRubyLesson2 = defineLesson({
    id: 'koshien-ruby-l2',
    challenges: [
        {
            id: 'koshien-ruby-l2-by-hand',
            card: KR_EXTENSIONS,
            task: challengeMessage('koshien-ruby-l2-by-hand', 'task'),
            setup: { ...KOSHIEN_INTRO, code: koshienConnect() },
            steps: withTitles('koshien-ruby-l2-by-hand', [
                krRuby(koshienConnect()),
                // 接続のプログラムの行にカーソルを置き、▶ で動かす（試す操作は最後のページだけ）
                KR_TEXT,
                krRuby(KR_LOOK_AROUND),
                krRuby(KR_BY_HAND_TURN),
                R1_RUN,
            ]),
            debug: debugTips('koshien-ruby-l2-by-hand', 2),
            goal: [...KOSHIEN_REACHED_GOAL, KOSHIEN_RUBY_EDITED],
            code: KOSHIEN_BY_HAND_CODE,
        },
    ],
});

// レッスン 3「座標は文字列」: `"3" + "4"` と `3 + 4` のちがい・`to_s` で数を文字列にしてつなぐ・式展開 `"#{x}:#{y}"` で座標を作る・
// `koshien.goal.split(":")` で分けた `[0]`（0 から数える）を `to_i` で数にしてくらべる・`koshien.position` と `koshien.position_of_x`。
// 式展開と split は、ルビータブでもブロックになる（「つなぐ」のブロック・Ruby 拡張の「メソッド」のブロック・#4461）
const KR_RIGHT_BY_INTERPOLATION = '"#{koshien.player_x + 1}:#{koshien.player_y}"';
const KR_DOWN_BY_INTERPOLATION = '"#{koshien.player_x}:#{koshien.player_y + 1}"';
const KR_JOIN_CODE = koshienConnect(
    `5.times do\n${indent(koshienMoveTurn(KR_RIGHT_BY_INTERPOLATION), 1)}end\n` +
        `7.times do\n${indent(koshienMoveTurn(KR_DOWN_BY_INTERPOLATION), 1)}end\n`,
);
const KR_SPLIT_CODE = koshienConnect(
    koshienUntil('koshien.player_x == koshien.goal.split(":")[0].to_i', koshienMoveTurn(KR_RIGHT_BY_INTERPOLATION)) +
        koshienUntil(
            'koshien.player_y == koshien.goal.split(":")[1].to_i',
            koshienMoveTurn(KR_DOWN_BY_INTERPOLATION),
        ),
);
const koshienRubyLesson3 = defineLesson({
    id: 'koshien-ruby-l3',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l3-join',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            steps: [
                krRuby('"3" + "4"   # => "34"\n3 + 4       # => 7\n', '"3" + "4"\n3 + 4\n'),
                krRuby(`${KOSHIEN_RIGHT_BY_JOIN}\n`),
                krRuby(koshienConnect(`5.times do\n${indent(koshienMoveTurn(KR_RIGHT_BY_INTERPOLATION), 1)}end\n`)),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['operator_join', 'koshien_moveTo'] },
            ],
            code: KR_JOIN_CODE,
        }),
        koshienRubyChallenge({
            id: 'koshien-ruby-l3-split',
            card: { category: CATEGORIES.EXTENSIONS, main: CATEGORIES.EXTENSIONS },
            // ヒントの絵に split のブロック（Ruby 拡張の「メソッド」）を使う（読み込んでおかないと絵が出ない・#5054）
            setup: { ...KOSHIEN_INTRO, extensions: ['smalrubyRuby'] },
            steps: [
                krRuby(
                    'koshien.goal.split(":")[0]        # => "8"\nkoshien.goal.split(":")[1]        # => "9"\n',
                    'koshien.goal.split(":")[0]\nkoshien.goal.split(":")[1]\n',
                ),
                krRuby('koshien.goal.split(":")[0].to_i   # => 8\n', 'koshien.goal.split(":")[0].to_i\n'),
                krRuby(
                    koshienConnect(
                        koshienUntil(
                            'koshien.player_x == koshien.goal.split(":")[0].to_i',
                            koshienMoveTurn(KR_RIGHT_BY_INTERPOLATION),
                        ),
                    ),
                ),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['smalrubyRuby_stringMethod', 'koshien_moveTo'] },
            ],
            code: KR_SPLIT_CODE,
        }),
        koshienRubyChallenge({
            id: 'koshien-ruby-l3-position',
            card: KR_EXTENSIONS,
            steps: [
                krRuby('koshien.position(koshien.player_x + 1, koshien.player_y)\n'),
                krRuby('koshien.position_of_x(koshien.goal)\n'),
                krRuby(
                    koshienConnect(
                        koshienUntil(
                            'koshien.player_x == koshien.position_of_x(koshien.goal)',
                            koshienMoveTurn('koshien.position(koshien.player_x + 1, koshien.player_y)'),
                        ),
                    ),
                ),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_position', 'koshien_positionOf'] },
            ],
            code: KOSHIEN_POSITION_CODE,
        }),
    ],
});

// レッスン 4「変数で覚えよう」: `$` で始まる変数・`+=`・if / else
const koshienRubyLesson4 = defineLesson({
    id: 'koshien-ruby-l4',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l4-variable',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            steps: [
                krRuby(koshienLocalized((n) => `$${n.goal} = koshien.goal\n`)),
                krRuby('$x = koshien.player_x\n$y = koshien.player_y\n$x += 1\n'),
                krRuby(koshienLocalized((n) => koshienConnect(koshienChooseNext(n)))),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['data_setvariableto'] },
            ],
            code: KOSHIEN_VARIABLE_CODE,
        }),
    ],
});

// レッスン 5「リストで道をたどろう」: 配列は 0 番目から数える（`[0]` が 1 番目）・`length`・`delete_at`・`push`
const koshienRubyLesson5 = defineLesson({
    id: 'koshien-ruby-l5',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l5-route',
            card: { category: CATEGORIES.LISTS, main: CATEGORIES.LISTS },
            steps: [
                krRuby(koshienLocalized((n) => koshienConnect(`koshien.calc_route(result: $${n.route})\n`))),
                krRuby(koshienLocalized((n) => `$${n.route}[0]\n$${n.route}.length\n$${n.route}.delete_at(0)\n`)),
                krRuby(koshienLocalized((n) => `koshien.move_to($${n.route}[0])\n`)),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_calcGoalRoute', 'data_itemoflist'] },
            ],
            code: KOSHIEN_ROUTE_CODE,
        }),
    ],
});

// レッスン 6「しらべてゴールへ」: `loop do` の中で毎ターン調べ、`[1]`（2 番目）へ移動する
const koshienRubyLesson6 = defineLesson({
    id: 'koshien-ruby-l6',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l6-search',
            card: KR_EXTENSIONS,
            steps: [
                krRuby('koshien.get_map_area(koshien.player)\n'),
                krRuby(koshienLocalized((n) => `koshien.move_to($${n.route}[1])\n`)),
                krRuby(
                    koshienLocalized((n) =>
                        koshienConnect(`loop do\n  koshien.calc_route(result: $${n.route})\nend\n`),
                    ),
                ),
            ],
            goal: [
                ...KOSHIEN_REACHED_GOAL,
                {
                    type: 'uses',
                    trigger: KOSHIEN_CONNECT,
                    blocks: ['koshien_getMapArea', 'koshien_calcGoalRoute', 'koshien_moveTo', 'koshien_turnOver'],
                },
            ],
            code: KOSHIEN_SEARCH_CODE,
        }),
    ],
});

// レッスン 7〜11 は、ブロックのコースと同じマップと相手の AI（学ぶことが練習ゲームの結果に出るもの）
const koshienRubyLesson7 = defineLesson({
    id: 'koshien-ruby-l7',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l7-nearest',
            card: KR_EXTENSIONS,
            setup: koshienPractice('meadow'),
            steps: [
                krRuby(
                    koshienLocalized(
                        (n) =>
                            `koshien.locate_objects(result: $${n.items}, sq_size: 5, cent: koshien.player, objects: "abcde")\n`,
                    ),
                ),
                krRuby(koshienLocalized((n) => `${koshienDistanceOf(n)}\n`)),
                krRuby(
                    koshienLocalized(
                        (n) =>
                            `if $${n.distance} < $${n.best}\n  $${n.best} = $${n.distance}\n` +
                            `  $${n.target} = $${n.items}[$${n.number} - 1]\nend\n`,
                    ),
                ),
                krRuby(
                    koshienLocalized((n) =>
                        koshienConnect(
                            `koshien.calc_route(result: $${n.route}, src: koshien.player, dst: $${n.target}, except_cells: $${n.avoid})\n`,
                        ),
                    ),
                ),
            ],
            goal: [
                { type: 'koshien', goal: true, itemCount: { gte: 1 } },
                {
                    type: 'uses',
                    trigger: KOSHIEN_CONNECT,
                    blocks: ['koshien_locateObjects', 'koshien_calcRoute', 'operator_mathop'],
                },
            ],
            code: KOSHIEN_NEAREST_CODE,
        }),
    ],
});

const koshienRubyLesson8 = defineLesson({
    id: 'koshien-ruby-l8',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l8-avoid',
            card: KR_EXTENSIONS,
            setup: koshienPractice('maze'),
            steps: [
                KR_TEXT,
                krRuby(koshienLocalized(koshienAvoid)),
                krRuby(
                    koshienLocalized((n) =>
                        koshienConnect(
                            `koshien.calc_route(result: $${n.route}, src: koshien.player, dst: koshien.goal, except_cells: $${n.avoid})\n`,
                        ),
                    ),
                ),
            ],
            goal: [
                { type: 'koshien', goal: true, noPenaltyItems: true },
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_locateObjects', 'koshien_calcRoute'] },
            ],
            code: KOSHIEN_AVOID_CODE,
        }),
    ],
});

const koshienRubyLesson9 = defineLesson({
    id: 'koshien-ruby-l9',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l9-count',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            setup: koshienPractice('vault'),
            steps: [
                KR_TEXT,
                krRuby(koshienLocalized((n) => koshienConnect(koshienLoop(`$${n.turn} = 0\n`, `$${n.turn} += 1\n`)))),
                krRuby(
                    koshienLocalized(
                        (n) =>
                            `if $${n.turn} < ${KOSHIEN_ITEM_TURNS}\n` +
                            `  koshien.locate_objects(result: $${n.items}, sq_size: 5, cent: koshien.player, objects: "abcde")\nend\n`,
                    ),
                ),
            ],
            goal: [
                { type: 'koshien', goal: true, goalTurn: { lte: 45 }, itemCount: { gte: 2 } },
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['data_setvariableto', 'koshien_locateObjects'] },
            ],
            code: KOSHIEN_COUNT_CODE,
        }),
    ],
});

const koshienRubyLesson10 = defineLesson({
    id: 'koshien-ruby-l10',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l10-alternate',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            setup: koshienPractice('canal', 'item'),
            steps: [
                KR_GAME,
                krRuby(koshienLocalized((n) => `$${n.turn} % 2 == 1\n`)),
                krRuby(koshienLocalized((n) => koshienConnect(koshienAlternateScan(n)))),
            ],
            goal: [
                { type: 'koshien', goal: true, itemCount: { gte: 1 } },
                koshienUsesMod,
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_getMapArea', 'koshien_locateObjects'] },
            ],
            code: KOSHIEN_ALTERNATE_CODE,
        }),
    ],
});

const koshienRubyLesson11 = defineLesson({
    id: 'koshien-ruby-l11',
    challenges: [
        koshienRubyChallenge({
            id: 'koshien-ruby-l11-final',
            card: { category: CATEGORIES.VARIABLES, main: CATEGORIES.EXTENSIONS },
            setup: koshienPractice('maze', 'item'),
            steps: [
                KR_TEXT,
                krRuby(koshienLocalized(koshienAvoid)),
                krRuby(koshienLocalized((n) => koshienConnect(koshienAlternateScan(n)))),
            ],
            // 最後に、メニューの「AI を試す」「AI を保存」を場所の無い吹き出し（画面の真ん中）で案内する
            run: { target: HINT_TARGETS.KEYBOARD },
            goal: [
                { type: 'koshien', goal: true, noPenaltyItems: true, itemCount: { gte: 2 } },
                { type: 'uses', trigger: KOSHIEN_CONNECT, blocks: ['koshien_locateObjects', 'koshien_calcRoute'] },
            ],
            code: KOSHIEN_ALTERNATE_CODE,
        }),
    ],
});

const answerProblemCourse = (problemCourse) =>
    defineCourse({
        id: problemCourse.id,
        language: LANGUAGES.DNCL,
        category: COURSE_CATEGORIES.BASICS,
        audience: { grades: [10, 10], subject: SUBJECTS.INFORMATICS },
        lessons: problemLessons(problemCourse, message, {
            category: CATEGORIES.VARIABLES,
            main: CATEGORIES.VARIABLES,
        }).map(defineLesson),
    });

export const COURSES = [
    defineCourse({
        id: 'kyou-kara-programmer',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.BASICS,
        // 書籍の第 1 章の入口（プログラミング体験・各教科・小学 3 年生以上）。中学生も使う
        audience: { grades: [3, 9], subject: SUBJECTS.GENERAL },
        // レッスン 0 は warmup（コースの数に入れない・レッスン表では最初に出す）
        lessons: [blocksLesson0, blocksLesson1, blocksLesson2, blocksLesson3],
        // 書籍の第 1 章（内容はこのコースで網羅している）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch1', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'chat-wo-tsukurou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        audience: { grades: [8, 8], subject: SUBJECTS.TECHNOLOGY },
        // レッスン 0（じゅんびチェック）は warmup（コースの数に入れない・#2299）
        lessons: [chatLesson0, chatLesson1, chatLesson2, chatLesson3, chatLesson4, chatLesson5],
        materials: [
            {
                id: 'kairyudo-twoway-web',
                kind: MATERIAL_KINDS.TEXTBOOK,
                url: 'https://www.kairyudo.co.jp/contents/02_chu/gijutsu/r7/twowayweb/',
            },
            {
                id: 'worksheet-d2-chat',
                kind: MATERIAL_KINDS.WORKSHEET,
                url: `${ASSIGNMENTS_URL}chat/`,
                // 新しい年度版（assignments/index.json の replaces と同じ日。ずれるとテストが落ちる・#5551）
                editions: [{ from: '2027-04-01', url: `${ASSIGNMENTS_URL}chat-2027/` }],
            },
        ],
        // じゅんびチェックで聞く土台: どこでしょう？・聞いて答えよう（2-2）・数えよう（3-1）・なかまに合図しよう（3-2）
        baseChallenges: ['blocks-l0-where', 'blocks-l1-ask-answer', 'blocks-l1-count', 'blocks-l1-broadcast'],
    }),
    defineCourse({
        id: 'jidou-sensor-motor',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.HARDWARE,
        audience: { grades: [9, 9], subject: SUBJECTS.TECHNOLOGY },
        // レッスン 0（じゅんびチェック）は warmup（コースの数に入れない・#2359）
        lessons: [ctrlLesson0, ctrlLesson1, ctrlLesson2, ctrlLesson3, ctrlLesson4, ctrlLesson5],
        materials: [
            {
                id: 'worksheet-d3-control',
                kind: MATERIAL_KINDS.WORKSHEET,
                url: `${ASSIGNMENTS_URL}sensor-control/`,
            },
        ],
        // じゅんびチェックで聞く土台: どこでしょう？・くり返そう（1-4）・もし〜なら（2-1）・数えよう（3-1）
        baseChallenges: ['blocks-l0-where', 'blocks-l1-repeat', 'blocks-l1-if', 'blocks-l1-count'],
    }),
    defineCourse({
        id: 'rizumu-wo-tsukurou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.SOUND_AND_SHAPES,
        // 書籍の第 2 章の入口（音楽・小学 3 年・#2796）
        audience: { grades: [3, 3], subject: SUBJECTS.MUSIC },
        lessons: [rhythmLesson1],
        // 書籍の第 2 章（このあと、けんばんのスプライトで電子オルガンを作る）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch2', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'seitakakkei-wo-kakou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.SOUND_AND_SHAPES,
        // 書籍の第 5 章の入口（算数・小学 5 年「正多角形と円」・#1635）
        audience: { grades: [5, 5], subject: SUBJECTS.MATH },
        lessons: [polygonLesson1],
        // 書籍の第 5 章（このあと、辺の数を変数にして正多角形をかき分け、幾何学模様をかく）。
        materials: [{ id: 'kirakira-ruby-ch5', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'manpokei-wo-tsukurou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.HARDWARE,
        // 書籍の第 6 章の入口（理科・小学 6 年・#2799）
        audience: { grades: [6, 6], subject: SUBJECTS.SCIENCE },
        lessons: [mbitLesson1],
        // 書籍の第 6 章（このあと、だるまさんが転んだを作る）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch6', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'chihou-quiz-wo-tsukurou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // 書籍の第 3 章の入口（社会・小学 4 年「都道府県」と地方の区分・#2797）。「きょうからプログラマー」の
        // 聞いて答えよう・クイズと重なるが、前提にしない（やっていない子も始められる）
        audience: { grades: [4, 4], subject: SUBJECTS.SOCIAL_STUDIES },
        lessons: [regionLesson1],
        // 書籍の第 3 章（このあと、なぞなぞゲームと町の紹介マップを作る）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch3', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'catch-game-wo-tsukurou',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // 書籍の第 4 章の入口（学級活動・総合・小学 5 年生〜・#2798）
        audience: { grades: [5, 6], subject: SUBJECTS.CLASS_ACTIVITIES },
        lessons: [catchLesson1],
        // 書籍の第 4 章（このあとシューティングゲームを作れる）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch4', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'kyou-kara-programmer-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.BASICS,
        // ブロックのコース「きょうからプログラマー」を終えた、小学 5 年生から（#2806 の人間の答え・e5）。中学生も使う
        audience: { grades: [5, 9], subject: SUBJECTS.GENERAL },
        // 小学生向けなので、Ruby の各行の上に日本語の読みを出すふりがなモードを既定にする（#2806 の人間の答え・furigana）
        setup: { rubyMode: 'furigana' },
        // レッスン 0 は warmup（コースの数に入れない）。レッスン 1〜4 は「読む → 書きかえる → 書く（発展）」の段（#3046）。
        // レッスン 4 はブロックのコースの「おいかけっこ」（#3047）
        lessons: [rubyLesson0, rubyLesson1, rubyLesson2, rubyLesson3, rubyLesson4],
        // ブロックのコースと同じ書籍の第 1 章（#3349）。リンクは出版社の紹介ページ（KIRAKIRA_RUBY_URL）
        materials: [{ id: 'kirakira-ruby-ch1', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'seitakakkei-wo-kakou-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.SOUND_AND_SHAPES,
        // ブロックのコース「正多角形をかこう」（算数・小学 5 年）と R1 を終えた子。算数の正多角形と円なので小学生まで
        audience: { grades: [5, 6], subject: SUBJECTS.MATH },
        // 小学生向けなのでふりがなモード。どのチャレンジもペンでかくので、ペンを読み込む
        setup: { rubyMode: 'furigana', extensions: ['pen'] },
        // レッスン 1〜3 は「読む → 書きかえる ×2 → 書く（発展）」の段（#3048）
        lessons: [ruby2Lesson1, ruby2Lesson2, ruby2Lesson3],
        // 書籍の第 5 章（Ruby で辺の数を変数にして正多角形をかき分け、幾何学模様をかく）。ブロックのコースと同じ教材
        materials: [{ id: 'kirakira-ruby-ch5', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'chihou-quiz-wo-tsukurou-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // ブロックのコース「ちほうクイズをつくろう」（社会・小学 4 年）と R1 を終えた子（R1 の対象の小学 5 年生から）
        audience: { grades: [5, 6], subject: SUBJECTS.SOCIAL_STUDIES },
        // 小学生向けなのでふりがなモード
        setup: { rubyMode: 'furigana' },
        // レッスン 1〜2 は「読む → 書きかえる ×2 → 書く（発展）」の段（#3049）
        lessons: [ruby3Lesson1, ruby3Lesson2],
        // 書籍の第 3 章（なぞなぞゲームと町の紹介マップ）。ブロックのコースと同じ教材
        materials: [{ id: 'kirakira-ruby-ch3', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'rizumu-wo-tsukurou-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.SOUND_AND_SHAPES,
        // ブロックのコース「リズムをつくろう」（音楽・小学 3 年）と R1 を終えた子（R1 の対象の小学 5 年生から）
        audience: { grades: [5, 6], subject: SUBJECTS.MUSIC },
        // 小学生向けなのでふりがなモード。どのチャレンジも音楽の命令を使うので、音楽を読み込む
        setup: { rubyMode: 'furigana', extensions: ['music'] },
        // レッスン 1〜2 は「読む → 書きかえる ×2 → 書く（発展）」の段（#3050）
        lessons: [ruby4Lesson1, ruby4Lesson2],
        // 書籍の第 2 章（電子オルガン）。ブロックのコースと同じ教材
        materials: [{ id: 'kirakira-ruby-ch2', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'catch-game-wo-tsukurou-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // ブロックのコース「キャッチゲームをつくろう」（学級活動・総合・小学 5 年）と R1 を終えた子
        audience: { grades: [5, 6], subject: SUBJECTS.CLASS_ACTIVITIES },
        // 小学生向けなのでふりがなモード
        setup: { rubyMode: 'furigana' },
        // レッスン 1〜2 は「読む → 書きかえる ×2 → 書く（発展）」の段（#3051）
        lessons: [ruby5Lesson1, ruby5Lesson2],
        // 書籍の第 4 章（シューティングゲーム）。ブロックのコースと同じ教材
        materials: [{ id: 'kirakira-ruby-ch4', kind: MATERIAL_KINDS.BOOK, url: KIRAKIRA_RUBY_URL }],
    }),
    defineCourse({
        id: 'koshien-ni-chousen',
        language: LANGUAGES.BLOCKS,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // 公式のマニュアルを小学生でも進められるように（小学 5 年生〜高校の特別授業・#2714）
        audience: { grades: [5, 12], subject: SUBJECTS.GENERAL },
        // 答えは見せず、ヒントだけ（#3326・#4437）
        hideAnswer: true,
        // レッスン 0（じゅんびチェック）は warmup（コースの数に入れない）
        lessons: [
            koshienLesson0,
            koshienLesson1,
            koshienLesson2,
            koshienLesson3,
            koshienLesson4,
            koshienLesson5,
            koshienLesson6,
            koshienLesson7,
            koshienLesson8,
            koshienLesson9,
            koshienLesson10,
            koshienLesson11,
        ],
        // 高校生向け・2 時間の特別授業の標準課題（#3329）
        materials: [
            {
                id: 'worksheet-hs-koshien',
                kind: MATERIAL_KINDS.WORKSHEET,
                url: `${ASSIGNMENTS_URL}koshien/`,
            },
        ],
        // じゅんびチェックで聞く土台: くり返そう（1-4）・もし〜なら（2-1）・数えよう（3-1）・メッセージをためよう（3-4）
        baseChallenges: ['blocks-l1-repeat', 'blocks-l1-if', 'blocks-l1-count', 'blocks-l1-message-list'],
    }),
    defineCourse({
        id: 'koshien-ni-chousen-ruby',
        language: LANGUAGES.RUBY,
        category: COURSE_CATEGORIES.APPS_AND_GAMES,
        // ブロックのコース「スモウルビー甲子園にちょうせん」を終えた子（小学 5 年生〜高校の特別授業・#3328）
        audience: { grades: [5, 12], subject: SUBJECTS.GENERAL },
        // ほかの Ruby のコースと同じくふりがなモード。授業でプログラミングをするのは年に数回なので、高校生でもレッスンは
        // ふりがなモードを前提にする（#4462）。書く Ruby は Ruby モードと同じ（ふりがなは読みを足すだけ）
        setup: { rubyMode: 'furigana' },
        // ブロックのコースと同じく、答えは見せず、ヒントだけ（#3328・#4437）
        hideAnswer: true,
        lessons: [
            koshienRubyLesson0,
            koshienRubyLesson1,
            koshienRubyLesson2,
            koshienRubyLesson3,
            koshienRubyLesson4,
            koshienRubyLesson5,
            koshienRubyLesson6,
            koshienRubyLesson7,
            koshienRubyLesson8,
            koshienRubyLesson9,
            koshienRubyLesson10,
            koshienRubyLesson11,
        ],
        // ブロックのコースと同じ教材（ワークシートに Ruby の命令の一覧もある）
        materials: [
            {
                id: 'worksheet-hs-koshien',
                kind: MATERIAL_KINDS.WORKSHEET,
                url: `${ASSIGNMENTS_URL}koshien/`,
            },
        ],
        // じゅんびチェックで聞く土台（ブロックのコース）: 決まった道を歩こう（1）・座標をつないで作ろう（3）・
        // リストで道をたどろう（5）・しらべてゴールへ（6）
        baseChallenges: ['koshien-l1-walk', 'koshien-l3-join', 'koshien-l5-route', 'koshien-l6-search'],
    }),
    // 高校の「情報Ⅰ」のプログラムの問題を、動かす前に自分で追って読む（自作の問題。日本語のプログラム）
    answerProblemCourse(TRACE_TABLE),
    answerProblemCourse(ARRAY_INDEX),
    answerProblemCourse(NESTED_LOOPS),
    answerProblemCourse(TIME_MODEL),
    answerProblemCourse(FULL_PRACTICE),
];

/**
 * コースの大きさ（レッスンの数・チャレンジの数）。ウェルカムのコースの案内に出す（#1888。数を直書きしない）。
 * @param {object} course - コース。
 * @returns {{lessonCount: number, challengeCount: number}} 数。
 */
export const courseSize = (course) => ({
    lessonCount: course.lessons.length,
    challengeCount: course.lessons.reduce((sum, lesson) => sum + lesson.challenges.length, 0),
});

/**
 * @param {string} courseId - コース id。
 * @param {Array} [courses] - 探すコース（テスト用）。
 * @returns {?object} コース。無ければ null。
 */
export const findCourse = (courseId, courses = COURSES) => courses.find((c) => c.id === courseId) || null;

/**
 * @param {string} lessonId - レッスン id。
 * @param {Array} [courses] - 探すコース（テスト用）。
 * @returns {?object} レッスン。無ければ null。
 */
export const findLesson = (lessonId, courses = COURSES) => {
    for (const course of courses) {
        const lesson = courseLessons(course).find((l) => l.id === lessonId);
        if (lesson) return lesson;
    }
    return null;
};

/**
 * チャレンジと、それが入っているコース・レッスンを探す。
 * @param {string} challengeId - チャレンジ id。
 * @param {Array} [courses] - 探すコース（テスト用）。
 * @returns {?{course: object, lesson: object, challenge: object}} 無ければ null。
 */
export const findChallenge = (challengeId, courses = COURSES) => {
    for (const course of courses) {
        for (const lesson of courseLessons(course)) {
            const challenge = lesson.challenges.find((c) => c.id === challengeId);
            if (challenge) return { course, lesson, challenge };
        }
    }
    return null;
};

/**
 * コースのじゅんびチェック（`readinessCheck` のあるチャレンジ。レッスン 0 に置く・#2299）。
 * @param {object} course - コース。
 * @returns {?object} チャレンジ。無いコースは null。
 */
export const courseReadinessCheck = (course) => {
    for (const lesson of courseLessons(course)) {
        const challenge = lesson.challenges.find((c) => c.readinessCheck);
        if (challenge) return challenge;
    }
    return null;
};
