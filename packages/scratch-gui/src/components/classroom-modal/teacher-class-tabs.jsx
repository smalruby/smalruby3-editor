/**
 * The tabs inside a class: ［ストリーム］［授業］［いまの様子］［採点］ (#1956 Q3・#2989), with
 * ［⚙ クラスの設定］ at the right end of the row.
 *
 * The board (stream / classwork) and the grading screen are different phases,
 * but they show the same row so the teacher moves between them like tabs.
 * Which tab is selected and what a tab does is decided by the screen that
 * draws the row (the grading screen asks before leaving, #1948).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';
import ClassroomTab from './classroom-tab.jsx';

export const classTabMessages = defineMessages({
    stream: {
        defaultMessage: 'Stream',
        description: 'Tab of a class: the stream (announcements), like Google Classroom',
        id: 'gui.classroom.board.tabStream',
    },
    classwork: {
        defaultMessage: 'Classwork',
        description: 'Tab of a class: the assignment list, like Google Classroom',
        id: 'gui.classroom.board.tabClasswork',
    },
    now: {
        defaultMessage: 'Now',
        description: 'Tab of a class: which assignment each seat has open now (EPIC #2704)',
        id: 'gui.classroom.board.tabNow',
    },
    grading: {
        defaultMessage: 'Grading',
        description: 'Tab of a class: the grading screen (grade book), like Google Classroom',
        id: 'gui.classroom.board.tabGrading',
    },
    settings: {
        defaultMessage: 'Class settings',
        description: 'Button at the right of the class tabs that opens the class settings',
        id: 'gui.classroom.board.classSettings',
    },
});

const TAB_ORDER = ['stream', 'classwork', 'now', 'grading'];

const TeacherClassTabs = ({ end, selected, showGrading = true, showNow = false, onOpenSettings, onSelect }) => {
    const handleClick = useCallback(
        (event) => {
            const tab = event.currentTarget.dataset.tab;
            if (tab !== selected) onSelect(tab);
        },
        [selected, onSelect],
    );
    const tabs = TAB_ORDER.filter((tab) => (tab !== 'grading' || showGrading) && (tab !== 'now' || showNow));
    // ［⚙ クラスの設定］ is a button, not a tab: it sits in the same row but outside the
    // tablist, so the arrow keys and screen readers see only the tabs (#1958 Q3).
    return (
        <div className={styles.classTabsRow}>
            <div className={styles.tabList} data-testid="classroom-class-tabs" role="tablist">
                {tabs.map((tab) => (
                    <ClassroomTab
                        key={tab}
                        dataTab={tab}
                        dataTestId={`classroom-board-tab-${tab}`}
                        selected={selected === tab}
                        onClick={handleClick}
                    >
                        <FormattedMessage {...classTabMessages[tab]} />
                    </ClassroomTab>
                ))}
            </div>
            {/* 採点のタブでは、ここに説明の 1 行を置く（#1962・タブの下の行を使わず表を広げる）。 */}
            {end ? <span className={classNames(styles.tabListEnd, styles.tabListEndText)}>{end}</span> : null}
            {onOpenSettings ? (
                <span className={styles.tabListEnd}>
                    <ClassroomButton
                        dataTestId="classroom-board-class-settings"
                        variant="text"
                        onClick={onOpenSettings}
                    >
                        <span aria-hidden="true">{'⚙'}</span>
                        <FormattedMessage {...classTabMessages.settings} />
                    </ClassroomButton>
                </span>
            ) : null}
        </div>
    );
};

TeacherClassTabs.propTypes = {
    /** 行の右端に置くもの（採点の説明の 1 行など）。長いときは 1 行で切る。 */
    end: PropTypes.node,
    selected: PropTypes.oneOf(TAB_ORDER).isRequired,
    /** ［採点］を出すか（採点の機能が無いときは出さない）。 */
    showGrading: PropTypes.bool,
    /** ［いまの様子］を出すか（#2989。読み込みの関数が無いときは出さない）。 */
    showNow: PropTypes.bool,
    /** ［⚙ クラスの設定］。渡さなければ出さない（採点のタブ）。 */
    onOpenSettings: PropTypes.func,
    /** 選んだタブ（`'stream'` / `'classwork'` / `'now'` / `'grading'`）で呼ぶ。 */
    onSelect: PropTypes.func.isRequired,
};

export default TeacherClassTabs;
