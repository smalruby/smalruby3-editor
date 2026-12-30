// 答えを書く問題のあいだに、使えないタブを押したときのお知らせの文（lib/alerts/index.jsx の lessonTabLocked）。
// 使えるタブの名前は、問題のデータ（`limits.tabs`）から作る。
import React, { useState } from 'react';
import { useIntl } from 'react-intl';
import { getLessonProgram } from '../../lib/lessons/answer-problems/lesson-program';
import { answerMessage } from './answer-messages';

const TabLockedMessage = () => {
    const intl = useIntl();
    const t = (key, params) => intl.formatMessage(answerMessage(key), params);
    // お知らせが出ているあいだにレッスンが替わっても、押したときの文のままにする
    const [allowed] = useState(() => {
        const lesson = getLessonProgram();
        return lesson ? lesson.limits.tabs : [];
    });
    const tabs = allowed.map((name) => t(`tab.${name}`)).join(t('tabAnd'));
    return <span data-testid="lesson-tab-locked-alert">{t('tabLocked', { tabs })}</span>;
};

export default TabLockedMessage;
