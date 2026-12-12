// ヒントの吹き出しの中に、ブロックの絵と同じプログラムの Ruby（チャレンジの `steps[].ruby`）を出す。
// Ruby のコースで、ブロックと Ruby を見比べながら読むため（docs/lessons/design.md の「Ruby のコース」）。
// 1 行ずつ要素にして字下げを残す（文字として出すので、Ruby の中の記号は HTML にならない）。
import PropTypes from 'prop-types';
import React from 'react';
import styles from './lesson-hint.css';

/**
 * Ruby を行に分ける。最後の改行のあとの空の行は入れない。
 * @param {string} ruby - Ruby のプログラム。
 * @returns {Array<string>} 行。
 */
export const rubyLines = (ruby) => {
    if (typeof ruby !== 'string' || ruby === '') return [];
    const lines = ruby.replace(/\r\n?/g, '\n').split('\n');
    if (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    return lines;
};

const LessonHintRuby = ({ ruby }) => (
    <pre className={styles.ruby} data-testid="lesson-hint-ruby" translate="no">
        {rubyLines(ruby).map((line, i) => (
            <code key={i} className={styles.rubyLine} data-testid="lesson-hint-ruby-line">
                {line}
            </code>
        ))}
    </pre>
);

LessonHintRuby.propTypes = {
    ruby: PropTypes.string.isRequired,
};

export default LessonHintRuby;
