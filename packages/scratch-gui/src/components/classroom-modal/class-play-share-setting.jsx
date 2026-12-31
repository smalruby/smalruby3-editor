/**
 * クラスの設定の「作品をスマホで見せる」（EPIC #5707）。はじめは切。保存は、ほかの項目と一緒にフォームが行う。
 */
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import ToggleSwitch from '../toggle-switch/toggle-switch.jsx';
import { UnsavedMark } from './class-ai-settings.jsx';
import styles from './class-play-share-setting.css';

const messages = defineMessages({
    label: {
        defaultMessage: 'Show works on a phone',
        description: 'Label of the class setting that lets students show their works on a phone with a QR code',
        id: 'gui.classroom.classPlayShare.label',
    },
});

const ClassPlayShareSetting = ({ changed, enabled, isLoading = false, onChange }) => {
    const intl = useIntl();
    const handleClick = useCallback(() => onChange(!enabled), [enabled, onChange]);
    return (
        <div className={styles.section}>
            <div className={styles.head}>
                <ToggleSwitch
                    checked={enabled}
                    data-testid="classroom-class-play-share"
                    disabled={isLoading}
                    label={intl.formatMessage(messages.label)}
                    size="form"
                    onClick={handleClick}
                />
                {changed ? <UnsavedMark testId="classroom-class-play-share-unsaved" /> : null}
            </div>
            <p className={styles.note}>
                <FormattedMessage
                    defaultMessage="Students can show the works they made to their family on a phone with a QR code. Anyone who has the QR code can open the work, for 1 hour only. When this is turned off, it cannot be opened any more at once."
                    description="What turning on showing works on a phone does"
                    id="gui.classroom.classPlayShare.note"
                />
            </p>
        </div>
    );
};

ClassPlayShareSetting.propTypes = {
    changed: PropTypes.bool.isRequired,
    enabled: PropTypes.bool.isRequired,
    isLoading: PropTypes.bool,
    onChange: PropTypes.func.isRequired,
};

export default ClassPlayShareSetting;
