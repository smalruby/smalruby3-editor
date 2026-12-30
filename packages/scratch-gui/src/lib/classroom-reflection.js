/**
 * 生徒の「ふりかえり」（EPIC #5514）の判断。
 *
 * 課題の一覧の［▶ ふりかえり］から開き、`GET /classrooms/{id}/my-class-submissions` の応答（自分の席の提出だけ）を、
 * 授業の回ごとに 1 枚ずつ見せる。画面の決まりは docs/classroom/screens/student-reflection.md。
 */
import { DEFAULT_EXPORT_SCALE, MAX_EXPORT_DIMENSION, MAX_EXPORT_PIXELS } from './blocks-screenshot.js';
import { lessonDateLabel, todayAssignmentOf } from './classroom-class-assignments.js';
import { isLessonDateUndecided, lessonDateKey, localDateKey } from './classroom-class-list-summary.js';
import { compareLessonOrder } from './classroom-group-utils.js';
import { BLOCKS_DEFAULT_SCALE } from './layout-constants.js';

// ブロックの文字の大きさ（1 倍で 12pt = 16px）と、縮めてよい下限（#4819）
const BLOCK_TEXT_PX = 16;
const MIN_BLOCK_TEXT_PX = 9;
// 提出の画像を 2 倍で書き出すようにした日（本番に出た 2026-09-09 の夜のあと）。提出は 365 日残るので、前の画像も出る
const DOUBLE_SCALE_EXPORT_SINCE = Date.parse('2026-09-10T00:00:00+09:00');

// 画像の URL はサーバーが作ってから 1 時間で切れる。切れる前に、新しい URL に替える
const IMAGE_URL_REUSE_MS = 30 * 60 * 1000;

/**
 * 回の札の種類。
 * @param {object} item - my-class-submissions の課題
 * @param {boolean} missed - 授業が済んだのに、今日の回ではない（出していなければ「未提出」に数える）
 * @returns {string} submitted 提出済み / seen 見ました / again もう一度出そう / noWork 提出のない回 /
 *   missed 未提出 / notYet まだ提出していません（今日の回・これからの回）
 */
const kindOf = (item, missed) => {
    const { status, submission, submitWork } = item;
    if (submission) {
        if (status !== 'returned') return 'submitted';
        return submission.resubmitRequested === true ? 'again' : 'seen';
    }
    if (submitWork === false) return 'noWork';
    return missed ? 'missed' : 'notYet';
};

/**
 * ふりかえりの回と、最初に出す回。
 * - 今日の回: 先生が決めた今日の課題。無ければ授業日がいちばん近い課題。授業日のある課題が無ければ、いま開いている課題。
 * - 出す回: 授業日が今日かそれより前の課題・今日の回・提出した課題・いま開いている課題。アーカイブした課題は、開いているものだけ。
 * - 並び: トピックの順（トピックなしは先頭）。その中は授業日の古い順で、同じ日は第何時の順。授業日が未定の回は最後。
 * @param {?object} data - my-class-submissions の応答
 * @param {object} options - options
 * @param {number} options.now - いまの時刻（ms epoch）
 * @param {?string} [options.currentClassroomId] - いま開いている課題
 * @param {object} [options.numberOf] - classroomId → 標準課題の第何時（`standardTimeNumbers`）
 * @returns {{slides: Array<object>, todayId: ?string, firstId: ?string}} 回・今日の回・最初に出す回。
 *   回の `startId` は、その回のトピックの最初の回（［はじめから見る］の行き先）
 */
