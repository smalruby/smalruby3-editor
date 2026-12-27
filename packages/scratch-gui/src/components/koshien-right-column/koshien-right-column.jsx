import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { STAGE_DISPLAY_SIZES } from '../../lib/layout-constants.js';
import { getStageDimensions } from '../../lib/screen-utils.js';
import { useStripLinkFocus } from '../../lib/use-strip-link-focus.js';
import { showKoshienStage, isKoshienGameInColumn } from '../../reducers/koshien-mock-panel.js';
import stripStyles from '../japanese-right-column/japanese-right-column.css';
import KoshienPracticeGame from '../koshien-practice-game/koshien-practice-game.jsx';
import wrapStyles from '../right-column-strip/right-column-strip.css';
import styles from '../studuino-right-column/studuino-right-column.css';
import TruncatedText from '../truncated-text/truncated-text.jsx';

// the runtime event of the koshien extension on every change of the practice game (KoshienBlocks.MOCK_STATE_EVENT)
const MOCK_STATE_EVENT = 'KOSHIEN_MOCK_STATE';

const messages = defineMessages({
    hidden: {
        id: 'gui.koshienRightColumn.hidden',
        defaultMessage: '{name} and the stage are hidden.',
        description:
            'Strip under the practice game of the Smalruby Koshien: the sprites ({name} = the edited sprite) and ' +
            'the stage are hidden behind the game',
    },
    hiddenStage: {
        id: 'gui.koshienRightColumn.hiddenStage',
        defaultMessage: 'The stage is hidden.',
        description: 'Strip under the practice game of the Smalruby Koshien while the stage is edited',
    },
    showTargets: {
        id: 'gui.koshienRightColumn.showTargets',
        defaultMessage: 'See the sprites and backdrops',
        description:
            'Link in the strip under the practice game of the Smalruby Koshien: shows the stage and the sprites',
    },
});

/**
 * The borders of the stage on its left and right: the column keeps its width when the game is shown in
 * place of the stage (as the Studuino practice board does).
 */
const STAGE_BORDERS = '0.125rem';

/**
 * The right column with the Smalruby Koshien extension (docs/design-system/code-tab.md「甲子園の練習ゲームの右の
 * 列」, #3640): the program talks to the game server (the practice game in place of it), so the practice game
 * fills the height of the column in place of the stage and the sprites. The sprites and backdrops (the
 * children) wait behind a strip under it; the strip shows the stage and the sprites, and the button next to
 * `>_` brings the game back (no strip then: the list is as usual). Without the extension, while the console is
 * shown, in the Studuino mode and in the full screen, the children are shown as they are; they keep their
 * place in the tree, so the list is not mounted again.
 * @param {object} props - The props.
 * @param {boolean} props.gameInColumn - Whether the practice game fills the column.
 * @param {boolean} props.isStage - Whether the stage is edited.
 * @param {string} props.stageSize - The size of the stage: the game takes at least its width, and its contents
 * do not make the column wider than with the stage.
 * @param {?string} props.targetName - The name of the edited sprite.
 * @param {object} props.vm - The VM: the game follows the state the extension sends.
 * @param {Function} props.onShowStage - Shows the stage and the sprites in place of the game.
 * @param {React.ReactNode} props.children - The sprites and backdrops.
 * @returns {React.ReactElement} The column.
 */
const KoshienRightColumn = ({
    gameInColumn = false,
    isStage = false,
    stageSize,
    targetName = null,
    vm = null,
    onShowStage = () => {},
    children,
}) => {
    const intl = useIntl();
    const readSnapshot = () => (vm && vm.runtime && vm.runtime.koshienMockState) || null;
    const [snapshot, setSnapshot] = useState(readSnapshot);

    useEffect(() => {
        if (!vm || !vm.runtime) return () => {};
        const handleState = (state) => setSnapshot(state);
        setSnapshot(readSnapshot());
        vm.runtime.on(MOCK_STATE_EVENT, handleState);
        return () => vm.runtime.removeListener(MOCK_STATE_EVENT, handleState);
    }, [vm]);

    // the strip goes away with its link: the button that brings the game back takes the focus of the keyboard
    const { linkRef, notePress } = useStripLinkFocus('koshien-practice-game-button');
    const handleShowStage = useCallback(
        (e) => {
            notePress(e);
            onShowStage();
        },
        [notePress, onShowStage],
    );

    const width = `calc(${getStageDimensions(stageSize, false).width}px + ${STAGE_BORDERS})`;
    return (
        <React.Fragment>
            {gameInColumn ? (
                <div
                    className={styles.board}
                    data-testid="koshien-right-column-game"
                    // the width of the board, the scores and the texts does not widen the column: it is as wide
                    // as with the stage, so the buttons next to the flag do not move (#4040)
                    style={{ minWidth: width, contain: 'inline-size' }}
                >
                    <KoshienPracticeGame snapshot={snapshot} />
                </div>
            ) : null}
            <div
                className={gameInColumn ? null : stripStyles.targets}
                data-testid="koshien-right-column-targets"
                hidden={gameInColumn}
            >
                {children}
            </div>
            {gameInColumn ? (
                <div
                    className={classNames(stripStyles.strip, wrapStyles.strip)}
                    data-testid="koshien-right-column-strip"
                >
                    <span className={wrapStyles.program} data-testid="koshien-right-column-program">
                        {isStage ? (
                            intl.formatMessage(messages.hiddenStage)
                        ) : (
                            <FormattedMessage
                                {...messages.hidden}
                                values={{
                                    // cut with "…" when long: the mouse and a tap show all of it (#5119)
                                    name: (
                                        <TruncatedText as="b" className={wrapStyles.name}>
                                            {targetName || ''}
                                        </TruncatedText>
                                    ),
                                }}
                            />
                        )}
                    </span>
                    <button
                        className={stripStyles.link}
                        data-testid="koshien-right-column-show-targets"
                        onClick={handleShowStage}
                        ref={linkRef}
                        type="button"
                    >
                        {intl.formatMessage(messages.showTargets)}
                    </button>
                </div>
            ) : null}
        </React.Fragment>
    );
};

KoshienRightColumn.propTypes = {
    children: PropTypes.node,
    gameInColumn: PropTypes.bool,
    isStage: PropTypes.bool,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    targetName: PropTypes.string,
    vm: PropTypes.object,
    onShowStage: PropTypes.func,
};

const mapStateToProps = (state) => {
    const { editingTarget, sprites, stage } = state.scratchGui.targets;
    const sprite = sprites && sprites[editingTarget];
    return {
        gameInColumn: isKoshienGameInColumn(state),
        isStage: Boolean(stage && editingTarget && stage.id === editingTarget),
        targetName: sprite ? sprite.name : null,
        vm: state.scratchGui.vm,
    };
};

const mapDispatchToProps = (dispatch) => ({
    onShowStage: () => dispatch(showKoshienStage()),
});

export { KoshienRightColumn };
export default connect(mapStateToProps, mapDispatchToProps)(KoshienRightColumn);
