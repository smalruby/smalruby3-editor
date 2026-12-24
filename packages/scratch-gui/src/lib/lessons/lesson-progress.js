// レッスンの記録（端末の localStorage）。クラスに関係ない形で残し、段 2 で
// クラス管理の課題に引き継ぐ（exportProgress の形で送る）。
//
// 保存の形:
//   { version: 1, challenges: { <challengeId>: { completedAt, courseId, lessonId } }, clearedAt? }
// clearedAt は記録を消した日時（本人の確認で「消す」・#1600）。開いたままの別のタブの写しに残った、
// それより前の記録を書き戻さないために使う（mergeProgress・#2980）
// 記録の主はチャレンジ id。courseId / lessonId は書いたときの定義の写しで、読むときは
// いまの定義（courses.js）から読みかえる（レッスンの分け方が変わっても、古い記録の
// lessonId を信じない。11 のチャレンジを 3 つのレッスンに分けた #1529）。
import { COURSES, courseLessons, findChallenge, lessonNumberOf } from './courses';

export const LESSON_PROGRESS_STORAGE_KEY = 'smalruby:lessonProgress';
const PROGRESS_VERSION = 1;

/** @returns {object} 何もできていない記録。 */
export const emptyProgress = () => ({ version: PROGRESS_VERSION, challenges: {} });

