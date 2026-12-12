// Ctrl+S（Mac は ⌘S）で作品を保存する（#3511・E1〜E4）。何も描かない。
//   Ruby タブ（Monaco）・ブロックの入力・モーダルの中で押しても保存するよう、window で先に（capture で）受ける（E2）。
//   保存の中身は SB3Downloader の downloadProject（Ruby をブロックへ変えてから保存）と、Google ドライブの直ちに保存。
import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import {
    decideSaveShortcut,
    isSaveShortcut,
    SAVE_TO_COMPUTER,
    SAVE_TO_GOOGLE_DRIVE,
    SAVE_TO_SERVER,
} from '../lib/save-shortcut';
import { getSaveTargetController } from '../lib/save-target';

const ProjectSaveShortcut = ({ canSave, isMac, onClickSave, onSaveDirectlyToGoogleDrive, onSaveToComputer }) => {
    const vm = useSelector((state) => state.scratchGui.vm);
    const googleDriveFile = useSelector((state) => state.scratchGui.googleDriveFile);
    // 毎回の描画で付け直さないよう、最新の値は ref で読む
    const latest = useRef({});
    latest.current = {
        canSave,
        googleDriveFile,
        isMac,
        onClickSave,
        onSaveDirectlyToGoogleDrive,
        onSaveToComputer,
        vm,
    };

    useEffect(() => {
        const handleKeyDown = (event) => {
            const now = latest.current;
            if (!isSaveShortcut(event, Boolean(now.isMac))) return;
            // ブラウザの「ページを保存」を出さない（E1）
            event.preventDefault();
            if (event.repeat) return;
            const controller = getSaveTargetController(now.vm);
            const where = decideSaveShortcut({
                hasComputerFile: Boolean(controller && controller.hasComputerFile()),
                isGoogleDriveFile: Boolean(now.googleDriveFile && now.googleDriveFile.isGoogleDriveFile),
                canSave: Boolean(now.canSave),
            });
            if (where === SAVE_TO_GOOGLE_DRIVE && now.onSaveDirectlyToGoogleDrive) {
                now.onSaveDirectlyToGoogleDrive(true);
            } else if (where === SAVE_TO_SERVER && now.onClickSave) {
                now.onClickSave();
            } else if (where === SAVE_TO_COMPUTER && now.onSaveToComputer) {
                now.onSaveToComputer({ overwrite: true });
            }
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, []);

    return null;
};

ProjectSaveShortcut.propTypes = {
    canSave: PropTypes.bool,
    isMac: PropTypes.bool,
    onClickSave: PropTypes.func,
    onSaveDirectlyToGoogleDrive: PropTypes.func,
    onSaveToComputer: PropTypes.func,
};

export default ProjectSaveShortcut;
