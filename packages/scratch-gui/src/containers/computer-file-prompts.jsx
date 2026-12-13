// パソコンのファイルの保存の知らせと上書きの問いを、画面の部品で出す受け手（#3665）。gui.jsx に置く。
//   - 知らせ（書きこみを止めた端末・書けなかった）は、画面の上の注意のアラート（lib/alerts/index.jsx）。
//   - 上書きしますか は、確認のダイアログ（components/computer-file-overwrite-dialog/）。答えは Promise で返す。
//   - 閉じたら、開いたときにフォーカスがあったもの（「直ちに保存」のボタンなど）へフォーカスを戻す。
//   保存の流れ（lib/save-project-to-computer.js）は lib/computer-file-prompts.js を通してここを呼ぶ。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import ComputerFileOverwriteDialog from '../components/computer-file-overwrite-dialog/computer-file-overwrite-dialog.jsx';
import { COMPUTER_FILE_ALERT_IDS, setComputerFilePromptHost } from '../lib/computer-file-prompts';
import { showStandardAlert } from '../reducers/alerts';

const ComputerFilePrompts = ({ onShowAlert }) => {
    const [asking, setAsking] = useState(false);
    const resolveRef = useRef(null);
    const returnFocusRef = useRef(null);
    const latest = useRef({});
    latest.current = { onShowAlert };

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
            notify: (kind) => {
                const alertId = COMPUTER_FILE_ALERT_IDS[kind];
                if (alertId) latest.current.onShowAlert(alertId);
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

    const handleCancel = useCallback(() => answer(false), [answer]);
    const handleOverwrite = useCallback(() => answer(true), [answer]);

    if (!asking) return null;
    return <ComputerFileOverwriteDialog onCancel={handleCancel} onOverwrite={handleOverwrite} />;
};

ComputerFilePrompts.propTypes = {
    onShowAlert: PropTypes.func.isRequired,
};

const mapDispatchToProps = (dispatch) => ({
    onShowAlert: (alertId) => dispatch(showStandardAlert(alertId)),
});

export default connect(null, mapDispatchToProps)(ComputerFilePrompts);
