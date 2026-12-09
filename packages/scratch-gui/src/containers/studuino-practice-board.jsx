// Studuino の練習用の基板のパネルのコンテナ（#2192・E7 = A / E8 = A）。
//   - Studuino の拡張機能を読みこむと VM が状態を 1 回送る（STUDUINO_PRACTICE_BOARD_STATE）。その状態があるあいだだけパネルを出す。
//   - 状態が変わるたびにイベントで受け取って描き直す。センサーの値は拡張機能の setPracticeSensorValue で変える（ほかの値は書かない）。
//   - たたんだ状態は端末に覚える（localStorage・try/catch）。
//   - 置き場所: コードエリアの右上（ステージの列のすぐ左）に重ねる。レッスンの練習相手のパネル（同じ場所に出る）が
//     出ているときは、その左に並べて重ならないようにする。ステージの列の下（スプライトの情報）はヒントが指すので使わない。
//   - コードのタブと Ruby のタブだけで出す（コスチューム・音のタブではエディタの道具に重なるため出さない）。
//     小さい画面（MobileGui）には置かない（gui.jsx の desktop の木にだけ置く）。
//   - Studuino モードでは出さない。Studuino モードの練習用の基板（入出力の設定で割り当てた部品だけ・#2355）は、
//     右の列にステージの代わりに出す（components/studuino-right-column/・#3103）。
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import { connect } from 'react-redux';
import StuduinoPracticeBoard, {
    DEFAULT_LAYOUT,
} from '../components/studuino-practice-board/studuino-practice-board.jsx';
import { EXTENSION_ID, getExtension, STUDUINO_MODE_STATE_EVENT } from '../lib/studuino-practice-state';
import { BLOCKS_TAB_INDEX, RUBY_TAB_INDEX } from '../reducers/editor-tab';
import { getCurrentChallenge } from '../reducers/lesson-mode';
import { isStuduinoMode } from '../reducers/studuino-mode';

export const STATE_EVENT = 'STUDUINO_PRACTICE_BOARD_STATE';
export { EXTENSION_ID, STUDUINO_MODE_STATE_EVENT };
export const OPEN_STORAGE_KEY = 'smalruby:studuinoPracticeBoardOpen';
// タッチセンサーの値（Studuino のタッチセンサーは押すと 0、はなすと 1）
export const TOUCH_PRESSED_VALUE = 0;
export const TOUCH_RELEASED_VALUE = 1;

const STAGE_SELECTOR = '[class*="stage_stage-wrapper_"]';
// レッスンの練習相手のパネル（ひらいた・たたんだ）
const PARTNER_SELECTOR = '[data-testid="lesson-practice-partner"], [data-testid="lesson-practice-partner-open"]';
// ステージの列・練習相手のパネルとのあいだ（px）
const GAP = 8;

/**
 * たたんだかどうかを読む（既定はひらく）。
 * @returns {boolean} ひらいているなら true。
 */
export const loadOpen = () => {
    try {
        return typeof window === 'undefined' || !window.localStorage
            ? true
            : window.localStorage.getItem(OPEN_STORAGE_KEY) !== 'false';
    } catch (e) {
        return true;
    }
};

const saveOpen = (open) => {
    try {
        if (typeof window !== 'undefined' && window.localStorage) {
            window.localStorage.setItem(OPEN_STORAGE_KEY, String(open));
        }
    } catch (e) {
        // 覚えられなくても動く（プライベートウィンドウなど）
    }
};

/**
 * パネルを置く場所（fixed の top / right）。ステージの列のすぐ左、練習相手のパネルがあればその左。
 * @returns {{top: number, right: number}} 置く場所。
 */
export const measureBoardPosition = () => {
    if (typeof document === 'undefined') return { top: 96, right: GAP };
    const stage = document.querySelector(STAGE_SELECTOR);
    const partner = document.querySelector(PARTNER_SELECTOR);
    const top = stage ? Math.round(stage.getBoundingClientRect().top + GAP) : 96;
    let left = stage ? stage.getBoundingClientRect().left : window.innerWidth;
    if (partner) left = Math.min(left, partner.getBoundingClientRect().left);
    return { top, right: Math.round(window.innerWidth - left + GAP) };
};

const initialState = (vm) => {
    if (!vm || !vm.runtime) return null;
    const ext = getExtension(vm);
    if (ext && typeof ext.getPracticeBoardState === 'function') return ext.getPracticeBoardState();
    return vm.runtime.studuinoPracticeBoardState || null;
};

