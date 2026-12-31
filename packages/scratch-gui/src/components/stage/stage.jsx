import PropTypes from 'prop-types';
import React from 'react';
import classNames from 'classnames';

import Box from '../box/box.jsx';
import DOMElementRenderer from '../../containers/dom-element-renderer.jsx';
import Loupe from '../loupe/loupe.jsx';
import MonitorList from '../../containers/monitor-list.jsx';
import TargetHighlight from '../../containers/target-highlight.jsx';
import GreenFlagOverlay from '../../containers/green-flag-overlay.jsx';
import Question from '../../containers/question.jsx';
import MicIndicator from '../mic-indicator/mic-indicator.jsx';
// === Smalruby: Start of console ===
import SmalrubyConsole from '../smalruby-console/smalruby-console.jsx';
// === Smalruby: End of console ===
// === Smalruby: Start of lesson mode ===
import {useIsLessonProgramShown} from '../../lib/lessons/answer-problems/lesson-program.js';
// === Smalruby: End of lesson mode ===
import {STAGE_DISPLAY_SIZES} from '../../lib/layout-constants.js';
import {getStageDimensions} from '../../lib/screen-utils.js';
import styles from './stage.css';

const StageComponent = props => {
    const {
        canvas,
        dragRef,
        isColorPicking,
        isFullScreen,
        isStarted,
        colorInfo,
        // === Smalruby: Start of console ===
        consoleInColumn,
        consoleVisible,
        vm,
        // === Smalruby: End of console ===
        // === Smalruby: Start of studuino practice board in the right column ===
        studuinoBoardInColumn,
        // === Smalruby: End of studuino practice board in the right column ===
        // === Smalruby: Start of koshien practice game in the right column ===
        koshienGameInColumn,
        // === Smalruby: End of koshien practice game in the right column ===
        micIndicator,
        question,
        stageSize,
        useEditorDragStyle,
        onDeactivateColorPicker,
        onDoubleClick,
        onQuestionAnswered,
        ...boxProps
    } = props;

    const stageDimensions = getStageDimensions(stageSize, isFullScreen);
    // === Smalruby: Start of lesson mode ===
    const answersInRightColumn = useIsLessonProgramShown();
    // === Smalruby: End of lesson mode ===

    return (
        <React.Fragment>
            <Box
                className={classNames(
                    styles.stageWrapper,
                    {[styles.withColorPicker]: !isFullScreen && isColorPicking},
                    // === Smalruby: Start of console ===
                    // the console fills the right column of the editor in place of the stage
                    {[styles.hiddenForConsole]: consoleInColumn && consoleVisible},
                    // === Smalruby: End of console ===
                    // === Smalruby: Start of studuino practice board in the right column ===
                    // the practice board of the Studuino mode fills the right column in place of the stage
                    {[styles.hiddenForConsole]: studuinoBoardInColumn},
                    // === Smalruby: End of studuino practice board in the right column ===
                    // === Smalruby: Start of koshien practice game in the right column ===
                    // the practice game of the Smalruby Koshien fills the right column in place of the stage
                    {[styles.hiddenForConsole]: koshienGameInColumn},
                    // === Smalruby: End of koshien practice game in the right column ===
                    // === Smalruby: Start of lesson mode ===
                    // the answers of a lesson fill the right column in place of the stage
                    {[styles.hiddenForConsole]: answersInRightColumn}
                    // === Smalruby: End of lesson mode ===
                )}
                onDoubleClick={onDoubleClick}
            >
                <Box
                    className={classNames(
                        styles.stage,
                        {[styles.fullScreen]: isFullScreen}
                    )}
                    style={{
                        height: stageDimensions.height,
                        width: stageDimensions.width
                    }}
                >
                    <DOMElementRenderer
                        domElement={canvas}
                        style={{
                            height: stageDimensions.height,
                            width: stageDimensions.width
                        }}
                        {...boxProps}
                    />
                    <Box
                        className={styles.monitorWrapper}
                        // === Smalruby: Start of full screen tab order ===
                        // Tab does not go to the sliders and the lists behind the console of the full screen
                        inert={isFullScreen && consoleVisible ? '' : null}
                        // === Smalruby: End of full screen tab order ===
                    >
                        <MonitorList
                            draggable={useEditorDragStyle}
                            stageSize={stageDimensions}
                        />
                    </Box>
                    <Box className={styles.frameWrapper}>
                        <TargetHighlight
                            className={styles.frame}
                            stageHeight={stageDimensions.height}
                            stageWidth={stageDimensions.width}
                        />
                    </Box>
                    {isColorPicking && colorInfo ? (
                        <Loupe colorInfo={colorInfo} />
                    ) : null}
                    {/* === Smalruby: Start of console === */}
                    {/* the console covers the stage and takes the answers while it is shown */}
                    <SmalrubyConsole
                        inColumn={consoleInColumn}
                        // === Smalruby: Start of lesson mode ===
                        inLesson={answersInRightColumn}
                        // === Smalruby: End of lesson mode ===
                        question={question}
                        vm={vm}
                        onQuestionAnswered={onQuestionAnswered}
                    />
                    {/* === Smalruby: End of console === */}
                </Box>

                {/* `stageOverlays` is for items that should *not* have their overflow contained within the stage */}
                <Box
                    className={classNames(
                        styles.stageOverlays,
                        {[styles.fullScreen]: isFullScreen}
                    )}
                >
                    <div
                        className={styles.stageBottomWrapper}
                        style={{
                            width: stageDimensions.width,
                            height: stageDimensions.height
                        }}
                    >
                        {micIndicator ? (
                            <MicIndicator
                                className={styles.micIndicator}
                                stageSize={stageDimensions}
                            />
                        ) : null}
                        {/* === Smalruby: Start of console === */}
                        {question === null || consoleVisible ? null : (
                        // === Smalruby: End of console ===
                            <div
                                className={styles.questionWrapper}
                                style={{width: stageDimensions.width}}
                            >
                                <Question
                                    question={question}
                                    onQuestionAnswered={onQuestionAnswered}
                                />
                            </div>
                        )}
                    </div>
                    <canvas
                        className={styles.draggingSprite}
                        height={0}
                        ref={dragRef}
                        width={0}
                    />
                </Box>
                {isStarted ? null : (
                    <GreenFlagOverlay
                        className={styles.greenFlagOverlay}
                        wrapperClass={styles.greenFlagOverlayWrapper}
                    />
                )}
            </Box>
            {isColorPicking ? (
                <Box
                    className={styles.colorPickerBackground}
                    onClick={onDeactivateColorPicker}
                />
            ) : null}
        </React.Fragment>
    );
};
StageComponent.propTypes = {
    canvas: PropTypes.instanceOf(Element).isRequired,
    colorInfo: Loupe.propTypes.colorInfo,
    // === Smalruby: Start of console ===
    consoleInColumn: PropTypes.bool,
    consoleVisible: PropTypes.bool,
    vm: PropTypes.object,
    // === Smalruby: End of console ===
    // === Smalruby: Start of studuino practice board in the right column ===
    studuinoBoardInColumn: PropTypes.bool,
    // === Smalruby: End of studuino practice board in the right column ===
    // === Smalruby: Start of koshien practice game in the right column ===
    koshienGameInColumn: PropTypes.bool,
    // === Smalruby: End of koshien practice game in the right column ===
    dragRef: PropTypes.func,
    isColorPicking: PropTypes.bool,
    isFullScreen: PropTypes.bool.isRequired,
    isStarted: PropTypes.bool,
    micIndicator: PropTypes.bool,
    onDeactivateColorPicker: PropTypes.func,
    onDoubleClick: PropTypes.func,
    onQuestionAnswered: PropTypes.func,
    question: PropTypes.string,
    stageSize: PropTypes.oneOf(Object.keys(STAGE_DISPLAY_SIZES)).isRequired,
    useEditorDragStyle: PropTypes.bool
};
StageComponent.defaultProps = {
    dragRef: () => {}
};
export default StageComponent;
