/**
 * 提出する作品の名前（EPIC #5545）。名前は、課題や席ではなく、開いている作品に付く。
 *
 * 生徒が書いた名前だけを redux の `classroom.studentWorkName` に持つ（提出の確認の欄・上の帯の題名の欄・書いた名前の
 * 付いた提出を開いたとき）。作品が差しかわると消える。上の帯の題名（`projectTitle`）から決めないのは、題名には開いた
 * ファイルの名前も入り、書いた名前で保存したファイルの名前と見分けられないため。
 * 決まりの表は docs/classroom/screens/student-submit.md の「作品の名前」。
 */
import isUserProjectTitle from './user-project-title.js';

/** The limit of the server (MAX_PROJECT_NAME_LENGTH of infra/smalruby-classroom). */
const MAX_WORK_NAME_LENGTH = 100;

// lib/titled-hoc.jsx と同じメッセージ
const DEFAULT_TITLE_MESSAGE = { id: 'gui.smalruby3.gui.defaultProjectTitle', defaultMessage: 'Smalruby Project' };

const cut = (text) => {
    const name = (text || '').trim();
    if (name.length <= MAX_WORK_NAME_LENGTH) return name;
    // 絵文字の途中（サロゲートペアの前半）で切らない
    return name
        .slice(0, MAX_WORK_NAME_LENGTH)
        .replace(/[\uD800-\uDBFF]$/, '')
        .trim();
};

/**
 * 提出する名前と、生徒が自分で書いたか。書いていなければ、いまの課題名にする。
 * @param {object} input - いまの状態
 * @param {?string} input.written - 生徒が書いた名前（studentWorkName）。空・既定の題名・課題名は「書いていない」とみなす
 * @param {?string} input.assignmentName - いま開いている課題の名前
 * @param {string} input.defaultName - 課題名が無いときの名前（既定の題名）
 * @param {object} [input.messagesByLocale] - 言語ごとの訳（既定の題名は、全部の言語で見くらべる）
 * @returns {{name: string, written: boolean}} 名前と「自分で書いた」印
 */
const workNameOf = ({ written, assignmentName, defaultName, messagesByLocale = {} }) => {
    const name = cut(written);
    const assignment = cut(assignmentName);
    if (name !== assignment && isUserProjectTitle(name, DEFAULT_TITLE_MESSAGE, messagesByLocale)) {
        return { name, written: true };
    }
    return { name: assignment || defaultName, written: false };
};

/**
 * 先生の一覧に出す、提出の名前。生徒が自分で書いたものだけを返す。
 * @param {object} submission - 提出
 * @param {?string} submission.projectName - 提出の名前
 * @param {?boolean} submission.projectNameWritten - 「自分で書いた」印。無い古い提出は null
 * @param {string} assignmentName - いまの課題名。印の無い古い提出は、これと違う名前なら書いたものとみなす
 * @param {object} [messagesByLocale] - 言語ごとの訳（はじめの題名は、全部の言語で見くらべる）
 * @returns {?string} 名前。書いていなければ null
 */
const submittedWorkName = ({ projectName, projectNameWritten }, assignmentName, messagesByLocale = {}) => {
    const name = cut(projectName);
    if (!name || projectNameWritten === false) return null;
    if (projectNameWritten === true) return name;
    const isWritten =
        name !== cut(assignmentName) && isUserProjectTitle(name, DEFAULT_TITLE_MESSAGE, messagesByLocale);
    return isWritten ? name : null;
};

/**
 * 先生が開いた作品を見せるときの題（EPIC #5707）に使う、生徒が書いた名前。
 * @param {{projectName: ?string, projectNameWritten: ?boolean}} submission - 提出
 * @returns {?string} 名前。課題名のままなら null
 */
const writtenProjectName = ({ projectName, projectNameWritten }) =>
    (projectNameWritten !== false && projectName) || null;

/**
 * 参加したときに残す名前。提出の途中で席を失い、同じ課題の同じ席に戻ったときだけ残す
 * （共用のパソコンで、次の生徒に前の生徒の名前を出さない）。
 * @param {?{name: string, seat: ?{classroomId: string, seatNumber: number}}} studentWorkName - redux の値
 * @param {{classroomId: string, seatNumber: number}} joined - 参加した課題と席
 * @returns {?string} 名前。残さないなら null
 */
const rejoinedWorkName = (studentWorkName, { classroomId, seatNumber }) => {
    const seat = studentWorkName && studentWorkName.seat;
    return seat && seat.classroomId === classroomId && seat.seatNumber === seatNumber ? studentWorkName.name : null;
};

export {
    DEFAULT_TITLE_MESSAGE,
    MAX_WORK_NAME_LENGTH,
    rejoinedWorkName,
    submittedWorkName,
    workNameOf,
    writtenProjectName,
};
