// 日本語モードで作った作品の印を、日本語で書いているかに合わせて作品に書き、印のある作品を開いたら日本語のタブへ移す
// コンテナ（#4397）。何も描かない。印の置き場と理由は lib/dncl/dncl-project-mark.js。
//   - 書く・消す: 日本語で書いているか（redux の dnclMode）が変わったとき。日本語のタブを開くと書き、ルビータブを開く・
//     コードタブの「すべてのブロックを使う」・日本語にできなかったときに消す。保存は VM の extensionStorage をそのまま書くので、
//     保存の入口（コンピューター・Google ドライブ・クラスの提出）ごとに手を入れなくてよい。
//   - 読む: 作品を読みこんだとき（VM の PROJECT_LOADED）。入口（コンピューターのファイル・Google ドライブ・URL・クラスの課題）は
//     どれも VM に読みこむので、Studuino モード（containers/studuino-mode-sync.jsx）と同じく 1 か所で見る。
//   - 日本語のタブへ移るのは、コードタブから日本語のタブを押したときと同じ道（containers/ruby-tab.jsx）。日本語にできない
//     ブロックがあれば、これまでどおりコードタブに留めて段で示し、日本語モードを外す（印も消える）。
import { getStuduinoSettings } from '@smalruby/scratch-vm/src/extensions/scratch3_smalrubot_s1/studuino-settings';
import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { connect } from 'react-redux';
import { hasJapaneseModeMark, setJapaneseModeMark, shouldOpenJapaneseTab } from '../lib/dncl/dncl-project-mark';
import { isJapaneseTabOffered } from '../lib/lessons/japanese-tab-offered';
import { isStuduinoModeSettings } from '../lib/studuino-mode';
import { activateTab, JAPANESE_TAB_INDEX } from '../reducers/editor-tab';
import { getLessonDnclModeAllowed } from '../reducers/lesson-mode';

const PROJECT_LOADED = 'PROJECT_LOADED';

const DnclProjectModeSync = ({
    dnclMode,
    japaneseAvailable,
    japaneseLocked,
    japaneseTabActive,
    onOpenJapanese,
    vm,
}) => {
    // 読みこみのときの判断は、そのときの値で行う（リスナーは vm ごとに 1 回だけ付ける）
    const stateRef = useRef({});
    stateRef.current = { dnclMode, japaneseAvailable, japaneseLocked, japaneseTabActive, onOpenJapanese };

    // 日本語で書いているかが変わったら、作品の印を合わせる。はじめに日本語で書いていないときは、
    // 開いた作品の印をすぐには消さない（日本語の表示でない・レッスンの途中で開けなかった作品の印を残す）
    const prevDnclModeRef = useRef(dnclMode);
    useEffect(() => {
        const runtime = vm && vm.runtime;
        if (dnclMode) setJapaneseModeMark(runtime, true);
        else if (prevDnclModeRef.current) setJapaneseModeMark(runtime, false);
        prevDnclModeRef.current = dnclMode;
    }, [vm, dnclMode]);

    // 印のある作品を開いて日本語のタブへ移ろうとしたが、日本語にできずに日本語のタブを離れた（日本語で書いていない）ら、
    // 印を消す。日本語にできないブロックのある作品が、ふつうのモードで直して保存したあとも、開くたびに日本語のタブへ
    // 移ろうとして段を出し続けないようにする。日本語で書いたまま（コードタブの通知が残る）なら、印は残す。
    const openingRef = useRef(false);
    const prevTabActiveRef = useRef(japaneseTabActive);
    useEffect(() => {
        const leftJapaneseTab = prevTabActiveRef.current && !japaneseTabActive;
        prevTabActiveRef.current = japaneseTabActive;
        if (!openingRef.current) return;
        if (dnclMode) {
            openingRef.current = false;
        } else if (leftJapaneseTab) {
            openingRef.current = false;
            setJapaneseModeMark(vm && vm.runtime, false);
        }
    }, [vm, dnclMode, japaneseTabActive]);

    useEffect(() => {
        if (!vm || !vm.runtime) return () => {};
        const runtime = vm.runtime;
        const handleLoaded = () => {
            const state = stateRef.current;
            openingRef.current = false;
            const marked = hasJapaneseModeMark(runtime);
            if (
                shouldOpenJapaneseTab({
                    marked,
                    japaneseAvailable: state.japaneseAvailable,
                    japaneseLocked: state.japaneseLocked,
                    // redux の Studuino モードは、同じ読みこみでまだ写っていないことがあるので VM から読む
                    studuinoMode: isStuduinoModeSettings(getStuduinoSettings(runtime)),
                    japaneseTabActive: state.japaneseTabActive,
                })
            ) {
                openingRef.current = true;
                state.onOpenJapanese();
                return;
            }
            // 日本語で書いたまま印のない作品（古い作品・新しい作品）を開いたら、その作品も日本語で書いている。
            // ただし書くのは、この読みこみを見ているほかの処理が終わってから。ruby-tab も同じ読みこみで印を読み、
            // 日本語で作った作品だけ日本語モードを保つ（#4521）ので、先に書くと印のない作品と見分けられない
            if (!marked && state.dnclMode) {
                Promise.resolve().then(() => {
                    if (stateRef.current.dnclMode) setJapaneseModeMark(runtime, true);
                });
            }
        };
        runtime.on(PROJECT_LOADED, handleLoaded);
        return () => runtime.removeListener(PROJECT_LOADED, handleLoaded);
    }, [vm]);
    return null;
};

DnclProjectModeSync.propTypes = {
    dnclMode: PropTypes.bool.isRequired,
    japaneseAvailable: PropTypes.bool.isRequired,
    japaneseLocked: PropTypes.bool.isRequired,
    japaneseTabActive: PropTypes.bool.isRequired,
    onOpenJapanese: PropTypes.func.isRequired,
    vm: PropTypes.shape({
        runtime: PropTypes.object,
    }),
};

const mapStateToProps = (state) => ({
    dnclMode: Boolean(state.scratchGui.dnclMode && state.scratchGui.dnclMode.dnclMode),
    japaneseAvailable: isJapaneseTabOffered(state),
    // Studuino モードは VM から読むので、ここではレッスンだけ（containers/gui.jsx の japaneseTabLocked のうち）
    japaneseLocked: !getLessonDnclModeAllowed(state),
    japaneseTabActive: state.scratchGui.editorTab.activeTabIndex === JAPANESE_TAB_INDEX,
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    // コードタブ（またはルビータブ）から日本語のタブを押したときと同じ（ruby-tab が日本語にして日本語モードにする）
    onOpenJapanese: () => dispatch(activateTab(JAPANESE_TAB_INDEX)),
});

export { DnclProjectModeSync };
export default connect(mapStateToProps, mapDispatchToProps)(DnclProjectModeSync);
