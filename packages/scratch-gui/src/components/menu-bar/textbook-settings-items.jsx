// === Smalruby: This file is Smalruby-specific (settings items that keep the textbook screen simple) ===
//
// 設定のメニューに足す 3 つの項目（docs/design-system/textbook-layout.md）。
// - 便利な機能を使ってみる: パレットをたたむ・カメラ・バックパックを出す。既定は切。
//   バックパックに中身があるあいだは切にできないので、非活性にしてホバーで理由を出す。
// - クラスに参加...: クラスを一度も使っていない端末の入口（メニューバーのクラスは、一度使うまで出さない）。
// - 表示を最初に戻す: 作品は消さずに、表示の設定だけを最初に戻す。
//   バックパックに中身があるあいだは戻さず、お知らせ（青）で知らせる。
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { isClassroomConfigured } from '../../lib/classroom-api';
import { detectLocale } from '../../lib/detect-locale.js';
import { resetDisplay, showResetKeptForBackpack } from '../../lib/reset-display.js';
import { openClassroomModal } from '../../reducers/classroom';
import { showPalette } from '../../reducers/palette-visibility.js';
import { selectHandyFeaturesLocked, setHandyFeatures } from '../../reducers/textbook-layout.js';
import { MenuItem } from '../menu/menu.jsx';
import check from './check.svg';
import styles from './settings-menu.css';

const messages = defineMessages({
    resetConfirm: {
        defaultMessage:
            'Put the look of the editor back to the first screen? Your work is kept. ' +
            'The language, colors, Ruby version, stage size and handy features go back to the start.',
        description: 'Confirm before putting the look of the editor back to the first screen',
        id: 'gui.textbookLayout.resetConfirm',
    },
    handyFeaturesLocked: {
        defaultMessage: 'You cannot turn this off while the backpack has something in it.',
        description: 'Tooltip of the handy features item while it cannot be turned off because of the backpack',
        id: 'gui.textbookLayout.handyFeaturesLocked',
    },
});

// 押せない項目は、メニューのほかの押せないもの（.disabled）と同じく不透明度 0.5 にする
// （docs/design-system/components/menus.md）。押しても何もせず、メニューも閉じない。
const DISABLED_STYLE = { opacity: 0.5, cursor: 'default' };

// The check sits in a box as wide as the icons of the other items, so the words line up.
const CheckSlot = ({ checked }) => (
    <span className={styles.icon} style={{ display: 'inline-flex', justifyContent: 'center' }}>
        <img className={checked ? `${styles.check} ${styles.selected}` : styles.check} src={check} />
    </span>
);

CheckSlot.propTypes = {
    checked: PropTypes.bool,
};

const TextbookSettingsItems = ({
    classroomUsed,
    handyFeatures,
    handyFeaturesLocked,
    onJoinClassroom,
    onRequestClose,
    onResetDisplay,
    onResetKeptForBackpack,
    onToggleHandyFeatures,
}) => {
    const intl = useIntl();
    const handleToggle = useCallback(
        (e) => {
            if (handyFeaturesLocked) {
                // 外側の［設定］ボタンの onClick（メニューの開け閉め）まで届くと閉じるので止める
                // （language-menu.jsx・preference-menu.jsx と同じ）
                if (e) e.stopPropagation();
                return;
            }
            onToggleHandyFeatures(!handyFeatures);
            onRequestClose();
        },
        [handyFeatures, handyFeaturesLocked, onToggleHandyFeatures, onRequestClose],
    );
    const handleJoin = useCallback(() => {
        onJoinClassroom();
        onRequestClose();
    }, [onJoinClassroom, onRequestClose]);
    const handleReset = useCallback(() => {
        onRequestClose();
        if (handyFeaturesLocked) {
            onResetKeptForBackpack();
            return;
        }
        // eslint-disable-next-line no-alert
        if (!window.confirm(intl.formatMessage(messages.resetConfirm))) return;
        onResetDisplay();
    }, [handyFeaturesLocked, intl, onRequestClose, onResetDisplay, onResetKeptForBackpack]);

    // 押せないあいだは、ホバーのツールチップ（title）で理由を出す（アラートは出さない）
    const lockedProps = {
        'aria-disabled': true,
        style: DISABLED_STYLE,
        title: intl.formatMessage(messages.handyFeaturesLocked),
    };

    return (
        <>
            <MenuItem
                analyticsId="settings_handy_features"
                closeOnClick={!handyFeaturesLocked}
                onClick={handleToggle}
            >
                <div
                    className={styles.option}
                    data-testid="settings-handy-features"
                    aria-checked={handyFeatures}
                    {...(handyFeaturesLocked ? lockedProps : {})}
                >
                    <CheckSlot checked={handyFeatures} />
                    <FormattedMessage
                        defaultMessage="Try the handy features"
                        description="Settings menu item that shows the handy features (fold the palette, camera, backpack)"
                        id="gui.textbookLayout.handyFeatures"
                    />
                </div>
            </MenuItem>
            {isClassroomConfigured() && !classroomUsed && (
                <MenuItem analyticsId="settings_join_classroom" onClick={handleJoin}>
                    <div className={styles.option} data-testid="settings-join-classroom">
                        <CheckSlot />
                        <FormattedMessage
                            defaultMessage="Join a class..."
                            description="Settings menu item that opens joining a class"
                            id="gui.textbookLayout.joinClassroom"
                        />
                    </div>
                </MenuItem>
            )}
            <MenuItem analyticsId="settings_reset_display" onClick={handleReset}>
                <div className={styles.option} data-testid="settings-reset-display">
                    <CheckSlot />
                    <FormattedMessage
                        defaultMessage="Put the look back to the start"
                        description="Settings menu item that puts the look of the editor back to the first screen"
                        id="gui.textbookLayout.resetDisplay"
                    />
                </div>
            </MenuItem>
        </>
    );
};

TextbookSettingsItems.propTypes = {
    classroomUsed: PropTypes.bool,
    handyFeatures: PropTypes.bool,
    handyFeaturesLocked: PropTypes.bool,
    onJoinClassroom: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onResetDisplay: PropTypes.func.isRequired,
    onResetKeptForBackpack: PropTypes.func.isRequired,
    onToggleHandyFeatures: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    classroomUsed: state.scratchGui.textbookLayout.classroomUsed,
    handyFeatures: state.scratchGui.textbookLayout.handyFeatures,
    handyFeaturesLocked: selectHandyFeaturesLocked(state),
    supportedLocales: Object.keys(state.locales.messagesByLocale),
});

const mapDispatchToProps = (dispatch) => ({
    onJoinClassroom: () => dispatch(openClassroomModal()),
    onToggleHandyFeatures: (on) => {
        dispatch(setHandyFeatures(on));
        // 切にしたとき、たたんだままのパレットが戻せなくならないように開く。
        if (!on) dispatch(showPalette());
    },
    dispatch,
});

const mergeProps = (stateProps, dispatchProps, ownProps) => {
    const { supportedLocales, ...rest } = stateProps;
    const { dispatch, ...actions } = dispatchProps;
    return {
        ...ownProps,
        ...rest,
        ...actions,
        onResetDisplay: () => resetDisplay(dispatch, detectLocale(supportedLocales)),
        onResetKeptForBackpack: () => showResetKeptForBackpack(dispatch),
    };
};

export default connect(mapStateToProps, mapDispatchToProps, mergeProps)(TextbookSettingsItems);
