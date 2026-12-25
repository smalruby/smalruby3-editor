import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { connect } from 'react-redux';
import GUI from '../../containers/gui.jsx';
import { saveBackpackObject } from '../../lib/backpack-api.js';
import codePayload from '../../lib/backpack/code-payload.js';
import ConnectedIntlProvider from '../../lib/connected-intl-provider.jsx';
import { COSTUMES_TAB_INDEX, JAPANESE_TAB_INDEX } from '../../reducers/editor-tab.js';
import { isAskingRubyLine, isLessonMode } from '../../reducers/lesson-mode.js';
import { setFullScreen } from '../../reducers/mode.js';
import { leaveMobileGuiActions, setMobileGui } from '../../reducers/textbook-layout.js';
import MobileDrawer from '../mobile-drawer/mobile-drawer.jsx';
import MobileModeNotice from '../mobile-mode-notice/mobile-mode-notice.jsx';
import MobileOrientationGate from '../mobile-orientation-gate/mobile-orientation-gate.jsx';
import MobilePaintToolbarToggle from '../mobile-paint-toolbar-toggle/mobile-paint-toolbar-toggle.jsx';
import MobileSideRail from '../mobile-side-rail/mobile-side-rail.jsx';
import MobileSpritePanel from '../mobile-sprite-panel/mobile-sprite-panel.jsx';
// Side-effect import: グローバル CSS で upstream <GUI> の layout を上書きする。
// `body.smalruby-mobile-mode` を起点にしたセレクタなので、MobileGui が
// マウントされていない (= class が無い) 時はデスクトップに何も影響しない。
import './mobile-gui.css';
import { useConsolePlayView } from './use-console-play-view.js';

/**
 * 狭幅 viewport 用の独立 GUI シェル。
 *
 * 設計方針: upstream の <GUI> には手を入れず、本コンポーネントから
 * `body.smalruby-mobile-mode` 起点の CSS とサイドレール / ドロワー /
 * スプライトパネル等の mobile-only UI で覆い被せる。
 *
 * iOS Safari 等の狭幅 viewport では自動的にこちらがマウントされる。
 * @param {object} props - <GUI> と同じ props
 * @returns {JSX.Element} <GUI> + 各種 mobile-only コンポーネント
 */
const MOBILE_MODE_CLASS = 'smalruby-mobile-mode';
const MOBILE_FULLSCREEN_CLASS = 'smalruby-mobile-fullscreen';
const MOBILE_BACKPACK_OPEN_CLASS = 'smalruby-mobile-backpack-open';

