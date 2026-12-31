/**
 * 参加した直後・課題を移った直後の、先生からのコメント（参加の完了と課題パネル）。前回の課題のコメントと、
 * この課題の返却（#5302・#5593）を 1 つの行に並べる。縦に積むと、1300x600 で主ボタンが画面の外に出るため。
 */
import PropTypes from 'prop-types';
import React from 'react';
import StudentPreviousComment from './student-previous-comment.jsx';
import styles from './student-screen-parts.css';

/**
 * @param {object} props - component props
 * @param {?object} props.previousComment - {assignmentName, teacherComment} of the earlier assignment
 * @param {?React.ReactNode} props.returnedNote - the return of this assignment (StudentReturnedNote)
 * @returns {?React.ReactElement} the notes
 */
const StudentJoinedNotes = ({ previousComment = null, returnedNote = null }) => {
    if (!returnedNote) return <StudentPreviousComment previousComment={previousComment} />;
    return (
        <div className={styles.joinedNotes} data-testid="classroom-joined-notes">
            <StudentPreviousComment compact previousComment={previousComment} />
            {returnedNote}
        </div>
    );
};

StudentJoinedNotes.propTypes = {
    previousComment: PropTypes.object,
    returnedNote: PropTypes.node,
};

export default StudentJoinedNotes;
