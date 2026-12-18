// === Smalruby: This file is Smalruby-specific (ask to report a paste the Japanese tab cannot read) ===
import PropTypes from 'prop-types';
import React, { useEffect, useRef } from 'react';
import { defineMessages, useIntl } from 'react-intl';
import SuggestionBanner from '../classroom-modal/suggestion-banner.jsx';
import styles from './dncl-paste-report.css';

const messages = defineMessages({
    heading: {
        id: 'gui.dnclPasteReport.heading',
        defaultMessage: 'Smalruby could not read the pasted program.',
        description: 'Heading of the band asking to report a paste the Japanese tab cannot read',
    },
    text: {
        id: 'gui.dnclPasteReport.text',
        defaultMessage:
            'May we have this example to make Smalruby better? You can read what is sent before you send it.',
        description: 'Text of the band asking to report a paste the Japanese tab cannot read',
    },
    yes: {
        id: 'gui.dnclPasteReport.yes',
        defaultMessage: 'Yes, show me',
        description: 'Button to open the bug report with the pasted program',
    },
    no: {
        id: 'gui.dnclPasteReport.no',
        defaultMessage: 'No',
        description: 'Button not to report the pasted program',
    },
    link: {
        id: 'gui.dnclPasteReport.link',
        defaultMessage: 'Report this paste to Smalruby',
        description: 'Link to report a paste the Japanese tab cannot read',
    },
});

/**
 * The offer to report a paste the Japanese tab cannot read (#2379): the
 * suggestion band that asks (`ask`), or only a link to report (`link`). It
 * sits over the editor, which moves down by its height (`onHeightChange`).
 * @param {object} props - Props.
 * @param {string} props.mode - `ask` or `link`.
 * @param {string} props.top - The CSS top of the slot.
 * @param {function(number): void} props.onHeightChange - Gets the height in px.
 * @param {function(): void} props.onReport - Opens the bug report.
 * @param {function(): void} props.onDecline - The student said no.
 * @returns {React.ReactElement} The band.
 */
const DnclPasteReport = ({ mode, top, onHeightChange, onReport, onDecline }) => {
    const intl = useIntl();
    const ref = useRef(null);
    const onHeightChangeRef = useRef(onHeightChange);
    onHeightChangeRef.current = onHeightChange;

    useEffect(() => {
        const node = ref.current;
        const tell = () => onHeightChangeRef.current(node ? node.offsetHeight : 0);
        tell();
        let observer = null;
        if (node && typeof ResizeObserver !== 'undefined') {
            observer = new ResizeObserver(tell);
            observer.observe(node);
        }
        return () => {
            if (observer) observer.disconnect();
            onHeightChangeRef.current(0);
        };
    }, []);

    return (
        <div ref={ref} className={styles.slot} style={{ top }} data-testid="dncl-paste-report">
            {mode === 'ask' ? (
                <SuggestionBanner
                    actionLabel={intl.formatMessage(messages.yes)}
                    heading={intl.formatMessage(messages.heading)}
                    icon="?"
                    laterLabel={intl.formatMessage(messages.no)}
                    testId="dncl-paste-report-band"
                    onAction={onReport}
                    onLater={onDecline}
                >
                    {intl.formatMessage(messages.text)}
                </SuggestionBanner>
            ) : (
                <div className={styles.linkRow}>
                    <button className={styles.link} data-testid="dncl-paste-report-link" onClick={onReport}>
                        {intl.formatMessage(messages.link)}
                    </button>
                </div>
            )}
        </div>
    );
};

DnclPasteReport.propTypes = {
    mode: PropTypes.oneOf(['ask', 'link']).isRequired,
    onDecline: PropTypes.func.isRequired,
    onHeightChange: PropTypes.func.isRequired,
    onReport: PropTypes.func.isRequired,
    top: PropTypes.string,
};

export default DnclPasteReport;
