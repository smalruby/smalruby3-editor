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
 * @returns {{reflection: ?{slides: Array<object>, isLoading: boolean, error: ?string}, open: Function,
 *   close: Function, retry: Function}} 画面に渡すもの（閉じていれば reflection は null）と操作
 */
const useStudentReflection = ({ sessionToken, classroomId, classAssignments, active }) => {
    const [state, setState] = useState(null);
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
        setState(null);
    }, []);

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

    return { reflection, open: load, close, retry: load };
};

export default useStudentReflection;