const defaultStorage = () => {
    try {
        return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch (e) {
        // localStorage の参照自体が例外になるブラウザ設定がある
        return null;
    }
};

// exportProgress が courseId / lessonId を必ず送れるよう、3 つそろったものだけを記録とみなす
const isRecord = (value) =>
    value !== null &&
    typeof value === 'object' &&
    typeof value.completedAt === 'string' &&
    typeof value.courseId === 'string' &&
    typeof value.lessonId === 'string';

/**
 * 1 つの記録を、いまの定義に合わせる。知っているチャレンジは courseId / lessonId をいまの
 * 定義から付けなおす（できた日時だけあればよい）。知らないチャレンジ（ほかの版で足された
 * もの）は、書いてあるとおりに残す（消すと、その版にもどったときに記録が無くなる）。
 * @param {string} challengeId - チャレンジ id。
 * @param {*} record - 読んだ記録。
 * @param {Array} courses - コース。
 * @returns {?object} 記録。記録とみなせなければ null。
 */
const normalizeRecord = (challengeId, record, courses) => {
    if (record === null || typeof record !== 'object' || typeof record.completedAt !== 'string') return null;
    const found = findChallenge(challengeId, courses);
    if (!found) return isRecord(record) ? record : null;
    if (record.courseId === found.course.id && record.lessonId === found.lesson.id) return record;
    return { ...record, courseId: found.course.id, lessonId: found.lesson.id };
};

/**
 * 記録を読む。読めない・壊れているときは空の記録（落とさない）。
 * @param {?Storage} [storage] - 読む先（既定は window.localStorage）。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {object} 記録。
 */
export const loadProgress = (storage = defaultStorage(), courses = COURSES) => {
    if (!storage) return emptyProgress();
    try {
        const parsed = JSON.parse(storage.getItem(LESSON_PROGRESS_STORAGE_KEY));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return emptyProgress();
        const challenges = {};
        Object.entries(parsed.challenges || {}).forEach(([id, value]) => {
            const record = normalizeRecord(id, value, courses);
            if (record) challenges[id] = record;
        });
        const progress = { version: PROGRESS_VERSION, challenges };
        if (typeof parsed.clearedAt === 'string') progress.clearedAt = parsed.clearedAt;
        return progress;
    } catch (e) {
        return emptyProgress();
    }
};

/**
 * 記録を書く。書けないとき（容量・プライベートモード）も落とさない。
 * @param {object} progress - 記録。
 * @param {?Storage} [storage] - 書く先（既定は window.localStorage）。
 * @returns {boolean} 書けたら true。
 */
export const saveProgress = (progress, storage = defaultStorage()) => {
    if (!storage) return false;
    try {
        storage.setItem(LESSON_PROGRESS_STORAGE_KEY, JSON.stringify(progress));
        return true;
    } catch (e) {
        return false;
    }
};

/**
 * 記録を消した日時より前の記録を落とす（消したあとにできた記録は残す）。
 * @param {object} progress - 記録。
 * @param {string} clearedAt - 消した日時。
 * @returns {object} 落とした記録（相手の消した日時を写す）。
 */
const dropClearedRecords = (progress, clearedAt) => ({
    ...progress,
    clearedAt,
    challenges: Object.fromEntries(
        Object.entries(progress.challenges).filter(([, record]) => record.completedAt >= clearedAt),
    ),
});

/**
 * 2 つの記録を合わせる（同じチャレンジは早い日時を残す）。別のタブが先に書いた
 * 分を、こちらの写しで上書きして消さないために使う。相手の記録の消した日時（clearedAt）が
 * こちらより新しければ、別のタブで記録を消したので、こちらの写しのそれより前の記録は
 * 落とす（消した前の人の記録を書き戻さない・#2980）。逆向きも同じ。
 * @param {object} progress - こちらの記録。
 * @param {object} other - 合わせる記録（例: いまの localStorage）。
 * @returns {object} 合わせた記録（other で何も変わらなければ progress そのもの。相手の消した日時の方が
 *   新しいときは、落とす記録が無くても消した日時を写した新しい記録）。
 */
export const mergeProgress = (progress, other) => {
    if (typeof other.clearedAt === 'string' && !(progress.clearedAt >= other.clearedAt)) {
        progress = dropClearedRecords(progress, other.clearedAt);
    } else if (typeof progress.clearedAt === 'string' && !(other.clearedAt >= progress.clearedAt)) {
        // 逆に、こちらが新しく消していれば、相手のそれより前の記録を取りこまない
        other = dropClearedRecords(other, progress.clearedAt);
    }
    let challenges = null;
    Object.entries(other.challenges).forEach(([id, record]) => {
        const mine = progress.challenges[id];
        if (mine && mine.completedAt <= record.completedAt) return;
        if (!challenges) challenges = { ...progress.challenges };
        challenges[id] = record;
    });
    return challenges ? { ...progress, challenges } : progress;
};

/**
 * チャレンジを「できた」にした記録を返す（元の記録は変えない）。すでにできて
 * いれば最初の日時を残す（クラスに引き継ぐとき「課題の前からできていた」を分ける
 * のに使う）。知らない id は無視する。
 * @param {object} progress - 記録。
 * @param {string} challengeId - チャレンジ id。
 * @param {string} completedAt - できた日時（ISO 文字列）。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {object} 新しい記録（変わらなければ同じオブジェクト）。
 */
export const markChallengeCompleted = (progress, challengeId, completedAt, courses = COURSES) => {
    if (progress.challenges[challengeId]) return progress;
    const found = findChallenge(challengeId, courses);
    if (!found) return progress;
    return {
        ...progress,
        challenges: {
            ...progress.challenges,
            [challengeId]: { completedAt, courseId: found.course.id, lessonId: found.lesson.id },
        },
    };
};

/**
 * @param {object} progress - 記録。
 * @param {string} challengeId - チャレンジ id。
 * @returns {boolean} できていれば true。
 */
export const isChallengeCompleted = (progress, challengeId) => Boolean(progress.challenges[challengeId]);

/**
 * レッスンの進み具合。「全部できた」（✓）は、必須のチャレンジ（`advanced` でないもの）がレッスンの `checkCount`
 * （ふつうは必須のチャレンジの数。テーマを選ぶレッスンは 1）だけできたとき。発展のチャレンジ（#2793）は
 * ✓ に数えず、`advanced*` に別に数える。印の無いレッスンは全部が必須なので、`completedCount` はできた数のまま。
 * @param {object} lesson - レッスン。
 * @param {object} progress - 記録。
 * @returns {{completedCount: number, total: number, checkCount: number, allCompleted: boolean,
 *   advancedCompletedCount: number, advancedTotal: number, allAdvancedCompleted: boolean}} 進み具合。
 *   `completedCount` は必須のできた数、`total` は発展も入れたチャレンジの数。`allAdvancedCompleted` は
 *   ✓ がついて、発展もあって全部できたとき。
 */
export const lessonProgress = (lesson, progress) => {
    const required = lesson.challenges.filter((c) => !c.advanced);
    const advanced = lesson.challenges.filter((c) => c.advanced);
    const completedCount = required.filter((c) => isChallengeCompleted(progress, c.id)).length;
    const advancedCompletedCount = advanced.filter((c) => isChallengeCompleted(progress, c.id)).length;
    const total = lesson.challenges.length;
    const checkCount = Number.isInteger(lesson.checkCount)
        ? Math.min(lesson.checkCount, required.length)
        : required.length;
    const allCompleted = total > 0 && completedCount >= checkCount;
    return {
        completedCount,
        total,
        checkCount,
        allCompleted,
        advancedCompletedCount,
        advancedTotal: advanced.length,
        allAdvancedCompleted: allCompleted && advanced.length > 0 && advancedCompletedCount === advanced.length,
    };
};

/**
 * コースの進み具合と、レッスンごとの進み具合・チャレンジ（レッスン表が見せるもの）。
 * コースの「全部できた」（クリアの印）は、コースのレッスンが全部「全部できた」になったとき。コース全体の数
 * （進み具合のバー）は、レッスンごとに `checkCount` までを数える（テーマを選ぶレッスンで、バーがいっぱいに
 * なるのと ✓ がつくのをそろえる）。`checkCount` を書いていないコースでは、チャレンジの数と同じ。
 * @param {object} course - コース。
 * @param {object} progress - 記録。
 * 発展のチャレンジ（#2793）はバーにも ✓ にも数えず、`advanced*` に別に数える。
 * @returns {{completedCount: number, total: number, allCompleted: boolean, advancedCompletedCount: number,
 *   advancedTotal: number, allAdvancedCompleted: boolean, lessons: Array<object>}}
 *   コース全体の数と、`lessons`（並び順に lessonProgress の値と `{lesson, number, challenges: [{challenge,
 *   completed}]}`。`number` はコースの中のレッスンの番号）。
 */
export const courseProgress = (course, progress) => {
    // レッスン 0（`warmup`）はレッスン表に最初に出すが、コースの数（バー・n / 全部・コースの ✓）には入れない（#2134）
    const lessons = courseLessons(course).map((lesson) => ({
        lesson,
        number: lessonNumberOf(course, lesson),
        ...lessonProgress(lesson, progress),
        challenges: lesson.challenges.map((challenge) => ({
            challenge,
            completed: isChallengeCompleted(progress, challenge.id),
        })),
    }));
    const counted = lessons.filter((l) => !l.lesson.warmup);
    const completedCount = counted.reduce((sum, l) => sum + Math.min(l.completedCount, l.checkCount), 0);
    const total = counted.reduce((sum, l) => sum + l.checkCount, 0);
    // チャレンジがまだ無いコースを「全部できた」にしない。チャレンジが 0 のレッスン（まだ中身の無いもの）は
    // ✓ の判定から外す（前と同じく、チャレンジのあるレッスンが全部 ✓ ならコースの ✓）
    const allCompleted = total > 0 && counted.every((l) => l.total === 0 || l.allCompleted);
    const advancedCompletedCount = counted.reduce((sum, l) => sum + l.advancedCompletedCount, 0);
    const advancedTotal = counted.reduce((sum, l) => sum + l.advancedTotal, 0);
    return {
        completedCount,
        total,
        allCompleted,
        advancedCompletedCount,
        advancedTotal,
        allAdvancedCompleted: allCompleted && advancedTotal > 0 && advancedCompletedCount === advancedTotal,
        lessons,
    };
};

/**
 * 送るための形（1 チャレンジ 1 行、できた順）。
 * @param {object} progress - 記録。
 * @returns {Array<{challengeId: string, courseId: string, lessonId: string, completedAt: string}>} 行。
 */
export const exportProgress = (progress) =>
    // courseId / lessonId は loadProgress がいまの定義に合わせたもの
    Object.entries(progress.challenges)
        .map(([challengeId, record]) => ({
            challengeId,
            courseId: record.courseId,
            lessonId: record.lessonId,
            completedAt: record.completedAt,
        }))
        .sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.challengeId.localeCompare(b.challengeId));

