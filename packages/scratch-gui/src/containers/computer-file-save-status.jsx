// メニューバーの右の「直ちに保存」（パソコンのファイル・#3388・#3512）。
//   - Google ドライブと同じボタン（D2）。ファイルにつながっていて、変更があるか自動保存が止まっているときだけ出す。
//   - 押すと Ctrl+S と同じ上書き（onSaveNow({overwrite: true})）（許可が無ければ書く前に許可を聞く・C1・C3・#3657。ほかで変わっていたら上書きするかを聞く・B5）。
//   - 書いているあいだと書いたあと 3 秒は、Google ドライブと同じ「保存中」「保存されました」を出す。
//   - 自動保存が止まっているときは、注意の色にして、理由をボタンの説明（title）に出す。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { FormattedMessage, injectIntl } from 'react-intl';
import { useSelector } from 'react-redux';
import Button from '../components/button/button.jsx';
import styles from '../components/menu-bar/menu-bar.css';
import Spinner from '../components/spinner/spinner.jsx';
import { computerFileMessages } from '../lib/computer-file';
import intlShape from '../lib/intlShape.js';
import {
    getSaveTarget,
    SAVE_PROBLEM_PERMISSION,
    SAVE_STATUS_IDLE,
    SAVE_STATUS_SAVING,
    SAVE_TARGET_COMPUTER,
} from '../reducers/save-target';

const SAVED_MESSAGE_MS = 3000;

const ComputerFileSaveStatus = ({ intl, onSaveNow }) => {
    const saveTarget = useSelector((state) => getSaveTarget(state));
    const [showSaved, setShowSaved] = useState(false);
    const [previousStatus, setPreviousStatus] = useState(saveTarget.status);

    if (previousStatus !== saveTarget.status) {
        // 書き終えた（saving → idle）ときだけ「保存されました」を出す
        setPreviousStatus(saveTarget.status);
        setShowSaved(previousStatus === SAVE_STATUS_SAVING && saveTarget.status === SAVE_STATUS_IDLE);
    }

    useEffect(() => {
        if (!showSaved) return () => {};
        const timer = setTimeout(() => setShowSaved(false), SAVED_MESSAGE_MS);
        return () => clearTimeout(timer);
    }, [showSaved]);

    const handleClick = useCallback(() => {
        // Ctrl+S と同じ上書き（SB3Downloader の downloadProject）
        if (onSaveNow) onSaveNow({ overwrite: true });
    }, [onSaveNow]);

    if (saveTarget.kind !== SAVE_TARGET_COMPUTER) return null;

    if (saveTarget.status === SAVE_STATUS_SAVING) {
        return (
            <div className={styles.saveStatus}>
                <Spinner small className={styles.saveStatusSpinner} level="info" />
                <FormattedMessage defaultMessage="Saving project..." id="gui.menuBar.savingToGoogleDrive" />
            </div>
        );
    }

    if (showSaved && saveTarget.dirtyCount === 0 && !saveTarget.problem) {
        return (
            <div className={styles.saveStatus}>
                <FormattedMessage defaultMessage="Project saved." id="gui.menuBar.savedToGoogleDrive" />
            </div>
        );
    }

    if (saveTarget.dirtyCount === 0 && !saveTarget.problem) return null;

    let title = null;
    if (saveTarget.problem === SAVE_PROBLEM_PERMISSION) {
        title = intl.formatMessage(computerFileMessages.needsPermission);
    } else if (saveTarget.problem) {
        title = intl.formatMessage(computerFileMessages.autoSaveStopped);
    }

    return (
        <div className={styles.saveStatus}>
            <Button
                className={classNames(styles.saveDirectlyButton, {
                    [styles.saveDirectlyButtonAuthError]: Boolean(saveTarget.problem),
                })}
                data-testid="computer-file-save-directly-button"
                title={title}
                onClick={handleClick}
            >
                <FormattedMessage defaultMessage="Save directly" id="gui.menuBar.saveDirectlyButton" />
            </Button>
        </div>
    );
};

ComputerFileSaveStatus.propTypes = {
    intl: intlShape.isRequired,
    onSaveNow: PropTypes.func,
};

export default injectIntl(ComputerFileSaveStatus);
