/**
 * 生徒の「ふりかえり」（EPIC #3811・#3816）の判断。
 *
 * 課題の一覧の右上の［▶ ふりかえり］から開く。`GET /classrooms/{id}/my-class-submissions`（#3814）で、
 * 同じクラスの課題ごとに自分の席の最新の提出（ステージの画像・プログラムの画像とスプライトの名前・
 * 返却なら先生のコメント）を読み、第 1 時から 1 枚ずつ見せる。自分の作品だけで、見るだけ（文を書く欄は無い）。
 * 画面の決まりは docs/classroom/ui-ux.md の「ふりかえり」。
 */
import { DEFAULT_EXPORT_SCALE, MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS } from './blocks-screenshot.js';
import { plainAssignmentLine } from './classroom-assignment-text.js';
import { lessonDateLabel } from './classroom-class-assignments.js';
import { isLessonDateUndecided, lessonDateKey, localDateKey } from './classroom-class-list-summary.js';
import { compareLessonOrder } from './classroom-group-utils.js';
import { BLOCKS_DEFAULT_SCALE } from './layout-constants.js';

// ブロックの文字の大きさ（1 倍で 12pt = 16px）と、縮めてよい下限（#4819）
const BLOCK_TEXT_PX = 16;
const MIN_BLOCK_TEXT_PX = 9;
// 提出の画像を 2 倍で書き出すようにした日（本番に出た 2026-09-09 の夜のあと）。提出は 365 日残るので、前の画像も出る
const DOUBLE_SCALE_EXPORT_SINCE = Date.parse('2026-09-10T00:00:00+09:00');

const STATUSES = ['todo', 'inProgress', 'submitted', 'returned'];

/**
 * トピックの並びの順位（トピックなしは先頭、クラスの一覧に無いトピックは後ろ。課題の一覧と同じ）。
 * @param {?string} topic - トピック
 * @param {Array<string>} topics - クラスのトピックの順
 * @returns {number} 小さいほど前
 */
const topicRank = (topic, topics) => {
    if (!topic) return -1;
    const index = topics.indexOf(topic);
    return index < 0 ? topics.length : index;
};

/**
 * ふりかえりの 1 枚ずつ（第 1 時から順）。
 * - 出すのは、授業をした課題: 授業日が今日かそれより前の課題、今日の課題（📌）、手を付けた課題（状態が「まだ」でない・提出がある）。
 *   授業日が先・未定で、まだ手を付けていない課題は、ふりかえる作品が無いので出さない。
 * - 並びはトピックの順（課題の一覧と同じ）、トピックの中は授業日の古い順、同じ日は標準課題の第何時の順、
 *   第何時が同じ・分からない課題は名前の順、最後は classroomId の順（`compareLessonOrder`・#4912）。
 *   授業日が未定の課題は、そのトピックの後ろに第何時の順、その次は作った順。
 * @param {?object} data - my-class-submissions の応答
 * @param {object} options - options
 * @param {number} options.now - いまの時刻（ms epoch）
 * @param {?string} [options.timeZone] - 時間帯（テスト用。省略で利用者の時間帯）
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @param {?string} [options.todayId] - 先生が決めた今日の課題（class-assignments の `todayAssignmentId`）
 * @returns {Array<object>} 1 枚ずつ: {classroomId, name, topic, number, dateLabel, undecided, status, submitted,
 *   submission, description}
 */
const reflectionSlidesOf = (data, { now, timeZone = null, numberOf = {}, todayId = null } = {}) => {
    const assignments = (data && Array.isArray(data.assignments) && data.assignments) || [];
    const topics = (data && Array.isArray(data.topics) && data.topics) || [];
    const todayKey = localDateKey(now, timeZone);
    const entries = [];
    assignments.forEach((item) => {
        if (!item || !item.classroomId) return;
        const undecided = isLessonDateUndecided(item);
        const date = undecided ? null : lessonDateKey(item, timeZone);
        const status = STATUSES.includes(item.status) ? item.status : 'todo';
        const submission = item.submission || null;
        const held = (date && date <= todayKey) || item.classroomId === todayId;
        if (!held && status === 'todo' && !submission) return;
        const number = numberOf && Number.isInteger(numberOf[item.classroomId]) ? numberOf[item.classroomId] : null;
        entries.push({
            slide: {
                classroomId: item.classroomId,
                name: item.name || '',
                topic: item.topic || null,
                number,
                dateLabel: date ? lessonDateLabel(date, timeZone) : null,
                undecided,
                status,
                submitted: !!submission,
                submission,
                description: descriptionFirstLine(item.description, item.name),
            },
            rank: topicRank(item.topic, topics),
            // 作った順は先生の［授業］と同じく sortDate で表す（応答の順に左右されないように・#4912）。
            key: {
                date: date || '',
                number: number === null ? Infinity : number,
                name: item.name || '',
                made: String(item.sortDate || ''),
                id: String(item.classroomId),
            },
            undecided: !date,
        });
    });
    entries.sort(
        (a, b) =>
            a.rank - b.rank ||
            Number(a.undecided) - Number(b.undecided) ||
            compareLessonOrder(a.undecided ? 'undecided' : 'upcoming', a.key, b.key),
    );
    return entries.map((e) => e.slide);
};

