// === Smalruby: This file is Smalruby-specific (settings items that keep the textbook screen simple) ===
//
// 設定のメニューに足す 3 つの項目（docs/design-system/textbook-layout.md）。
// 並びは使う人で分ける（「設定のメニューの並び」）。参加は生徒の項目のすぐ下に出すので、別の部品（TextbookJoinItem）にする。
// - 便利な機能を使ってみる: パレットをたたむ・カメラ・バックパックを出す。既定は切。
//   バックパックに中身があるあいだは切にできないので、非活性にしてホバーで理由を出す。
// - クラスに参加...: クラスを一度も使っていない端末の入口（メニューバーのクラスは、一度使うまで出さない）。
// - 設定のリセット: 次の 2 つを入れたサブメニュー。
//   - 表示の設定をリセット...: 作品は消さずに、表示の設定だけを最初に戻す。
//   - すべての設定と記録をリセット...: 共用の端末で、前に使った人の跡を全部消す（確かめの画面を開く）。
//   バックパックに中身があるあいだは戻せないので、2 つとも便利な機能と同じく非活性にしてホバーで理由を出す
//   （アラートは出さない）。サブメニューそのものは、いつも開ける。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { isClassroomConfigured } from '../../lib/classroom-api';
import { askConfirm } from '../../lib/confirm-dialog';
import { detectLocale } from '../../lib/detect-locale.js';
import { resetDisplay } from '../../lib/reset-display.js';
import { openClassroomModal } from '../../reducers/classroom';
import { openResetSettingsMenu, resetSettingsMenuOpen } from '../../reducers/menus.js';
import {
    openResetAllDialog,
    selectHandyFeaturesLocked,
    toggleHandyFeaturesActions,
} from '../../reducers/textbook-layout.js';
import { MenuItem, Submenu } from '../menu/menu.jsx';
import check from './check.svg';
import dropdownCaret from './dropdown-caret.svg';
import menuBarStyles from './menu-bar.css';
import styles from './settings-menu.css';

// スマホのドロワー（mobile-drawer.jsx）も同じ文言を使う。
const messages = defineMessages({
    handyFeatures: {
        defaultMessage: 'Try the handy features',
        description: 'Settings menu item that shows the handy features (fold the palette, camera, backpack)',
        id: 'gui.textbookLayout.handyFeatures',
    },
    resetSettings: {
        defaultMessage: 'Reset settings',
        description: 'Settings menu item that holds the two resets (the display settings, everything)',
        id: 'gui.textbookLayout.resetSettings',
    },
    resetAll: {
        defaultMessage: 'Reset all settings and records...',
        description: 'Settings menu item that removes every setting and record of this device after asking',
        id: 'gui.textbookLayout.resetAll',
    },
    resetDisplay: {
        defaultMessage: 'Reset display settings...',
        description: 'Settings menu item that puts the look of the editor back to the first screen',
        id: 'gui.textbookLayout.resetDisplay',
    },
    resetConfirmTitle: {
        defaultMessage: 'Reset display settings',
        description: 'Title of the confirm dialog before putting the look of the editor back to the first screen',
        id: 'gui.textbookLayout.resetConfirmTitle',
    },
    resetConfirm: {
        defaultMessage:
            'Your work is kept. ' +
            'The language, colors, Ruby version, stage size and handy features go back to the start.',
        description: 'Body of the confirm dialog before putting the look of the editor back to the first screen',
        id: 'gui.textbookLayout.resetConfirm',
    },
    resetConfirmOk: {
        defaultMessage: 'Put it back',
        description: 'Button of the confirm dialog that puts the look of the editor back to the first screen',
        id: 'gui.textbookLayout.resetConfirmOk',
    },
    handyFeaturesLocked: {
        defaultMessage: 'You cannot turn this off while the backpack has something in it.',
        description: 'Tooltip of the handy features item while it cannot be turned off because of the backpack',
        id: 'gui.textbookLayout.handyFeaturesLocked',
    },
    resetDisplayLocked: {
        defaultMessage: 'You cannot reset while the backpack has something in it.',
        description: 'Tooltip of the two resets while they cannot be pressed because of the backpack',
        id: 'gui.textbookLayout.resetDisplayLocked',
    },
});

/**
 * 「表示の設定をリセット」の前に、共通の確認のモーダルで聞く（スマホのドロワーも同じ）。
 * @returns {Promise<boolean>} 戻すなら true。
 */