/**
 * 「できた！」のボタン（#1520）。
 *   - `next`: レッスンにまだできていないチャレンジがある →「次のチャレンジ」
 *   - `otherLessons`: レッスンのチャレンジが全部できて、コースの後ろにまだ全部はできていないレッスンが
 *     ある →「ほかのレッスンへ」
 *   - `library`: 全部できて、後ろにそういうレッスンが無い →「レッスン表へ」
 * 並び順で最後かどうかでは決めない（途中を飛ばした生徒に「おわり」と言わないため）。
 */
export const COMPLETED_ACTIONS = Object.freeze({
    NEXT: 'next',
    OTHER_LESSONS: 'otherLessons',
    LIBRARY: 'library',
});

const isLessonAllCompleted = (lesson, progress) => lessonProgress(lesson, progress).allCompleted;

/**
 * コースの中で、`lesson` より後ろにある、まだ全部はできていない最初のレッスン。全部できている
 * レッスンは飛ばす（「ほかのレッスンへ」で、もうやることの無いレッスンを開かないため）。
 * @param {object} course - コース。
 * @param {object} lesson - レッスン。
 * @param {object} progress - 記録。
 * @returns {?object} レッスン。無ければ null。
 */
const nextLessonOf = (course, lesson, progress) => {
    // レッスン 0 の次はレッスン 1（レッスン表の並び = courseLessons）
    const lessons = courseLessons(course);
    return lessons.slice(lessons.indexOf(lesson) + 1).find((l) => !isLessonAllCompleted(l, progress)) || null;
};

