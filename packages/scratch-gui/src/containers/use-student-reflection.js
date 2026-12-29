import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { keepReflectionImages, reflectionOf, withNewSubmission } from '../lib/classroom-reflection.js';
import { standardTimeNumbers } from '../lib/classroom-standard-assignments.js';
import { isSessionDeadError } from './classroom-error-utils.js';
import { useStandardIndex } from './use-standard-source.js';

// 回を続けて送っているあいだは読まず、止まった回で 1 回だけ確かめる
const SELECT_READ_DELAY_MS = 300;

/**
 * 生徒の「ふりかえり」（EPIC #5514）の読みこみと状態。開いたとき・回を移ったとき・［もう一度］で、
 * `GET /classrooms/{id}/my-class-submissions` を読んで確かめ直す。何もしないあいだは読まない（見張らない）。
 * 内容はこの state にだけ置き、ブラウザの保存の場所には書かない。
 * @param {object} params - inputs
 * @param {?string} params.sessionToken - 生徒のセッション
 * @param {?string} params.classroomId - いま開いている課題
 * @param {boolean} params.active - 課題の一覧の画面にいる（離れたら閉じる）
 * @param {Function} params.onSessionDead - セッションが無効だった (error)
 * @returns {{reflection: ?object, open: Function, close: Function, retry: Function, select: Function,
 *   refresh: Function, noteSubmitted: Function}} reflection は StudentReflection に渡すもの（閉じていれば null）。
 *   open は最初に見せる回（省くと今日の回）を受け取る。noteSubmitted は、いま届いた提出を入れて読み直す
 */
const useStudentReflection = ({ sessionToken, classroomId, active, onSessionDead }) => {
    // {token, data, isLoading, failed, currentId, firstId}。currentId・firstId は、回を移るまで null（今日の回）
    const [state, setState] = useState(null);
    // 前の生徒・前の課題のものは、描く前に捨てる
    const live = active && state && state.token === sessionToken ? state : null;

    // 何番目に頼んだ読みこみか。応答は頼んだ順に届くとは限らない
    const startedRef = useRef(0);
    const appliedRef = useRef(0);
    const timerRef = useRef(null);
    const drop = useCallback(() => {
        clearTimeout(timerRef.current);
        appliedRef.current = ++startedRef.current;
    }, []);
    const onSessionDeadRef = useRef(onSessionDead);
    onSessionDeadRef.current = onSessionDead;

    const read = useCallback(async () => {
        clearTimeout(timerRef.current);
        const order = ++startedRef.current;
        const update = (change) => setState((s) => s && { ...s, ...change(s) });
        try {
            const data = await classroomAPI.listMyClassSubmissions(sessionToken, classroomId);
            if (order < appliedRef.current) return;
            appliedRef.current = order;
            const isLatest = order === startedRef.current;
            update((s) => ({
                // 読めなかったあとは URL を引き継がない（そのあいだに読めなかった画像を、もう一度読む）
                data: keepReflectionImages(s.failed ? null : s.data, data, Date.now()),
                isLoading: false,
                failed: isLatest ? false : s.failed,
            }));
        } catch (err) {
            if (order < appliedRef.current) return;
            if (isSessionDeadError(err)) {
                drop();
                setState(null);
                onSessionDeadRef.current(err);
            } else if (order === startedRef.current) {
                update(() => ({ isLoading: false, failed: true }));
            }
        }
    }, [sessionToken, classroomId, drop]);

    const open = useCallback(
        (id = null) => {
            setState({
                token: sessionToken,
                data: null,
                isLoading: true,
                failed: false,
                currentId: id,
                firstId: null,
            });
            read();
        },
        [sessionToken, read],
    );

    const close = useCallback(() => {
        drop();
        setState(null);
    }, [drop]);

    const retry = useCallback(() => {
        // まだ何も読めていなければ、知らせの代わりに「読み込んでいます」を出す
        setState((s) => s && (s.data ? s : { ...s, isLoading: true, failed: false }));
        read();
    }, [read]);

    const noteSubmitted = useCallback(
        (id, submission) => {
            // 出す前に頼んだ読みこみの答えで、前に戻さない
            drop();
            setState((s) => s && { ...s, data: withNewSubmission(s.data, id, submission) });
            return read();
        },
        [drop, read],
    );

    useEffect(() => {
        if (state && !live) close();
    }, [state, live, close]);
    useEffect(() => drop, [drop]);

    const data = live && live.data;
    const assignments = (data && data.assignments) || [];
    const standardIndex = useStandardIndex(assignments.some((a) => a.standardSource));
    const rounds = useMemo(
        () =>
            reflectionOf(data, {
                now: Date.now(),
                currentClassroomId: classroomId,
                numberOf: standardTimeNumbers((data && data.assignments) || [], standardIndex),
            }),
        [data, classroomId, standardIndex],
    );
    // 見ていた回が無くなったら（先生が片づけた）、最初に出す回にする
    const roundOf = (id) =>
        rounds.slides.find((s) => s.classroomId === id) ||
        rounds.slides.find((s) => s.classroomId === rounds.firstId);
    const current = roundOf(live && live.currentId);
    const first = roundOf(live && live.firstId);
    const firstId = first ? first.classroomId : null;

    const select = useCallback(
        (id) => {
            // ［はじめから見る］は、最初に出た回の単元の第 1 時へ移る。途中で今日の課題が変わっても、行き先を変えない
            setState((s) => s && { ...s, currentId: id, firstId: s.firstId || firstId });
            clearTimeout(timerRef.current);
            timerRef.current = setTimeout(read, SELECT_READ_DELAY_MS);
        },
        [firstId, read],
    );

    const reflection = live && {
        slides: rounds.slides,
        currentId: current ? current.classroomId : null,
        startId: first ? first.startId : null,
        isLoading: live.isLoading,
        failed: live.failed,
    };
    return { reflection, open, close, retry, select, refresh: read, noteSubmitted };
};

export default useStudentReflection;
