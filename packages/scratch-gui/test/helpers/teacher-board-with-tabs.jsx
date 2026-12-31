import PropTypes from 'prop-types';
import React, { useCallback, useRef, useState } from 'react';
import TeacherAssignmentBoard from '../../src/components/classroom-modal/teacher-assignment-board.jsx';
import TeacherClassTabs from '../../src/components/classroom-modal/teacher-class-tabs.jsx';
import useClassWork from '../../src/containers/use-class-work.js';

/**
 * The board with the class tabs above it, joined as `ClassroomTeacherModal` does on a narrow
 * window (#5832): the board itself does not draw the tabs, it is moved by them.
 * @param {object} props - the props of `TeacherAssignmentBoard`
 * @returns {React.ReactElement} the board with its tabs
 */
const TeacherBoardWithTabs = (props) => {
    const { group, initialTab, onLoadGroupPresence, onShowGrading, onTabChange, onUpdateGroup } = props;
    const navRef = useRef(null);
    const [tab, setTab] = useState(initialTab || 'stream');
    const [{ place }, setPlace] = useState({ place: null });
    const classWork = useClassWork(group.groupId);
    const handleTabChange = useCallback(
        (next) => {
            setTab(next);
            if (onTabChange) onTabChange(next);
        },
        [onTabChange],
    );
    const handleSelect = useCallback((next) => navRef.current.selectTab(next), []);
    const handleOpenSettings = useCallback(() => navRef.current.openSettings(), []);
    const selected = place ? 'classwork' : tab;
    return (
        <TeacherAssignmentBoard
            {...props}
            classWork={classWork}
            navRef={navRef}
            tabs={
                <TeacherClassTabs
                    atTop={!place}
                    disabled={!!classWork.running}
                    selected={place === 'settings' ? null : selected}
                    showGrading={!!onShowGrading}
                    showNow={!!onLoadGroupPresence}
                    onOpenSettings={onUpdateGroup && !place ? handleOpenSettings : null}
                    onSelect={handleSelect}
                />
            }
            onPlaceChange={setPlace}
            onTabChange={handleTabChange}
        />
    );
};

TeacherBoardWithTabs.propTypes = {
    group: PropTypes.object.isRequired,
    initialTab: PropTypes.string,
    onLoadGroupPresence: PropTypes.func,
    onShowGrading: PropTypes.func,
    onTabChange: PropTypes.func,
    onUpdateGroup: PropTypes.func,
};

export default TeacherBoardWithTabs;
