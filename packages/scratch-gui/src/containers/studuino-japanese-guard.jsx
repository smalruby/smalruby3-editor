// 日本語モードと Studuino モードを同時に使わせないコンテナ（#3084）。何も描かない。
// 最初のリリースでは、Studuino モード（書きこんで動かす）の間は日本語モードを使わない（基板には画面が無く、
// 日本語モードのコンソールが使えない）。重なったとき（日本語タブで「書きこんで動かす」を選んだ・日本語タブや
// 日本語モードのまま Studuino モードの作品を開いた・URL の tab=japanese で Studuino モードの作品を開いた）に、
// 1 回だけ知らせて日本語モードをやめる。日本語タブからコードタブへ移すのは ruby-tab（日本語モードの錠と同じ道）。
// この重なりのガードで止めるのは Studuino モードだけ。通常モード（つないで動かす）でも、アーテックロボを足すと
// しばらく日本語のタブを押せなくなるが、それは別の決まり（docs/design-system/textbook-layout.md の
// 「日本語のタブを押せなくする」）。設計は docs/studuino-mode/README.md。
import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { connect } from 'react-redux';
import { conflictsWithJapanese } from '../lib/studuino-mode';
import { showStandardAlert } from '../reducers/alerts';
import { requestExternalExitDnclMode, setDnclMode } from '../reducers/dncl-mode';
import { JAPANESE_TAB_INDEX } from '../reducers/editor-tab';
import { isStuduinoMode } from '../reducers/studuino-mode';

/** 知らせのアラートの id（lib/alerts/index.jsx）。 */
const STUDUINO_JAPANESE_ALERT_ID = 'studuinoJapaneseUnavailable';

const StuduinoJapaneseGuard = ({ conflict, onConflict }) => {
    // 重なった瞬間だけ知らせる（日本語の誤りでコードタブへ移れず日本語タブに残ったときに、くり返さない）
    const conflictRef = useRef(false);
    useEffect(() => {
        if (conflict && !conflictRef.current) onConflict();
        conflictRef.current = conflict;
    }, [conflict, onConflict]);
    return null;
};

StuduinoJapaneseGuard.propTypes = {
    conflict: PropTypes.bool.isRequired,
    onConflict: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    conflict: conflictsWithJapanese({
        studuinoMode: isStuduinoMode(state),
        dnclMode: Boolean(state.scratchGui.dnclMode && state.scratchGui.dnclMode.dnclMode),
        japaneseTabActive: state.scratchGui.editorTab.activeTabIndex === JAPANESE_TAB_INDEX,
    }),
});

const mapDispatchToProps = (dispatch) => ({
    onConflict: () => {
        dispatch(showStandardAlert(STUDUINO_JAPANESE_ALERT_ID));
        // コードタブの日本語モードのお知らせの「やめる」と同じ: ブロックはすぐ全部にもどし、ruby-tab に知らせる
        dispatch(setDnclMode(false));
        dispatch(requestExternalExitDnclMode());
    },
});

export { StuduinoJapaneseGuard, STUDUINO_JAPANESE_ALERT_ID };
export default connect(mapStateToProps, mapDispatchToProps)(StuduinoJapaneseGuard);
