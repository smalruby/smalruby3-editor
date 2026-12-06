// 動かし方を切り替えられないときのダイアログのつなぎこみ（#2214・S11）。
// ［すべて消して切り替える］は新規と同じふるまい: ダイアログの中で確かめてから（保存していない変更が
// 消えることも同じ確認で知らせる・#2869）新規の作品にし、読みこみが終わったら（containers/studuino-mode-sync.jsx）ポートの設定を残したまま動かし方を変える。
import { getStuduinoSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { connect } from 'react-redux';
import StuduinoModeSwitchDialog from '../components/studuino-mode-switch-dialog/studuino-mode-switch-dialog.jsx';
import { jumpToBlock } from '../lib/studuino-block-marks';
import { settingsAfterClear } from '../lib/studuino-mode-check';
import { clearGoogleDriveFile } from '../reducers/google-drive-file';
import { requestNewProject } from '../reducers/project-state';
import {
    closeStuduinoSwitchDialog,
    getStuduinoSwitchDialog,
    setStuduinoPendingSettings,
    showStuduinoNormalModeMarks,
} from '../reducers/studuino-mode';

const StuduinoModeSwitchDialogContainer = ({ dialog, vm, onClear, onClose, onShowNormalModeMarks }) => {
    const handleShowBlocks = useCallback(() => {
        onClose();
        // 通常モードから入ろうとして止まったときは、通常モードでも使えないブロックに印を付ける（#3085）
        if (dialog && dialog.toStuduino) onShowNormalModeMarks();
        if (dialog && dialog.blocks.length > 0) jumpToBlock(vm, dialog.blocks[0]);
    }, [dialog, vm, onClose, onShowNormalModeMarks]);
    const handleClear = useCallback(() => {
        onClear(settingsAfterClear(getStuduinoSettings(vm.runtime), dialog.toStuduino));
    }, [dialog, vm, onClear]);
    if (!dialog) return null;
    return (
        <StuduinoModeSwitchDialog
            count={dialog.blocks.length}
            toStuduino={dialog.toStuduino}
            onCancel={onClose}
            onClearAndSwitch={handleClear}
            onShowBlocks={handleShowBlocks}
        />
    );
};

StuduinoModeSwitchDialogContainer.propTypes = {
    dialog: PropTypes.shape({
        blocks: PropTypes.arrayOf(PropTypes.object).isRequired,
        toStuduino: PropTypes.bool.isRequired,
    }),
    vm: PropTypes.object,
    onClear: PropTypes.func.isRequired,
    onClose: PropTypes.func.isRequired,
    onShowNormalModeMarks: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    dialog: getStuduinoSwitchDialog(state),
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onClose: () => dispatch(closeStuduinoSwitchDialog()),
    onShowNormalModeMarks: () => dispatch(showStuduinoNormalModeMarks()),
    onClear: (settings) => {
        dispatch(closeStuduinoSwitchDialog());
        dispatch(setStuduinoPendingSettings(settings));
        dispatch(requestNewProject(false));
        dispatch(clearGoogleDriveFile());
    },
});

export { StuduinoModeSwitchDialogContainer };

export default connect(mapStateToProps, mapDispatchToProps)(StuduinoModeSwitchDialogContainer);
