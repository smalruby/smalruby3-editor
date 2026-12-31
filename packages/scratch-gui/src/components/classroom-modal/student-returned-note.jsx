import PropTypes from 'prop-types';
import React from 'react';
import { StatusBadge } from './student-class-assignments.jsx';
import StudentTeacherNote from './student-teacher-note.jsx';

/**
 * 移った先・番号を選んで入った課題が返却済みであることと、先生のコメント（#5302・#5593）。形はおかえりなさいの「先生から」と同じ。
 * @param {object} props - component props
 * @param {boolean} [props.badge] - 「返却」の札を付ける（ストリームの課題の行には、もう札がある）
 * @param {?string} props.teacherComment - 先生のコメント
 * @returns {?React.ReactElement} the note
 */
const StudentReturnedNote = ({ badge = true, teacherComment = null }) => {
    if (teacherComment) {
        return (
            <StudentTeacherNote
                compact
                context={badge ? <StatusBadge status="returned" /> : null}
                dataTestId="classroom-returned-note"
                text={teacherComment}
            />
        );
    }
    return badge ? (
        <div data-testid="classroom-returned-note">
            <StatusBadge status="returned" />
        </div>
    ) : null;
};

StudentReturnedNote.propTypes = {
    badge: PropTypes.bool,
    teacherComment: PropTypes.string,
};

export default StudentReturnedNote;
