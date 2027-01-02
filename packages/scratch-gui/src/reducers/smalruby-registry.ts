/**
 * Smalruby-specific Redux state registry
 *
 * This file centralizes all Smalruby customizations to Redux state management.
 * By importing from this single registry file, we minimize merge conflicts when
 * updating from upstream scratch-gui.
 *
 * When adding new Smalruby reducers:
 * 1. Add the import statement here
 * 2. Add to smalrubyReducers object
 * 3. Add to smalrubyInitialState object
 *
 * No changes needed in gui.ts - it imports this registry.
 */
import answerProblemReducer, { answerProblemInitialState } from './answer-problem';
import bugReportReducer, { bugReportInitialState } from './bug-report';
import cardsReducer, { cardsInitialState } from './cards';
import classroomReducer, { classroomInitialState } from './classroom';
import classroomTutorialReducer, { classroomTutorialInitialState } from './classroom-tutorial';
import dnclModeReducer, { dnclModeInitialState } from './dncl-mode';
import googleDriveFileReducer, { googleDriveFileInitialState } from './google-drive-file';
import koshienFileReducer, { koshienFileInitialState } from './koshien-file';
import koshienMockPanelReducer, { koshienMockPanelInitialState } from './koshien-mock-panel';
import lessonModeReducer, { lessonModeInitialState } from './lesson-mode';
import lessonPracticeReducer, { lessonPracticeInitialState } from './lesson-practice';
import meshV2Reducer, { meshV2InitialState } from './mesh-v2';
import paletteVisibilityReducer, { initialState as paletteVisibilityInitialState } from './palette-visibility';
import rubyCodeReducer, { rubyCodeInitialState } from './ruby-code';
import saveTargetReducer, { saveTargetInitialState } from './save-target';
import smalrubotFirmwareReducer, { smalrubotFirmwareInitialState } from './smalrubot-firmware';
import smalrubyConsoleReducer, { smalrubyConsoleInitialState } from './smalruby-console';
import studuinoModeReducer, { studuinoModeInitialState } from './studuino-mode';
import textbookLayoutReducer, { textbookLayoutInitialState } from './textbook-layout';
import tutorialOnboardingReducer, { tutorialOnboardingInitialState } from './tutorial-onboarding';

/**
 * All Smalruby reducers
 * These will be spread into combineReducers() in gui.ts
 */
export const smalrubyReducers = {
    answerProblem: answerProblemReducer,
    bugReport: bugReportReducer,
    classroom: classroomReducer,
    classroomTutorial: classroomTutorialReducer,
    dnclMode: dnclModeReducer,
    meshV2: meshV2Reducer,
    googleDriveFile: googleDriveFileReducer,
    koshienFile: koshienFileReducer,
    koshienMockPanel: koshienMockPanelReducer,
    rubyCode: rubyCodeReducer,
    saveTarget: saveTargetReducer,
    smalrubotFirmware: smalrubotFirmwareReducer,
    studuinoMode: studuinoModeReducer,
    cards: cardsReducer,
    tutorialOnboarding: tutorialOnboardingReducer,
    paletteVisibility: paletteVisibilityReducer,
    lessonMode: lessonModeReducer,
    lessonPractice: lessonPracticeReducer,
    smalrubyConsole: smalrubyConsoleReducer,
    textbookLayout: textbookLayoutReducer,
};

/**
 * All Smalruby initial state values
 * These will be spread into buildInitialState() in gui.ts
 */
export const smalrubyInitialState = {
    answerProblem: answerProblemInitialState,
    bugReport: bugReportInitialState,
    classroom: classroomInitialState,
    classroomTutorial: classroomTutorialInitialState,
    dnclMode: dnclModeInitialState,
    meshV2: meshV2InitialState,
    googleDriveFile: googleDriveFileInitialState,
    koshienFile: koshienFileInitialState,
    koshienMockPanel: koshienMockPanelInitialState,
    rubyCode: rubyCodeInitialState,
    saveTarget: saveTargetInitialState,
    smalrubotFirmware: smalrubotFirmwareInitialState,
    studuinoMode: studuinoModeInitialState,
    cards: cardsInitialState,
    tutorialOnboarding: tutorialOnboardingInitialState,
    paletteVisibility: paletteVisibilityInitialState,
    lessonMode: lessonModeInitialState,
    lessonPractice: lessonPracticeInitialState,
    smalrubyConsole: smalrubyConsoleInitialState,
    textbookLayout: textbookLayoutInitialState,
};