const StuduinoPracticeBoardContainer = ({ editorVisible = true, partnerKey = null, studuinoMode = false, vm }) => {
    const [boardState, setBoardState] = useState(() => initialState(vm));
    const [open, setOpen] = useState(loadOpen);
    const [position, setPosition] = useState(null);
    // タッチセンサーを「はなした」値にそろえたポート（拡張機能を読みこんだ直後や、入出力の設定でタッチセンサーを
    // 別のポートに移した直後は 0 = 押した、になっているため。ポートごとに 1 回そろえる）
    const touchReadyRef = useRef(null);

    useEffect(() => {
        if (!vm || !vm.runtime) return () => {};
        const handleState = (state) => setBoardState(state);
        setBoardState(initialState(vm));
        vm.runtime.on(STATE_EVENT, handleState);
        return () => vm.runtime.removeListener(STATE_EVENT, handleState);
    }, [vm]);

    const setSensor = useCallback(
        (port, value) => {
            const ext = getExtension(vm);
            if (ext && typeof ext.setPracticeSensorValue === 'function') ext.setPracticeSensorValue(port, value);
        },
        [vm],
    );

    // タッチセンサーのポートは入出力の設定で決まる（#2816。VM が状態の layout に入れる）
    const touchPort = ((boardState && boardState.layout) || DEFAULT_LAYOUT).sensors.touch;

    // 練習用の基板のタッチセンサーは、はじめ「はなした」値にする（押すと 0 の Studuino と同じ向きで練習できるように）。
    // パネルを出したとき・タッチセンサーのポートが変わったときに 1 回だけ（生徒がボタンで変えたあとは触らない）
    useEffect(() => {
        if (!boardState || boardState.mode !== 'practice') return;
        if (!touchPort) {
            // タッチセンサーを外したら、もう一度つけたときにそろえなおす（VM は新しいポートを 0 から始める）
            touchReadyRef.current = null;
            return;
        }
        if (touchReadyRef.current === touchPort) return;
        touchReadyRef.current = touchPort;
        if (boardState.sensors && boardState.sensors[touchPort] === 0) {
            setSensor(touchPort, TOUCH_RELEASED_VALUE);
        }
    }, [boardState, setSensor, touchPort]);

    // Studuino モードの練習用の基板は右の列に出す（#3103）
    const visible = Boolean(!studuinoMode && boardState && editorVisible);

    // 置く場所（ステージの大きさ・窓の大きさ・練習相手のパネルが出る/たたむで測り直す）
    useEffect(() => {
        if (!visible || typeof window === 'undefined') return () => {};
        const update = () => setPosition(measureBoardPosition());
        update();
        // 練習相手のパネルは同じときに portal で描かれるので、描かれたあとにも測る
        const timer = setTimeout(update, 0);
        window.addEventListener('resize', update);
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(update) : null;
        if (observer) {
            const stage = document.querySelector(STAGE_SELECTOR);
            const partner = document.querySelector(PARTNER_SELECTOR);
            if (stage) observer.observe(stage);
            if (partner) observer.observe(partner);
        }
        return () => {
            clearTimeout(timer);
            window.removeEventListener('resize', update);
            if (observer) observer.disconnect();
        };
    }, [visible, partnerKey, open]);

    const handleTouch = useCallback(
        (pressed) => touchPort && setSensor(touchPort, pressed ? TOUCH_PRESSED_VALUE : TOUCH_RELEASED_VALUE),
        [setSensor, touchPort],
    );
    const handleClose = useCallback(() => {
        setOpen(false);
        saveOpen(false);
    }, []);
    const handleOpen = useCallback(() => {
        setOpen(true);
        saveOpen(true);
    }, []);

    if (!visible || typeof document === 'undefined') return null;
    return ReactDOM.createPortal(
        <StuduinoPracticeBoard
            boardState={boardState}
            onClose={handleClose}
            onOpen={handleOpen}
            onSensorChange={setSensor}
            onTouch={handleTouch}
            open={open}
            position={position}
            touchPressedValue={TOUCH_PRESSED_VALUE}
        />,
        document.body,
    );
};

StuduinoPracticeBoardContainer.propTypes = {
    // コード・Ruby のタブで、ステージを全画面にしていないとき true
    editorVisible: PropTypes.bool,
    // 練習相手のパネルが変わったら置く場所を測り直すためのキー（いまのチャレンジの id。相手がいなければ null）
    partnerKey: PropTypes.string,
    // Studuino モードか（Studuino モードでは出さない。練習用の基板は右の列に出る）
    studuinoMode: PropTypes.bool,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => {
    const tab = state.scratchGui.editorTab.activeTabIndex;
    const mode = state.scratchGui.mode;
    const current = getCurrentChallenge(state);
    return {
        editorVisible:
            (tab === BLOCKS_TAB_INDEX || tab === RUBY_TAB_INDEX) && !mode.isFullScreen && !mode.isPlayerOnly,
        partnerKey: current && current.challenge.partner ? current.challenge.id : null,
        studuinoMode: isStuduinoMode(state),
        vm: state.scratchGui.vm,
    };
};

export { StuduinoPracticeBoardContainer };
export default connect(mapStateToProps)(StuduinoPracticeBoardContainer);
