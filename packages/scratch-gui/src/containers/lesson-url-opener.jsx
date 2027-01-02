// `?lesson=<コース>/<レッスン>/<チャレンジ>` でレッスンを開くコンテナ（描画はしない・#2059）。
// gui.jsx に常時マウントする。決めるのと開くのは lib/lessons/lesson-url.js の openLessonUrl。
// 開くのはページを開いてから 1 回だけ。PC 表示とスマホ表示の切りかえでマウントし直されても、
// もう一度は開かない（開いたことはモジュールに 1 つ持つ）。
// 通し練習の、計っている途中か結果が残っていれば（lib/lessons/answer-problems/practice-resume.js）、同じ問題を自分で開く。
// 先生のログインは起動のあとで戻る（containers/classroom-teacher-menu.jsx）ので、開くときにはまだ
// state に入っていないことがある。このブラウザに先生のログインが残っていれば、先生として GA に送らない。
import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { connect } from 'react-redux';
import { loadTeacherSession } from '../lib/classroom-teacher-session';
import { isPageReloaded, practiceToResume } from '../lib/lessons/answer-problems/practice-resume';
import { isAssignmentChallenge } from '../lib/lessons/assignment-progress';
import { openLessonUrl } from '../lib/lessons/lesson-url';
import getUrlParams from '../lib/url-params';
import { selectStudentLesson } from '../reducers/classroom';
import { startChallenge } from '../reducers/lesson-mode';
import { markTutorialSeen } from '../reducers/tutorial-onboarding';

let opened = false;

/** テスト用: 開いたことを忘れる。 */
export const resetLessonUrlOpener = () => {
    opened = false;
};

/**
 * このブラウザに先生のログインが残っているか（起動のあとで戻すもの・`?devlogin=`）。
 * @returns {boolean} 残っていれば true。
 */
const hasStoredTeacherLogin = () => Boolean(loadTeacherSession() || getUrlParams().devlogin);

const LessonUrlOpener = ({
    assignmentLesson = null,
    classcode = null,
    lessonParam = null,
    teacherLoggedIn = false,
    teacherLoginStored = hasStoredTeacherLogin,
    onOpenLessonUrl,
    onResume = null,
}) => {
    useEffect(() => {
        if (opened) return;
        // 開くものが無かったときも、もう見ない。あとで始めた通し練習を、マウントし直されたときに開き直さない
        opened = true;
        const resumedId = practiceToResume({ classcode, lessonParam });
        // 読み直しただけのときは、URL のレッスンは前に開いてある
        if (lessonParam && !(resumedId && isPageReloaded())) {
            onOpenLessonUrl(lessonParam, { teacherLoggedIn: teacherLoggedIn || teacherLoginStored() });
        }
        if (resumedId) onResume(resumedId, isAssignmentChallenge(assignmentLesson, resumedId));
        // 起動のときの 1 回だけ（先生のログインの変化などで開き直さない）
    }, []);
    return null;
};

LessonUrlOpener.propTypes = {
    // 参加している課題のレッスンの設定。無ければ null
    assignmentLesson: PropTypes.shape({ challengeIds: PropTypes.arrayOf(PropTypes.string).isRequired }),
    // クラスに入る URL（`?classcode=`）
    classcode: PropTypes.string,
    lessonParam: PropTypes.string,
    teacherLoggedIn: PropTypes.bool,
    teacherLoginStored: PropTypes.func,
    onOpenLessonUrl: PropTypes.func.isRequired,
    // 続きの問題（チャレンジ id）と、クラスの課題のチャレンジかを受け取り、始める
    onResume: PropTypes.func,
};

const mapStateToProps = (state) => ({
    assignmentLesson: selectStudentLesson(state),
    classcode: getUrlParams().classcode,
    lessonParam: getUrlParams().lesson,
    teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
});

const mapDispatchToProps = (dispatch) => ({
    onOpenLessonUrl: (value, options) => openLessonUrl(dispatch, value, options),
    onResume: (challengeId, fromAssignment) => {
        dispatch(markTutorialSeen());
        dispatch(startChallenge(challengeId, { fromAssignment }));
    },
});

export { LessonUrlOpener };
export default connect(mapStateToProps, mapDispatchToProps)(LessonUrlOpener);
