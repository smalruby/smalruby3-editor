// === Smalruby: This file is Smalruby-specific (Ruby toolbar i18n messages) ===
import { defineMessages } from 'react-intl';

const messages = defineMessages({
    executeLine: {
        id: 'gui.rubyToolbar.executeLine',
        defaultMessage: 'Execute current line',
        description: 'Tooltip for execute line button',
    },
    executeAll: {
        id: 'gui.rubyToolbar.executeAll',
        defaultMessage: 'Run all',
        description: 'Tooltip for execute all button in DNCL mode',
    },
    modeFurigana: {
        id: 'gui.rubyToolbar.modeFurigana',
        defaultMessage: 'Ruby with furigana',
        description: 'Tooltip for Ruby furigana mode button',
    },
    modeFuriganaLine1: {
        id: 'gui.rubyToolbar.modeFuriganaLine1',
        defaultMessage: 'Ruby',
        description: 'First line of Ruby furigana mode button label',
    },
    modeFuriganaLine2: {
        id: 'gui.rubyToolbar.modeFuriganaLine2',
        defaultMessage: 'Furigana',
        description: 'Second line of Ruby furigana mode button label',
    },
    modeRuby: {
        id: 'gui.rubyToolbar.modeRuby',
        defaultMessage: 'Ruby mode',
        description: 'Tooltip for Ruby mode button',
    },
    stopExecution: {
        id: 'gui.rubyToolbar.stopExecution',
        defaultMessage: 'Stop execution',
        description: 'Tooltip for stop execution button',
    },
    search: {
        id: 'gui.rubyToolbar.search',
        defaultMessage: 'Search',
        description: 'Tooltip for search button',
    },
    keyboardShow: {
        id: 'gui.rubyToolbar.keyboardShow',
        defaultMessage: 'Show keyboard',
        description: 'Tooltip for keyboard toggle button when the software keyboard is hidden',
    },
    keyboardHide: {
        id: 'gui.rubyToolbar.keyboardHide',
        defaultMessage: 'Hide keyboard',
        description: 'Tooltip for keyboard toggle button when the software keyboard is shown',
    },
    undo: {
        id: 'gui.rubyToolbar.undo',
        defaultMessage: 'Undo',
        description: 'Tooltip for undo button',
    },
    redo: {
        id: 'gui.rubyToolbar.redo',
        defaultMessage: 'Redo',
        description: 'Tooltip for redo button',
    },
    prevSprite: {
        id: 'gui.rubyToolbar.prevSprite',
        defaultMessage: 'Previous sprite',
        description: 'Tooltip for previous sprite button',
    },
    nextSprite: {
        id: 'gui.rubyToolbar.nextSprite',
        defaultMessage: 'Next sprite',
        description: 'Tooltip for next sprite button',
    },
    commandPlaceholder: {
        id: 'gui.rubyToolbar.commandPlaceholder',
        defaultMessage: 'Search sprites by name',
        description: 'Placeholder for command input',
    },
    download: {
        id: 'gui.rubyToolbar.download',
        defaultMessage: 'Download Ruby code',
        description: 'Tooltip for download button',
    },
    furiganaOn: {
        id: 'gui.rubyToolbar.furiganaOn',
        defaultMessage: 'Hide furigana',
        description: 'Tooltip for furigana toggle button when ON',
    },
    furiganaOff: {
        id: 'gui.rubyToolbar.furiganaOff',
        defaultMessage: 'Show furigana',
        description: 'Tooltip for furigana toggle button when OFF',
    },
    autoCorrectOn: {
        id: 'gui.rubyToolbar.autoCorrectOn',
        defaultMessage: 'Disable auto-correct',
        description: 'Tooltip for the auto-correct switch when ON',
    },
    autoCorrectOff: {
        id: 'gui.rubyToolbar.autoCorrectOff',
        defaultMessage: 'Enable auto-correct',
        description: 'Tooltip for the auto-correct switch when OFF',
    },
    moreOptions: {
        id: 'gui.rubyToolbar.moreOptions',
        defaultMessage: 'More options',
        description: 'Tooltip for three-dot menu button',
    },
    autoCorrectSwitch: {
        id: 'gui.rubyToolbar.autoCorrectSwitch',
        defaultMessage: 'Auto-correct',
        description: 'Label of the auto-correct switch of the Ruby toolbar',
    },
    autoCorrectSettings: {
        id: 'gui.rubyToolbar.autoCorrectSettings',
        defaultMessage: 'Auto-Correct Settings',
        description: 'Label for auto-correct settings menu item',
    },
    saveRubyScript: {
        id: 'gui.rubyToolbar.saveRubyScript',
        defaultMessage: 'Save Ruby script',
        description: 'Label for save Ruby script menu item',
    },
    insertClass: {
        id: 'gui.rubyToolbar.insertClass',
        defaultMessage: 'Insert class',
        description: 'Label for insert class menu item in More menu',
    },
    copyProblemForm: {
        id: 'gui.rubyToolbar.copyProblemForm',
        defaultMessage: 'Copy with line numbers and rules',
        description: 'More menu item of the Japanese mode: copy the program with line numbers and rules',
    },
    changeProblemSettings: {
        id: 'gui.rubyToolbar.changeProblemSettings',
        defaultMessage: 'Change the rules of the problem…',
        description:
            'More menu item of the Japanese tab when the toolbar is too narrow for the rules of the problem: open the popup of the rules',
    },
    commandList: {
        id: 'gui.rubyToolbar.commandList',
        defaultMessage: 'Command list',
        description: 'Label of the switch that shows or hides the list of commands beside the editor',
    },
    commandListTitle: {
        id: 'gui.rubyToolbar.commandListTitle',
        defaultMessage: 'Show the list of commands at the left of the editor',
        description: 'Tooltip of the switch: what is shown while it is ON',
    },
    step: {
        id: 'gui.rubyToolbar.step',
        defaultMessage: 'Step',
        description: 'The label of the button of the Ruby tab that runs the program one line and stops it',
    },
    stepTitle: {
        id: 'gui.rubyToolbar.stepTitle',
        defaultMessage: 'Run one line and stop',
        description: 'The tooltip of the button "Step" of the Ruby tab',
    },
    continueRun: {
        id: 'gui.rubyToolbar.continueRun',
        defaultMessage: 'Continue',
        description: 'The label of the button of the Ruby tab that goes on with the program stopped by "Step"',
    },
    continueRunTitle: {
        id: 'gui.rubyToolbar.continueRunTitle',
        defaultMessage: 'Go on from where it stopped',
        description: 'The tooltip of the button "Continue" of the Ruby tab',
    },
    stopOnViolation: {
        id: 'gui.rubyToolbar.stopOnViolation',
        defaultMessage: 'Stop on violation',
        description: 'The label of the switch of the Ruby tab that stops the program where a runtime check is broken',
    },
    stopOnViolationTitle: {
        id: 'gui.rubyToolbar.stopOnViolationTitle',
        defaultMessage:
            'ON: stop where a rule is broken, as Ruby does, and show the name of the exception and the line',
        description: 'The tooltip of the switch "Stop on violation" of the Ruby tab',
    },
    rulesSwitch: {
        id: 'gui.rubyToolbar.rulesSwitch',
        defaultMessage: 'Line numbers and rules',
        description:
            'Label of the switch of the Japanese mode that shows the line numbers and the rules (the read mode)',
    },
    rulesSwitchTitle: {
        id: 'gui.rubyToolbar.rulesSwitchTitle',
        defaultMessage: 'Show the line numbers and the rules, in the form of the test questions',
        description: 'Tooltip of the switch of the line numbers and the rules of the Japanese mode',
    },
    previewRubyOfJapanese: {
        id: 'gui.rubyToolbar.previewRubyOfJapanese',
        defaultMessage: 'Preview the program in Ruby',
        description: 'More menu item of the Japanese mode: show the Ruby the Japanese program is converted to',
    },
    saveJapaneseProgram: {
        id: 'gui.rubyToolbar.saveJapaneseProgram',
        defaultMessage: 'Save the Japanese program (.txt)',
        description: 'More menu item of the Japanese mode: save the Japanese program as a text file',
    },
    previewRubyScript: {
        id: 'gui.rubyToolbar.previewRubyScript',
        defaultMessage: 'Preview Ruby script',
        description: 'Label for preview Ruby script menu item in More menu',
    },
    stage: {
        id: 'gui.rubyToolbar.stage',
        defaultMessage: 'Stage',
        description: 'Name for stage target',
    },
});

export default messages;
