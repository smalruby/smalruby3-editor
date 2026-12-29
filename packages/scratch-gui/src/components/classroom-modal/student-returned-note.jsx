import PropTypes from 'prop-types';
import React from 'react';
import { StatusBadge } from './student-class-assignments.jsx';
import StudentTeacherNote from './student-teacher-note.jsx';

/**
 * 移った先の課題が返却済みであることと、先生のコメント（#5302）。形はおかえりなさいの「先生から」と同じ。
 * @param {object} props - component props
 * @param {?string} props.teacherComment - 先生のコメント（無ければ札だけ）
 * @returns {React.ReactElement} the note
 */
const StudentReturnedNote = ({ teacherComment = null }) =>
    teacherComment ? (
        <StudentTeacherNote
            compact
            context={<StatusBadge status="returned" />}
            dataTestId="classroom-returned-note"
            text={teacherComment}
        />
    ) : (
        <div data-testid="classroom-returned-note">
            <StatusBadge status="returned" />
        </div>
    );

StudentReturnedNote.propTypes = {
    teacherComment: PropTypes.string,
};

export default StudentReturnedNote;