/**
 * 「できた！」に出すボタンの種類（COMPLETED_ACTIONS）。
 * @param {string} challengeId - できたチャレンジ id。
 * @param {object} progress - 記録（できたチャレンジを含む）。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {string} COMPLETED_ACTIONS のどれか（知らない id は NEXT）。
 */
export const completedAction = (challengeId, progress, courses = COURSES) => {
    const found = findChallenge(challengeId, courses);
    if (!found || !isLessonAllCompleted(found.lesson, progress)) return COMPLETED_ACTIONS.NEXT;
    return nextLessonOf(found.course, found.lesson, progress)
        ? COMPLETED_ACTIONS.OTHER_LESSONS
        : COMPLETED_ACTIONS.LIBRARY;
};

/**
 * レッスンの中で、`afterId` の次から並び順にさがして（最後まで行ったら先頭にもどる）、
 * まだできていない最初のチャレンジ。`afterId` 自身は選ばない。必須のチャレンジが残っていれば、
 * 発展（#2793）より先にそれを選ぶ（✓ に要るものから進める）。
 * @param {object} lesson - レッスン。
 * @param {object} progress - 記録。
 * @param {?string} afterId - ここの次からさがす。null なら先頭から。
 * @returns {?object} チャレンジ。全部できていれば null。
 */
const nextIncompleteChallenge = (lesson, progress, afterId) => {
    const { challenges } = lesson;
    const start = afterId === null ? 0 : challenges.findIndex((c) => c.id === afterId) + 1;
    const ordered = challenges.map((_, i) => challenges[(start + i) % challenges.length]);
    const candidates = ordered.filter((c) => c.id !== afterId && !isChallengeCompleted(progress, c.id));
    return candidates.find((c) => !c.advanced) || candidates[0] || null;
};

/**
 * 「できた！」で「レッスン n へ進む」を出すか、出すならどこへ進むか。画面の場所の名前を答えるクイズ（「どこでしょう？」・
 * チャレンジの `partQuiz.offerLessonSkip`）を、1 回もまちがえずに全部答えたとき、もう画面を知っている人はレッスン 0 の
 * 残りを飛ばしてよいことにする。飛ばしたチャレンジは「できた」にしない（記録は変えない）。出さないのは:
 *   - その「できた」で記録が増えていない（前にもできていた。はじめのときだけ聞く）・1 回でもまちがえた
 *   - レッスンがもう全部できている（「できた！」はもう次のレッスンへ案内する・completedAction）
 *   - 参加している課題で、先生がこのレッスンのチャレンジを必須（★）にしている（飛ばすと課題が終わらない）
 *   - 後ろに、まだ全部はできていないレッスンが無い
 * @param {object} args - 引数。
 * @param {string} args.challengeId - できたチャレンジ id。
 * @param {object} args.progress - 記録（できたチャレンジを含む）。
 * @param {boolean} args.isNew - この「できた」で記録が増えたか。
 * @param {boolean} args.missed - クイズで 1 回でもまちがえたか。
 * @param {?object} [args.assignmentLesson] - 参加している課題のレッスンの設定（assignment-progress.js の
 *   normalizeAssignmentLesson の結果）。無ければ null。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {?{lessonId: string, lessonNumber: number, challengeId: string}} 進む先（次のレッスンと、その
 *   まだできていない最初のチャレンジ）。出さないときは null。
 */
