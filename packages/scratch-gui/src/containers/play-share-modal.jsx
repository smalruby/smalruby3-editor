import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { useDispatch, useSelector, useStore } from 'react-redux';
import PlayShareModalComponent from '../components/play-share-modal/play-share-modal.jsx';
import classroomAPI from '../lib/classroom-api.js';
import { reauthenticateTeacher } from '../lib/classroom-teacher-reauth.js';
import { saveTeacherToken, teacherLoginsEnded } from '../lib/classroom-teacher-session.js';
import { captureStage } from '../lib/classroom-work-images.js';
import { DEFAULT_TITLE_MESSAGE, workNameOf } from '../lib/classroom-work-name.js';
import log from '../lib/log.js';
import { trackPlayShare } from '../lib/play-share-analytics.js';
import {
    formatPlayCode,
    isPlayShareLive,
    issuePlayShare,
    playPageAddress,
    playShareErrorKind,
    playShareQr,
} from '../lib/play-share.js';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { attemptSilentReauth } from '../lib/teacher-auth.js';
import { getUrlParams } from '../lib/url-params.js';
import { openPlayShare } from '../play/play-api.js';
import {
    clearTeacherPlaySource,
    closePlayShareModal,
    selectPlaySource,
    setPlayShare,
    setPlayShareEnabled,
} from '../reducers/classroom.js';
import teacherCaller from './classroom-teacher-caller.js';
import { usePlayMesh } from './use-play-mesh.js';
import {
    getCachedTeacherAuthProvider,
    getCachedTeacherIdToken,
    setCachedTeacherIdToken,
} from './use-teacher-auth.js';

// 先生のログインが切れていたら、1 回だけ入り直す。
const renewTeacherLogin = async () => {
    const provider = getCachedTeacherAuthProvider();
    const before = getCachedTeacherIdToken();
    const token = await reauthenticateTeacher({
        provider,
        reauth: attemptSilentReauth,
        devlogin: getUrlParams().devlogin || null,
    });
    // 待っているあいだにログアウトした・別の先生が入ったなら、そちらを残す
    if (!token || getCachedTeacherIdToken() !== before) return null;
    setCachedTeacherIdToken(token);
    saveTeacherToken(provider, token);
    return token;
};

/**
 * 「作品をスマホで見せる」の窓（EPIC #5707）。「ファイル」メニューから開く。
 *
 * いつも置いておく（閉じているあいだは何も描かない）。預けている途中で × で閉じても続き、開きなおすと QR コードが見える。
 * ［やめて、作品を直す］は、預けるのもやめる。
 * @param {object} props - props
 * @param {Function} [props.targetCodeToBlocks] - ルビーのタブで書いた所をブロックに直す（RubyToBlocksConverterHOC）
 * @returns {?React.ReactElement} 窓
 */
