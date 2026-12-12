/**
 * An assignment page's text with the light formatting of parseAssignmentText (heading,
 * highlights, lists, labels, paragraphs). Rendered as React elements only — never as HTML — so
 * whatever the teacher types stays text. Used by the student's assignment panel and by every
 * place the teacher sees the pages (the student-view preview, shared assignments).
 *
 * With `standardLinks` (the student's panel and the teacher's student-view preview), a material
 * line of a standard assignment (「・ワークシート <URL>」 on page 1) is shown as a link
 * 「ワークシート（PDF）」 that opens in a new tab, without the URL text (#3426). Only URLs of the
 * place of the standard assignments become links (standardMaterialLink): the open editor's place,
 * production or a branch preview (#3474).
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React, { useMemo } from 'react';
import { defineMessages, FormattedMessage } from 'react-intl';
import { parseAssignmentText } from '../../lib/classroom-assignment-text.js';
import { standardAssignmentsBaseUrl } from '../../lib/classroom-standard-assignments.js';
import ExternalLinkIcon from '../external-link-icon/external-link-icon.jsx';
import styles from './classroom-modal.css';

const messages = defineMessages({
    materialLink: {
        defaultMessage: '{name} ({type})',
        description:
            'A material of a standard assignment shown as a link on the assignment page: its kind and file type',
        id: 'gui.classroom.assignmentText.materialLink',
    },
});

/**
 * @param {object} props - component props
 * @param {Array<{type: string, text: string}>} props.pieces - parseInline pieces
 * @returns {React.ReactElement} the pieces
 */
const Pieces = ({ pieces }) => (
    <>
        {pieces.map((piece, index) => {
            if (piece.type === 'highlight') {
                return (
                    <mark className={styles.assignmentTextHighlight} key={index}>
                        {piece.text}
                    </mark>
                );
            }
            if (piece.type === 'link') {
                return (
                    <a
                        className={styles.assignmentTextLink}
                        data-testid="classroom-assignment-text-link"
                        href={piece.href}
                        key={index}
                        rel="noopener noreferrer"
                        target="_blank"
                    >
                        {piece.fileType ? (
                            <FormattedMessage
                                {...messages.materialLink}
                                values={{ name: piece.text, type: piece.fileType }}
                            />
                        ) : (
                            piece.text
                        )}
                        <ExternalLinkIcon />
                    </a>
                );
            }
            if (piece.type === 'label') {
                return (
                    <span className={styles.assignmentTextLabel} key={index}>
                        {piece.text}
                    </span>
                );
            }
            return <React.Fragment key={index}>{piece.text}</React.Fragment>;
        })}
    </>
);

Pieces.propTypes = {
    pieces: PropTypes.arrayOf(
        PropTypes.shape({
            type: PropTypes.string,
            text: PropTypes.string,
            href: PropTypes.string,
            fileType: PropTypes.string,
        }),
    ).isRequired,
};

const linkBaseOf = () =>
    standardAssignmentsBaseUrl(typeof document === 'undefined' ? 'http://localhost/' : document.baseURI);

const AssignmentPageText = ({ className, dataTestId, standardLinks, text }) => {
    const { heading, blocks } = useMemo(
        () => parseAssignmentText(text, { linkBase: standardLinks ? linkBaseOf() : null }),
        [text, standardLinks],
    );
    return (
        <div className={classNames(styles.assignmentText, className)} data-testid={dataTestId}>
            {heading && (
                <p className={styles.assignmentTextHeading} data-testid="classroom-assignment-text-heading">
                    <Pieces pieces={heading} />
                </p>
            )}
            {blocks.map((block, index) => {
                if (block.type === 'list') {
                    const List = block.ordered ? 'ol' : 'ul';
                    return (
                        <List className={styles.assignmentTextList} key={index}>
                            {block.items.map((item, i) => (
                                <li key={i} value={block.ordered ? item.number : null}>
                                    <Pieces pieces={item.pieces} />
                                </li>
                            ))}
                        </List>
                    );
                }
                return (
                    <p className={styles.assignmentTextParagraph} key={index}>
                        {block.lines.map((line, i) => (
                            <React.Fragment key={i}>
                                {i > 0 && <br />}
                                <Pieces pieces={line} />
                            </React.Fragment>
                        ))}
                    </p>
                );
            })}
        </div>
    );
};

AssignmentPageText.propTypes = {
    className: PropTypes.string,
    dataTestId: PropTypes.string,
    // Show the materials of a standard assignment as links (the student's panel and its preview).
    standardLinks: PropTypes.bool,
    text: PropTypes.string,
};

export default AssignmentPageText;
