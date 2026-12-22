// Studuino モードの使えないブロックの印と「使えないブロックが n 個あります」（#2214・M6・S5・M4）。
// 押すと、その 1 つ目のブロックへ移る（もう一度押すと次のブロック）。
// 通常モードでも、切り替えのダイアログの［使えないブロックを見る］から移ったときは、同じ印とバナー（✕ つき）を出す（#3085）。
// 通常モードの印は、使えないブロックが 0 個になった・作品を読みこんだ・✕ を押したときに外す
// （Studuino モードへ切り替えた・ダイアログを開き直したときは reducers/studuino-mode.js が外す）。
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import closeButtonStyles from '../components/close-button/close-button.css';
import closeIconOrange from '../components/close-button/icon--close-orange.svg';
import StuduinoWarningIcon from '../components/studuino-warning-icon/studuino-warning-icon.jsx';
import { jumpToBlock, markUnusableBlocks } from '../lib/studuino-block-marks';
import { findStuduinoUnusableBlocks, targetsFromVm } from '../lib/studuino-mode-check';
import {
    getStuduinoModeSettings,
    hideStuduinoNormalModeMarks,
    isStuduinoMode,
    isStuduinoNormalModeMarksVisible,
} from '../reducers/studuino-mode';
import styles from './studuino-unusable-blocks.css';

const messages = defineMessages({
    close: {
        defaultMessage: 'Close',
        description:
            'Label (read aloud) of the button that closes the banner of the blocks unusable in the Studuino mode',
        id: 'gui.studuinoMode.unusableBlocksClose',
    },
});

/** ブロックを動かしている途中に何度も数え直さないための待ち時間（ms）。 */
const RECHECK_DELAY = 300;

const StuduinoUnusableBlocks = ({ normalModeMarks, settings, studuinoMode, vm, onHideNormalModeMarks }) => {
    const intl = useIntl();
    const [blocks, setBlocks] = useState([]);
    const nextIndex = useRef(0);
    const inNormalMode = !studuinoMode && normalModeMarks;
    const active = studuinoMode || normalModeMarks;

    useEffect(() => {
        if (!vm || !active) {
            setBlocks([]);
            markUnusableBlocks([]);
            return () => {};
        }
        let timer = null;
        const check = () => {
            const found = findStuduinoUnusableBlocks(targetsFromVm(vm), settings);
            setBlocks(found);
            const editingId = vm.editingTarget && vm.editingTarget.id;
            markUnusableBlocks(found.filter((b) => b.targetId === editingId).map((b) => b.blockId));
            // 通常モードの印は、使えないブロックが無くなったら外す
            if (inNormalMode && found.length === 0) onHideNormalModeMarks();
        };
        const schedule = () => {
            clearTimeout(timer);
            timer = setTimeout(check, RECHECK_DELAY);
        };
        // 作品を読みこんだ（新しく作ったときも）ら、通常モードの印は外す
        const handleLoaded = () => {
            if (inNormalMode) onHideNormalModeMarks();
        };
        schedule();
        vm.on('PROJECT_CHANGED', schedule);
        vm.on('workspaceUpdate', schedule);
        if (vm.runtime) vm.runtime.on('PROJECT_LOADED', handleLoaded);
        return () => {
            clearTimeout(timer);
            vm.removeListener('PROJECT_CHANGED', schedule);
            vm.removeListener('workspaceUpdate', schedule);
            if (vm.runtime) vm.runtime.removeListener('PROJECT_LOADED', handleLoaded);
            markUnusableBlocks([]);
        };
    }, [vm, active, inNormalMode, settings, onHideNormalModeMarks]);

    const handleClick = useCallback(() => {
        if (blocks.length === 0) return;
        const index = nextIndex.current % blocks.length;
        nextIndex.current = index + 1;
        jumpToBlock(vm, blocks[index]);
    }, [vm, blocks]);

    if (!active || blocks.length === 0) return null;
    return (
        <div className={styles.banner}>
            <button
                className={styles.bannerButton}
                data-testid="studuino-unusable-blocks-banner"
                onClick={handleClick}
            >
                <StuduinoWarningIcon />
                <FormattedMessage
                    defaultMessage="{count, plural, one {# block} other {# blocks}} can not be used in the Studuino mode"
                    description="Banner that shows how many blocks can not be used in the Studuino mode"
                    id="gui.studuinoMode.unusableBlocks"
                    values={{ count: blocks.length }}
                />
            </button>
            {inNormalMode && (
                <div className={styles.close} data-testid="studuino-unusable-blocks-banner-close">
                    {/* 知らせの閉じるボタンと同じ .large.orange（docs/design-system/components/buttons.md）。
                        .small は紫の小さな丸で、注意の色の組と合わない。
                        上流の CloseButton は div role="button" で Enter・Space で押せないので、上流は変えずに
                        同じ見た目の <button> をここで描く */}
                    <button
                        aria-label={intl.formatMessage(messages.close)}
                        className={classNames(
                            closeButtonStyles.closeButton,
                            closeButtonStyles.large,
                            closeButtonStyles.orange,
                            styles.closeButton,
                        )}
                        type="button"
                        onClick={onHideNormalModeMarks}
                    >
                        <img
                            alt=""
                            className={classNames(closeButtonStyles.closeIcon, closeButtonStyles.orange)}
                            src={closeIconOrange}
                        />
                    </button>
                </div>
            )}
        </div>
    );
};

StuduinoUnusableBlocks.propTypes = {
    normalModeMarks: PropTypes.bool,
    settings: PropTypes.object,
    studuinoMode: PropTypes.bool,
    vm: PropTypes.object,
    onHideNormalModeMarks: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    normalModeMarks: isStuduinoNormalModeMarksVisible(state),
    settings: getStuduinoModeSettings(state),
    studuinoMode: isStuduinoMode(state),
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onHideNormalModeMarks: () => dispatch(hideStuduinoNormalModeMarks()),
});

export { StuduinoUnusableBlocks };

export default connect(mapStateToProps, mapDispatchToProps)(StuduinoUnusableBlocks);
