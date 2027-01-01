// 答えを書く問題のお知らせの文（lib/alerts/index.jsx の lessonBlanksFilled・lessonNeedsLargerScreen・
// lessonScreenShrunk）。
import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import { answerMessage } from './answer-messages';

const AnswerNotice = ({ message }) => {
    const intl = useIntl();
    return <span data-testid={`lesson-notice-${message}`}>{intl.formatMessage(answerMessage(message))}</span>;
};

AnswerNotice.propTypes = {
    // 文のキー（answer.locale.js の `gui.lessons.answer.` の後ろ）
    message: PropTypes.string.isRequired,
};

export default AnswerNotice;
