/**
 * The tabs inside a class: ［ストリーム］［授業］［いまの様子］［採点］ (#1956 Q3・#2989), with
 * ［⚙ クラスの設定］ at the right end.
 *
 * They are drawn once, by `ClassroomTeacherModal`, on every screen of a class (#5832):
 * in the purple header, or in a row above the screen on a window narrower than 1024px.
 * Which tab is selected and what a tab does is decided there (it asks before leaving
 * work that would be lost, #1948・#5831).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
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

const TeacherClassTabs = ({
    afterTabsRef,
    atTop = true,
    disabled = false,
    end,
    inHeader = false,
    selected,
    showGrading = true,
    showNow = false,
    onOpenSettings,
    onSelect,
}) => {
    const intl = useIntl();
    const handleClick = useCallback(
        (event) => {
            const tab = event.currentTarget.dataset.tab;
            if (tab !== selected || !atTop) onSelect(tab);
        },
        [selected, atTop, onSelect],
    );
    const tabs = TAB_ORDER.filter((tab) => (tab !== 'grading' || showGrading) && (tab !== 'now' || showNow));
    const settingsLabel = intl.formatMessage(classTabMessages.settings);
    // ［⚙ クラスの設定］ is a button, not a tab: it sits in the same row but outside the
    // tablist, so the arrow keys and screen readers see only the tabs (#1958 Q3).
    return (
        <div className={inHeader ? styles.classTabsHeader : styles.classTabsRow}>
            <div
                className={inHeader ? styles.tabListOnPrimary : styles.tabList}
                data-testid="classroom-class-tabs"
                role="tablist"
            >
                {tabs.map((tab, index) => (
                    <ClassroomTab
                        key={tab}
                        dataTab={tab}
                        dataTestId={`classroom-board-tab-${tab}`}
                        disabled={disabled}
                        focusable={!selected && index === 0}
                        onPrimary={inHeader}
                        selected={selected === tab}
                        onClick={handleClick}
                    >
                        <FormattedMessage {...classTabMessages[tab]} />
                    </ClassroomTab>
                ))}
            </div>
            {inHeader ? <div className={styles.classTabsAfter} ref={afterTabsRef} /> : null}
            {/* 1023px 以下の採点では、ここに説明の 1 行を置く（#1962・タブの下の行を使わず表を広げる）。 */}
            {end ? <span className={classNames(styles.tabListEnd, styles.tabListEndText)}>{end}</span> : null}
            {onOpenSettings && inHeader ? (
                <button
                    aria-label={settingsLabel}
                    className={styles.classSettingsOnPrimary}
                    data-testid="classroom-board-class-settings"
                    title={settingsLabel}
                    type="button"
                    onClick={onOpenSettings}
                >
                    <span aria-hidden="true">{'⚙'}</span>
                    <span className={styles.classSettingsOnPrimaryText}>{settingsLabel}</span>
                </button>
            ) : null}
            {onOpenSettings && !inHeader ? (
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
    /** 紫の帯で、タブの右の場所を受け取る（`useState` の setter）。押せる「いまいる所」を置く。 */
    afterTabsRef: PropTypes.func,
    /** 選ばれたタブの先頭の画面か。違うとき（課題・作成の画面など）は、選ばれたタブも押せる。 */
    atTop: PropTypes.bool,
    /** 全部のタブを押せなくする（標準課題を作っているあいだなど）。 */
    disabled: PropTypes.bool,
    /** 行の右端に置くもの（採点の説明の 1 行など）。長いときは 1 行で切る。 */
    end: PropTypes.node,
    /** 紫の帯の中の形にする。渡さなければ、本文の上の行の形。 */
    inHeader: PropTypes.bool,
    /** いまのタブ。どのタブの画面でもないとき（クラスの設定）は渡さない。 */
    selected: PropTypes.oneOf(TAB_ORDER),
    /** ［採点］を出すか（採点の機能が無いときは出さない）。 */
    showGrading: PropTypes.bool,
    /** ［いまの様子］を出すか（#2989。読み込みの関数が無いときは出さない）。 */
    showNow: PropTypes.bool,
    /** ［⚙ クラスの設定］。渡さなければ出さない（採点・課題など）。 */
    onOpenSettings: PropTypes.func,
    /** 押したタブ（`'stream'` / `'classwork'` / `'now'` / `'grading'`）で呼ぶ。 */
    onSelect: PropTypes.func.isRequired,
};

export default TeacherClassTabs;
