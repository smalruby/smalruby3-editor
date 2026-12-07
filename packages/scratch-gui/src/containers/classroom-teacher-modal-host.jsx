import React from 'react';
import { useSelector } from 'react-redux';
import { shouldMountTeacherModal } from '../lib/classroom-teacher-work.js';
import ClassroomTeacherModal from './classroom-teacher-modal.jsx';

/**
 * Keeps the teacher's class management mounted after its first open (#1990).
 *
 * Opening a work closes the modal; unmounting it then would drop the class,
 * assignment, tab, seat and the grading drafts. So once opened, the container
 * stays mounted (hidden), and opening it again shows the same screen. Only a
 * logout on purpose unmounts it while hidden, so the next login starts fresh.
 * An expired login keeps it: the teacher logs in again in it and finds the
 * drafts. It is not mounted before the first open, so nothing is fetched for a
 * page where class management is never opened.
 *
 * Whether it was opened is `teacherModalOpened` in the reducer, the same value
 * the teacher menu reads to offer「クラス管理に戻る」(#3220): one source, so the
 * menu offers it exactly while the hidden screen is kept here.
 * @returns {React.ReactElement|null} the (maybe hidden) class management
 */
const ClassroomTeacherModalHost = () => {
    const visible = useSelector((state) => !!state.scratchGui.classroom.teacherModalVisible);
    const opened = useSelector((state) => !!state.scratchGui.classroom.teacherModalOpened);

    if (!shouldMountTeacherModal({ visible, opened })) return null;
    return <ClassroomTeacherModal visible={visible} />;
};

export default ClassroomTeacherModalHost;