const askResetDisplay = () =>
    askConfirm({
        title: messages.resetConfirmTitle,
        body: messages.resetConfirm,
        confirm: messages.resetConfirmOk,
    });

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
    className,
    handyFeatures,
    handyFeaturesLocked,
    isRtl,
    onOpenResetAll,
    onOpenResetSettings,
    onRequestClose,
    onResetDisplay,
    onToggleHandyFeatures,
    resetSettingsOpen,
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
    const handleReset = useCallback(
        async (e) => {
            if (handyFeaturesLocked) {
                // 便利な機能と同じく、押せないあいだはメニューを閉じない
                if (e) e.stopPropagation();
                return;
            }
            onRequestClose();
            // 待つあいだにバックパックに中身が入ったときは、resetDisplay が何もしない（lib/reset-display.js）
            if (await askResetDisplay()) onResetDisplay();
        },
        [handyFeaturesLocked, onRequestClose, onResetDisplay],
    );
    const handleResetAll = useCallback(
        (e) => {
            if (handyFeaturesLocked) {
                if (e) e.stopPropagation();
                return;
            }
            onRequestClose();
            onOpenResetAll();
        },
        [handyFeaturesLocked, onOpenResetAll, onRequestClose],
    );
    // ほかのサブメニュー（preference-menu.jsx）と同じく、押したら開く（ホバーでも開く・menu.css）
    const handleOpenResets = useCallback(
        (e) => {
            e.stopPropagation();
            onOpenResetSettings();
        },
        [onOpenResetSettings],
    );

    // 押せないあいだは、メニューのほかの押せない項目（menu-bar.jsx の <MenuItem className={styles.disabled}>）と
    // 同じ形にする: <li> に .disabled（不透明度 0.5）と、理由のツールチップ（title）を付ける
    // （docs/design-system/components/menus.md）。押しても何もせず、メニューも閉じない。アラートは出さない。
    // className は MenuSection が区切りの印（menuSection）を付けるときに渡す。先頭の項目に付ける。
    // 「設定のリセット」の中の 2 つも同じ形にする（区切りの印は付けない）。
    const lockedProps = (title, itemClassName) => ({
        'aria-disabled': true,
        className: classNames(itemClassName, menuBarStyles.disabled),
        title: intl.formatMessage(title),
    });

    return (
        <>
            <MenuItem
                analyticsId="settings_handy_features"
                className={className}
                closeOnClick={!handyFeaturesLocked}
                onClick={handleToggle}
                {...(handyFeaturesLocked ? lockedProps(messages.handyFeaturesLocked, className) : {})}
            >
                <div className={styles.option} data-testid="settings-handy-features" aria-checked={handyFeatures}>
                    <CheckSlot checked={handyFeatures} />
                    <FormattedMessage {...messages.handyFeatures} />
                </div>
            </MenuItem>
            <MenuItem closeOnClick={false} expanded={resetSettingsOpen}>
                <div className={styles.option} data-testid="settings-reset" onClick={handleOpenResets}>
                    <CheckSlot />
                    <span className={styles.submenuLabel}>
                        <FormattedMessage {...messages.resetSettings} />
                    </span>
                    <img className={styles.expandCaret} src={dropdownCaret} />
                </div>
                <Submenu place={isRtl ? 'left' : 'right'}>
                    <MenuItem
                        analyticsId="settings_reset_display"
                        closeOnClick={!handyFeaturesLocked}
                        onClick={handleReset}
                        {...(handyFeaturesLocked ? lockedProps(messages.resetDisplayLocked) : {})}
                    >
                        <div className={styles.option} data-testid="settings-reset-display">
                            <FormattedMessage {...messages.resetDisplay} />
                        </div>
                    </MenuItem>
                    <MenuItem
                        analyticsId="settings_reset_all"
                        closeOnClick={!handyFeaturesLocked}
                        onClick={handleResetAll}
                        {...(handyFeaturesLocked ? lockedProps(messages.resetDisplayLocked) : {})}
                    >
                        <div className={styles.option} data-testid="settings-reset-all">
                            <FormattedMessage {...messages.resetAll} />
                        </div>
                    </MenuItem>
                </Submenu>
            </MenuItem>
        </>
    );
};

TextbookSettingsItems.propTypes = {
    className: PropTypes.string,
    handyFeatures: PropTypes.bool,
    handyFeaturesLocked: PropTypes.bool,
    isRtl: PropTypes.bool,
    onOpenResetAll: PropTypes.func.isRequired,
    onOpenResetSettings: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
    onResetDisplay: PropTypes.func.isRequired,
    onToggleHandyFeatures: PropTypes.func.isRequired,
    resetSettingsOpen: PropTypes.bool,
};

const mapStateToProps = (state) => ({
    handyFeatures: state.scratchGui.textbookLayout.handyFeatures,
    handyFeaturesLocked: selectHandyFeaturesLocked(state),
    isRtl: state.locales.isRtl,
    resetSettingsOpen: resetSettingsMenuOpen(state),
    supportedLocales: Object.keys(state.locales.messagesByLocale),
});

const mapDispatchToProps = (dispatch) => ({
    // 切にしたとき、たたんだままのパレットが戻せなくならないように開く（スマホのドロワーと同じ）。
    onToggleHandyFeatures: (on) => toggleHandyFeaturesActions(on).forEach(dispatch),
    onOpenResetAll: () => dispatch(openResetAllDialog()),
    onOpenResetSettings: () => dispatch(openResetSettingsMenu()),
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
    };
};

// クラスに参加...: クラスを一度も使っていない端末の入口。生徒の項目（表示モード）のすぐ下に出す。
const TextbookJoinItemComponent = ({ className, classroomUsed, onJoinClassroom, onRequestClose }) => {
    const handleJoin = useCallback(() => {
        onJoinClassroom();
        onRequestClose();
    }, [onJoinClassroom, onRequestClose]);
    if (!isClassroomConfigured() || classroomUsed) return null;
    return (
        <MenuItem analyticsId="settings_join_classroom" className={className} onClick={handleJoin}>
            <div className={styles.option} data-testid="settings-join-classroom">
                <CheckSlot />
                <FormattedMessage
                    defaultMessage="Join a class..."
                    description="Settings menu item that opens joining a class"
                    id="gui.textbookLayout.joinClassroom"
                />
            </div>
        </MenuItem>
    );
};

TextbookJoinItemComponent.propTypes = {
    className: PropTypes.string,
    classroomUsed: PropTypes.bool,
    onJoinClassroom: PropTypes.func.isRequired,
    onRequestClose: PropTypes.func.isRequired,
};

const TextbookJoinItem = connect(
    (state) => ({ classroomUsed: state.scratchGui.textbookLayout.classroomUsed }),
    (dispatch) => ({ onJoinClassroom: () => dispatch(openClassroomModal()) }),
)(TextbookJoinItemComponent);

export default connect(mapStateToProps, mapDispatchToProps, mergeProps)(TextbookSettingsItems);
export { askResetDisplay, messages as textbookSettingsMessages, TextbookJoinItem };
