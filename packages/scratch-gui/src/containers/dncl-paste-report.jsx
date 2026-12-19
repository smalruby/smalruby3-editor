// === Smalruby: This file is Smalruby-specific (ask to report a paste the Japanese tab cannot read) ===
import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import { useDispatch, useSelector } from 'react-redux';
import DnclPasteReportComponent from '../components/dncl-paste-report/dncl-paste-report.jsx';
import { isBugReportConfigured } from '../lib/bug-report-api.js';
import { browserLabel, isInClass, pasteReportDescription, pasteReportMode } from '../lib/dncl/dncl-paste-report';
import { openBugReportModal, VIEW_REPORT } from '../reducers/bug-report';

// The paste the Japanese tab could not read (#2379). The band asks once for a
// project (a project loaded anew is asked again); after "no", and in a class
// (a joined student, a logged-in teacher), only the link to report stays.
// Nothing is sent here: "yes" opens the bug report with the description
// written, and the student sends it from there.

// The projects whose student answered the band, by their stage target. A
// project loaded anew has a new stage, so it is asked again. It is kept out of
// the component: the band goes away (the error put right, the tab left) and
// comes back with the next paste, and must not ask again then.
const answeredStages = new WeakSet();

/**
 * The stage of the project in the VM, or null.
 * @param {?object} vm - The VM.
 * @returns {?object} The stage target.
 */
const stageOf = (vm) =>
    vm && vm.runtime && typeof vm.runtime.getTargetForStage === 'function' ? vm.runtime.getTargetForStage() : null;

const messages = defineMessages({
    intro: {
        id: 'gui.dnclPasteReport.descriptionIntro',
        defaultMessage: 'The Japanese tab could not read the program I pasted.',
        description: 'First line of the bug report of a paste the Japanese tab cannot read',
    },
    pasted: {
        id: 'gui.dnclPasteReport.descriptionPasted',
        defaultMessage: 'Pasted text',
        description: 'Heading of the pasted text in the bug report',
    },
    errors: {
        id: 'gui.dnclPasteReport.descriptionErrors',
        defaultMessage: 'Errors',
        description: 'Heading of the errors in the bug report',
    },
    settings: {
        id: 'gui.dnclPasteReport.descriptionSettings',
        defaultMessage: 'Settings of the Japanese mode',
        description: 'Heading of the settings of the Japanese mode in the bug report',
    },
    browser: {
        id: 'gui.dnclPasteReport.descriptionBrowser',
        defaultMessage: 'Browser',
        description: 'Heading of the browser in the bug report',
    },
    omitted: {
        id: 'gui.dnclPasteReport.descriptionOmitted',
        defaultMessage: '(the rest is left out)',
        description: 'Marks that the rest of a long text is left out of the bug report',
    },
    line: {
        id: 'gui.dnclPasteReport.descriptionLine',
        defaultMessage: 'Line {line}',
        description: 'The line of an error in the bug report',
    },
    patternExample: {
        id: 'gui.dnclPasteReport.patternExample',
        defaultMessage: 'Rules of the example',
        description: 'The settings of the Japanese mode are the rules of the example',
    },
    patternIndexFromOne: {
        id: 'gui.dnclPasteReport.patternIndexFromOne',
        defaultMessage: 'Array indices start at 1',
        description: 'The settings of the Japanese mode: array indices start at 1',
    },
    patternOther: {
        id: 'gui.dnclPasteReport.patternOther',
        defaultMessage: 'Other rules',
        description: 'The settings of the Japanese mode are not one of the patterns',
    },
    autoCorrectOn: {
        id: 'gui.dnclPasteReport.autoCorrectOn',
        defaultMessage: 'Auto replace: on',
        description: 'The auto replace of the editor is on',
    },
    autoCorrectOff: {
        id: 'gui.dnclPasteReport.autoCorrectOff',
        defaultMessage: 'Auto replace: off',
        description: 'The auto replace of the editor is off',
    },
});

const PATTERN_MESSAGES = {
    example: messages.patternExample,
    indexFromOne: messages.patternIndexFromOne,
};

/**
 * The offer to report a paste the Japanese tab cannot read.
 * @param {object} props - Props.
 * @param {?object} props.report - The paste: `key` (new for each paste),
 *   `pastedText`, `errors` (`line`, `text`), `patternId` and `autoCorrect`; or null.
 * @param {object} props.vm - The VM (a project loaded anew, with a new stage, is asked again).
 * @param {function(number): void} props.onHeightChange - Gets the height of the band in px.
 * @returns {?React.ReactElement} The band, or null.
 */
const DnclPasteReport = ({ report, vm, onHeightChange }) => {
    const intl = useIntl();
    const dispatch = useDispatch();
    const inClass = useSelector((state) => isInClass(state.scratchGui.classroom));
    // Whether the student answered the band in this project (a VM without a stage: in this band).
    const [answeredHere, setAnsweredHere] = useState(false);
    // The paste the student chose to report (it is not offered again).
    const [reportedKey, setReportedKey] = useState(null);
    const stage = stageOf(vm);
    const asked = stage ? answeredStages.has(stage) : answeredHere;
    const markAnswered = useCallback(() => {
        const answered = stageOf(vm);
        if (answered) answeredStages.add(answered);
        setAnsweredHere(true);
    }, [vm]);

    const handleReport = useCallback(() => {
        if (!report) return;
        const patternMessage = PATTERN_MESSAGES[report.patternId] || messages.patternOther;
        const settings = [
            intl.formatMessage(patternMessage),
            intl.formatMessage(report.autoCorrect ? messages.autoCorrectOn : messages.autoCorrectOff),
        ].join('・');
        const description = pasteReportDescription({
            labels: {
                intro: intl.formatMessage(messages.intro),
                pasted: intl.formatMessage(messages.pasted),
                errors: intl.formatMessage(messages.errors),
                settings: intl.formatMessage(messages.settings),
                browser: intl.formatMessage(messages.browser),
                omitted: intl.formatMessage(messages.omitted),
                line: (line) => intl.formatMessage(messages.line, { line }),
            },
            pastedText: report.pastedText,
            errors: report.errors,
            settings,
            browser: browserLabel(typeof navigator === 'undefined' ? '' : navigator.userAgent),
        });
        markAnswered();
        setReportedKey(report.key);
        dispatch(openBugReportModal(VIEW_REPORT, { description }));
    }, [report, intl, dispatch, markAnswered]);

    if (!report || report.key === reportedKey || !isBugReportConfigured()) return null;
    return (
        <DnclPasteReportComponent
            mode={pasteReportMode({ inClass, asked })}
            onDecline={markAnswered}
            onHeightChange={onHeightChange}
            onReport={handleReport}
        />
    );
};

DnclPasteReport.propTypes = {
    onHeightChange: PropTypes.func.isRequired,
    report: PropTypes.shape({
        autoCorrect: PropTypes.bool,
        errors: PropTypes.arrayOf(PropTypes.shape({ line: PropTypes.number, text: PropTypes.string })).isRequired,
        key: PropTypes.number.isRequired,
        pastedText: PropTypes.string.isRequired,
        patternId: PropTypes.string,
    }),
    vm: PropTypes.object,
};

export default DnclPasteReport;
