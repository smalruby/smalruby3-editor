import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import styles from './controls.css';

const messages = defineMessages({
    answer: {
        id: 'gui.play.answer',
        defaultMessage: 'Answer',
        description: 'Name of the field for the answer when the question of a shared work has no words',
    },
});

/**
 * 質問に答える欄。はじめはステージの下のボタンだけを出し、押すと、質問の文と欄を画面の上に並べる
 * （文字盤は画面の下に出る）。
 * @param {object} props - props。
 * @param {string} props.question - 質問の文。
 * @param {Function} props.onAnswer - 答えを受け取る。
 * @returns {React.ReactElement} 欄。
 */
const AnswerBar = ({ question, onAnswer }) => {
    const intl = useIntl();
    const [open, setOpen] = useState(false);
    const [text, setText] = useState('');
    const formRef = useRef(null);
    const inputRef = useRef(null);

    const handleOpen = useCallback(() => {
        // iOS は、押したその場で focus() したときだけ文字盤を出すので、すぐに描く
        flushSync(() => setOpen(true));
        inputRef.current.focus();
    }, []);
    const handleChange = useCallback((e) => setText(e.target.value), []);
    const handleSubmit = useCallback(
        (e) => {
            e.preventDefault();
            onAnswer(text);
        },
        [onAnswer, text],
    );

    // 欄の外に触ったら、ステージを見られるように、ボタンに戻す（書きかけは残す）
    useEffect(() => {
        if (!open) return () => {};
        const closeOutside = (e) => {
            if (!formRef.current.contains(e.target)) setOpen(false);
        };
        document.addEventListener('pointerdown', closeOutside);
        return () => document.removeEventListener('pointerdown', closeOutside);
    }, [open]);

    if (!open) {
        return (
            <button className={styles.openAnswer} data-testid="play-answer-open" type="button" onClick={handleOpen}>
                {question ? <span className={styles.openAnswerQuestion}>{question}</span> : null}
                <span className={styles.openAnswerAction}>
                    {question ? ' — ' : null}
                    <FormattedMessage
                        defaultMessage="Tap to answer"
                        description="Button that opens the field for the answer to the question of a shared work"
                        id="gui.play.tapToAnswer"
                    />
                </span>
            </button>
        );
    }
    return (
        <form className={styles.answer} data-testid="play-answer" ref={formRef} onSubmit={handleSubmit}>
            {question ? <p className={styles.answerQuestion}>{question}</p> : null}
            <div className={styles.answerRow}>
                <input
                    aria-label={question || intl.formatMessage(messages.answer)}
                    autoComplete="off"
                    className={styles.answerInput}
                    data-testid="play-answer-input"
                    enterKeyHint="send"
                    ref={inputRef}
                    type="text"
                    value={text}
                    onChange={handleChange}
                />
                <button className={styles.answerSubmit} data-testid="play-answer-submit" type="submit">
                    <FormattedMessage
                        defaultMessage="Send"
                        description="Button that sends the answer to the question of a shared work"
                        id="gui.play.sendAnswer"
                    />
                </button>
            </div>
        </form>
    );
};

AnswerBar.propTypes = {
    question: PropTypes.string.isRequired,
    onAnswer: PropTypes.func.isRequired,
};

export default AnswerBar;
