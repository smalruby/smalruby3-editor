// パソコンのファイルへの自動保存をつなぐ（#3388・#3512）。何も描かない。gui.jsx に置く。
//   - 変更が止まってから 30 秒・タブが隠れたときに、つながったファイルへ上書きする（lib/computer-file-autosave.js）。
//   - 書く前に Ruby をブロックへ変える（ダウンロードと同じ下ごしらえ・F1）。変えられないときは画面を出さずに見送る（F2）。
//   - 自動保存が止まったら（競合・ファイルが無い・書きこみの失敗）、1 回だけ知らせる。
import PropTypes from 'prop-types';
import { useEffect, useRef } from 'react';
import { injectIntl } from 'react-intl';
import { connect, useStore } from 'react-redux';
import { computerFileMessages } from '../lib/computer-file';
import { ComputerFileAutoSaver } from '../lib/computer-file-autosave';
import intlShape from '../lib/intlShape.js';
import log from '../lib/log';
import RubyToBlocksConverterHOC from '../lib/ruby-to-blocks-converter-hoc.jsx';
import { attachSaveTarget } from '../lib/save-target';

const STOPPED_MESSAGES = {
    conflict: computerFileMessages.autoSaveConflict,
    missing: computerFileMessages.autoSaveMissing,
    error: computerFileMessages.autoSaveFailed,
};

const ComputerFileAutoSave = ({ intl, targetCodeToBlocks, vm }) => {
    const store = useStore();
    // 毎回の描画で付け直さないよう、最新の値は ref で読む
    const latest = useRef({});
    latest.current = { intl, targetCodeToBlocks };

    useEffect(() => {
        if (!vm) return () => {};
        const controller = attachSaveTarget(vm, store);
        const save = async ({ generation }) => {
            try {
                const converter = await latest.current.targetCodeToBlocks(latest.current.intl, { silent: true });
                // Ruby・日本語に誤りがある: 画面を出さずに見送り、「変更あり」を残す（F2）
                if (!converter.result) return { written: false, reason: 'ruby-error' };
                if (controller.generation !== generation) return { written: false, reason: 'stale' };
                await converter.apply();
            } catch (error) {
                log.warn('[ComputerFileAutoSave] Ruby to blocks failed:', error);
                return { written: false, reason: 'ruby-error' };
            }
            return controller.save({ getContent: () => vm.saveProjectSb3(), generation, autosave: true });
        };
        const notify = (reason) => {
            const message = STOPPED_MESSAGES[reason];
            // eslint-disable-next-line no-alert
            if (message && typeof window !== 'undefined') window.alert(latest.current.intl.formatMessage(message));
        };
        const saver = new ComputerFileAutoSaver({ controller, save, notify });
        saver.start();
        return () => saver.stop();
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
