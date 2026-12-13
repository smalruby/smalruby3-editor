// 計測と制御のコース（通常モード専用）と Studuino モードを重ねない確かめのつなぎこみ（#3094）。
// 判断は lib/studuino-lesson-guard.js。開くのは、メニューの「書きこんで動かす」（components/menu-bar）と、
// チャレンジを始める流れ（containers/lesson-mode.jsx）。
//   - enter で［レッスンをおえて切り替える］: レッスンをおえてから、メニューと同じ切り替え（使えないブロックがあれば
//     切り替えられないときのダイアログ）。入ったら入出力の設定を 1 回開く（S4）
//   - start で［もどして始める］: メニューと同じ確かめで通常モードへもどす。もどせたら lesson-mode.jsx が続きを進める
//     （始めようとしているチャレンジはそのまま残す）。もどせなければ始めるのを取り消し、切り替えられないときのダイアログを開く
//   - start で［やめる］: 始めるのを取り消す
//   - load（コースの途中に Studuino モードの作品をファイル・URL・クラスの課題から読みこもうとした・#3111・#3123）で［レッスンをおえて開く］:
//     レッスンをおえて、読みこみを進める。［やめる］: 読みこまない。読みこみの側は lib/studuino-load-guard.js が待っている
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { useIntl } from 'react-intl';
import { connect } from 'react-redux';
import StuduinoLessonGuardDialog from '../components/studuino-lesson-guard-dialog/studuino-lesson-guard-dialog.jsx';
import { findCourse } from '../lib/lessons/courses';
import { STUDUINO_LESSON_GUARD_KINDS } from '../lib/studuino-lesson-guard';
import { answerStuduinoLoad } from '../lib/studuino-load-guard';
import { switchModeIfAllowed } from '../lib/studuino-mode-check';
import { cancelStartChallenge, closeLesson } from '../reducers/lesson-mode';
import { setProjectUnchanged } from '../reducers/project-changed';
import {
    closeStuduinoLessonGuard,
    getStuduinoLessonGuard,
    getStuduinoModeSettings,
    openStuduinoPortSettings,
    openStuduinoSwitchDialog,
} from '../reducers/studuino-mode';

const StuduinoLessonGuard = ({ guard, projectChanged, settings, vm, dispatch }) => {
    const intl = useIntl();
    const kind = guard ? guard.kind : null;
    const entering = kind === STUDUINO_LESSON_GUARD_KINDS.ENTER;
    const loading = kind === STUDUINO_LESSON_GUARD_KINDS.LOAD;

    const handleCancel = useCallback(() => {
        dispatch(closeStuduinoLessonGuard());
        if (loading) {
            answerStuduinoLoad(false);
            return;
        }
        if (!entering) dispatch(cancelStartChallenge());
    }, [dispatch, entering, loading]);

    const handleConfirm = useCallback(() => {
        dispatch(closeStuduinoLessonGuard());
        if (loading) {
            // 動かし方は読みこむ作品の設定になる（切り替えの確かめは通さない）
            dispatch(closeLesson());
            answerStuduinoLoad(true);
            return;
        }
        if (entering) {
            dispatch(closeLesson());
            const check = switchModeIfAllowed(vm, settings, true);
            if (check.allowed) dispatch(openStuduinoPortSettings());
            else dispatch(openStuduinoSwitchDialog(true, check.blocks));
            return;
        }
        const check = switchModeIfAllowed(vm, settings, false);
        if (!check.allowed) {
            dispatch(cancelStartChallenge());
            dispatch(openStuduinoSwitchDialog(false, check.blocks));
            return;
        }
        // 動かし方を変えると作品は「変更あり」になる。始めるときに作品を新しくするので、それだけで
        // 「作品を置きかえますか」の確認を出さない（生徒が変えたものがあったときだけ確認が出る）
        if (!projectChanged) dispatch(setProjectUnchanged());
    }, [dispatch, entering, loading, projectChanged, settings, vm]);

    if (!guard) return null;
    const course = findCourse(guard.courseId);
    return (
        <StuduinoLessonGuardDialog
            courseName={course ? intl.formatMessage(course.name) : guard.courseId}
            kind={guard.kind}
            onCancel={handleCancel}
            onConfirm={handleConfirm}
        />
    );
};

StuduinoLessonGuard.propTypes = {
    dispatch: PropTypes.func.isRequired,
    guard: PropTypes.shape({
        courseId: PropTypes.string.isRequired,
        kind: PropTypes.string.isRequired,
    }),
    projectChanged: PropTypes.bool,
    settings: PropTypes.object,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({
    guard: getStuduinoLessonGuard(state),
    projectChanged: Boolean(state.scratchGui.projectChanged),
    settings: getStuduinoModeSettings(state),
    vm: state.scratchGui.vm,
});

export { StuduinoLessonGuard };
export default connect(mapStateToProps)(StuduinoLessonGuard);
