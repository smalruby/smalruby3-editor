// 「どこでしょう？」のクイズ（#2134）。「パレットはどこ？」のように画面の部分の名前を出し、生徒が画面をクリックして
// 答える。部分の名前と場所は名前の札（「ガイド」）（part-names.js）と同じ（label = PART_NAMES の label、場所の探し方 =
// hint-targets.js の findHintTargetRect）。ここは判定の純粋関数だけで、クリックを受けるのは
// components/lesson-part-quiz/。
// Ruby のコースの「読む」段（#3046）では、同じクイズで「「10 歩動かす」は何行目？」と聞き、ルビータブのエディタの行を
// クリックして答える。問いは部分の名前（文字列）の代わりに `{rubyLine, name}`（行の番号と、聞くブロックの名前の
// message descriptor）。
import {
    HINT_TARGETS,
    findHintTargetRect,
    findRubyLineAtPoint,
    findRubyLineRowRect,
    hintViewport,
    isMobileLayout,
    rectsOverlap,
    revealRubyLine,
    unionRect,
} from './hint-targets';
import { resolveCodeSprite } from './insert-sprite-code';
import { PART_NAMES } from './part-names';

/** まちがえたときに、正しい場所を光らせておく時間（ms）。 */
export const PART_QUIZ_REVEAL_MS = 2500;

/**
 * 部分の名前（label）から、指す場所（HINT_TARGETS）。
 * @param {string} label - PART_NAMES の label（例: `palette`）。
 * @returns {?string} 場所。知らない label は null。
 */
export const partQuizTarget = (label) => {
    const part = PART_NAMES.find((p) => p.label === label);
    return part ? part.target : null;
};

/**
 * ルビータブの行を聞く問い（`{rubyLine, name}`）か。
 * @param {*} question - 問い。
 * @returns {boolean} 行を聞く問いなら true。
 */
export const isRubyLineQuestion = (question) =>
    Boolean(question) && typeof question === 'object' && Object.prototype.hasOwnProperty.call(question, 'rubyLine');

// 同じ問いが 2 つないかを見るためのキー
const questionKey = (question) => (isRubyLineQuestion(question) ? `rubyLine:${question.rubyLine}` : question);

const validateQuestion = (question, i) => {
    if (!isRubyLineQuestion(question)) {
        return partQuizTarget(question) === null ? [`partQuiz.questions[${i}]: unknown part name ${question}`] : [];
    }
    const errors = [];
    if (!(Number.isInteger(question.rubyLine) && question.rubyLine >= 1)) {
        errors.push(`partQuiz.questions[${i}]: rubyLine must be a line number (1 and up)`);
    }
    if (!question.name || typeof question.name !== 'object' || typeof question.name.id !== 'string') {
        errors.push(`partQuiz.questions[${i}]: a question on a line needs the name of the block (a message)`);
    }
    return errors;
};

/**
 * チャレンジの `partQuiz` の形を確かめる（定義の誤りをテストで見つけるため。アプリでは投げない）。
 * @param {*} quiz - チャレンジの `partQuiz`（`{questions: [label | {rubyLine, name}, ...], offerLessonSkip?: boolean}`）。
 *   `offerLessonSkip` は、1 回もまちがえずに全部答えたとき「できた！」で次のレッスンへ進めるようにするか
 *   （lesson-progress.js の lessonSkipOffer）。
 * @returns {Array<string>} 誤り（無ければ空）。
 */
export const validatePartQuiz = (quiz) => {
    if (!quiz || typeof quiz !== 'object' || !Array.isArray(quiz.questions) || quiz.questions.length === 0) {
        return ['partQuiz.questions must be a non-empty array of part names'];
    }
    const errors = [];
    quiz.questions.forEach((question, i) => errors.push(...validateQuestion(question, i)));
    if (new Set(quiz.questions.map(questionKey)).size !== quiz.questions.length) {
        errors.push('partQuiz.questions must be unique');
    }
    if (typeof quiz.offerLessonSkip !== 'undefined' && typeof quiz.offerLessonSkip !== 'boolean') {
        errors.push('partQuiz.offerLessonSkip must be a boolean');
    }
    return errors;
};

