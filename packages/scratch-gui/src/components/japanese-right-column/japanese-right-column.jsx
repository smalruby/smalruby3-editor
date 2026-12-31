import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useState } from 'react';
import { defineMessages, FormattedMessage, useIntl } from 'react-intl';
import { connect } from 'react-redux';
import { STAGE_DISPLAY_SIZES } from '../../lib/layout-constants.js';
import { useIsLessonProgramShown } from '../../lib/lessons/answer-problems/lesson-program.js';
import { getStageDimensions } from '../../lib/screen-utils.js';
import { useStripLinkFocus } from '../../lib/use-strip-link-focus.js';
import { isKoshienColumnActive, isKoshienGameAvailable } from '../../reducers/koshien-mock-panel.js';
import { setSmalrubyConsoleVisible } from '../../reducers/smalruby-console.js';
import { SmalrubyConsoleSlot } from '../smalruby-console/smalruby-console-slot.jsx';
import TruncatedText from '../truncated-text/truncated-text.jsx';
import styles from './japanese-right-column.css';

const messages = defineMessages({
    program: {
        id: 'gui.japaneseRightColumn.program',
        defaultMessage: 'Program of {name}',
        description: 'Strip under the console of the Japanese tab: whose program is edited',
    },
    stage: {
        id: 'gui.japaneseRightColumn.stage',
        defaultMessage: 'the stage',
        description: 'The name of the stage in the strip under the console of the Japanese tab',
    },
    showTargets: {
        id: 'gui.japaneseRightColumn.showTargets',
        defaultMessage: 'See the sprites and backdrops',
        description: 'Link in the strip under the console of the Japanese tab that opens the sprites and backdrops',
    },
    hideTargets: {
        id: 'gui.japaneseRightColumn.hideTargets',
        defaultMessage: 'Hide the sprites and backdrops',
        description: 'Link in the strip under the console of the Japanese tab that closes the sprites and backdrops',
    },
});

/**
 * The right column while the console is shown, in every tab, and always in the Japanese tab
 * (docs/design-system/code-tab.md「コンソールを出しているときの右の列」): the console fills its
 * height, and the sprites and backdrops (the children) wait behind a strip with the name of
 * the edited sprite. The console and the sprites are never shown together: with both on the
 * screen, a click on the list changed the edited sprite unnoticed while the program was read in
 * the console. The strip leads to the sprites: it hides the console and opens them. In the
 * Japanese tab, where a program moves no character, the sprites stay behind the strip with the
 * console hidden too (the stage is shown), and the strip opens them in place. Elsewhere, with the
 * console hidden, the children are shown as they are; they keep their place in the tree, so the
 * list is not mounted again. With the koshien practice game (or the stage its strip showed) in the Japanese tab,
 * the column is the column of the koshien (koshien-right-column.jsx), as in the Code tab: the children are shown
 * as they are (#4208).
 * @param {object} props - The props.
 * @param {boolean} props.active - Whether the Japanese tab is open.
 * @param {boolean} props.consoleVisible - Whether the console is shown.
 * @param {boolean} props.koshienColumn - Whether the right column is the koshien practice game (or the stage
 * its strip showed): the console is hidden then.
 * @param {boolean} props.isStage - Whether the stage is edited.
 * @param {string} props.stageSize - The size of the stage: the console takes its width (the
 * column has no width of its own; the stage gives it).
 * @param {?string} props.targetName - The name of the edited sprite.
 * @param {Function} props.onHideConsole - Hides the console (the stage is shown in its place).
 * @param {React.ReactNode} props.children - The sprites and backdrops.
 * @returns {React.ReactElement} The column.
 */
