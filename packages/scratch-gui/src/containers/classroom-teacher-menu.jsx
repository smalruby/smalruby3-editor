import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import ClassroomTeacherMenuComponent from '../components/classroom-teacher-menu/classroom-teacher-menu.jsx';
import {
    clearTeacherSession,
    decideTeacherRestore,
    loadTeacherSession,
    teacherLoginsEnded,
    teacherMenuItems,
} from '../lib/classroom-teacher-session.js';
import { getUrlParams } from '../lib/url-params.js';
import {
    clearTeacherSelection,
    closeTeacherModal,
    openTeacherKickList,
    openTeacherModal,
    openTeacherPanel,
    requestTeacherNavigation,
    setTeacherLastSelection,
    setTeacherLoggedIn,
    setTeacherUnreadCount,
    teacherLoggedOut,
} from '../reducers/classroom.js';
import {
    getCachedTeacherIdToken,
    logoutCachedTeacher,
    restoreTeacherLogin,
    setCachedTeacherIdToken,
} from './use-teacher-auth.js';
import { loadDailyNotifications } from './use-teacher-notifications.js';

/**
 * Teacher "クラス管理" menu for the menu bar (#1199).
 *
 * Mounted for the whole page lifetime (unlike the teacher modal), so it also
 * owns bringing the teacher login back after a reload: `?devlogin=` from the
 * URL the page was opened with (it is removed from the address bar after
 * reading, so a later reload needs it again), otherwise the provider's silent
 * re-authentication when a previous login was persisted. Renders nothing while no teacher is logged in.
 * @param {object} props - component props
 * @param {string} props.className - class of the menu bar button
 * @param {string} props.activeClassName - class added while the menu is open
 * @param {string} props.menuClassName - class of the dropdown wrapper
 * @param {string} props.place - dropdown placement ('left' | 'right')
 * @returns {React.ReactElement|null} the menu, or null when logged out
 */
const ClassroomTeacherMenu = ({ className, activeClassName, menuClassName, place }) => {
    const dispatch = useDispatch();
    const loggedIn = useSelector((state) => state.scratchGui.classroom.teacherLoggedIn);
    const unreadCount = useSelector((state) => state.scratchGui.classroom.teacherUnreadCount);
    const lastSelection = useSelector((state) => state.scratchGui.classroom.teacherLastSelection);
    const kickRequestCount = useSelector((state) => (state.scratchGui.classroom.teacherKickRequests || []).length);
    const hasUnsavedWork = useSelector((state) => !!state.scratchGui.classroom.teacherHasUnsavedWork);
    // 「← エディタに戻る」hid class management (#3220): offer the way back to the same screen.
    const canResume = useSelector(
        (state) => !!state.scratchGui.classroom.teacherModalOpened && !state.scratchGui.classroom.teacherModalVisible,
    );
    const [open, setOpen] = useState(false);

    useEffect(() => {
        const strategy = decideTeacherRestore({
            session: loadTeacherSession(),
            cachedToken: getCachedTeacherIdToken(),
            devlogin: getUrlParams().devlogin,
        });
        if (strategy === 'none') {
            // Nobody is logged in: what is left of a teacher who logged out before the logout cleared it (#5461) goes now.
            if (!getCachedTeacherIdToken()) clearTeacherSession();
            return () => {};
        }
        let cancelled = false;
        (async () => {
            let token = null;
            if (strategy === 'devlogin') {
                token = getUrlParams().devlogin;
                setCachedTeacherIdToken(token);
            } else {
                token = await restoreTeacherLogin(loadTeacherSession().provider);
            }
            if (cancelled) return;
            if (!token) {
                // The persisted record is gone; drop the last assignment read
                // from it at startup so the next teacher to log in on this
                // browser is not offered someone else's "前に開いた課題を開く".
                dispatch(setTeacherLastSelection(null));
                return;
            }
            dispatch(setTeacherLoggedIn(true));
            const ended = teacherLoginsEnded();
            try {
                const { unreadCount: unread } = await loadDailyNotifications(token);
                if (!cancelled && ended === teacherLoginsEnded()) dispatch(setTeacherUnreadCount(unread));
            } catch {
                // The badge is a hint only; the modal fetches again when opened.
            }
        })();
        return () => {
            cancelled = true;
        };
    }, [dispatch]);

    const handleOpen = useCallback(() => setOpen(true), []);
    const handleRequestClose = useCallback(() => setOpen(false), []);

    const handleSelect = useCallback(
        (id) => {
            setOpen(false);
            if (id === 'resume') {
                // The hidden screen as it was: no jump (ClassroomTeacherModal puts the focus back).
                dispatch(openTeacherModal());
                return;
            }
            if (id === 'kick-requests') {
                // Pending kick requests open as a list at the bottom (#1200),
                // without opening the class management modal.
                dispatch(openTeacherKickList());
                return;
            }
            if (id === 'status-panel') {
                // A floating panel over the editor, not the full-screen modal (#1203).
                dispatch(openTeacherPanel());
                return;
            }
            if (id === 'logout') {
                if (hasUnsavedWork) {
                    // Class management (maybe hidden behind an opened work, #1990) holds grades
                    // not exported or comments not returned: open it and ask there first.
                    dispatch(requestTeacherNavigation('logout'));
                    return;
                }
                logoutCachedTeacher();
                dispatch(closeTeacherModal());
                dispatch(clearTeacherSelection());
                dispatch(setTeacherLoggedIn(false));
                dispatch(teacherLoggedOut());
                return;
            }
            dispatch(requestTeacherNavigation(id));
        },
        [dispatch, hasUnsavedWork],
    );

    if (!loggedIn) return null;

    return (
        <ClassroomTeacherMenuComponent
            activeClassName={activeClassName}
            className={className}
            items={teacherMenuItems({
                lastClassroomId: lastSelection && lastSelection.classroomId,
                unreadCount,
                kickRequestCount,
                canResume,
            })}
            menuClassName={menuClassName}
            open={open}
            place={place}
            onOpen={handleOpen}
            onRequestClose={handleRequestClose}
            onSelect={handleSelect}
        />
    );
};

ClassroomTeacherMenu.propTypes = {
    activeClassName: PropTypes.string,
    className: PropTypes.string,
    menuClassName: PropTypes.string,
    place: PropTypes.oneOf(['left', 'right']),
};

export default ClassroomTeacherMenu;