export const lessonSkipOffer = (
    { challengeId, progress, isNew, missed, assignmentLesson = null },
    courses = COURSES,
) => {
    const found = findChallenge(challengeId, courses);
    if (!found || !isNew || missed) return null;
    const { course, lesson, challenge } = found;
    if (!challenge.partQuiz || !challenge.partQuiz.offerLessonSkip) return null;
    if (isLessonAllCompleted(lesson, progress)) return null;
    const required =
        assignmentLesson && Array.isArray(assignmentLesson.requiredChallengeIds)
            ? assignmentLesson.requiredChallengeIds
            : [];
    if (lesson.challenges.some((c) => required.includes(c.id))) return null;
    const nextLesson = nextLessonOf(course, lesson, progress);
    const next = nextLesson ? nextIncompleteChallenge(nextLesson, progress, null) : null;
    if (!next) return null;
    return { lessonId: nextLesson.id, lessonNumber: lessonNumberOf(course, nextLesson), challengeId: next.id };
};

/**
 * 「次のチャレンジ」でレッスン表を開くとき、どのレッスンを見せて、どのチャレンジを次として
 * 目立たせるか（#1520）。「できた！」のボタン（completedAction）と食い違わないように決める:
 *   - レッスンにまだできていないチャレンジがある: いまのレッスン。次は、いまの次から並び順に
 *     さがしたまだできていないもの（最後まで行ったら先頭にもどる）。
 *   - 全部できていて、後ろにまだ全部はできていないレッスンがある: そのレッスンの、まだできていない最初のもの。
 *   - 全部できていて、後ろにそういうレッスンが無い: いまのレッスン。印は付けない。
 * @param {string} challengeId - いまのチャレンジ id。
 * @param {object} progress - 記録。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {?{language: string, courseId: string, lessonId: string, nextChallengeId: ?string}}
 *   知らない id は null。`nextChallengeId` は印を付けないとき null。
 */
export const lessonsLibraryFocus = (challengeId, progress, courses = COURSES) => {
    const found = findChallenge(challengeId, courses);
    if (!found) return null;
    const { course, lesson } = found;
    let focusLesson = lesson;
    let next;
    if (completedAction(challengeId, progress, courses) === COMPLETED_ACTIONS.OTHER_LESSONS) {
        focusLesson = nextLessonOf(course, lesson, progress);
        next = nextIncompleteChallenge(focusLesson, progress, null);
    } else {
        next = nextIncompleteChallenge(lesson, progress, challengeId);
    }
    return {
        language: course.language,
        courseId: course.id,
        lessonId: focusLesson.id,
        nextChallengeId: next ? next.id : null,
    };
};

/**
 * URL（`?lesson=<コース>`・`?lesson=<コース>/<レッスン>`）でレッスン表を開くとき、どのレッスンを見せて、どのチャレンジを
 * 次として目立たせるか（#4613・docs/lessons/README.md の「レッスンを URL で開く」）。渡すのは見せたいレッスンの最初の
 * チャレンジで、「いま終えた」ものではないので、lessonsLibraryFocus と違い、そのレッスンのまだできていない最初の
 * チャレンジ（渡したチャレンジ自身を含む）に印を付ける。チャレンジが 1 つだけのレッスン（じゅんびチェック）でも付く。
 * レッスンが全部できていれば、lessonsLibraryFocus と同じく、後ろのまだ全部はできていないレッスンへ移る（無ければ
 * そのレッスンを見せて印は付けない）。もう一度単元のページから来た人を、できたレッスンに留めないため。
 * @param {string} challengeId - 見せたいレッスンの最初のチャレンジ id。
 * @param {object} progress - 記録。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {?{language: string, courseId: string, lessonId: string, nextChallengeId: ?string}} 知らない id は null。
 */
