import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import classroomAPI from '../lib/classroom-api.js';
import { reflectionErrorState, reflectionSlidesOf } from '../lib/classroom-reflection.js';
import { standardTimeNumbers } from '../lib/classroom-standard-assignments.js';
import { useStandardIndex } from './use-standard-source.js';

/**
 * 生徒の「ふりかえり」（#3816）の読みこみと状態。課題の一覧の［▶ ふりかえり］で開き、開くたびに
 * `GET /classrooms/{id}/my-class-submissions` を 1 回読む（画像の URL は 1 時間で切れるので、開き直せば読み直す。
 * 定期的には読まない）。課題の一覧を離れたら閉じる。
 * 第何時は、課題の一覧（class-assignments）の `standardSource` を標準課題の目録で引いて決める（課題の一覧と同じ）。
 * @param {object} params - inputs
 * @param {?string} params.sessionToken - 生徒のセッション
 * @param {?string} params.classroomId - いまの課題
 * @param {?object} params.classAssignments - class-assignments の応答（第何時と今日の課題に使う）
 * @param {boolean} params.active - 課題の一覧の画面にいる（離れたら閉じる）
 * @param {?{state: ?object, index: number}} [params.restored] - モーダルが閉じられずに作り直されたとき（#4271）の、
 *   前のふりかえりの中身（読みこんだ応答）と見ていた回。読みこみの途中だったときは読み直す
 * @returns {{reflection: ?{slides: Array<object>, isLoading: boolean, error: ?string}, open: Function,
 *   close: Function, retry: Function, state: ?object, initialIndex: number, setIndex: Function,
 *   currentIndex: Function}} 画面に渡すもの（閉じていれば reflection は null）と操作。
 *   state・initialIndex・setIndex・currentIndex は作り直しに備えて覚えるもの
 */
const useStudentReflection = ({ sessionToken, classroomId, classAssignments, active, restored = null }) => {
    const [state, setState] = useState(() =>
        restored && restored.state && !restored.state.isLoading ? restored.state : null,
    );
    // 見ている回（画面が作り直されても同じ回から見せる・#4271）。開き直したら最初から。ふりかえりの画面は
    // 出たときにだけこの値を読む（initialIndex）ので、描画のたびに状態を変えずに ref で持つ。
    const indexRef = useRef((restored && restored.state && restored.index) || 0);
    const setIndex = useCallback((index) => {
        indexRef.current = index;
    }, []);
    // 読みこみの途中で閉じた・開き直したときに、古い応答で上書きしない
    const requestRef = useRef(0);
    const assignments = useMemo(
        () => (classAssignments && Array.isArray(classAssignments.assignments) && classAssignments.assignments) || [],
        [classAssignments],
    );
    const standardIndex = useStandardIndex(!!state && assignments.some((a) => a && a.standardSource));

    const load = useCallback(async () => {
        if (!sessionToken || !classroomId) return;
        const id = ++requestRef.current;
        indexRef.current = 0;
        setState({ data: null, isLoading: true, error: null });
        try {
            const data = await classroomAPI.listMyClassSubmissions(sessionToken, classroomId);
            if (id !== requestRef.current) return;
            setState({ data, isLoading: false, error: null });
        } catch (err) {
            if (id !== requestRef.current) return;
            setState({ data: null, isLoading: false, error: reflectionErrorState(err) });
        }
    }, [sessionToken, classroomId]);

    const close = useCallback(() => {
        requestRef.current++;
        indexRef.current = 0;
        setState(null);
    }, []);

    // 作り直したときに読みこみの途中だったなら、読み直す（前の読みこみの答えは前のモーダルに届いて捨てられる）
    const restoredLoadingRef = useRef(!!(restored && restored.state && restored.state.isLoading));
    useEffect(() => {
        if (!restoredLoadingRef.current) return;
        restoredLoadingRef.current = false;
        load();
    }, [load]);

    useEffect(() => {
        if (!active && state) close();
    }, [active, state, close]);

    const reflection = useMemo(() => {
        if (!state) return null;
        const slides = state.data
            ? reflectionSlidesOf(state.data, {
                  now: Date.now(),
                  numberOf: standardTimeNumbers(assignments, standardIndex),
                  todayId: (classAssignments && classAssignments.todayAssignmentId) || null,
              })
            : [];
        return { slides, isLoading: state.isLoading, error: state.error };
    }, [state, assignments, standardIndex, classAssignments]);

    const currentIndex = useCallback(() => indexRef.current, []);

    return {
        reflection,
        open: load,
        close,
        retry: load,
        state,
        initialIndex: indexRef.current,
        setIndex,
        currentIndex,
    };
};

export default useStudentReflection;