const MobileGui = ({
    activeTabIndex,
    askingLine = false,
    consoleVisible,
    handyFeaturesOn,
    isFullScreen,
    lessonModeActive,
    onLeaveMobileGui,
    onOpenPlayView,
    onSetMobileGui,
    vm,
    ...props
}) => {
    // スマホの画面でも、カメラとバックパックは便利な機能の入・切に従う（切りかえはドロワー）。
    // パレットをたたむ ◀ だけは、コードの場所を空けるためにいつも出す（selectPaletteToggleShown・
    // docs/design-system/textbook-layout.md）。
    // 抜けるときは、PC の画面で開けなくならないよう、たたんだパレットを開く（leaveMobileGuiActions）。
    const handyFeaturesRef = useRef(handyFeaturesOn);
    handyFeaturesRef.current = handyFeaturesOn;
    useEffect(() => {
        onSetMobileGui(true);
        return () => onLeaveMobileGui(handyFeaturesRef.current);
    }, [onLeaveMobileGui, onSetMobileGui]);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [spriteTabActive, setSpriteTabActive] = useState(false);
    const [paintToolbarCollapsed, setPaintToolbarCollapsed] = useState(false);
    const [backpackOpen, setBackpackOpen] = useState(false);
    const handleOpenDrawer = useCallback(() => setDrawerOpen(true), []);
    const handleCloseDrawer = useCallback(() => setDrawerOpen(false), []);
    const handleSpriteTabActiveChange = useCallback((active) => setSpriteTabActive(active), []);
    // 「何行目でしょう？」の問いのあいだは、サイドレールのボタンも答えとして受けるので、一覧を自分でしまえない。
    // 開いたまま次のチャレンジで問いが始まると、一覧がプログラムを覆ったままになるため、始まったら閉じる (#4944)
    useEffect(() => {
        if (askingLine) setSpriteTabActive(false);
    }, [askingLine]);
    const handleTogglePaintToolbar = useCallback(() => setPaintToolbarCollapsed((v) => !v), []);
    const handleToggleBackpack = useCallback(() => setBackpackOpen((v) => !v), []);
    // 便利な機能を切にしたら、開いていたバックパックも閉じる（ボタンが消えて閉じられなくなるため）
    useEffect(() => {
        if (!handyFeaturesOn) setBackpackOpen(false);
    }, [handyFeaturesOn]);

    // 日本語タブのコンソールは、編集中はステージごと隠れて見えない。プログラムが表示したり
    // 答えを待ったりしたら、再生の画面に移してコンソールと入力欄を見せる (#2551)。
    useConsolePlayView({
        vm,
        active: activeTabIndex === JAPANESE_TAB_INDEX && consoleVisible,
        isFullScreen,
        onOpen: onOpenPlayView,
    });

    // 上部ツールバー出し入れトグルは「コスチュームタブ + スプライトタブ非active」の
    // ときだけ意味があるので、その時だけ active にする。
    const paintToolbarToggleActive = activeTabIndex === COSTUMES_TAB_INDEX && !spriteTabActive;

    // コスチュームタブに入る (active が立つ) たびに、ツールバーを「展開」状態に
    // リセットする。最初は全機能を見せておきたいため (要望)。
    useEffect(() => {
        if (paintToolbarToggleActive) {
            setPaintToolbarCollapsed(false);
        }
    }, [paintToolbarToggleActive]);

    // canvas をクリックしたら (= 描画 / 選択を始めたら) 自動的にツールバーを
    // 折りたたむ。少しでもユーザーの操作回数を減らすため (要望)。
    // 既に折りたたまれている / コスチュームタブ非アクティブのときは何もしない。
    useEffect(() => {
        if (!paintToolbarToggleActive || paintToolbarCollapsed) return () => {};
        if (typeof document === 'undefined') return () => {};
        const handler = (event) => {
            const canvas = document.querySelector('[class*="paper-canvas_paper-canvas"]');
            if (canvas && (event.target === canvas || canvas.contains(event.target))) {
                setPaintToolbarCollapsed(true);
            }
        };
        // capture フェーズで拾うことで、scratch-paint 側の handler が止めても
        // 確実に検知できる。
        document.addEventListener('pointerdown', handler, true);
        return () => document.removeEventListener('pointerdown', handler, true);
    }, [paintToolbarToggleActive, paintToolbarCollapsed]);

    // ペイントツール (左の mode-selector) をタップしたらツールバーを自動展開
    // (要望)。すでに展開中なら何もしない (state 変化なしで no-op)。
    useEffect(() => {
        if (!paintToolbarToggleActive) return () => {};
        if (typeof document === 'undefined') return () => {};
        const handler = (event) => {
            const modeSelector = document.querySelector('[class*="paint-editor_mode-selector"]');
            if (modeSelector && (event.target === modeSelector || modeSelector.contains(event.target))) {
                setPaintToolbarCollapsed(false);
            }
        };
        document.addEventListener('pointerdown', handler, true);
        return () => document.removeEventListener('pointerdown', handler, true);
    }, [paintToolbarToggleActive]);

    // マウント中だけ <html>/<body> に mobile-mode class を付ける (mobile-gui.css の
    // :global ルールがこの class を起点として upstream <GUI> の layout を
    // 上書きする)。MobileGui がアンマウントされたら class を取り除いて
    // デスクトップ挙動に戻す。
    //
    // また、Blockly のワークスペース SVG はマウント直後に injectionDiv の
    // サイズを基にレイアウトを決めるため、その時点でまだ desktop 幅 (~646px) で
    // 計算済みになっている。後から CSS 経由で 390px に縮めても再計算は走らず、
    // ズームコントロールが viewport 外に取り残される。class を付けた直後に
    // window の resize を発火して Blockly に再計測を促す。
    // Redux の isFullScreen を body class に反映。CSS 側で
    // `.smalruby-mobile-fullscreen` を起点に右ペイン (gui_stage-and-target-wrapper)
    // の表示を復活させる。以前は CSS `:has()` で同等のことをしていたが
    // 古い iOS Safari で動作しないことがあったので JS 制御に切り替え。
    // バックパック開閉を body class に反映。CSS 側で
    // `.smalruby-mobile-backpack-open` をトリガーに upstream の <Backpack>
    // を画面下部に表示する。デフォルトは hidden (mobile-gui.css の section 6)。
    //
    // 加えて、upstream の backpack は collapsed 時に items list (drop-area の
    // ref 取得元) を JSX で出さないため、collapsed のままだとドラッグ&ドロップが
    // 動作しない。我々のトグルで開いたときは upstream の「Backpack」ヘッダーを
    // 自動クリックして expanded にし、drop area を有効化する。閉じたときは
    // 同様に collapsed に戻して中身の getContents() を停止させる。
    useEffect(() => {
        if (typeof document === 'undefined') return () => {};
        if (backpackOpen) {
            document.body.classList.add(MOBILE_BACKPACK_OPEN_CLASS);
        } else {
            document.body.classList.remove(MOBILE_BACKPACK_OPEN_CLASS);
        }
        // 次フレームで状態同期: backpackOpen と upstream backpack の expanded
        // 状態を一致させる。
        const raf = window.requestAnimationFrame(() => {
            const header = document.querySelector('[class*="backpack_backpack-header"]');
            if (!header) return;
            const list = document.querySelector('[class*="backpack_backpack-list"]');
            const upstreamExpanded = Boolean(list);
            if (backpackOpen && !upstreamExpanded) header.click();
            else if (!backpackOpen && upstreamExpanded) header.click();
        });
        return () => {
            window.cancelAnimationFrame(raf);
            document.body.classList.remove(MOBILE_BACKPACK_OPEN_CLASS);
        };
    }, [backpackOpen]);

    useEffect(() => {
        if (typeof document === 'undefined') return () => {};
        if (isFullScreen) {
            document.body.classList.add(MOBILE_FULLSCREEN_CLASS);
        } else {
            document.body.classList.remove(MOBILE_FULLSCREEN_CLASS);
        }
        return () => document.body.classList.remove(MOBILE_FULLSCREEN_CLASS);
    }, [isFullScreen]);

    /*
     * モバイル (狭幅 viewport で自動的に MobileGui がマウントされる) で
     * コードブロックをバックパックに drop できるようにする補助レイヤー。
     *
     * 背景:
     * upstream の `<Backpack>` (containers/backpack.jsx) はブロックドロップを
     * `state.blockDragOverBackpack` フラグで判定している。これは
     * `mouseenter` / `mouseleave` で更新されるが、scratch-blocks の block
     * drag は pointer capture を行うため、タッチでは他要素 (= backpack) に
     * mouseenter/mouseleave が届かず、`blockDragOverBackpack` が常に false。
     * 結果として drop が upstream の `handleDrop` に渡らない。
     *
     * さらに synthetic な mouseenter dispatch も試したが、scratch-blocks の
     * `BLOCK_DRAG_UPDATE` が末尾で `over=false` を吐く挙動 (block を release
     * 直前の状態で評価する) のため、`blockDragOutsideWorkspace` が false に
     * 戻ってしまい、合成 mouseenter のロジックも空振りする。
     *
     * 対策: 上記いずれにも依存せず、本コンポーネントから直接保存する:
     *
     * 1. document の pointermove / touchmove / mousemove で最後の位置を保持
     * 2. VM の `BLOCK_DRAG_END` でブロックが drop された瞬間を検知
     * 3. 最後の位置が backpack-list の bounding rect に入っていれば、
     *    `codePayload` でブロックを payload 化、`saveBackpackObject` で
     *    localStorage に保存
     * 4. 保存後、upstream の `<Backpack>` を一度 collapse → expand させて
     *    `getContents` を再走、追加した item を一覧に反映させる。
     *
     * PC (広幅 viewport) では `<MobileGui>` 自体がマウントされないので
     * 副作用なし。upstream の通常 drop 経路 (mouseenter ベース) はそのまま。
     */
    useEffect(() => {
        if (typeof document === 'undefined' || !vm) return () => {};
        let lastX = 0;
        let lastY = 0;
        const updatePointer = (e) => {
            const point = e.touches?.[0] || e;
            if (typeof point.clientX === 'number') {
                lastX = point.clientX;
                lastY = point.clientY;
            }
        };
        const isPointerOverBackpack = () => {
            const list = document.querySelector('[class*="backpack_backpack-list"]');
            if (!list) return false;
            const r = list.getBoundingClientRect();
            return lastX >= r.left && lastX <= r.right && lastY >= r.top && lastY <= r.bottom;
        };
        const refreshBackpackContents = () => {
            // upstream Backpack の getContents() を呼ぶ手段が外から無いので、
            // header を 2 回 click して collapse → expand させて再フェッチする。
            const header = document.querySelector('[class*="backpack_backpack-header"]');
            if (!header) return;
            header.click();
            window.setTimeout(() => header.click(), 30);
        };
        const handleBlockDragEnd = (blocks, topBlockId) => {
            if (!Array.isArray(blocks) || blocks.length === 0) return;
            if (!isPointerOverBackpack()) return;
            // codePayload は blockToImage を含み内部で同期 throw する場合が
            // あるので Promise.resolve でラップしてから .catch でフォールバック。
            // 失敗してもコード自体の保存は試す (thumbnail 無しは upstream の
            // getContents が「画像未設定」アイテムとして扱う = 視覚的に劣化
            // するが機能はする)。
            Promise.resolve()
                .then(() => codePayload({ blockObjects: blocks, topBlockId }))
                .catch(() => ({
                    type: 'script',
                    name: 'code',
                    mime: 'application/json',
                    // thumbnail 失敗時のフォールバック。upstream の
                    // getContents は body / thumbnail を空文字でも読み込める
                    // (リスト表示では「サムネイル無しの script アイテム」)。
                    body: '',
                    thumbnail: '',
                }))
                .then((payload) =>
                    saveBackpackObject({
                        host: 'localStorage',
                        ...payload,
                    }),
                )
                .then(() => {
                    refreshBackpackContents();
                })
                .catch((err) => {
                    // eslint-disable-next-line no-console
                    console.error('Failed to save block to backpack:', err);
                });
        };
        document.addEventListener('mousemove', updatePointer, { passive: true });
        document.addEventListener('pointermove', updatePointer, { passive: true });
        document.addEventListener('touchmove', updatePointer, { passive: true });
        document.addEventListener('touchstart', updatePointer, { passive: true });
        vm.addListener('BLOCK_DRAG_END', handleBlockDragEnd);
        return () => {
            document.removeEventListener('mousemove', updatePointer);
            document.removeEventListener('pointermove', updatePointer);
            document.removeEventListener('touchmove', updatePointer);
            document.removeEventListener('touchstart', updatePointer);
            vm.removeListener('BLOCK_DRAG_END', handleBlockDragEnd);
        };
    }, [vm]);

    useEffect(() => {
        if (typeof document === 'undefined') return () => {};
        document.documentElement.classList.add(MOBILE_MODE_CLASS);
        document.body.classList.add(MOBILE_MODE_CLASS);
        if (typeof window !== 'undefined') {
            // CSS が適用された後の rAF で resize を投げる (同一フレーム内では
            // class 適用前の幅で測ってしまうため)。
            const raf = window.requestAnimationFrame(() => {
                window.dispatchEvent(new Event('resize'));
            });
            return () => {
                window.cancelAnimationFrame(raf);
                document.documentElement.classList.remove(MOBILE_MODE_CLASS);
                document.body.classList.remove(MOBILE_MODE_CLASS);
            };
        }
        return () => {
            document.documentElement.classList.remove(MOBILE_MODE_CLASS);
            document.body.classList.remove(MOBILE_MODE_CLASS);
        };
    }, []);
    return (
        <>
            <GUI {...props} />
            {/*
             * MobileSideRail / MobileDrawer / MobileSpritePanel /
             * MobilePaintToolbarToggle / MobileOrientationGate は body 直下に
             * Portal で出すため、<GUI> 内側の IntlProvider context を使えない。
             * 別途 ConnectedIntlProvider で包む。
             */}
            <ConnectedIntlProvider>
                <>
                    {/*
                     * 左 48px サイドレールに ☰ + ▶ + 5 タブを集約することで、
                     * 編集エリアが viewport 縦 100% を使えるようにし、上流の
                     * paint editor / sound editor の縦最小サイズを満たす。
                     */}
                    <MobileSideRail
                        onOpenDrawer={handleOpenDrawer}
                        spriteTabActive={spriteTabActive}
                        onSpriteTabActiveChange={handleSpriteTabActiveChange}
                        backpackOpen={backpackOpen}
                        onToggleBackpack={handleToggleBackpack}
                    />
                    <MobileDrawer open={drawerOpen} onClose={handleCloseDrawer} />
                    {/*
                     * スマホモードであることと PC モードへ切り替えられることを
                     * 伝える一度きりの案内 (Issue #865)。閉じたら localStorage に
                     * 記録して以後出さない。レッスンモードに入ったら閉じる
                     * (課題バーに重なるため・Issue #1498)。
                     */}
                    <MobileModeNotice lessonModeActive={lessonModeActive} />
                    <MobileSpritePanel active={spriteTabActive} />
                    {/*
                     * コスチュームタブで上部ツールバーを出し入れするトグル。
                     * 折りたたみ中は body class で paint-editor の上部ツールバーを
                     * display: none にし、canvas + ツールが viewport 縦 100% を
                     * 使えるようにする。
                     */}
                    <MobilePaintToolbarToggle
                        active={paintToolbarToggleActive}
                        collapsed={paintToolbarCollapsed}
                        onToggle={handleTogglePaintToolbar}
                    />
                    {/*
                     * 縦向き時にオーバーレイを出して横にしてもらう。
                     * 上流の paint editor / sound editor の min-width 群が
                     * 390px に収まらないため、横固定運用に倒す。
                     */}
                    <MobileOrientationGate />
                </>
            </ConnectedIntlProvider>
        </>
    );
};