/**
 * ふりかえりの下の小さな画像の札の中身（#4101）。標準課題の第何時が分かればそれ、分からなければ授業日、
 * 授業日も未定なら「未定」。並びの位置の数は使わない（「第4時」の右の「5」が第5時に見えてしまうため）。
 * @param {?object} slide - reflectionSlidesOf の 1 枚
 * @returns {{kind: string, number?: number, date?: string}} kind は session / date / undecided
 */
const reflectionThumbLabel = (slide) => {
    if (slide && Number.isInteger(slide.number)) return { kind: 'session', number: slide.number };
    if (slide && slide.dateLabel) return { kind: 'date', date: slide.dateLabel };
    return { kind: 'undecided' };
};

/**
 * 下の小さな画像の札を、並び全部について決める（#4272）。中身は reflectionThumbLabel と同じで、
 * 第n時の無い回が同じ授業日に 2 つ以上あるときだけ、その日の中で何個目か（並びの順・1 から）を `ordinal` に足す。
 * 札がどれも「12/14」だと、先生が「12/14 の 2 つ目」と言っても札だけでは見分けられないため。
 * 第n時のある回と未定の回は数えない（札が日付でないので重ならない）。
 * @param {?Array<object>} slides - reflectionSlidesOf の結果
 * @returns {Array<{kind: string, number?: number, date?: string, ordinal?: number}>} 1 枚ずつの札
 */
const reflectionThumbLabels = (slides) => {
    if (!Array.isArray(slides)) return [];
    const labels = slides.map(reflectionThumbLabel);
    const counts = new Map();
    labels.forEach((label) => {
        if (label.kind === 'date') counts.set(label.date, (counts.get(label.date) || 0) + 1);
    });
    const seen = new Map();
    return labels.map((label) => {
        if (label.kind !== 'date' || counts.get(label.date) < 2) return label;
        const ordinal = (seen.get(label.date) || 0) + 1;
        seen.set(label.date, ordinal);
        return { ...label, ordinal };
    });
};

/**
 * 同じ授業日の何個目かの印（#4272）。①〜⑳ は丸数字、それより多いときは「(21)」。
 * @param {number} ordinal - 何個目か（1 から）
 * @returns {string} 印
 */
const reflectionOrdinalMark = (ordinal) =>
    ordinal >= 1 && ordinal <= 20 ? String.fromCharCode(0x2460 + ordinal - 1) : `(${ordinal})`;

/**
 * 見出しの状態の札（#4270）。作品を出したかで決める: 出していない回は、本文と下の小さな画像と同じ「未提出」
 * （授業日が過ぎて参加だけした回・今日の課題（📌）で取り組み中の回も「取り組み中」「まだ」にしない。
 * ふりかえりは出した作品を見る画面なので、出したかどうかだけを伝える）。出した回は状態（提出済み・返却）のまま。
 * @param {?object} slide - reflectionSlidesOf の 1 枚
 * @returns {string} notSubmitted / submitted / returned（出した回は slide.status）
 */
const reflectionBadgeStatus = (slide) => (slide && slide.submitted ? slide.status : 'notSubmitted');

/**
 * プログラムの画像（スプライトごと）。名前が残っていない古い提出は `name` を null にし、画面が「スプライト N」と出す。
 * @param {?object} submission - 提出（`screenshotUrls` / `screenshotLabels`）
 * @returns {Array<{key: string, name: ?string, number: number, src: string}>} 画像
 */
const reflectionProgramImages = (submission) => {
    if (!submission || !Array.isArray(submission.screenshotUrls)) return [];
    const names = Array.isArray(submission.screenshotLabels) ? submission.screenshotLabels : [];
    const images = [];
    submission.screenshotUrls.forEach((src, i) => {
        if (!src) return;
        images.push({ key: String(i), name: names[i] || null, number: i + 1, src });
    });
    return images;
};

