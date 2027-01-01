/**
 * The purple header of class management (#1956 Q2):
 * 「← エディタに戻る｜クラス管理 › クラス名 › 課題名」, the bell and the avatar.
 *
 * On the screens of a class, its tabs follow the class (#5832・`TeacherClassTabs`).
 *
 * The path is not drawn here: each screen draws its own path with
 * `TeacherBreadcrumbs`, which is carried into `slotRef` by a portal. Until a
 * screen draws one (the login screen), 「クラス管理」 alone is shown.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { defineMessages, useIntl, FormattedMessage } from 'react-intl';
import backIcon from '../../lib/assets/icon--back.svg';
import { breadcrumbMessages } from '../classroom-modal/teacher-breadcrumbs.jsx';
import styles from './classroom-teacher-modal.css';

const messages = defineMessages({
    backToEditor: {
        defaultMessage: 'Back to the editor',
        description: 'Button at the left of the class management header that closes it and returns to the editor',
        id: 'gui.classroom.management.backToEditor',
    },
});

const TeacherHeader = ({ children, slotRef, tabs = null, onBackToEditor }) => {
    const intl = useIntl();
    const backLabel = intl.formatMessage(messages.backToEditor);
    return (
        <header className={styles.header} data-testid="classroom-teacher-header">
            <button
                aria-label={backLabel}
                className={styles.backButton}
                data-testid="classroom-teacher-back-to-editor"
                title={backLabel}
                type="button"
                onClick={onBackToEditor}
            >
                <img alt="" className={styles.backIcon} draggable={false} src={backIcon} />
                <span className={styles.backText}>{backLabel}</span>
            </button>
            <span aria-hidden="true" className={styles.headerDivider} />
            <div className={classNames(styles.headerPath, tabs && styles.headerPathBeforeTabs)} ref={slotRef} />
            <span className={styles.headerPathDefault}>
                <FormattedMessage {...breadcrumbMessages.top} />
            </span>
            {tabs || <span className={styles.headerSpacer} />}
            {children}
        </header>
    );
};

TeacherHeader.propTypes = {
    /** 右に並べるもの（通知ベル・アバター）。 */
    children: PropTypes.node,
    /** パンくずを運び込む要素を受け取る（`useState` の setter）。 */
    slotRef: PropTypes.func.isRequired,
    /** クラスの中のタブ（`TeacherClassTabs` の `inHeader`）。クラスの画面のときだけ渡す。 */
    tabs: PropTypes.node,
    onBackToEditor: PropTypes.func.isRequired,
};

export default TeacherHeader;