/**
 * 点が矩形の中か（端をふくむ）。
 * @param {{x: number, y: number}} point - 点（画面の座標）。
 * @param {?{left: number, top: number, right: number, bottom: number}} rect - 矩形。
 * @returns {boolean} 中なら true。
 */
export const isPointInRect = (point, rect) =>
    Boolean(rect) && point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;

/** 画面の端で切れた部分の、押せる幅の下限（px）。 */
const MIN_TAP_WIDTH = 44;

/**
 * 問いの部分の、押せば正解になる矩形。スマホの縦向きでは、スクリプトエリアがパレットの右に数 px しか見えない（#4936）。
 * 画面の右の端で切れていて、見えている幅が指で押すには狭いときは、画面の端から `MIN_TAP_WIDTH` まで広げる。
 * @param {string} label - 部分の名前（PART_NAMES の label）。
 * @param {Document} doc - 探す document。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。画面に無ければ null。
 */
export const partQuizAnswerRect = (label, doc) => {
    const target = partQuizTarget(label);
    const rect = target === null ? null : findHintTargetRect(target, doc);
    if (!rect || !doc.defaultView) return rect;
    const { left, width } = hintViewport(doc, doc.defaultView);
    // サイドレールがあるのはスマホの画面だけ
    const onPhone = left > 0;
    if (!onPhone || rect.right < width || width - rect.left >= MIN_TAP_WIDTH) return rect;
    return { ...rect, left: width - MIN_TAP_WIDTH };
};

/**
 * クリックした場所が、問いの部分（行を聞く問いなら、その行）か。
 * @param {string|{rubyLine: number}} question - 問いの部分の名前（PART_NAMES の label）か、行を聞く問い。
 * @param {{x: number, y: number}} point - クリックした点（画面の座標）。
 * @param {Document} doc - 探す document。
 * @returns {boolean} 正しければ true。部分が画面に無いときは false。
 */
export const isPartQuizAnswer = (question, point, doc) => {
    if (isRubyLineQuestion(question)) return findRubyLineAtPoint(doc, point) === question.rubyLine;
    return isPointInRect(point, partQuizAnswerRect(question, doc));
};

/**
 * まちがえたときに光らせる場所（正しい部分か、正しい行ぜんたい）。行を聞く問いで、正しい行が見えていない（エディタの
 * 外までスクロールしている）か `avoid`（問いの札）に隠れているときは、その行を見える所（エディタの真ん中か、札に
 * 隠れていない所）に出してから求める（自分でスクロールしなくても答えられるように・#3046・#4944）。
 * @param {string|{rubyLine: number}} question - 問い。
 * @param {Document} doc - 探す document。
 * @param {?{left: number, top: number, right: number, bottom: number}} [avoid] - 隠れてはいけない矩形（問いの札）。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。画面に無ければ null。
 */
export const partQuizRevealRect = (question, doc, avoid = null) => {
    if (!isRubyLineQuestion(question)) return partQuizAnswerRect(question, doc);
    const rect = findRubyLineRowRect(doc, question.rubyLine);
    if (rect && !rectsOverlap(rect, avoid)) return rect;
    return revealRubyLine(doc, question.rubyLine, avoid) ? findRubyLineRowRect(doc, question.rubyLine) : rect;
};

/**
 * 行を聞く問いが聞いているプログラムのスプライト（チャレンジの `code` を入れたスプライト。始め方と同じ決め方・
 * insert-sprite-code.js の resolveCodeSprite）。ほかのスプライト（ネズミ）を選んでいると、ルビータブにはそのスプライトの
 * プログラムが出て、行の番号だけでは答え合わせできない（#3316）。
 * @param {?object} vm - Scratch VM。
 * @param {?object} setup - チャレンジの setup（始め方と同じく、コースの setup を合わせたもの・challenge-setup.js の
 *   setupForChallenge。`spriteCodes` と `sprites` を見る）。
 * @returns {?object} スプライト。setup がスプライトを決めていない（ネコだけの作品）・VM が無いときは null。
 */
export const partQuizAnswerSprite = (vm, setup) => {
    if (!vm || !vm.runtime || !Array.isArray(vm.runtime.targets) || !setup) return null;
    const spriteCodes = Array.isArray(setup.spriteCodes) ? setup.spriteCodes : [];
    const preferred = Array.isArray(setup.sprites) && setup.sprites.length > 0 ? setup.sprites[0] : null;
    return resolveCodeSprite(vm, spriteCodes, preferred);
};