export const lessonsLibraryFocusAt = (challengeId, progress, courses = COURSES) => {
    const found = findChallenge(challengeId, courses);
    if (!found) return null;
    const { course, lesson } = found;
    const next = nextIncompleteChallenge(lesson, progress, null);
    if (!next) return lessonsLibraryFocus(challengeId, progress, courses);
    return {
        language: course.language,
        courseId: course.id,
        lessonId: lesson.id,
        nextChallengeId: next.id,
    };
};

/**
 * いまやっているチャレンジ（レッスンの中で開いているもの）の言語・コース・レッスン（#3386）。メニューの「レッスン」で
 * レッスン表を開き直したとき、その言語で開き、そのコースとレッスンを開いて、カードに「いまやっている」の印を付ける。
 * @param {?string} challengeId - いまのチャレンジ id（レッスンの外では null）。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {?{language: string, courseId: string, lessonId: string, challengeId: string}} レッスンの外・知らない id は null。
 */
export const currentChallengeFocus = (challengeId, courses = COURSES) => {
    if (!challengeId) return null;
    const found = findChallenge(challengeId, courses);
    if (!found) return null;
    return {
        language: found.course.language,
        courseId: found.course.id,
        lessonId: found.lesson.id,
        challengeId: found.challenge.id,
    };
};

/**
 * コースのチャレンジのうち、いちばん最近できたもの（できた日時が同じならコースの並び順で後ろのもの）。
 * @param {object} course - コース。
 * @param {object} progress - 記録。
 * @returns {?object} チャレンジ。1 つもできていなければ null。
 */
const latestCompletedChallenge = (course, progress) => {
    let latest = null;
    let latestAt = '';
    courseLessons(course).forEach((lesson) =>
        lesson.challenges.forEach((challenge) => {
            const record = progress.challenges[challenge.id];
            if (record && record.completedAt >= latestAt) {
                latest = challenge;
                latestAt = record.completedAt;
            }
        }),
    );
    return latest;
};

/**
 * ウェルカムの「レッスンを始める」でレッスン表を開くとき、どのレッスンを見せて、どのチャレンジに
 * 「次はこれ！」を付けるか（#1888）。見せ方は「できた！」の「次のチャレンジへ」（lessonsLibraryFocus）と同じ:
 *   - 最初のコース（きょうからプログラマー）だけを見る。全部できていれば null（メニューから開いたときと同じ）。
 *     ほかのコース（授業で使う中 2 の「チャットをつくろう」など）へは案内しない。授業で先生が開くコースのため。
 *   - そのコースで 1 つもできていない: 最初のまだできていないチャレンジ（= レッスン 0 の最初のチャレンジ。
 *     レッスン 0 の無いコースはレッスン 1 の最初）。
 *   - 途中: いちばん最近できたチャレンジを「いまのチャレンジ」として lessonsLibraryFocus で決める。
 *     それで印が付かない（後ろのレッスンが全部できていて、前のレッスンが残っている）ときは、
 *     コースの並び順で最初のまだできていないチャレンジに付ける。
 * @param {object} progress - 記録。
 * @param {Array} [courses] - コース（テスト用）。
 * @returns {?{language: string, courseId: string, lessonId: string, nextChallengeId: string}} 全部できていれば null。
 */
export const startLessonsFocus = (progress, courses = COURSES) => {
    const course = courses[0];
    if (!course || course.lessons.length === 0 || courseProgress(course, progress).allCompleted) return null;
    const latest = latestCompletedChallenge(course, progress);
    if (latest) {
        const focus = lessonsLibraryFocus(latest.id, progress, courses);
        if (focus && focus.nextChallengeId) return focus;
    }
    // 1 つもできていなければ、レッスン 0 の最初のチャレンジ（レッスン 0 が先頭）
    const lesson = courseLessons(course).find((l) => !isLessonAllCompleted(l, progress));
    const next = lesson ? nextIncompleteChallenge(lesson, progress, null) : null;
    if (!next) return null;
    return { language: course.language, courseId: course.id, lessonId: lesson.id, nextChallengeId: next.id };
};
