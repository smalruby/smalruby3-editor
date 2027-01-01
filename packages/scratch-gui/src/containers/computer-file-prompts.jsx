// パソコンのファイルの保存の知らせと上書きの問いを、画面の部品で出す受け手（#3665）。gui.jsx に置く。
//   - 知らせ（書きこみを止めた端末・書けなかった）は、画面の上の注意のアラート（lib/alerts/index.jsx）。
//   - 上書きしますか は、確認のダイアログ（components/computer-file-overwrite-dialog/）。答えは Promise で返す。
//   - 閉じたら、開いたときにフォーカスがあったもの（「直ちに保存」のボタンなど）へフォーカスを戻す。
//   - 保存の問題（redux の saveTarget.problem）が外れたら、止めた・失敗した知らせを閉じる（古い知らせを残さない）。
//   - 上書きの問い・保存先を選ぶ画面へ進むときは、保存の流れが同じことを言う知らせを閉じる（見出しに重ならない・#3673）。
//   保存の流れ（lib/save-project-to-computer.js）は lib/computer-file-prompts.js を通してここを呼ぶ。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import ComputerFileOverwriteDialog from '../components/computer-file-overwrite-dialog/computer-file-overwrite-dialog.jsx';
import {
    COMPUTER_FILE_ALERT_IDS,
    COMPUTER_FILE_PROBLEM_ALERT_IDS,
    setComputerFilePromptHost,
} from '../lib/computer-file-prompts';
import { closeAlertWithId, showStandardAlert } from '../reducers/alerts';
import { getSaveTarget } from '../reducers/save-target';

const ComputerFilePrompts = ({ onCloseAlert, onShowAlert, problem }) => {
    const [asking, setAsking] = useState(false);
    const resolveRef = useRef(null);
    const returnFocusRef = useRef(null);
    const latest = useRef({});
    latest.current = { onCloseAlert, onShowAlert };

    const previousProblem = useRef(problem);
    // 作品が差しかわっても閉じない知らせ（移る前の作品を保存できなかった・#5854）
    const keptAlertRef = useRef(null);

    const answer = useCallback((value) => {
        const resolve = resolveRef.current;
        resolveRef.current = null;
        setAsking(false);
        if (resolve) resolve(value);
        // 開いたボタンへフォーカスを戻す（Modal が閉じて DOM から外れたあとに）
        const target = returnFocusRef.current;
        returnFocusRef.current = null;
        if (target && typeof target.focus === 'function') {
            setTimeout(() => {
                if (target.isConnected) target.focus();
            }, 0);
        }
    }, []);

    useEffect(() => {
        const unregister = setComputerFilePromptHost({
            notify: (kind, { keepAfterReplace = false } = {}) => {
                const alertId = COMPUTER_FILE_ALERT_IDS[kind];
                // 問題が残っているときだけ、次に外れるときの片づけから除く
                keptAlertRef.current = keepAfterReplace && previousProblem.current ? alertId : null;
                if (alertId) latest.current.onShowAlert(alertId);
            },
            dismiss: (kind) => {
                const alertId = COMPUTER_FILE_ALERT_IDS[kind];
                if (alertId) latest.current.onCloseAlert(alertId);
            },
            ask: () =>
                new Promise((resolve) => {
                    // 前の問いが残っていれば「いいえ」で閉じる（2 つを同時に聞かない）
                    if (resolveRef.current) resolveRef.current(false);
                    else if (typeof document !== 'undefined') returnFocusRef.current = document.activeElement;
                    resolveRef.current = resolve;
                    setAsking(true);
                }),
        });
        return () => {
            unregister();
            if (resolveRef.current) resolveRef.current(false);
            resolveRef.current = null;
        };
    }, []);

    // 「直ちに保存」で書けた・つなぎなおした・作品が差しかわったら、自動保存を止めた知らせはもう正しくない
    useEffect(() => {
        if (previousProblem.current && !problem) {
            COMPUTER_FILE_PROBLEM_ALERT_IDS.filter((id) => id !== keptAlertRef.current).forEach((id) =>
                onCloseAlert(id),
            );
            keptAlertRef.current = null;
        }
        previousProblem.current = problem;
    }, [problem, onCloseAlert]);

    const handleCancel = useCallback(() => answer(false), [answer]);
    const handleOverwrite = useCallback(() => answer(true), [answer]);

    if (!asking) return null;
    return <ComputerFileOverwriteDialog onCancel={handleCancel} onOverwrite={handleOverwrite} />;
};

ComputerFilePrompts.propTypes = {
    onCloseAlert: PropTypes.func.isRequired,
    onShowAlert: PropTypes.func.isRequired,
    problem: PropTypes.string,
};

const mapStateToProps = (state) => ({
    problem: getSaveTarget(state).problem,
});

const mapDispatchToProps = (dispatch) => ({
    onCloseAlert: (alertId) => dispatch(closeAlertWithId(alertId)),
    onShowAlert: (alertId) => dispatch(showStandardAlert(alertId)),
});

export default connect(mapStateToProps, mapDispatchToProps)(ComputerFilePrompts);