const reflectionOf = (data, { now, currentClassroomId = null, numberOf = {} }) => {
    const isOpen = (item) => item.classroomId === currentClassroomId;
    const items = ((data && data.assignments) || []).filter((item) => !item.archived || isOpen(item));
    const today =
        todayAssignmentOf({ ...data, assignments: items.filter((item) => !item.archived) }, now, { numberOf })
            ?.assignment || items.find(isOpen);
    const todayKey = localDateKey(now);
    const topics = (data && data.topics) || [];
    // クラスの一覧に無いトピック（消された・名前が変わった）は、出てきた順で後ろに置く
    const topicOrder = [null, ...topics];
    const entries = [];
    items.forEach((item) => {
        const topic = item.topic || null;
        if (!topicOrder.includes(topic)) topicOrder.push(topic);
        const date = isLessonDateUndecided(item) ? null : lessonDateKey(item);
        const held = !!date && date <= todayKey;
        const isToday = item === today;
        const { submission } = item;
        if (!held && !isToday && !submission && !isOpen(item)) return;
        const kind = kindOf(item, held && !isToday);
        const returned = kind === 'seen' || kind === 'again';
        entries.push({
            rank: topicOrder.indexOf(topic),
            undecided: !date,
            order: {
                date: date || '',
                number: Number.isInteger(numberOf[item.classroomId]) ? numberOf[item.classroomId] : Infinity,
                name: item.name || '',
                made: String(item.sortDate || ''),
                id: item.classroomId,
            },
            slide: {
                classroomId: item.classroomId,
                name: item.name || '',
                topic,
                dateLabel: date ? lessonDateLabel(item.sortDate) : null,
                isToday,
                // いま開いている課題がアーカイブされた: もう提出できない
                closed: !!item.archived,
                kind,
                status: item.status || null,
                submitWork: item.submitWork !== false,
                hasLesson: !!item.hasLesson,
                // 前に出して、まだ返却されていない。今日出したばかりのものには言わない
                waiting: kind === 'submitted' && localDateKey(Date.parse(submission.submittedAt)) < todayKey,
                submission: submission || null,
                teacherComment: (returned && submission.teacherComment) || null,
                previousTeacherComment: (submission && submission.previousTeacherComment) || null,
            },
        });
    });
    entries.sort(
        (a, b) =>
            a.rank - b.rank ||
            Number(a.undecided) - Number(b.undecided) ||
            compareLessonOrder(a.undecided ? 'undecided' : 'upcoming', a.order, b.order),
    );
    const sorted = entries.map((e) => e.slide);
    const slides = sorted.map((slide, i) => {
        const sameDay = (s) => slide.dateLabel !== null && s.dateLabel === slide.dateLabel;
        return {
            ...slide,
            startId: sorted.find((s) => s.topic === slide.topic).classroomId,
            // 同じ授業日の回が 2 つ以上あるときの、何個目か（日付だけでは見分けられないため）
            ordinal: sorted.filter(sameDay).length > 1 ? sorted.slice(0, i + 1).filter(sameDay).length : null,
        };
    });
    const todayId = today ? today.classroomId : null;
    const last = slides[slides.length - 1];
    return { slides, todayId, firstId: todayId || (last ? last.classroomId : null) };
};

/**
 * 確かめ直した応答に、前に読んだ画像の URL を引き継ぐ。URL は読むたびに変わるので、そのまま使うと、回を移るたびに
 * 同じ画像を読み直してちらつく。出し直した提出と、作ってから時間のたった URL は、新しいものにする。
 * @param {?object} previous - 前の結果（この関数の戻り値）
 * @param {object} next - my-class-submissions の応答
 * @param {number} now - いまの時刻（ms epoch）
 * @returns {object} 応答
 */
const keepReflectionImages = (previous, next, now) => {
    const before = new Map(((previous && previous.assignments) || []).map((a) => [a.classroomId, a.submission]));
    return {
        ...next,
        assignments: (next.assignments || []).map((item) => {
            const { submission } = item;
            if (!submission) return item;
            const old = before.get(item.classroomId);
            const same = old && old.submittedAt === submission.submittedAt && now - old.imagesAt < IMAGE_URL_REUSE_MS;
            const { thumbnailUrl, screenshotUrls, imagesAt } = same ? old : { ...submission, imagesAt: now };
            return { ...item, submission: { ...submission, thumbnailUrl, screenshotUrls, imagesAt } };
        }),
    };
};

/**
 * いま届いた提出を、読み直す前の内容に入れる。画像はいまの作品のもので、読み直すとサーバーの画像に替わる
 * （`imagesAt` が 0 なので、keepReflectionImages が引き継がない）。
 * @param {?object} data - my-class-submissions の応答
 * @param {string} classroomId - 出した課題
 * @param {object} submission - 提出（`submittedAt` と画像）
 * @returns {?object} 新しい内容
 */
const withNewSubmission = (data, classroomId, submission) =>
    data && {
        ...data,
        assignments: (data.assignments || []).map((item) => {
            if (item.classroomId !== classroomId) return item;
            const before = item.submission || {};
            return {
                ...item,
                status: 'submitted',
                submission: {
                    ...submission,
                    teacherComment: null,
                    resubmitRequested: false,
                    previousTeacherComment: before.teacherComment || before.previousTeacherComment || null,
                    imagesAt: 0,
                },
            };
        }),
    };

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

export { keepReflectionImages, reflectionOf, reflectionProgramImages, reflectionProgramWidth, withNewSubmission };
