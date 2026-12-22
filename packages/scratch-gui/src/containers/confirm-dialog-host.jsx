// 共通の確認のモーダルの受け手（#3118）。gui.jsx に 1 つ置く。聞く側は lib/confirm-dialog.js の askConfirm を呼ぶ。
//   - 一度に出す問いは 1 つ。前の問いが残っていれば「やめる」で閉じてから、新しい問いを出す。
//   - 閉じたら、開いたときにフォーカスがあったものへフォーカスを戻す。
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ConfirmDialog from '../components/confirm-dialog/confirm-dialog.jsx';
import { setConfirmDialogHost } from '../lib/confirm-dialog';

const ConfirmDialogHost = () => {
    const [question, setQuestion] = useState(null);
    const resolveRef = useRef(null);
    const returnFocusRef = useRef(null);
    // 問いごとにモーダルを作り直す（次の問いに差しかわっても、最初のフォーカスを「やめる」に置くため）
    const questionCountRef = useRef(0);

    const answer = useCallback((value) => {
        const resolve = resolveRef.current;
        resolveRef.current = null;
        setQuestion(null);
        if (resolve) resolve(value);
        // Modal が閉じて DOM から外れたあとに戻す
        const target = returnFocusRef.current;
        returnFocusRef.current = null;
        if (target && typeof target.focus === 'function') {
            setTimeout(() => {
                if (target.isConnected) target.focus();
            }, 0);
        }
    }, []);

    useEffect(() => {
        const unregister = setConfirmDialogHost(
            (next) =>
                new Promise((resolve) => {
                    if (resolveRef.current) resolveRef.current(false);
                    else returnFocusRef.current = document.activeElement;
                    resolveRef.current = resolve;
                    questionCountRef.current += 1;
                    setQuestion(next);
                }),
        );
        return () => {
            unregister();
            if (resolveRef.current) resolveRef.current(false);
            resolveRef.current = null;
        };
    }, []);

    const handleCancel = useCallback(() => answer(false), [answer]);
    const handleConfirm = useCallback(() => answer(true), [answer]);

    if (!question) return null;
    return (
        <ConfirmDialog
            {...question}
            key={questionCountRef.current}
            onCancel={handleCancel}
            onConfirm={handleConfirm}
        />
    );
};

export default ConfirmDialogHost;
