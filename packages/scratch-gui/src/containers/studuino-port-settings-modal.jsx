// 入出力の設定のモーダルのコンテナ（#2215・#2867）。開いたときの VM の設定を下書きにして変え、
// ［決定］で VM（extensionStorage）に書く。変えたまま × や［やめる］で閉じるときは確認を出す（黙って捨てない）。
// 通常モードはいつも決まったポート（ロボットカーの配線）で動くので、その決まったポートを確かめるだけにする
// （readOnly。下書きを変える道を出さない）。入出力の設定で決めたポートは作品に残り、Studuino モードにすると
// また見える（getActiveStuduinoSettings）。
import {
    getActiveStuduinoSettings,
    getStuduinoSettings,
    setStuduinoSettings,
} from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { connect } from 'react-redux';
import StuduinoPortSettingsModalComponent from '../components/studuino-port-settings-modal/studuino-port-settings-modal.jsx';
import { calibrationFor, clearAllPorts, setCalibration, setPortPart } from '../lib/studuino-port-settings';
import { closeStuduinoPortSettings, isStuduinoMode, isStuduinoPortSettingsVisible } from '../reducers/studuino-mode';

// キーの順に左右されずに比べる（部品を外して付け直すとキーの順が変わるので、JSON.stringify だけでは違って見える）
const sortedJson = (value) =>
    JSON.stringify(value, (key, v) =>
        v && typeof v === 'object' && !Array.isArray(v)
            ? Object.fromEntries(
                  Object.keys(v)
                      .sort()
                      .map((k) => [k, v[k]]),
              )
            : v,
    );
const sameSettings = (a, b) => sortedJson([a.ports, a.calibration]) === sortedJson([b.ports, b.calibration]);

const PortSettingsModal = ({ onClose, readOnly, vm }) => {
    // 通常モード（readOnly）は、実際に使う決まったポートを見せる
    const [initial] = useState(() =>
        readOnly ? getActiveStuduinoSettings(vm.runtime) : getStuduinoSettings(vm.runtime),
    );
    const [draft, setDraft] = useState(initial);
    const [openPort, setOpenPort] = useState(null);
    const [confirmingDiscard, setConfirmingDiscard] = useState(false);

    const handleTogglePort = useCallback((port) => {
        setConfirmingDiscard(false);
        setOpenPort((p) => (p === port ? null : port));
    }, []);
    const handleChoosePart = useCallback((port, kind) => {
        setDraft((d) => setPortPart(d, port, kind));
        // 補正値のある部品（サーボモーター・DC モーター）は、タイルの下の補正値が見えるように開いたままにする
        if (!calibrationFor(port, kind)) setOpenPort(null);
    }, []);
    const handleChangeCalibration = useCallback((port, value) => setDraft((d) => setCalibration(d, port, value)), []);
    const handleClearAll = useCallback(() => {
        setDraft((d) => clearAllPorts(d));
        setOpenPort(null);
    }, []);
    const handleAssign = useCallback(() => {
        // 動かし方（mode）は、開いているあいだに変わっていても VM のいまの値を使う
        const current = getStuduinoSettings(vm.runtime);
        setStuduinoSettings(vm.runtime, { ...current, ports: draft.ports, calibration: draft.calibration });
        onClose();
    }, [draft, onClose, vm]);
    const handleCancel = useCallback(() => {
        if (sameSettings(draft, initial)) {
            onClose();
        } else {
            setOpenPort(null);
            setConfirmingDiscard(true);
        }
    }, [draft, initial, onClose]);
    const handleKeepEditing = useCallback(() => setConfirmingDiscard(false), []);

    return (
        <StuduinoPortSettingsModalComponent
            confirmingDiscard={confirmingDiscard}
            openPort={openPort}
            readOnly={readOnly}
            settings={readOnly ? initial : draft}
            onAssign={handleAssign}
            onCancel={handleCancel}
            onChangeCalibration={handleChangeCalibration}
            onChoosePart={handleChoosePart}
            onClearAll={handleClearAll}
            onClose={onClose}
            onDiscard={onClose}
            onKeepEditing={handleKeepEditing}
            onTogglePort={handleTogglePort}
        />
    );
};

PortSettingsModal.propTypes = {
    onClose: PropTypes.func.isRequired,
    readOnly: PropTypes.bool,
    vm: PropTypes.shape({ runtime: PropTypes.object.isRequired }).isRequired,
};

// 開いているときだけ描く（開くたびに VM のいまの設定から下書きを作り直す）
const StuduinoPortSettingsModal = ({ readOnly, visible, onClose, vm }) =>
    visible && vm && vm.runtime ? <PortSettingsModal readOnly={readOnly} vm={vm} onClose={onClose} /> : null;

StuduinoPortSettingsModal.propTypes = {
    onClose: PropTypes.func.isRequired,
    readOnly: PropTypes.bool,
    visible: PropTypes.bool,
    vm: PropTypes.shape({ runtime: PropTypes.object }),
};

const mapStateToProps = (state) => ({
    readOnly: !isStuduinoMode(state),
    visible: isStuduinoPortSettingsVisible(state),
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onClose: () => dispatch(closeStuduinoPortSettings()),
});

export { PortSettingsModal };
export default connect(mapStateToProps, mapDispatchToProps)(StuduinoPortSettingsModal);
