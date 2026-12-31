import { useCallback, useRef, useState } from 'react';
import { useIntl } from 'react-intl';
import { useDispatch, useSelector } from 'react-redux';
import { DEFAULT_TITLE_MESSAGE, workNameOf } from '../lib/classroom-work-name.js';
import { setStudentWorkName } from '../reducers/classroom.js';
import { setProjectTitle } from '../reducers/project-title';

/**
 * 提出する作品の名前（EPIC #5545）。提出の確認の画面の欄と、ふりかえりからの提出の両方で使う。
 * @param {object} classroomState - Redux classroom state
 * @returns {{workName: {name: string, written: boolean}, fieldValue: string, handleChange: Function,
 *   handleLeave: Function, showTitle: Function, startWork: Function}} workName は送る名前、fieldValue は欄に出す文字。
 *   showTitle は、課題が替わったときに上の帯の題名を合わせる。startWork は、作品が替わったときに名前から始める
 */
const useStudentWorkName = (classroomState) => {
    const dispatch = useDispatch();
    const intl = useIntl();
    const messagesByLocale = useSelector((state) => state.locales?.messagesByLocale);
    const nameOf = (written, assignmentName) =>
        workNameOf({
            written,
            assignmentName,
            defaultName: intl.formatMessage(DEFAULT_TITLE_MESSAGE),
            messagesByLocale,
        });
    const workName = nameOf(classroomState.studentWorkName?.name, classroomState.assignmentName);

    // 欄で書いている途中の文字（空にしているあいだに、課題名へ戻さないため）。書いていなければ null
    const [draft, setDraft] = useState(null);

    // 非同期の処理の途中や、画面が閉じるときに呼ばれても、いまの値で動く
    const latestRef = useRef(null);
    latestRef.current = { draft, joined: !!classroomState.sessionToken, nameOf, workName };

    // 書くたびに覚える。Esc で閉じても・提出に失敗しても、書いた名前が残る
    const handleChange = useCallback(
        (text) => {
            setDraft(text);
            dispatch(setStudentWorkName(text));
        },
        [dispatch],
    );
    const handleLeave = useCallback(() => {
        const { draft: typed, joined, workName: current } = latestRef.current;
        if (typed === null) return;
        setDraft(null);
        // 書いている途中に、ほかのタブでクラスから出た: 名前は消えている。作品と題名は、そのまま残す
        if (joined || current.written) dispatch(setProjectTitle(current.name));
    }, [dispatch]);

    const showTitle = useCallback(
        (written, assignmentName) => {
            const title = latestRef.current.nameOf(written, assignmentName);
            if (title.written || assignmentName) dispatch(setProjectTitle(title.name));
        },
        [dispatch],
    );
    const startWork = useCallback(
        (written, assignmentName) => {
            dispatch(setStudentWorkName(written));
            showTitle(written, assignmentName);
        },
        [dispatch, showTitle],
    );

    return { workName, fieldValue: draft ?? workName.name, handleChange, handleLeave, showTitle, startWork };
};

export default useStudentWorkName;
