import { useEffect } from 'react';
import { useDispatch, useStore } from 'react-redux';
import { switchConfirmNeeded } from '../lib/classroom-class-assignments.js';
import { listenClassLeft } from '../lib/classroom-leave-signal.js';
import { workMarkOf } from '../lib/classroom-open-work.js';
import { isUnchangedSinceSubmit } from '../lib/classroom-unsent-changes.js';
import { showAlertWithTimeout } from '../reducers/alerts.js';
import {
    CLASSROOM_SESSION_STORAGE_KEY,
    clearClassroomSession,
    closeClassroomModal,
    setStudentWork,
} from '../reducers/classroom.js';

const readStoredSession = () => {
    try {
        return window.localStorage.getItem(CLASSROOM_SESSION_STORAGE_KEY);
    } catch {
        return null;
    }
};

/**
 * ほかのタブで席を空けたら（「クラスから出る」など・classroom-leave-signal.js）、このタブもクラスから出る（EPIC #5514・共用の PC）。
 * クラスの画面（ふりかえりを含む）を閉じ、編集中の作品は残す。まだ出していない変更があれば、保存できることを知らせる。
 * @returns {null} 何も描かない
 */
const ClassroomLeaveWatcher = () => {
    const dispatch = useDispatch();
    const store = useStore();
    useEffect(
        () =>
            listenClassLeft(() => {
                const { classroom, projectChanged, rubyCode, vm } = store.getState().scratchGui;
                if (!classroom?.sessionToken) return;
                const unsent =
                    rubyCode?.modified ||
                    switchConfirmNeeded({
                        projectChanged,
                        unchangedSinceSubmit: isUnchangedSinceSubmit(vm, classroom.submittedWorkMark),
                    });
                // 出たタブはセッションを消してから知らせる。いま残っているのが別のセッションなら、そのあとに入った
                // 次の生徒のものなので、このタブの片づけで消さない。
                const stored = readStoredSession();
                // 残した作品を、次に入った生徒のふりかえりに「いま作っている作品」として出さない
                dispatch(setStudentWork({ mark: workMarkOf(vm) }));
                dispatch(clearClassroomSession());
                if (stored && !stored.includes(classroom.sessionToken)) {
                    window.localStorage.setItem(CLASSROOM_SESSION_STORAGE_KEY, stored);
                }
                dispatch(closeClassroomModal());
                if (unsent) showAlertWithTimeout(dispatch, 'classroomLeftInAnotherTab');
            }),
        [dispatch, store],
    );
    return null;
};

export default ClassroomLeaveWatcher;
