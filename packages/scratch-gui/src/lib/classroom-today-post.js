/**
 * 今日の課題を Google Classroom に配信する様子の判断（EPIC #5480 の A2・A3・A15）。
 * 処理は containers/use-today-assignment.js、出すのは components/classroom-modal/teacher-today-post.jsx。
 * 画面の決まりは docs/classroom/screens/teacher-class-stream.md の「配信の様子」。
 */

/** 課題ごとに覚える、この画面で行った操作の結果。 */
const TODAY_POST = {
    /** 配信の返事を待っている。 */
    POSTING: 'posting',
    /** この画面で配信できた（もう配信してあったと分かったときも）。 */
    POSTED: 'posted',
    /** できたか分からない。もう一度頼むと、サーバーが Google の一覧から調べる。 */
    UNKNOWN: 'unknown',
    /** 配信できなかった。 */
    FAILED: 'failed',
    /** 今日の課題にした（Classroom の言葉を出さないクラス・先生）。 */
    DECIDED: 'decided',
    /** ほかのタブか先生が今日の課題を替えていたので、配信しないで画面を新しくした。 */
    STALE: 'stale',
};

/** 画面に出すもの（`todayPostView`）。 */
const TODAY_POST_VIEW = {
    POSTING: 'posting',
    POSTED: 'posted',
    UNKNOWN: 'unknown',
    UNPOSTED: 'unposted',
    DECIDED: 'decided',
};

/**
 * Google Classroom に配信済みか。`googlePostedAt` より前に配信した課題は時刻を持たないので、id とリンクでも分かる。
 * @param {?object} classroom - 課題
 * @returns {boolean} 配信済みなら true
 */
const isPostedToGoogle = (classroom) =>
    !!classroom &&
    !!(classroom.googlePostedAt || classroom.googleClassroomCourseWorkId || classroom.googleClassroomAlternateLink);

/**
 * Classroom の言葉（未配信の赤い文字・配信のボタン）を出すか。Google の先生で、クラスがつないであるときだけ。
 * @param {?string} authProvider - 先生のログイン（'google' / 'microsoft'）
 * @param {?object} group - クラス
 * @param {?object} classroom - 課題（古い課題は、クラスでなく課題がつないである）
 * @returns {boolean} 出すなら true
 */
const usesGoogleClassroom = (authProvider, group, classroom) =>
    authProvider === 'google' &&
    !!((group && group.googleClassroomCourseId) || (classroom && classroom.googleClassroomCourseId));

/**
 * 今日の課題の配信について、画面に出すもの。
 * 返事を待つあいだと、できたか分からないときは、未配信の赤い文字を出さない。
 * @param {object} params - params
 * @param {object} params.classroom - 今日の課題
 * @param {?{status: string}} params.entry - この画面で行った操作の結果（`TODAY_POST`）
 * @param {boolean} params.usesGoogle - Classroom の言葉を出すか（`usesGoogleClassroom`）
 * @param {?string} params.previousDate - 前回の課題になっていれば、その授業日（`previousLessonDate`）
 * @returns {?string} `TODAY_POST_VIEW` のどれか。何も出さないなら null
 */
const todayPostView = ({ classroom, entry, usesGoogle, previousDate }) => {
    const status = entry ? entry.status : null;
    if (!usesGoogle) return status === TODAY_POST.DECIDED ? TODAY_POST_VIEW.DECIDED : null;
    if (status === TODAY_POST.POSTED) return TODAY_POST_VIEW.POSTED;
    // 続きの週には、前に配信した知らせを出し続けない。
    if (isPostedToGoogle(classroom)) return previousDate ? null : TODAY_POST_VIEW.POSTED;
    if (status === TODAY_POST.POSTING) return TODAY_POST_VIEW.POSTING;
    if (status === TODAY_POST.UNKNOWN) return TODAY_POST_VIEW.UNKNOWN;
    return TODAY_POST_VIEW.UNPOSTED;
};

export { TODAY_POST, TODAY_POST_VIEW, isPostedToGoogle, todayPostView, usesGoogleClassroom };
