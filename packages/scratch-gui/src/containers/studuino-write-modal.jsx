// Studuino モードの書きこみのモーダルのつなぎこみ（#2219・S13）。
// 旗・停止の右の「Studuino に書きこむ」（#3097）で開く。開くと、検査（構文木の生成）→ hex を作る（Lambda）まで進み、
// ［書きこむ］で Studuino に書きこむ（Web Serial のポートを選ぶのは、押したときでないとできないため）。
// 中断はモーダルの［中断する］（#3089）で行う（停止は練習用の基板を止めるだけ）。
import { getStuduinoSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import StuduinoWriteModal from '../components/studuino-write-modal/studuino-write-modal.jsx';
import log from '../lib/log';
import { FirmwareFlasher, isWebSerialSupported } from '../lib/smalrubot-firmware-flasher';
import { jumpToBlock } from '../lib/studuino-block-marks';
import { compileStuduinoIr, studuinoCompileErrorMessageId } from '../lib/studuino-compile';
import { buildStuduinoIrFromVm } from '../lib/studuino-ir/build-studuino-ir';
import { closeNormalModePort } from '../lib/studuino-mode';
import { STEP, stepAfterCheck, writePercent } from '../lib/studuino-write-steps';
import { closeStuduinoWrite, getStuduinoWriteState } from '../reducers/studuino-mode';

class WriteAborted extends Error {}

const StuduinoWriteModalContainer = ({ visible, vm, onClose }) => {
    const [state, setState] = useState({ step: STEP.CHECKING });
    // 検査で集めた警告・止めた理由の一覧（#2353）。hex を作る・書きこむの段階に進んでも出し続ける
    const [notices, setNotices] = useState([]);
    const abortRef = useRef(null);
    const abortedRef = useRef(false);
    // いまの作業（hex を作る・書きこむ）の番号。中断のすぐあとに［もう一度］を押しても、
    // 前の作業の結果で上書きせず、前の書きこみは次のページの間で止める（#3089）
    const runRef = useRef(0);

    const start = useCallback(() => {
        const run = ++runRef.current;
        abortedRef.current = false;
        const check = stepAfterCheck(buildStuduinoIrFromVm(vm, getStuduinoSettings(vm.runtime)));
        setState(check);
        setNotices(check.notices || []);
        if (check.step !== STEP.COMPILING) return;
        const controller = typeof AbortController === 'function' ? new AbortController() : null;
        abortRef.current = controller;
        compileStuduinoIr(check.ir, controller ? { signal: controller.signal } : {}).then((result) => {
            if (abortedRef.current || run !== runRef.current) return;
            if (result.ok) setState({ step: STEP.READY, compiled: result });
            else setState({ step: STEP.COMPILE_FAILED, messageId: studuinoCompileErrorMessageId(result), result });
        });
    }, [vm]);

    useEffect(() => {
        if (visible) start();
        return () => {
            if (abortRef.current) abortRef.current.abort();
        };
    }, [visible, start]);

    // 中断（モーダルの［中断する］・#3089）: hex を作っている途中なら fetch を止め、書きこみの途中ならページの書きこみの間で止める。
    // 書きはじめたあとなら hex は残す（止めたあとの文で、ファームウェアに戻す話をするため）。
    // 書きこむ前（書きこみを待つ段階など）は残さない（書きこんでいないので、その話をしない）
    const abort = useCallback(() => {
        abortedRef.current = true;
        if (abortRef.current) abortRef.current.abort();
        setState((s) => {
            if (s.step === STEP.DONE) return s;
            const wrote = [STEP.WRITING, STEP.WRITE_FAILED].includes(s.step);
            return wrote ? { step: STEP.ABORTED, compiled: s.compiled } : { step: STEP.ABORTED };
        });
    }, []);

    const handleWrite = useCallback(() => {
        const compiled = state.compiled;
        if (!compiled) return;
        const run = ++runRef.current;
        abortedRef.current = false;
        setState({ step: STEP.WRITING, compiled, percent: 0 });
        const onProgress = (written, total) => {
            if (abortedRef.current || run !== runRef.current) throw new WriteAborted('aborted');
            setState({ step: STEP.WRITING, compiled, percent: writePercent(written, total) });
        };
        // 通常モードがまだポートを開いていれば、選んだあと・開く前に閉じる（#4539）。選ぶ前に待つと、
        // 押した操作が切れて requestPort() が断られることがあるため
        new FirmwareFlasher()
            .flashHexText(compiled.hex, onProgress, null, { beforeOpen: () => closeNormalModePort(vm) })
            .then(() => {
                if (run === runRef.current) setState({ step: STEP.DONE, compiled });
            })
            .catch((e) => {
                // 止めたあとに［もう一度］で新しい作業を始めていれば、その画面を残す
                if (run !== runRef.current) return;
                if (e instanceof WriteAborted || abortedRef.current) {
                    setState({ step: STEP.ABORTED, compiled });
                    return;
                }
                log.error('Studuino write failed:', e);
                // ポートを選ばずに閉じたとき（NotFoundError）は、書きこむ前にもどす
                if (e && e.name === 'NotFoundError') setState({ step: STEP.READY, compiled });
                // ほかでポートを開いたまま（InvalidStateError）のときは、USB の抜き差しで直ると伝える（#4539）
                else
                    setState({
                        step: STEP.WRITE_FAILED,
                        compiled,
                        portBusy: Boolean(e && e.name === 'InvalidStateError'),
                    });
            });
    }, [state, vm]);

    const handleShowBlocks = useCallback(() => {
        const first = state.blocks && state.blocks[0];
        onClose();
        if (first) jumpToBlock(vm, first, { highlight: true });
    }, [state, vm, onClose]);

    // 一覧の項目を押すと、モーダルを閉じてそのブロックのある target に切りかえ、色をつける（#2353）
    const handleShowNotice = useCallback(
        (notice) => {
            onClose();
            jumpToBlock(vm, notice, { highlight: true });
        },
        [vm, onClose],
    );

    const handleSaveSource = useCallback(() => {
        const source = state.compiled && state.compiled.source;
        if (!source) return;
        const url = URL.createObjectURL(new Blob([source], { type: 'text/plain' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = 'studuino_program.ino';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, [state]);

    if (!visible) return null;
    return (
        <StuduinoWriteModal
            {...state}
            notices={notices}
            webSerialSupported={isWebSerialSupported()}
            onAbort={abort}
            onClose={onClose}
            onRetry={start}
            onSaveSource={handleSaveSource}
            onShowBlocks={handleShowBlocks}
            onShowNotice={handleShowNotice}
            onWrite={handleWrite}
        />
    );
};

StuduinoWriteModalContainer.propTypes = {
    visible: PropTypes.bool,
    vm: PropTypes.object,
    onClose: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => {
    const write = getStuduinoWriteState(state);
    return { visible: write.visible, vm: state.scratchGui.vm };
};

const mapDispatchToProps = (dispatch) => ({
    onClose: () => dispatch(closeStuduinoWrite()),
});

export { StuduinoWriteModalContainer as WriteModal };
export default connect(mapStateToProps, mapDispatchToProps)(StuduinoWriteModalContainer);
