import { useCallback, useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { isPlayShareLive } from '../lib/play-share.js';
import { closeAlertsWithId, closeExtensionAlerts, showAlertWithTimeout } from '../reducers/alerts.js';

const EXTENSION_ID = 'meshV2';
const CHANGED_EVENT = 'MESH_V2_ONE_TIME_CHANGED';
const MINUTE_MS = 60 * 1000;
const TICK_MS = 5000;
// メッシュの通信が全部止まっていると、通信の部品はずっと送り直し、返事が来ない
const CONNECT_TIMEOUT_MS = 15 * 1000;
const IDLE = { state: 'idle', isHost: false, deviceCount: 0, expiresAt: null, endReason: null };
// 窓を閉じているときのお知らせ（lib/alerts/index.jsx）
const ALERTS = { timeLimit: 'playMeshTimeLimit', network: 'playMeshLost', failed: 'playMeshFailed' };

// いまの接続を、だれが始めたか・「つながりました」を知らせたか。画面の幅が変わると窓の部品は作り直されるので、外に置く
const connections = new WeakMap();

const meshOf = (vm) => vm?.runtime?.peripheralExtensions?.[EXTENSION_ID] || null;
const statusOf = (vm) => meshOf(vm)?.getOneTimeStatus() || IDLE;
const isInGroup = (mesh) => mesh.isConnected() || ['connecting', 'connected'].includes(mesh.connectionState);

/**
 * 作品がメッシュのブロックを使っているか。スマホは、使っている作品でだけメッシュの拡張を読む。
 * @param {object} vm - the VM
 * @returns {boolean} 使っていれば true
 */
const usesMesh = (vm) =>
    (vm?.runtime?.targets || []).some((target) =>
        Object.values(target.blocks._blocks).some(({ opcode }) => opcode.startsWith(`${EXTENSION_ID}_`)),
    );

// 替わったら切るもの。生徒はセッション（クラスから出る・課題を移る・次の生徒が入る）、先生は開いている作品（ログアウトでも消える）。
// 設定が切になった・席を空けられた・先生のログインの期限が切れただけでは、替わらない（D10・D23）
const ownerOf = (classroom, role) => {
    if (role !== 'teacher') return classroom?.sessionToken || null;
    const opened = classroom?.teacherPlaySource;
    return opened ? `${opened.classroomId}#${opened.seatNumber}` : null;
};

/**
 * QR コードの窓の［スマホとメッシュでつなぐ］（EPIC #5772）。1 回の接続だけのドメインでグループを作り、スマホを待つ。
 * 接続のしくみは docs/mesh-v2/one-time-connection.md、決まりは docs/play/README.md の「スマホとメッシュでつなぐ」。
 * @param {object} options - options
 * @param {boolean} options.open - 窓が見えているか
 * @param {?string} options.role - `student` か `teacher`
 * @param {?object} options.share - 見せているもの
 * @returns {{disconnect: Function, leave: ?object, view: ?object}} `view` は枠（PlayShareMesh）、`leave` は枠の代わりに出す
 *   抜ける確かめの props。出さないときは null
 */
const usePlayMesh = ({ open, role, share }) => {
    const dispatch = useDispatch();
    const vm = useSelector((state) => state.scratchGui.vm);
    const classroom = useSelector((state) => state.scratchGui.classroom);
    const [status, setStatus] = useState(() => statusOf(vm));
    const [confirm, setConfirm] = useState(null);
    const [message, setMessage] = useState(null);
    const [now, setNow] = useState(() => Date.now());
    const openRef = useRef(open);
    openRef.current = open;

    // 窓を開いていれば窓の中に、閉じていればお知らせに出す
    const tell = useCallback(
        (reason) => {
            if (openRef.current) setMessage(reason);
            else showAlertWithTimeout(dispatch, ALERTS[reason]);
        },
        [dispatch],
    );

    useEffect(() => {
        if (!vm || !vm.runtime) return () => {};
        let before = statusOf(vm);
        setStatus(before);
        const handleChanged = () => {
            const next = statusOf(vm);
            const endReason = before.state === 'connected' && next.state === 'idle' ? next.endReason : null;
            before = next;
            setStatus(next);
            setNow(Date.now());
            // 切れたあとに「つながりました」を残さない
            if (next.state === 'idle') dispatch(closeAlertsWithId('playMeshJoined'));
            const connection = connections.get(vm);
            if (connection && !connection.told && next.isHost && next.deviceCount > 1) {
                connection.told = true;
                if (!openRef.current) showAlertWithTimeout(dispatch, 'playMeshJoined');
            }
            if (endReason && endReason !== 'user') {
                // 拡張がいつもの形で出した「切れました」に替える
                dispatch(closeExtensionAlerts([EXTENSION_ID]));
                tell(endReason === 'timeLimit' ? 'timeLimit' : 'network');
            }
        };
        vm.runtime.on(CHANGED_EVENT, handleChanged);
        return () => vm.runtime.removeListener(CHANGED_EVENT, handleChanged);
    }, [vm, dispatch, tell]);

    const disconnect = useCallback(() => {
        if (statusOf(vm).state !== 'idle') meshOf(vm).disconnect();
    }, [vm]);

    const closeEndAlerts = useCallback(
        () => Object.values(ALERTS).forEach((alertId) => dispatch(closeAlertsWithId(alertId))),
        [dispatch],
    );

    const studentOwner = ownerOf(classroom, 'student');
    const teacherOwner = ownerOf(classroom, 'teacher');
    useEffect(() => {
        const connection = connections.get(vm);
        if (!connection) return;
        if (connection.owner === (connection.role === 'teacher' ? teacherOwner : studentOwner)) return;
        disconnect();
        // 次の人に、前の人の知らせを見せない
        closeEndAlerts();
    }, [vm, studentOwner, teacherOwner, disconnect, closeEndAlerts]);

    // 窓を閉じた・頼んだ人や QR コードが替わったら、確かめも知らせも残さない
    const shareId = share ? share.shareId : null;
    useEffect(() => {
        setConfirm(null);
        setMessage(null);
    }, [open, shareId, studentOwner, teacherOwner]);

    const isConnected = status.state === 'connected';
    useEffect(() => {
        if (!open || !isConnected) return () => {};
        setNow(Date.now());
        const timer = setInterval(() => setNow(Date.now()), TICK_MS);
        return () => clearInterval(timer);
    }, [open, isConnected]);

    const start = async () => {
        const mesh = meshOf(vm);
        if (!mesh || !isPlayShareLive(share, Date.now())) return;
        setConfirm(null);
        setMessage(null);
        // 前の接続の「切れました」を残さない
        closeEndAlerts();
        if (isInGroup(mesh)) mesh.disconnect();
        connections.set(vm, { owner: ownerOf(classroom, role), role, told: false });
        let isTimedOut = false;
        const timer = setTimeout(() => {
            isTimedOut = true;
            mesh.disconnect();
        }, CONNECT_TIMEOUT_MS);
        const { result } = await mesh.createOneTimeGroup(share.meshDomain);
        clearTimeout(timer);
        if (isTimedOut || result === 'failed' || result === 'busy') tell('failed');
    };
    const handleConnect = () => {
        const mesh = meshOf(vm);
        if (isInGroup(mesh)) setConfirm({ isHost: mesh.isConnectedAsHost() });
        else start();
    };

    const isActive = status.state !== 'idle';
    const canConnect =
        !isActive &&
        open &&
        isPlayShareLive(share, Date.now()) &&
        Boolean(share.meshDomain && meshOf(vm)) &&
        usesMesh(vm);
    const leave =
        canConnect && confirm ? { isHost: confirm.isHost, onCancel: () => setConfirm(null), onConfirm: start } : null;
    const view =
        !leave && (isActive || canConnect || message)
            ? {
                  canConnect,
                  message,
                  minutes: isConnected
                      ? Math.max(1, Math.ceil((Date.parse(status.expiresAt) - now) / MINUTE_MS))
                      : null,
                  phones: isConnected ? Math.max(0, status.deviceCount - 1) : 0,
                  state: status.state,
                  onConnect: handleConnect,
                  onDisconnect: disconnect,
              }
            : null;
    return { disconnect, leave, view };
};

export { usePlayMesh };
