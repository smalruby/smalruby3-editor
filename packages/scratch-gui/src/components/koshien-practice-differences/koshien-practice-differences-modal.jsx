import PropTypes from 'prop-types';
import React from 'react';
import { useIntl } from 'react-intl';
import Modal from '../../containers/modal.jsx';
import Box from '../box/box.jsx';
import styles from './koshien-practice-differences.css';
import { DIFFERENCE_GROUPS, differenceMessageId, en } from './koshien-practice-differences.locale.js';

/**
 * A message of the list, with the English text as the default.
 * @param {string} name - The name after the prefix.
 * @returns {{id: string, defaultMessage: string}} The message descriptor.
 */
const descriptorOf = (name) => {
    const id = differenceMessageId(name);
    return { id, defaultMessage: en[id] };
};

/**
 * Shows the parts between backquotes as code (the same text as the table of the docs, which is markdown).
 * @param {string} text - The text with `code` in it.
 * @returns {Array<React.ReactNode>} The text and the code.
 */
const withCode = (text) =>
    text.split('`').map((part, i) =>
        i % 2 === 1 ? (
            <code className={styles.code} key={i}>
                {part}
            </code>
        ) : (
            part
        ),
    );

/**
 * The list of the differences between the practice game and the real match of the Smalruby Koshien
 * (docs/extension-koshien/README.md「練習ゲームと本番の違い」, #3632), in the shared modal: the groups
 * (what is not reproduced, code only the real match stops, results that differ, code only the practice
 * game stops, values that differ between the blocks and Ruby) and the items in each.
 * @param {object} props - The props.
 * @param {Function} props.onRequestClose - Closes the modal.
 * @returns {React.ReactElement} The modal.
 */
const KoshienPracticeDifferencesModal = ({ onRequestClose }) => {
    const intl = useIntl();
    const text = (name) => intl.formatMessage(descriptorOf(name));
    return (
        <Modal
            className={styles.modalContent}
            contentLabel={text('title')}
            id="koshienPracticeDifferencesModal"
            onRequestClose={onRequestClose}
        >
            <Box className={styles.body} data-testid="koshien-practice-differences">
                <p className={styles.intro}>{text('intro')}</p>
                {DIFFERENCE_GROUPS.map((group) => (
                    <section
                        className={styles.group}
                        data-testid={`koshien-practice-differences-group-${group.key}`}
                        key={group.key}
                    >
                        <h3 className={styles.groupTitle}>
                            {text(`group.${group.key}`)}
                            {group.note ? (
                                <small className={styles.groupNote}>{text(`group.${group.key}.note`)}</small>
                            ) : null}
                        </h3>
                        {group.items.map((item) => (
                            <div className={styles.item} key={item}>
                                <b className={styles.itemTitle}>{text(`item.${item}.title`)}</b>
                                <span>{withCode(text(`item.${item}.text`))}</span>
                            </div>
                        ))}
                    </section>
                ))}
            </Box>
        </Modal>
    );
};

KoshienPracticeDifferencesModal.propTypes = {
    onRequestClose: PropTypes.func.isRequired,
};

export { descriptorOf, withCode };
export default KoshienPracticeDifferencesModal;
