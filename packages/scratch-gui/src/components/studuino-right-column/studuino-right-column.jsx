import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { STAGE_DISPLAY_SIZES } from '../../lib/layout-constants.js';
import { getStageDimensions } from '../../lib/screen-utils.js';
import {
    getExtension,
    initialStuduinoModeState,
    STUDUINO_MODE_STATE_EVENT,
} from '../../lib/studuino-practice-state.js';
import {
    isStuduinoBackStripVisible,
    isStuduinoBoardInColumn,
    setStuduinoStageShown,
} from '../../reducers/studuino-mode.js';
import stripStyles from '../japanese-right-column/japanese-right-column.css';
import wrapStyles from '../right-column-strip/right-column-strip.css';
import StuduinoModePracticeBoard from '../studuino-practice-board/studuino-mode-practice-board.jsx';
import styles from './studuino-right-column.css';

const messages = defineMessages({
    hidden: {
        id: 'gui.studuinoRightColumn.hidden',
        defaultMessage: '{name} and the stage are hidden.',
        description:
            'Strip under the practice board of the Studuino mode: the sprites ({name} = the edited sprite) and ' +
            'the stage are hidden behind the board',
    },
    hiddenStage: {
        id: 'gui.studuinoRightColumn.hiddenStage',
        defaultMessage: 'The stage is hidden.',
        description: 'Strip under the practice board of the Studuino mode while the stage is edited',
    },
    showTargets: {
        id: 'gui.studuinoRightColumn.showTargets',
        defaultMessage: 'See the sprites and backdrops',
        description:
            'Link in the strip under the practice board of the Studuino mode: shows the stage and the sprites',
    },
    shown: {
        id: 'gui.studuinoRightColumn.shown',
        defaultMessage: 'The stage and the sprites are shown.',
        description:
            'Strip under the sprites in the Studuino mode while they are shown in place of the practice board',
    },
    backToBoard: {
        id: 'gui.studuinoRightColumn.backToBoard',
        defaultMessage: 'Back to the practice board',
        description: 'Link in the strip under the sprites in the Studuino mode: shows the practice board again',
    },
});

/**
 * The borders of the stage on its left and right (2 × `$stage-standard-border-width`): the column
 * keeps its width when the board is shown in place of the stage (as the console does).
 */
const STAGE_BORDERS = '0.125rem';

// a board with no part yet (the extension has not sent its state): says how to assign parts
const EMPTY_BOARD = { ports: [], reservations: {} };

/**
 * The right column in the Studuino mode (docs/design-system/code-tab.md「Studuino モードの右の列」, #3103):
 * the program runs on the Studuino, so the stage and the sprites mean little. The practice board fills
 * the height of the column in their place, as the console does, and the sprites and backdrops (the
 * children) wait behind a strip under it. The strip shows the stage and the sprites (for the costumes,
 * the sounds or the stage), and a strip under them brings the board back. Out of the Studuino mode,
 * while the console is shown, in the Japanese tab, and in the full screen, the children are shown as
 * they are; they keep their place in the tree, so the list is not mounted again.
 * @param {object} props - The props.
 * @param {boolean} props.boardInColumn - Whether the practice board fills the column.
 * @param {boolean} props.backStripVisible - Whether the stage and the sprites are shown in place of
 * the board (the strip to bring the board back is shown).
 * @param {boolean} props.isStage - Whether the stage is edited.
 * @param {string} props.stageSize - The size of the stage: the board takes its width.
 * @param {?string} props.targetName - The name of the edited sprite.
 * @param {object} props.vm - The VM: the practice board follows the state the extension sends.
 * @param {Function} props.onShowStage - Shows the stage and the sprites in place of the board.
 * @param {Function} props.onShowBoard - Shows the board in place of the stage and the sprites.
 * @param {React.ReactNode} props.children - The sprites and backdrops.
 * @returns {React.ReactElement} The column.
 */
