// パソコンのファイルへの自動保存をつなぐ（#3388・#3512）。何も描かない。gui.jsx に置く。
//   - 変更が止まってから 30 秒・タブが隠れたときに、つながったファイルへ上書きする（lib/computer-file-autosave.js）。
//   - 書く前に Ruby をブロックへ変える（ダウンロードと同じ下ごしらえ・F1）。変えられないときは画面を出さずに見送る（F2）。
//     変えると Ruby の「変更あり」が消え、Ruby タブを離れるときの変換が走らなくなるが、
//     モジュールの同期は変換の HOC が apply のあとに行う（v2・#3562）。
//   - レッスンで次のチャレンジへ移る前に、残った変更を書く（lib/save-before-replace.js・#5854）。
//   - 自動保存が止まったら（競合・ファイルが無い・書きこみの失敗）、1 回だけ画面の上の注意のアラートで知らせる（#3665）。
import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { injectIntl } from 'react-intl';
import { connect, useStore } from 'react-redux';
import { ComputerFileAutoSaver } from '../lib/computer-file-autosave';
import { COMPUTER_FILE_ALERT_IDS, notifyComputerFile } from '../lib/computer-file-prompts';
import intlShape from '../lib/intlShape.js';
import { isSaveStopped, onSaveResumed } from '../lib/lessons/answer-problems/lesson-save-stop';
import log from '../lib/log';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import {
    captureContent,
    convertBeforeReplace,
    registerSaveBeforeReplace,
    showConvertAlert,
} from '../lib/save-before-replace';
import { attachSaveTarget } from '../lib/save-target';
import { showStandardAlert } from '../reducers/alerts';

const ComputerFileAutoSave = ({ intl, targetCodeToBlocks, vm }) => {
    const store = useStore();
    // 毎回の描画で付け直さないよう、最新の値は ref で読む
    const latest = useRef({});
    latest.current = { intl, targetCodeToBlocks };

    useEffect(() => {
        if (!vm) return () => {};
        const controller = attachSaveTarget(vm, store);
        const save = async ({ generation }) => {
            // 通し練習で時間を計っているあいだは、黙って見送る。終わったら、下の onSaveResumed がまた待ち始める
            if (isSaveStopped()) return { written: false, reason: 'lesson' };
            try {
                const converter = await latest.current.targetCodeToBlocks(latest.current.intl, { silent: true });
                // Ruby・日本語に誤りがある: 画面を出さずに見送り、「変更あり」を残す（F2）
                if (!converter.result) return { written: false, reason: 'ruby-error' };
                if (controller.generation !== generation || controller.isLoadingProject()) {
                    // apply しないときは、変換のロックを外す。外さないと、あとの変換（タブを離れる・緑の旗・保存・提出）が
                    // ページを読み込み直すまで待ち続ける（#3664）。「変更あり」は残るので、あとの変換がもう一度変える
                    if (converter.release) converter.release();
                    return { written: false, reason: 'stale' };
                }
                // ほかのスプライトの同じモジュールへの写しも、apply の中で HOC が行う（v2）
                await converter.apply();
            } catch (error) {
                log.warn('[ComputerFileAutoSave] Ruby to blocks failed:', error);
                return { written: false, reason: 'ruby-error' };
            }
            return controller.save({ getContent: () => vm.saveProjectSb3(), generation, autosave: true });
        };
        // conflict・missing・error。アラートは閉じるボタンで閉じる（読む前に消えないよう、時間では消さない）
        const notify = (reason) => {
            const alertId = COMPUTER_FILE_ALERT_IDS[reason];
            if (alertId) store.dispatch(showStandardAlert(alertId));
        };
        const saver = new ComputerFileAutoSaver({ controller, save, notify });
        saver.start();
        const stopWaiting = onSaveResumed(() => {
            if (controller.dirtyCount() > 0) saver.handleChange();
        });

        const saveBeforeReplace = () => {
            if (isSaveStopped()) return null;
            if (controller.isLoadingProject() || !controller.hasComputerFile() || controller.dirtyCount() === 0) {
                return null;
            }
            const { generation } = controller;
            // 移ったあとも残る知らせにする（前の知らせは、作品が差しかわると閉じる）
            const tellFailed = () => notifyComputerFile('saveFailed', { keepAfterReplace: true });
            const capture = async () => {
                const ready = await convertBeforeReplace({
                    ...latest.current,
                    isCurrent: () => controller.generation === generation && !controller.isLoadingProject(),
                    onShowAlert: showConvertAlert(store.dispatch),
                    japanese: Boolean(store.getState().scratchGui.dnclMode?.dnclMode),
                });
                if (!ready || !controller.hasComputerFile()) {
                    tellFailed();
                    return;
                }
                // 書き終わりは待たない（中身は captureContent を呼んだときに決まる）
                controller.saveCaptured(captureContent(() => vm.saveProjectSb3())).then((result) => {
                    if (result.written) return;
                    log.warn('[ComputerFileAutoSave] save before the move failed:', result);
                    tellFailed();
                });
            };
            return capture();
        };
        const unregister = registerSaveBeforeReplace(vm, saveBeforeReplace);
        return () => {
            unregister();
            stopWaiting();
            saver.stop();
        };
    }, [vm, store]);

    return null;
};

ComputerFileAutoSave.propTypes = {
    intl: intlShape.isRequired,
    targetCodeToBlocks: PropTypes.func,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({ vm: state.scratchGui.vm });

export default RubyToBlocksConverterHOC(injectIntl(connect(mapStateToProps, () => ({}))(ComputerFileAutoSave)));
