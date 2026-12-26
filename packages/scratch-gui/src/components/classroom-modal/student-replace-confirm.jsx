/**
 * 課題からスターター・提出物を開いて、保存していないいまの作品を置きかえる前の確認（#4659）。
 * クラスのモーダルが開いているので、もう 1 つモーダルを重ねず、押したボタンの並びの代わりに出す
 * （docs/design-system/components/confirm.md の「モーダルの中の確かめる知らせ」）。
 */
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import ConfirmNotice from '../confirm-notice/confirm-notice.jsx';

const messages = defineMessages({
    starter: {
        defaultMessage: 'Open the assignment starter project? Your current project will be replaced.',
        description: 'Confirm notice before the starter project replaces an edited project',
        id: 'gui.classroom.studentAssignment.overwriteConfirm',
    },
    previous: {
        defaultMessage: "Open last time's submitted project? Your current project will be replaced.",
        description: 'Confirm notice before the previous assignment submission replaces an edited project',
        id: 'gui.classroom.continueChoice.confirmPrevious',
    },
    current: {
        defaultMessage: 'Open the project you submitted for this assignment? Your current project will be replaced.',
        description: "Confirm notice before this assignment's own submission replaces an edited project",
        id: 'gui.classroom.continueChoice.confirmCurrent',
    },
    confirm: {
        defaultMessage: 'Replace and open',
        description: 'Button that opens the starter or submitted project and replaces the project being edited',
        id: 'gui.classroom.studentAssignment.overwriteOk',
    },
});

/**
 * @param {object} props - component props
 * @param {string} props.kind - 開くもの（starter / previous / current）
 * @param {Function} props.onCancel - ［やめる］・Esc
 * @param {Function} props.onConfirm - ［置きかえて開く］
 * @returns {React.ReactElement} the notice
 */
const StudentReplaceConfirm = ({ kind, onCancel, onConfirm }) => (
    <ConfirmNotice
        confirmLabel={<FormattedMessage {...messages.confirm} />}
        testId="classroom-replace-confirm"
        onCancel={onCancel}
        onConfirm={onConfirm}
    >
        <FormattedMessage {...messages[kind]} />
    </ConfirmNotice>
);

StudentReplaceConfirm.propTypes = {
    kind: PropTypes.oneOf(['starter', 'previous', 'current']).isRequired,
    onCancel: PropTypes.func.isRequired,
    onConfirm: PropTypes.func.isRequired,
};

export default StudentReplaceConfirm;
