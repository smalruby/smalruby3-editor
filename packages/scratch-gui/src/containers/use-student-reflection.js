import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { keepReflectionImages, reflectionOf, withNewSubmission } from '../lib/classroom-reflection.js';
import { standardTimeNumbers } from '../lib/classroom-standard-assignments.js';
import { leadsToHighSchoolJoho } from '../lib/high-school-joho.js';
import { isSessionDeadError } from './classroom-error-utils.js';
import { useStandardIndex } from './use-standard-source.js';

// 回を続けて送っているあいだは読まず、止まった回で 1 回だけ確かめる
const SELECT_READ_DELAY_MS = 300;

/**
 * 出す回・見ている回・最初に出た回。
 * @param {?object} s - フックの state（`data`・`readAt`・`currentId`・`firstId`）
 * @param {?string} currentClassroomId - いま開いている課題
 * @param {?object} standardIndex - 標準課題の目録
 * @returns {{slides: Array<object>, current: ?object, first: ?object}} 回が 1 つも無ければ current・first は無い
 */
const shownOf = (s, currentClassroomId, standardIndex) => {
    const data = s && s.data;
    const rounds = reflectionOf(data, {
        now: s ? s.readAt : 0,
        currentClassroomId,
        numberOf: standardTimeNumbers((data && data.assignments) || [], standardIndex),
    });
    // まだ決めていないときと、見ていた回が無くなったとき（先生が片づけた）は、最初に出す回にする
    const roundOf = (id) =>
        rounds.slides.find((slide) => slide.classroomId === id) ||
        rounds.slides.find((slide) => slide.classroomId === rounds.firstId);
    return { slides: rounds.slides, current: roundOf(s && s.currentId), first: roundOf(s && s.firstId) };
};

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
    // {token, data, readAt, isLoading, failed, currentId, firstId}。currentId（見ている回）・firstId（最初に出た回）は、
    // 決めるまで null（今日の回）。内容を替える前に keepShown で決める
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

    const standardIndex = useStandardIndex(!!live && !!live.data?.assignments?.some((a) => a.standardSource));
    const standardIndexRef = useRef(standardIndex);
    standardIndexRef.current = standardIndex;
    // いま出している回を覚える。先生が今日の課題を替えても、生徒が移るまで同じ回を出し続ける。
    // はじめて読めたときにすぐ決めないのは、同じ日の回の順が、あとから届く標準課題の目録で決まるため
    const keepShown = useCallback(
        (s) => {
            if (!s.data) return s;
            const { current, first } = shownOf(s, classroomId, standardIndexRef.current);
            return {
                ...s,
                currentId: current ? current.classroomId : null,
                firstId: first ? first.classroomId : null,
            };
        },
        [classroomId],
    );

    const read = useCallback(async () => {
        clearTimeout(timerRef.current);
        const order = ++startedRef.current;
        const update = (change) => setState((s) => s && { ...s, ...change(s) });
        try {
            const data = await classroomAPI.listMyClassSubmissions(sessionToken, classroomId);
            if (order < appliedRef.current) return;
            appliedRef.current = order;
            const isLatest = order === startedRef.current;
            const readAt = Date.now();
            update((s) => ({
                ...keepShown(s),
                // 読めなかったあとは URL を引き継がない（そのあいだに読めなかった画像を、もう一度読む）
                data: keepReflectionImages(s.failed ? null : s.data, data, readAt),
                readAt,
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
    }, [sessionToken, classroomId, drop, keepShown]);

    const open = useCallback(
        (id = null) => {
            setState({
                token: sessionToken,
                data: null,
                readAt: 0,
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
            const readAt = Date.now();
            setState((s) => s && { ...keepShown(s), data: withNewSubmission(s.data, id, submission), readAt });
            return read();
        },
        [drop, read, keepShown],
    );

    useEffect(() => {
        if (state && !live) close();
    }, [state, live, close]);
    useEffect(() => drop, [drop]);

    const { slides, current, first } = useMemo(
        () => shownOf(live, classroomId, standardIndex),
        [live, classroomId, standardIndex],
    );

    const select = useCallback(
        (id) => {
            // ［はじめから見る］は、最初に出た回の単元の第 1 時へ移る。途中で今日の課題が変わっても、行き先を変えない
            setState((s) => s && { ...keepShown(s), currentId: id });
            clearTimeout(timerRef.current);
            timerRef.current = setTimeout(read, SELECT_READ_DELAY_MS);
        },
        [read, keepShown],
    );

    const shownAssignment = current && live.data.assignments.find((a) => a.classroomId === current.classroomId);
    const reflection = live && {
        slides,
        currentId: current ? current.classroomId : null,
        startId: first ? first.startId : null,
        isLoading: live.isLoading,
        failed: live.failed,
        // 回の単元で決める。まだ 1 度も読めていなければ出さない
        showsHighSchoolJoho:
            !!shownAssignment && leadsToHighSchoolJoho(shownAssignment.standardSource, standardIndex),
    };
    return { reflection, open, close, retry, select, refresh: read, noteSubmitted };
};

export default useStudentReflection;
