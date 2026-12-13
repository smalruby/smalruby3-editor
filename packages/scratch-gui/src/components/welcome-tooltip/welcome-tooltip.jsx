import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import analytics from '../../lib/analytics';
import { SAVE_STATUS_SAVING, SAVE_TARGET_COMPUTER } from '../../reducers/save-target';
import BalloonCloseButton from '../balloon/balloon-close-button.jsx';
import Balloon from '../balloon/balloon.jsx';
import styles from './welcome-tooltip.css';

const sendEvent = (action) => {
    try {
        analytics.event({ category: 'welcome', action, label: 'balloon' });
    } catch (_e) {
        // Swallow analytics failures so the editor never breaks.
    }
};

const STORAGE_KEY_FIRST_SHOWN_AT = 'smalruby:welcomeTooltipFirstShownAt';
const STORAGE_KEY_DISMISSED = 'smalruby:welcomeTooltipDismissed';
const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
// 保存の表示が消えてから、ふきだしを出しなおすまでの時間。
// パソコンのファイルの「保存されました」は、書き終えてから 3 秒出る（containers/computer-file-save-status.jsx）。
const SAVE_STATUS_HOLD_MS = 3000;

const safeGet = (key) => {
    try {
        return window.localStorage.getItem(key);
    } catch (_) {
        return null;
    }
};

const safeSet = (key, value) => {
    try {
        window.localStorage.setItem(key, value);
    } catch (_) {
        // Ignore quota / privacy mode failures
    }
};

// Decide whether to render and update first-shown timestamp on first render.
// Exported for unit tests.
export const computeInitialVisibility = (now = Date.now()) => {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    if (safeGet(STORAGE_KEY_DISMISSED) === 'true') return false;
    const firstShownAt = Number(safeGet(STORAGE_KEY_FIRST_SHOWN_AT));
    if (!firstShownAt) {
        safeSet(STORAGE_KEY_FIRST_SHOWN_AT, String(now));
        sendEvent('balloon_shown');
        return true;
    }
    if (now - firstShownAt > FIVE_DAYS_MS) {
        safeSet(STORAGE_KEY_DISMISSED, 'true');
        sendEvent('balloon_expired');
        return false;
    }
    return true;
};

const isSavingOrSaved = (status) => status === 'saving' || status === 'saved';

/**
 * パソコンのファイルの「直ちに保存」か「保存中」が出ているか（containers/computer-file-save-status.jsx と同じ条件）。
 * メニューバーには保存先のオブジェクトではなく、この真偽値を渡す。保存先は作品を変えるたび（Ruby の 1 文字ごとも）に
 * 変わるので、オブジェクトを渡すとメニューバー全体が描き直される。
 * @param {object} [saveTarget] - 保存先（reducers/save-target）。
 * @returns {boolean} 出ていれば true。
 */
export const isComputerFileSaveStatusShown = (saveTarget) =>
    Boolean(
        saveTarget &&
        saveTarget.kind === SAVE_TARGET_COMPUTER &&
        (saveTarget.status === SAVE_STATUS_SAVING || saveTarget.dirtyCount > 0 || saveTarget.problem),
    );

/**
 * メニューバーの右に、保存の表示（「直ちに保存」「保存中」「保存されました」）が出ているか（#3659）。
 * ふきだしは「?」の左に浮かび、幅 1024px でも 1280px でも、この表示の上にかぶって押せなくする。
 * @param {object} props - メニューバーの props。
 * @param {string} [props.googleDriveSaveStatus] - Google ドライブへの保存の状態（saving / saved）。
 * @param {string} [props.googleDriveSaveDirectStatus] - Google ドライブの「直ちに保存」の状態。
 * @param {object} [props.googleDriveFile] - Google ドライブのファイル（isGoogleDriveFile）。
 * @param {boolean} [props.projectChanged] - 作品に変更があるか。
 * @param {boolean} [props.computerFileSaveStatusShown] - パソコンのファイルの保存の表示が出ているか
 *     （isComputerFileSaveStatusShown の結果）。
 * @param {string} [props.aiSaveStatus] - 甲子園の AI の保存の状態（saving / saved）。
 * @returns {boolean} 出ていれば true。
 */
export const isSaveStatusShown = ({
    googleDriveSaveStatus,
    googleDriveSaveDirectStatus,
    googleDriveFile,
    projectChanged,
    computerFileSaveStatusShown,
    aiSaveStatus,
} = {}) => {
    if (isSavingOrSaved(googleDriveSaveStatus) || isSavingOrSaved(googleDriveSaveDirectStatus)) return true;
    if (googleDriveFile && googleDriveFile.isGoogleDriveFile && projectChanged) return true;
    if (computerFileSaveStatusShown) return true;
    return isSavingOrSaved(aiSaveStatus);
};

const WelcomeTooltip = ({ onClick, saveStatusShown }) => {
    const [visible, setVisible] = useState(() => computeInitialVisibility());
    // 保存の表示が出ているあいだは隠す（閉じたことにはしない・5 日の数え方も変えない）。
    // 表示が消えても「保存されました」が残るあいだは隠したままにし、そのあとで出しなおす。
    const [held, setHeld] = useState(Boolean(saveStatusShown));

    useEffect(() => {
        if (saveStatusShown) {
            setHeld(true);
            return () => {};
        }
        const timer = setTimeout(() => setHeld(false), SAVE_STATUS_HOLD_MS);
        return () => clearTimeout(timer);
    }, [saveStatusShown]);

    const dismiss = useCallback(() => {
        safeSet(STORAGE_KEY_DISMISSED, 'true');
        setVisible(false);
    }, []);

    const handleClick = useCallback(
        (e) => {
            e.stopPropagation();
            sendEvent('balloon_clicked');
            dismiss();
            onClick();
        },
        [dismiss, onClick],
    );

    const handleClose = useCallback(
        (e) => {
            e.stopPropagation();
            sendEvent('balloon_closed');
            dismiss();
        },
        [dismiss],
    );

    if (!visible || held) return null;

    return (
        <div className={styles.tooltipContainer} data-testid="welcome-tooltip">
            <Balloon arrowSide="left" className={styles.tooltip} onClick={handleClick} role="button" tabIndex={0}>
                <FormattedMessage
                    defaultMessage="Welcome to Smalruby"
                    description="Balloon hint near the help button inviting users to open the welcome modal"
                    id="gui.welcomeTooltip.label"
                />
                <BalloonCloseButton label="Close" testId="welcome-tooltip-close" onClick={handleClose} />
            </Balloon>
        </div>
    );
};

WelcomeTooltip.propTypes = {
    onClick: PropTypes.func.isRequired,
    saveStatusShown: PropTypes.bool,
};

export default WelcomeTooltip;
export { STORAGE_KEY_FIRST_SHOWN_AT, STORAGE_KEY_DISMISSED, FIVE_DAYS_MS, SAVE_STATUS_HOLD_MS };