const JapaneseRightColumn = ({
    active,
    consoleVisible = false,
    isStage = false,
    koshienColumn = false,
    stageSize,
    targetName = null,
    onHideConsole = () => {},
    children,
}) => {
    const intl = useIntl();
    const [targetsOpen, setTargetsOpen] = useState(false);
    // the Japanese tab gives the column to the koshien practice game while it is shown
    const japaneseColumn = active && !koshienColumn;
    useEffect(() => {
        // the console is shown: only the console (it closes the sprites the strip opened)
        if (!japaneseColumn || consoleVisible) setTargetsOpen(false);
    }, [japaneseColumn, consoleVisible]);
    // when the strip goes away with its link (all but the Japanese tab without the koshien practice game), the button
    // that brings the console back takes the focus of the keyboard
    const { linkRef, notePress } = useStripLinkFocus('smalruby-console-button');
    const handleToggleTargets = useCallback(
        (e) => {
            notePress(e);
            if (consoleVisible) {
                // the sprites are used with the stage, not with the console
                onHideConsole();
                setTargetsOpen(true);
                return;
            }
            setTargetsOpen((open) => !open);
        },
        [consoleVisible, notePress, onHideConsole],
    );
    // the answers of a lesson have the right column, and the place of the console is in them (containers/lesson-answer.jsx)
    const answersShown = useIsLessonProgramShown();
    const column = (japaneseColumn || consoleVisible) && !answersShown;
    const targetsShown = !consoleVisible && (!japaneseColumn || targetsOpen);
    const linkOpens = consoleVisible || !targetsOpen;
    const name = isStage ? intl.formatMessage(messages.stage) : targetName || '';
    return (
        <React.Fragment>
            {column ? (
                <SmalrubyConsoleSlot
                    shrinkWhenEmpty={targetsOpen}
                    width={getStageDimensions(stageSize, false).width}
                />
            ) : null}
            <div
                className={targetsShown ? styles.targets : null}
                data-testid="japanese-right-column-targets"
                hidden={!targetsShown}
            >
                {children}
            </div>
            {column ? (
                <div className={styles.strip} data-testid="japanese-right-column-strip">
                    {/* cut with "…" when the name is long (the "…" is drawn by the line, not by the name): the
                        mouse and a tap on all of it show the whole line (#5119) */}
                    <TruncatedText className={styles.program} data-testid="japanese-right-column-program">
                        <FormattedMessage
                            {...messages.program}
                            values={{ name: <b className={styles.name}>{name}</b> }}
                        />
                    </TruncatedText>
                    <button
                        aria-expanded={!linkOpens}
                        className={styles.link}
                        data-testid="japanese-right-column-show-targets"
                        onClick={handleToggleTargets}
                        ref={linkRef}
                        type="button"
                    >
                        {intl.formatMessage(linkOpens ? messages.showTargets : messages.hideTargets)}
                    </button>
                </div>
            ) : null}
        </React.Fragment>
    );
};

JapaneseRightColumn.propTypes = {
    active: PropTypes.bool.isRequired,
    children: PropTypes.node,
    consoleVisible: PropTypes.bool,
    isStage: PropTypes.bool,
    koshienColumn: PropTypes.bool,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    targetName: PropTypes.string,
    onHideConsole: PropTypes.func,
};

const mapStateToProps = (state) => {
    const { editingTarget, sprites, stage } = state.scratchGui.targets;
    const sprite = sprites && sprites[editingTarget];
    return {
        isStage: Boolean(stage && editingTarget && stage.id === editingTarget),
        targetName: sprite ? sprite.name : null,
        consoleVisible: state.scratchGui.smalrubyConsole.visible,
        koshienGame: isKoshienGameAvailable(state),
        koshienColumn: isKoshienColumnActive(state),
    };
};

// the strip hides the console for the stage and the sprites: with the koshien practice game, the stage is shown in
// place of the game (#4199). The console stays hidden by the user (#4435).
const mapDispatchToProps = (dispatch) => ({
    onHideConsole: (koshienGame) => dispatch(setSmalrubyConsoleVisible(false, { koshienGame, showStage: true })),
});

// the handler is told whether the koshien practice game can be the right column (#4199). `koshienGame` is not a
// prop of the column.
const mergeProps = ({ koshienGame, ...stateProps }, dispatchProps, ownProps) => ({
    ...ownProps,
    ...stateProps,
    onHideConsole: () => dispatchProps.onHideConsole(koshienGame),
});

export {
    JapaneseRightColumn,
    mapDispatchToProps as mapJapaneseRightColumnDispatchToProps,
    mergeProps as mergeJapaneseRightColumnProps,
};
export default connect(mapStateToProps, mapDispatchToProps, mergeProps)(JapaneseRightColumn);