const StuduinoRightColumn = ({
    boardInColumn = false,
    backStripVisible = false,
    isStage = false,
    stageSize,
    targetName = null,
    vm = null,
    onShowStage = () => {},
    onShowBoard = () => {},
    children,
}) => {
    const intl = useIntl();
    const [boardState, setBoardState] = useState(() => initialStuduinoModeState(vm));
    const linkRef = useRef(null);
    const switchedRef = useRef(false);

    useEffect(() => {
        if (!vm || !vm.runtime) return () => {};
        const handleState = (state) => setBoardState(state);
        setBoardState(initialStuduinoModeState(vm));
        vm.runtime.on(STUDUINO_MODE_STATE_EVENT, handleState);
        return () => vm.runtime.removeListener(STUDUINO_MODE_STATE_EVENT, handleState);
    }, [vm]);

    // the link pressed goes away with its strip: move the focus to the link of the other strip. Not after a press by
    // the mouse or a finger (`detail` is the count of the clicks, 0 by a key): the next keys go to the project, as
    // after the other buttons of the column (lib/release-button-focus.js)
    useEffect(() => {
        if (!switchedRef.current) return;
        switchedRef.current = false;
        if (linkRef.current) linkRef.current.focus();
    }, [boardInColumn, backStripVisible]);

    const handleInput = useCallback(
        (port, value) => {
            const ext = getExtension(vm);
            if (ext && typeof ext.setStuduinoPracticeInput === 'function') ext.setStuduinoPracticeInput(port, value);
        },
        [vm],
    );
    const handleShowStage = useCallback(
        (e) => {
            switchedRef.current = e.detail === 0;
            onShowStage();
        },
        [onShowStage],
    );
    const handleShowBoard = useCallback(
        (e) => {
            switchedRef.current = e.detail === 0;
            onShowBoard();
        },
        [onShowBoard],
    );

    // at least as wide as the stage (the column keeps its width), and as wide as the column when it is wider (#3103)
    const width = `calc(${getStageDimensions(stageSize, false).width}px + ${STAGE_BORDERS})`;
    let strip = null;
    if (boardInColumn) {
        strip = (
            <div
                className={classNames(stripStyles.strip, wrapStyles.strip)}
                data-testid="studuino-right-column-strip"
            >
                <span className={wrapStyles.program}>
                    {isStage ? (
                        intl.formatMessage(messages.hiddenStage)
                    ) : (
                        <FormattedMessage
                            {...messages.hidden}
                            values={{
                                // the name is cut with "…" when long: the title shows all of it
                                name: (
                                    <b className={wrapStyles.name} title={targetName || null}>
                                        {targetName || ''}
                                    </b>
                                ),
                            }}
                        />
                    )}
                </span>
                <button
                    className={stripStyles.link}
                    data-testid="studuino-right-column-show-targets"
                    onClick={handleShowStage}
                    ref={linkRef}
                    type="button"
                >
                    {intl.formatMessage(messages.showTargets)}
                </button>
            </div>
        );
    } else if (backStripVisible) {
        strip = (
            <div
                className={classNames(stripStyles.strip, wrapStyles.strip)}
                data-testid="studuino-right-column-strip"
            >
                <span className={wrapStyles.program}>{intl.formatMessage(messages.shown)}</span>
                <button
                    className={stripStyles.link}
                    data-testid="studuino-right-column-show-board"
                    onClick={handleShowBoard}
                    ref={linkRef}
                    type="button"
                >
                    {intl.formatMessage(messages.backToBoard)}
                </button>
            </div>
        );
    }
    return (
        <React.Fragment>
            {boardInColumn ? (
                <div className={styles.board} data-testid="studuino-right-column-board" style={{ minWidth: width }}>
                    <StuduinoModePracticeBoard boardState={boardState || EMPTY_BOARD} onInputChange={handleInput} />
                </div>
            ) : null}
            <div
                className={boardInColumn ? null : stripStyles.targets}
                // the info and the list of the sprites stop above the strip (sprite-selector.css, #5018)
                data-back-strip={!boardInColumn && backStripVisible ? 'true' : null}
                data-testid="studuino-right-column-targets"
                hidden={boardInColumn}
            >
                {children}
            </div>
            {strip}
        </React.Fragment>
    );
};

StuduinoRightColumn.propTypes = {
    backStripVisible: PropTypes.bool,
    boardInColumn: PropTypes.bool,
    children: PropTypes.node,
    isStage: PropTypes.bool,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    targetName: PropTypes.string,
    vm: PropTypes.object,
    onShowBoard: PropTypes.func,
    onShowStage: PropTypes.func,
};

const mapStateToProps = (state) => {
    const { editingTarget, sprites, stage } = state.scratchGui.targets;
    const sprite = sprites && sprites[editingTarget];
    return {
        boardInColumn: isStuduinoBoardInColumn(state),
        backStripVisible: isStuduinoBackStripVisible(state),
        isStage: Boolean(stage && editingTarget && stage.id === editingTarget),
        targetName: sprite ? sprite.name : null,
        vm: state.scratchGui.vm,
    };
};

const mapDispatchToProps = (dispatch) => ({
    onShowStage: () => dispatch(setStuduinoStageShown(true)),
    onShowBoard: () => dispatch(setStuduinoStageShown(false)),
});

export { StuduinoRightColumn };
export default connect(mapStateToProps, mapDispatchToProps)(StuduinoRightColumn);
