// === Smalruby: This file is Smalruby-specific (keep the handy features on while the backpack has something in it) ===
//
// バックパックに中身があるかを、textbookLayout.backpackHasContents に知らせ続ける（画面には何も出さない）。
// この画面での出し入れは lib/backpack-api.js が出す BACKPACK_CHANGED_EVENT で、ほかのタブでの出し入れは
// storage のイベントで知る。中身があるあいだは便利な機能を切にできない（docs/design-system/textbook-layout.md）。
import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { connect } from 'react-redux';
import {
    BACKPACK_CHANGED_EVENT,
    BACKPACK_STORAGE_KEY,
    readBackpackHasContents,
} from '../lib/backpack-local-storage.js';
import { setBackpackHasContents } from '../reducers/textbook-layout.js';

const BackpackContentsWatcher = ({ onBackpackChange }) => {
    useEffect(() => {
        const sync = () => onBackpackChange(readBackpackHasContents());
        const syncFromOtherTab = (event) => {
            // localStorage.clear() はキーが null で届く
            if (event.key === BACKPACK_STORAGE_KEY || event.key === null) sync();
        };
        sync();
        window.addEventListener(BACKPACK_CHANGED_EVENT, sync);
        window.addEventListener('storage', syncFromOtherTab);
        return () => {
            window.removeEventListener(BACKPACK_CHANGED_EVENT, sync);
            window.removeEventListener('storage', syncFromOtherTab);
        };
    }, [onBackpackChange]);
    return null;
};

BackpackContentsWatcher.propTypes = {
    onBackpackChange: PropTypes.func.isRequired,
};

const mapDispatchToProps = (dispatch) => ({
    onBackpackChange: (has) => dispatch(setBackpackHasContents(has)),
});

export default connect(null, mapDispatchToProps)(BackpackContentsWatcher);
