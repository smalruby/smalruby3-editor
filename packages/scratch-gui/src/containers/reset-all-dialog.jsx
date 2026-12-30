// 「すべての設定と記録をリセット」の確かめの画面の受け手。gui.jsx に 1 つ置き、設定のメニュー（PC）と
// ドロワー（スマホ）の両方から openResetAllDialog で開く。開いているときだけ描く。
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import ResetAllDialogComponent from '../components/reset-all-dialog/reset-all-dialog.jsx';
import classroomAPI from '../lib/classroom-api';
import { describeDeviceRecords, resetAll } from '../lib/reset-all.js';
import { closeResetAllDialog } from '../reducers/textbook-layout.js';
import SB3Downloader from './sb3-downloader.jsx';

const leaveClassroom = (sessionToken, classroomId) => classroomAPI.leaveClassroom(sessionToken, classroomId);

// The Ruby (or the Japanese) of the editor has an error, so saving stopped and showed it in the tab.
const hasProgramError = (state) =>
    Boolean(state.scratchGui.rubyCode?.errors?.length || state.scratchGui.dnclMode?.japaneseEditError);

const OpenResetAllDialog = ({ downloadProject, saved }) => {
    const dispatch = useDispatch();
    const store = useStore();
    const projectChanged = useSelector((state) => state.scratchGui.projectChanged);
    const unsavedTeacherWork = useSelector((state) => Boolean(state.scratchGui.classroom.teacherHasUnsavedWork));
    const [busy, setBusy] = useState(false);
    const [records] = useState(() => describeDeviceRecords(store.getState().scratchGui.classroom));

    const handleCancel = useCallback(() => dispatch(closeResetAllDialog()), [dispatch]);
    const handleSave = useCallback(async () => {
        await downloadProject();
        // エラーはタブに出る。この画面が上にかぶって見えないので閉じる
        if (hasProgramError(store.getState())) dispatch(closeResetAllDialog());
    }, [dispatch, downloadProject, store]);
    const handleConfirm = useCallback(async () => {
        setBusy(true);
        const done = await resetAll({ classroom: store.getState().scratchGui.classroom, leaveClassroom });
        // 押す前に、ほかのタブでバックパックに入れていた: クラスから出ず、何も消さずに閉じる（メニューの項目が押せない形になり、理由が出る）
        if (!done) dispatch(closeResetAllDialog());
    }, [dispatch, store]);

    return (
        <ResetAllDialogComponent
            busy={busy}
            records={records}
            unsavedProject={projectChanged && !saved}
            unsavedTeacherWork={unsavedTeacherWork}
            onCancel={handleCancel}
            onConfirm={handleConfirm}
            onSave={handleSave}
        />
    );
};

OpenResetAllDialog.propTypes = {
    downloadProject: PropTypes.func.isRequired,
    saved: PropTypes.bool,
};

// ダウンロードで保存する環境（Safari・iPad など）では、保存しても作品の印は「変更あり」のまま。
// この画面を開いているあいだは作品を変えられないので、ここで保存したことを覚えれば足りる。
const SavableResetAllDialog = () => {
    const [saved, setSaved] = useState(false);
    const handleSaved = useCallback(() => setSaved(true), []);
    return (
        <SB3Downloader onSaveFinished={handleSaved}>
            {(_className, downloadProject) => <OpenResetAllDialog downloadProject={downloadProject} saved={saved} />}
        </SB3Downloader>
    );
};

const ResetAllDialog = () => {
    const open = useSelector((state) => Boolean(state.scratchGui.textbookLayout.resetAllOpen));
    return open ? <SavableResetAllDialog /> : null;
};

export default ResetAllDialog;
