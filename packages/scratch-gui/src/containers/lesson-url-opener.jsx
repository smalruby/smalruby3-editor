// `?lesson=<コース>/<レッスン>/<チャレンジ>` でレッスンを開くコンテナ（描画はしない・#2059）。
// gui.jsx に常時マウントする。決めるのと開くのは lib/lessons/lesson-url.js の openLessonUrl。
// 開くのはページを開いてから 1 回だけ。PC 表示とスマホ表示の切りかえでマウントし直されても、
// もう一度は開かない（開いたことはモジュールに 1 つ持つ）。
// 先生のログインは起動のあとで戻る（containers/classroom-teacher-menu.jsx）ので、開くときにはまだ
// state に入っていないことがある。このブラウザに先生のログインが残っていれば、先生として GA に送らない。
import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { connect } from 'react-redux';
import { loadTeacherSession } from '../lib/classroom-teacher-session';
import { openLessonUrl } from '../lib/lessons/lesson-url';
import getUrlParams from '../lib/url-params';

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
    lessonParam = null,
    teacherLoggedIn = false,
    teacherLoginStored = hasStoredTeacherLogin,
    onOpenLessonUrl,
}) => {
    useEffect(() => {
        if (opened || !lessonParam) return;
        opened = true;
        onOpenLessonUrl(lessonParam, { teacherLoggedIn: teacherLoggedIn || teacherLoginStored() });
        // 起動のときの 1 回だけ（先生のログインの変化などで開き直さない）
    }, []);
    return null;
};

LessonUrlOpener.propTypes = {
    lessonParam: PropTypes.string,
    teacherLoggedIn: PropTypes.bool,
    teacherLoginStored: PropTypes.func,
    onOpenLessonUrl: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    lessonParam: getUrlParams().lesson,
    teacherLoggedIn: Boolean(state.scratchGui.classroom && state.scratchGui.classroom.teacherLoggedIn),
});

const mapDispatchToProps = (dispatch) => ({
    onOpenLessonUrl: (value, options) => openLessonUrl(dispatch, value, options),
});

export { LessonUrlOpener };
export default connect(mapStateToProps, mapDispatchToProps)(LessonUrlOpener);
