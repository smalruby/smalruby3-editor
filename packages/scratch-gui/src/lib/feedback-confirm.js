// 「?」のメニューの「フィードバックを送信」（#3118）。外のサイト（Google フォーム）へ出る前に確かめてから、新しいタブで開く。
import { defineMessages } from 'react-intl';
import { askConfirm } from './confirm-dialog';
import { FEEDBACK_FORM_URL } from './feedback-form';

const messages = defineMessages({
    title: {
        id: 'gui.feedbackConfirm.title',
        defaultMessage: 'Send feedback',
        description: 'Title of the dialog shown before the feedback form opens',
    },
    body: {
        id: 'gui.feedbackConfirm.body',
        defaultMessage: 'The form to send your feedback on Smalruby (Google Forms) opens in a new tab.',
        description: 'Body of the dialog shown before the feedback form opens',
    },
    confirm: {
        id: 'gui.feedbackConfirm.confirm',
        defaultMessage: 'Open the form',
        description: 'Button that opens the feedback form in a new tab',
    },
});

/**
 * 確かめてから、フィードバックのフォームを新しいタブで開く。
 * @returns {Promise<void>} 開いた・やめたら解決する。
 */
const openFeedbackFormAfterConfirm = async () => {
    if (!(await askConfirm(messages))) return;
    window.open(`${FEEDBACK_FORM_URL}?usp=dialog`, '_blank', 'noopener,noreferrer');
};

export { openFeedbackFormAfterConfirm };