/**
 * プログラムの画像の倍率（1 倍のブロックに対して）。ふつうは 2 倍で書き出してある。
 * - 2 倍で書き出す前の提出は、エディタのズームのままの大きさ（ズームは残っていないので、既定の 0.675 倍とみる）。
 * - とても大きいプログラムは canvas の上限に収まるように倍率を下げてあり（`clampExportScale`・1〜2 倍）、画像からは
 *   何倍かが分からない。上限いっぱいの画像は 1 倍とみて、文字を読める大きさより小さくしない。
 * @param {number} width - 画像の幅（px）
 * @param {number} height - 画像の高さ（px）
 * @param {?string} submittedAt - 提出した日時（ISO）
 * @returns {number} 倍率
 */
const exportScaleOf = (width, height, submittedAt) => {
    if (submittedAt && Date.parse(submittedAt) < DOUBLE_SCALE_EXPORT_SINCE) return BLOCKS_DEFAULT_SCALE;
    // 書き出しのときの端数（1 辺で数 px）の分だけ、上限より少し下から「上限いっぱい」とみる
    const atLimit =
        Math.max(width, height) >= MAX_EXPORT_DIMENSION * 0.99 || width * height >= MAX_EXPORT_PIXELS * 0.99;
    return atLimit ? 1 : DEFAULT_EXPORT_SCALE;
};

/**
 * プログラムの画像を出す幅（#4819）。高さは縦横比のまま。
 * 1 倍（エディタのブロックのもとの大きさ）を上限に、枠に全部入るまで縮める。縮めるのはブロックの文字が
 * 9px になるまでで、それでも入らないプログラムは枠の中でスクロールする。画像そのものより大きくはしない。
 * @param {object} sizes - 大きさ（px）
 * @param {number} sizes.naturalWidth - 画像の幅
 * @param {number} sizes.naturalHeight - 画像の高さ
 * @param {number} sizes.frameWidth - 枠の内側の幅（スクロールバーを引かない）
 * @param {number} sizes.frameHeight - 枠の内側の高さ（同じ）
 * @param {?string} [sizes.submittedAt] - 提出した日時（ISO。無ければ 2 倍で書き出した画像とみる）
 * @returns {?number} 幅（px）。大きさがまだ分からなければ null
 */
const reflectionProgramWidth = ({ naturalWidth, naturalHeight, frameWidth, frameHeight, submittedAt }) => {
    if (!(naturalWidth > 0 && naturalHeight > 0 && frameWidth > 0 && frameHeight > 0)) return null;
    const exportScale = exportScaleOf(naturalWidth, naturalHeight, submittedAt);
    // どれも画像の大きさに対する比
    const largest = Math.min(1, 1 / exportScale);
    const readable = MIN_BLOCK_TEXT_PX / (BLOCK_TEXT_PX * exportScale);
    const fit = Math.min(largest, frameWidth / naturalWidth, frameHeight / naturalHeight);
    // 全部入るときは端数を切り捨てて（スクロールバーを出さない）、下限のときは切り上げる（9px を割らない）
    return fit > readable ? Math.floor(naturalWidth * fit) : Math.ceil(naturalWidth * readable);
};

/**
 * 説明の 1 行目（空の行は飛ばす）。強調の印（`*めあて*`）は外す。
 * 課題名と同じ行も飛ばす: 標準課題のページは 1 行目が課題名（2 行目がめあて）なので、すぐ上の課題名と同じ文が
 * 2 回並び、何の課題だったかの手がかりにならないため（#4436）。
 * @param {?string} text - 課題の説明（サーバーが返す、最初の空でないページの文。古い応答には無い）
 * @param {?string} [name] - 課題名
 * @returns {?string} 1 行目。無ければ null
 */
const descriptionFirstLine = (text, name = null) => {
    if (typeof text !== 'string') return null;
    const title = plainAssignmentLine((name || '').trim());
    const line = text
        .split(/\r?\n/)
        .map((s) => plainAssignmentLine(s.trim()))
        .find((s) => s && s !== title);
    return line || null;
};

/**
 * 読みこみに失敗したときの文の種類。
 * @param {?object} err - classroomAPI の失敗（status）
 * @returns {'ended'|'failed'} ended: 課題が終わった・セッションが切れた、failed: そのほか（もう一度で直る）
 */
const reflectionErrorState = (err) => {
    const status = err && err.status;
    return status === 401 || status === 404 ? 'ended' : 'failed';
};

export {
    descriptionFirstLine,
    reflectionBadgeStatus,
    reflectionErrorState,
    reflectionOrdinalMark,
    reflectionProgramImages,
    reflectionProgramWidth,
    reflectionSlidesOf,
    reflectionThumbLabel,
    reflectionThumbLabels,
};
