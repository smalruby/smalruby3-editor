import PropTypes from 'prop-types';
import React, { useCallback } from 'react';
import { createPortal } from 'react-dom';
import { FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { stopKeepingTrace } from '../../lib/dncl/dncl-keep-trace.js';
import { activateTabUnlessJapaneseLocked } from '../../lib/japanese-tab-lock-guard.js';
import { isJapaneseLocale } from '../../lib/locale-utils.js';
import { startMobileRun } from '../../lib/mobile-run.js';
import RubyToBlocksConverterHOC from '../../lib/ruby-to-blocks-converter-hoc.jsx';
import {
    BLOCKS_TAB_INDEX,
    COSTUMES_TAB_INDEX,
    JAPANESE_TAB_INDEX,
    RUBY_TAB_INDEX,
    SOUNDS_TAB_INDEX,
} from '../../reducers/editor-tab.js';
import { getLessonDnclModeAllowed } from '../../reducers/lesson-mode.js';
import { setFullScreen } from '../../reducers/mode.js';
import { isStuduinoMode } from '../../reducers/studuino-mode.js';
import { selectHandyFeaturesShown } from '../../reducers/textbook-layout.js';
import codeIcon from '../gui/icon--code.svg';
import costumesIcon from '../gui/icon--costumes.svg';
import japaneseIcon from '../gui/icon--japanese.svg';
import rubyIcon from '../gui/icon--ruby.svg';
import soundsIcon from '../gui/icon--sounds.svg';
import spriteIcon from '../mobile-bottom-tabs/icon--sprite-cat.svg';
import hamburgerIcon from '../mobile-drawer/icon--hamburger.svg';
import playIcon from '../mobile-top-bar/icon--play.svg';
import stopIcon from '../mobile-top-bar/icon--stop.svg';
import backpackIcon from './icon--backpack.svg';
import styles from './mobile-side-rail.css';

const SPRITE_KEY = 'sprite';

/**
 * 横向き専用 Mobile UI の左 48px サイドレール。
 *
 * 上下のメニューバーを廃止し、本コンポーネントに ☰ + ▶/⏹ + 5 タブ
 * (sprite/code/costume/sound/ruby) を集約することで、編集エリアが viewport
 * 縦 100% を使えるようになる (上流の paint editor / sound editor の縦最低
 * サイズを満たすため)。
 *
 * 配置:
 * - top: ☰ (drawer 開閉) + ▶/⏹ (全画面ステージ切替)
 * - middle: 5 タブ
 * - bottom: 余白 (将来的にプロジェクト保存ステータス等を入れる枠)
 *
 * スプライトタブの active state は親 (MobileGui) 管理。
 * @param {object} props - props
 * @param {object} props.vm - scratch-vm
 * @param {boolean} props.isFullScreen - 全画面ステージ中か
 * @param {boolean} props.isStarted - VM が start 済みか
 * @param {boolean} [props.isRunning] - プログラムが動いているか。全画面の ⏹ は、動き終わっていれば
 *   日本語タブの実行回数とトレース表を残して止める（全画面から戻って結果を読めるように・#4555）
 * @param {number} props.activeTabIndex - editorTab Redux 値
 * @param {boolean} props.spriteTabActive - スプライトタブが active か
 * @param {Function} props.onSetFullScreen - setFullScreen ディスパッチャ
 * @param {Function} props.onActivateTab - activateTab ディスパッチャ
 * @param {Function} props.onOpenDrawer - drawer を開くコールバック (親管理)
 * @param {Function} props.onSpriteTabActiveChange - スプライトタブ active 切替
 * @param {boolean} props.backpackOpen - バックパックパネルが開いているか (親管理)
 * @param {Function} props.onToggleBackpack - バックパックパネル開閉切替 (親管理)
 * @param {boolean} [props.backpackShown] - バックパックのボタンを出すか（便利な機能が入のときだけ・
 *   docs/design-system/textbook-layout.md）
 * @param {?Function} [props.targetCodeToBlocks] - 書きかえた Ruby（日本語）をブロックに変える（HOC から）。
 *   ▶ は PC の旗と同じく、動かす前にこれで変える (#3375)
 * @param {boolean} [props.japaneseTabAvailable] - 日本語タブを出すか（日本語の表示のときだけ）
 * @param {boolean} [props.japaneseTabLocked] - 日本語タブを押せなくするか（日本語を使わないレッスン・Studuino モード）
 * @param {boolean} [props.submitReminderDue] - 「提出しよう」の吹き出しを出す時か (#1835)。
 *   スマホでは「提出する」が ☰ のドロワーの中にあるので、☰ に小さな点を出して知らせる
 * @returns {JSX.Element|null} portal で document.body 直下にレンダリング
 */
const MobileSideRailComponent = ({
    vm,
    isFullScreen,
    isStarted,
    isRunning = false,
    activeTabIndex,
    spriteTabActive,
    submitReminderDue = false,
    japaneseTabAvailable = false,
    japaneseTabLocked = false,
    onSetFullScreen,
    onActivateTab,
    onOpenDrawer,
    onSpriteTabActiveChange,
    backpackOpen,
    backpackShown = false,
    onToggleBackpack,
    targetCodeToBlocks = null,
}) => {
    const intl = useIntl();
    const handlePlayClick = useCallback(
        (e) => {
            const target = e?.currentTarget;
            if (target) target.blur();
            if (isFullScreen) {
                // After the run the ⏹ is the way back to the editor: keep what the run showed.
                // While it runs, it stops as the stop button of the PC does (the counts start over).
                if (isRunning) vm.stopAll();
                else stopKeepingTrace(vm);
                onSetFullScreen(false);
                return;
            }
            startMobileRun({ intl, isStarted, onSetFullScreen, targetCodeToBlocks, vm })
                .then((ran) => {
                    // The HOC shows the error on the Ruby (Japanese) tab: close the sprite tab over it.
                    if (!ran) onSpriteTabActiveChange(false);
                })
                .catch((error) => {
                    // eslint-disable-next-line no-console
                    console.error('[MobileSideRail] run error:', error);
                });
        },
        [vm, intl, isFullScreen, isStarted, isRunning, onSetFullScreen, onSpriteTabActiveChange, targetCodeToBlocks],
    );

    const handleMenuClick = useCallback(
        (e) => {
            onOpenDrawer();
            const target = e?.currentTarget;
            if (target) target.blur();
        },
        [onOpenDrawer],
    );

    const handleBackpackClick = useCallback(
        (e) => {
            onToggleBackpack();
            const target = e?.currentTarget;
            if (target) target.blur();
        },
        [onToggleBackpack],
    );

    const handleTabClick = useCallback(
        (event) => {
            const key = event.currentTarget.dataset.tabKey;
            if (key === SPRITE_KEY) {
                onSpriteTabActiveChange(true);
                return;
            }
            onSpriteTabActiveChange(false);
            const tabIndex = parseInt(event.currentTarget.dataset.tabIndex, 10);
            if (!Number.isNaN(tabIndex)) onActivateTab(tabIndex, activeTabIndex);
        },
        [activeTabIndex, onActivateTab, onSpriteTabActiveChange],
    );

    if (typeof document === 'undefined') return null;

    // 順序は PC 版と揃える: コード / コスチューム / 音 / ルビー / 日本語 / スプライト
    const tabs = [
        {
            key: 'code',
            tabIndex: BLOCKS_TAB_INDEX,
            iconSrc: codeIcon,
            label: (
                <FormattedMessage
                    defaultMessage="Code"
                    description="Button to get to the code panel"
                    id="gui.gui.codeTab"
                />
            ),
        },
        {
            key: 'costume',
            tabIndex: COSTUMES_TAB_INDEX,
            iconSrc: costumesIcon,
            label: (
                <FormattedMessage
                    defaultMessage="Costumes"
                    description="Button to get to the costumes panel"
                    id="gui.gui.costumesTab"
                />
            ),
        },
        {
            key: 'sound',
            tabIndex: SOUNDS_TAB_INDEX,
            iconSrc: soundsIcon,
            label: (
                <FormattedMessage
                    defaultMessage="Sounds"
                    description="Button to get to the sounds panel"
                    id="gui.gui.soundsTab"
                />
            ),
        },
        {
            key: 'ruby',
            tabIndex: RUBY_TAB_INDEX,
            iconSrc: rubyIcon,
            label: (
                <FormattedMessage
                    defaultMessage="Ruby"
                    description="Button to get to the Ruby panel"
                    id="gui.smalruby3.gui.rubyTab"
                />
            ),
        },
        // 日本語タブ（docs/dncl/design.md 1 章）。PC と同じくルビーの次。日本語の表示のときだけ出す
        ...(japaneseTabAvailable
            ? [
                  {
                      key: 'japanese',
                      tabIndex: JAPANESE_TAB_INDEX,
                      iconSrc: japaneseIcon,
                      disabled: japaneseTabLocked,
                      label: (
                          <FormattedMessage
                              defaultMessage="Japanese"
                              description="Button to get to the Japanese (共通テスト用プログラム表記) panel"
                              id="gui.smalruby3.gui.japaneseTab"
                          />
                      ),
                  },
              ]
            : []),
        {
            key: SPRITE_KEY,
            tabIndex: null,
            iconSrc: spriteIcon,
            label: (
                <FormattedMessage
                    defaultMessage="Sprite"
                    description="Sprite info label"
                    id="gui.SpriteInfo.sprite"
                />
            ),
        },
    ];

    const isTabActive = (tab) => {
        if (tab.key === SPRITE_KEY) return spriteTabActive;
        if (spriteTabActive) return false;
        return activeTabIndex === tab.tabIndex;
    };

    return createPortal(
        <nav className={styles.rail} data-testid="mobile-side-rail" aria-label="mobile side navigation">
            <button
                type="button"
                className={styles.button}
                onClick={handleMenuClick}
                data-testid="mobile-side-rail-menu"
                aria-label="menu"
            >
                <img alt="" aria-hidden="true" className={styles.icon} draggable={false} src={hamburgerIcon} />
                {submitReminderDue ? (
                    <span aria-hidden="true" className={styles.reminderDot} data-testid="mobile-side-rail-menu-dot" />
                ) : null}
            </button>
            <button
                type="button"
                className={styles.playButton}
                onClick={handlePlayClick}
                data-testid="mobile-side-rail-play"
                aria-label={isFullScreen ? 'stop' : 'play'}
            >
                <img
                    alt=""
                    aria-hidden="true"
                    className={styles.playIcon}
                    draggable={false}
                    src={isFullScreen ? stopIcon : playIcon}
                />
            </button>
            <div className={styles.divider} />
            {tabs.map((tab) => (
                <button
                    key={tab.key}
                    type="button"
                    className={styles.button}
                    data-testid={`mobile-side-rail-${tab.key}`}
                    data-tab-key={tab.key}
                    data-tab-index={tab.tabIndex ?? ''}
                    data-active={isTabActive(tab) ? 'true' : 'false'}
                    disabled={tab.disabled}
                    onClick={handleTabClick}
                >
                    <img alt="" aria-hidden="true" className={styles.icon} draggable={false} src={tab.iconSrc} />
                    <span className={styles.label}>{tab.label}</span>
                </button>
            ))}
            <div className={styles.spacer} />
            {/*
             * 一番下に「バックパック」トグル。タブとは別カテゴリなので spacer の
             * 後ろに配置して下端に貼り付ける。toggle 状態は MobileGui (親) で管理。
             * 便利な機能が切のあいだは出さない（PC の画面と同じ・教科書の画面にそろえる）。
             */}
            {backpackShown && (
                <button
                    type="button"
                    className={styles.button}
                    onClick={handleBackpackClick}
                    data-testid="mobile-side-rail-backpack"
                    data-active={backpackOpen ? 'true' : 'false'}
                    aria-pressed={backpackOpen}
                >
                    <img alt="" aria-hidden="true" className={styles.icon} draggable={false} src={backpackIcon} />
                    <span className={styles.label}>
                        <FormattedMessage
                            defaultMessage="Backpack"
                            description="Mobile side rail toggle button for the backpack panel"
                            id="gui.mobile.sideRail.backpack"
                        />
                    </span>
                </button>
            )}
        </nav>,
        document.body,
    );
};

MobileSideRailComponent.propTypes = {
    vm: PropTypes.shape({
        start: PropTypes.func.isRequired,
        greenFlag: PropTypes.func.isRequired,
        stopAll: PropTypes.func.isRequired,
    }).isRequired,
    isFullScreen: PropTypes.bool.isRequired,
    isStarted: PropTypes.bool.isRequired,
    isRunning: PropTypes.bool,
    activeTabIndex: PropTypes.number.isRequired,
    spriteTabActive: PropTypes.bool.isRequired,
    onSetFullScreen: PropTypes.func.isRequired,
    onActivateTab: PropTypes.func.isRequired,
    onOpenDrawer: PropTypes.func.isRequired,
    onSpriteTabActiveChange: PropTypes.func.isRequired,
    backpackOpen: PropTypes.bool.isRequired,
    backpackShown: PropTypes.bool,
    onToggleBackpack: PropTypes.func.isRequired,
    submitReminderDue: PropTypes.bool,
    japaneseTabAvailable: PropTypes.bool,
    japaneseTabLocked: PropTypes.bool,
    targetCodeToBlocks: PropTypes.func,
};

const mapStateToProps = (state) => ({
    vm: state.scratchGui.vm,
    isFullScreen: state.scratchGui.mode.isFullScreen,
    isStarted: state.scratchGui.vmStatus.started,
    isRunning: state.scratchGui.vmStatus.running,
    activeTabIndex: state.scratchGui.editorTab.activeTabIndex,
    submitReminderDue: !!state.scratchGui.classroom?.submitReminderVisible,
    japaneseTabAvailable: isJapaneseLocale(state.locales?.locale),
    // 日本語を使わないレッスンと、Studuino モード（書きこんで動かす・#3084）では押せない
    japaneseTabLocked: !getLessonDnclModeAllowed(state) || isStuduinoMode(state),
    backpackShown: selectHandyFeaturesShown(state),
});

const mapDispatchToProps = (dispatch) => ({
    onSetFullScreen: (isFull) => dispatch(setFullScreen(isFull)),
    // The Japanese tab cannot be pressed for a while after a command the Japanese cannot write
    onActivateTab: (tabIndex, currentTabIndex) =>
        activateTabUnlessJapaneseLocked(dispatch, tabIndex, currentTabIndex),
});

const MobileSideRail = RubyToBlocksConverterHOC(
    connect(mapStateToProps, mapDispatchToProps)(MobileSideRailComponent),
);

export default MobileSideRail;
export { MobileSideRailComponent, SPRITE_KEY };