const PlayShareModal = ({ targetCodeToBlocks = null }) => {
    const dispatch = useDispatch();
    const intl = useIntl();
    const store = useStore();
    const vm = useSelector((state) => state.scratchGui.vm);
    // 埋めこみなど、classroom の reducer が無いこともある
    const open = useSelector((state) => Boolean(state.scratchGui.classroom?.playShareModalOpen));
    const classroom = useSelector((state) => state.scratchGui.classroom);
    const source = selectPlaySource({ scratchGui: { classroom } });
    const hasTeacherWork = Boolean(classroom?.teacherPlaySource);
    const role = source && source.role;
    const share = source && source.share;
    const mesh = usePlayMesh({ open: open && Boolean(source), role, share });

    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const cancelRef = useRef(null);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null);
    const [reopened, setReopened] = useState(false);
    const [stageImage, setStageImage] = useState(null);

    // 先生が開いた作品が、ほかの作品に替わった
    useEffect(() => {
        if (!hasTeacherWork || !vm || !vm.runtime) return () => {};
        const handleLoaded = () => dispatch(clearTeacherPlaySource());
        vm.runtime.on('PROJECT_LOADED', handleLoaded);
        return () => vm.runtime.removeListener('PROJECT_LOADED', handleLoaded);
    }, [hasTeacherWork, vm, dispatch]);

    // クラスから出た・ログアウトした・設定が切になった
    useEffect(() => {
        if (open && !role) dispatch(closePlayShareModal());
    }, [open, role, dispatch]);

    // 窓を閉じているあいだに起きた失敗は、開きなおしたときに見せる。ただし、頼んだ人・作品が替わったら見せない
    const owner = source && (source.work || classroom.sessionToken);
    useEffect(() => setError(null), [owner]);

    // 期限が来た・サーバーで使えなくなっていたものを消す
    const endShare = useCallback(
        (shareId) => {
            const now = selectPlaySource(store.getState());
            if (!now || now.role !== role || !now.share || now.share.shareId !== shareId) return;
            dispatch(setPlayShare(role, null));
            // もう開けないので、やめられなかったわけは要らない
            setError(null);
            setNotice('ended');
        },
        [dispatch, role, store],
    );
    // 出しなおした・席を空けられたなど、この画面が知らないうちに使えなくなっていないか。つながらないだけなら、そのまま見せる
    const checkShare = (shareId) =>
        openPlayShare({ id: shareId }).catch((err) => {
            if (err.reason === 'unavailable') endShare(shareId);
        });

    // 窓を開いたとき
    useEffect(() => {
        if (!open) return () => {};
        let shown = true;
        setNotice(null);
        const current = selectPlaySource(store.getState())?.share;
        setReopened(Boolean(current));
        if (current) checkShare(current.shareId);
        setStageImage(null);
        captureStage(vm).then((image) => {
            if (shown) setStageImage(image);
        });
        return () => {
            shown = false;
            setError(null);
        };
        // 開いたときだけ
    }, [open]);

    useEffect(() => {
        if (!open || !share) return () => {};
        const timer = setTimeout(() => endShare(share.shareId), Date.parse(share.expiresAt) - Date.now());
        return () => clearTimeout(timer);
    }, [open, share, endShare]);

    /**
     * 1 つずつ行う。終わったときに、頼んだ人がもう居なければ、何も残さない。
     * @param {Function} work - `(call, signal) => Promise<{done: boolean, share: ?object}>`。call はトークンを渡して API を呼ぶ。
     *   signal は［やめて、作品を直す］の合図。
     *   `done` なら、`share` を「見せているもの」にする
     * @param {?string} doneNotice - できたときの知らせ
     */
    const run = async (work, doneNotice) => {
        if (busyRef.current) return;
        const canceller = new AbortController();
        cancelRef.current = canceller;
        const setRunning = (running) => {
            busyRef.current = running;
            setBusy(running);
        };
        setRunning(true);
        setError(null);
        setNotice(null);
        const isTeacher = role === 'teacher';
        const { sessionToken } = classroom;
        const logins = teacherLoginsEnded();
        const isStillHere = () =>
            isTeacher
                ? logins === teacherLoginsEnded()
                : store.getState().scratchGui.classroom.sessionToken === sessionToken;
        // 先生が、待っているあいだに別の生徒の作品を開いたら、その作品の窓には、わけも知らせも出さない
        const isSameWork = () => selectPlaySource(store.getState())?.work === source.work;
        // やめた・出し直した QR コードでつないだメッシュは、ここで切る
        const show = (next) => {
            mesh.disconnect();
            dispatch(setPlayShare(role, next && source.work ? { ...next, work: source.work } : next));
        };
        const call = isTeacher
            ? teacherCaller(getCachedTeacherIdToken(), renewTeacherLogin)
            : (request) => request(sessionToken);
        try {
            const { done, share: next } = await work(call, canceller.signal);
            if (done && isStillHere()) {
                show(next);
                setReopened(false);
                if (isSameWork()) setNotice(doneNotice);
            }
        } catch (err) {
            // やめたあとの失敗は、まだ開けるかもしれないときだけ知らせる
            if (canceller.signal.aborted && !err.isStillOpen) return;
            if (err.share) trackPlayShare('issued');
            log.warn('[play-share] failed', { status: err.status, uploadStatus: err.uploadStatus });
            const kind = playShareErrorKind(err);
            if (!isStillHere()) return;
            // 待っているあいだに期限が来ていたら、もう開けない
            if (err.isFromStop && selectPlaySource(store.getState())?.share !== share) return;
            if (isSameWork()) setError(kind === 'session' && isTeacher ? 'teacherSession' : kind);
            if (err.share) {
                show(err.share);
                setReopened(true);
            }
            // やめる頼みは届いていて、返事だけが来なかったのかもしれない。閉じていれば、開きなおしたときに確かめる
            if (kind === 'stillOpen' && store.getState().scratchGui.classroom.playShareModalOpen) {
                checkShare((err.share || share).shareId);
            }
        } finally {
            setRunning(false);
        }
    };

    const issue = async (call, signal) => {
        // ルビーのタブで書いた所は、まだブロックになっていない。提出・保存と同じく、先に直す
        const converter = targetCodeToBlocks ? await targetCodeToBlocks(intl) : null;
        if (signal.aborted) return { done: false };
        if (converter && !converter.result) {
            // 誤りは、ルビーのタブに出ている
            dispatch(closePlayShareModal());
            return { done: false };
        }
        if (converter) await converter.apply();
        const project = await vm.saveProjectSb3();
        const { name } = workNameOf({
            written: source.projectName,
            assignmentName: source.assignmentName,
            defaultName: intl.formatMessage(DEFAULT_TITLE_MESSAGE),
            messagesByLocale: store.getState().locales.messagesByLocale,
        });
        const next = await issuePlayShare({
            api: classroomAPI,
            call,
            classroomId: source.classroomId,
            projectName: name,
            project,
            signal,
        });
        if (!next) return { done: false };
        trackPlayShare('issued');
        return { done: true, share: next };
    };
    const stop = async (call) => {
        await call((token) => classroomAPI.stopPlayShare(token, source.classroomId)).catch((err) => {
            throw Object.assign(err, { isFromStop: true });
        });
        return { done: true, share: null };
    };
    // 押したときの、いまの値で動く
    const latestRef = useRef(null);
    latestRef.current = { issue: () => run(issue, null), stop: () => run(stop, 'stopped') };
    const handleIssue = useCallback(() => latestRef.current.issue(), []);
    const handleStop = useCallback(() => latestRef.current.stop(), []);

    const handleClose = useCallback(() => {
        dispatch(closePlayShareModal());
        if (error === 'disabled' && role === 'student') dispatch(setPlayShareEnabled(false));
    }, [dispatch, error, role]);
    const handleCancel = useCallback(() => {
        if (cancelRef.current) cancelRef.current.abort();
        handleClose();
    }, [handleClose]);

    if (!open || !source) return null;
    const showing = isPlayShareLive(share, Date.now())
        ? {
              address: playPageAddress(document.baseURI),
              code: formatPlayCode(share.code),
              expiresAt: new Date(share.expiresAt),
              projectName: share.projectName,
              qrImage: playShareQr(share.shareId, document.baseURI),
              reopened,
          }
        : null;
    return (
        <PlayShareModalComponent
            busy={busy}
            error={error}
            mesh={mesh.view}
            meshLeave={mesh.leave}
            notice={notice}
            showing={showing}
            stageImage={stageImage}
            onCancel={handleCancel}
            onClose={handleClose}
            onIssue={handleIssue}
            onStop={handleStop}
        />
    );
};

PlayShareModal.propTypes = {
    targetCodeToBlocks: PropTypes.func,
};

export { PlayShareModal };
export default RubyToBlocksConverterHOC(PlayShareModal);