MobileGui.propTypes = {
    activeTabIndex: PropTypes.number.isRequired,
    askingLine: PropTypes.bool,
    consoleVisible: PropTypes.bool,
    handyFeaturesOn: PropTypes.bool,
    isFullScreen: PropTypes.bool.isRequired,
    lessonModeActive: PropTypes.bool,
    onLeaveMobileGui: PropTypes.func.isRequired,
    onOpenPlayView: PropTypes.func.isRequired,
    onSetMobileGui: PropTypes.func.isRequired,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({
    activeTabIndex: state.scratchGui.editorTab.activeTabIndex,
    askingLine: isAskingRubyLine(state),
    consoleVisible: state.scratchGui.smalrubyConsole.visible,
    handyFeaturesOn: !!(state.scratchGui.textbookLayout && state.scratchGui.textbookLayout.handyFeatures),
    isFullScreen: state.scratchGui.mode.isFullScreen,
    lessonModeActive: isLessonMode(state),
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onOpenPlayView: () => dispatch(setFullScreen(true)),
    onLeaveMobileGui: (handyFeatures) => leaveMobileGuiActions(handyFeatures).forEach(dispatch),
    onSetMobileGui: (on) => dispatch(setMobileGui(on)),
});

export default connect(mapStateToProps, mapDispatchToProps)(MobileGui);