/** 問いの札の、置き場の端からの間（px）。 */
const PANEL_MARGIN = 16;
/** 右の列に問いの札を置くのに要る幅（px）。これより狭ければ（スマホの画面など）、右の列に置かない。 */
const PANEL_MIN_SIDE_WIDTH = 200;
/** 問いの札のいちばん広い幅（px）。lesson-part-quiz.css の `.panel` の max-width（26rem）と同じ。 */
const PANEL_MAX_WIDTH = 416;

/**
 * 「何行目でしょう？」の問いの札を下に置く、右の列の矩形。ふつうはスプライトの一覧。ステージを小サイズにすると一覧だけでは
 * 札が入らず（`PANEL_MIN_SIDE_WIDTH`）、エディタの下に出てヒントの吹き出しに隠れたので、となりの背景の列まで合わせた幅に
 * する（#5216）。スマホ（MobileGui。サイドレールがある）は合わせない（置き場所を変えない）。
 * @param {Document} doc - 探す document。
 * @returns {?{left: number, top: number, right: number, bottom: number}} 矩形。スプライトの一覧が無ければ null。
 */
export const partQuizSideRect = (doc) => {
    const list = findHintTargetRect(HINT_TARGETS.SPRITE_LIST, doc);
    if (!list || list.right - list.left >= PANEL_MIN_SIDE_WIDTH || isMobileLayout(doc)) return list;
    const backdrop = findHintTargetRect(HINT_TARGETS.BACKDROP, doc);
    return backdrop ? unionRect(list, backdrop) : list;
};

/**
 * 問いの札の置き場（画面の座標）。`side`（右の列の矩形）が十分に広ければ、その下の真ん中に、列の幅に収めて置く。
 * 何行目でしょう？の問いでは、エディタの下に置くと札が行を覆い、答えの行が見えなくなるため（#3352）。
 * 右の列が無い・狭いときは `fallback`（コードエリアかエディタ）の下の真ん中に置く。
 * スマホではコードエリアが右に寄っていて画面の外まで続くので、札が使える画面（サイドレールの右）の左右の端から
 * `PANEL_MARGIN` 内側に収まるようにずらす（#4936）。
 * @param {object} args - 引数。
 * @param {?{left: number, right: number, bottom: number}} args.side - 右の列の矩形（`partQuizSideRect`）。
 * @param {?{left: number, right: number, bottom: number}} args.fallback - 右の列に置けないときの置き場の矩形。
 * @param {number} args.viewportHeight - 画面の高さ（`bottom` を求めるため）。
 * @param {?{left: number, width: number}} [args.viewport] - 使える画面（hint-targets.js の hintViewport。`left` は
 *   サイドレールの幅、`width` は画面の幅）。無ければ端で止めない。
 * @param {number} [args.panelWidth] - いまの札の幅（端で止めるため）。
 * @returns {?{left: number, bottom: number, maxWidth?: number}} 札の真ん中の x・画面の下からの位置・最大の幅。
 *   置き場が無ければ null（CSS の既定の、画面の下の真ん中）。
 */
export const partQuizPanelPlace = ({ side, fallback, viewportHeight, viewport = null, panelWidth = 0 }) => {
    const usable = viewport ? viewport.width - viewport.left - 2 * PANEL_MARGIN : Infinity;
    const place = (rect) => {
        const center = (rect.left + rect.right) / 2;
        const bottom = viewportHeight - rect.bottom + PANEL_MARGIN;
        if (!viewport) return { left: center, bottom };
        const half = Math.min(panelWidth, usable) / 2;
        const min = viewport.left + PANEL_MARGIN + half;
        const max = viewport.width - PANEL_MARGIN - half;
        const left = Math.min(Math.max(center, min), max);
        return usable < PANEL_MAX_WIDTH ? { left, bottom, maxWidth: usable } : { left, bottom };
    };
    if (side && side.right - side.left >= PANEL_MIN_SIDE_WIDTH) {
        return { ...place(side), maxWidth: side.right - side.left - PANEL_MARGIN };
    }
    return fallback ? place(fallback) : null;
};
