import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useId, useRef } from 'react';
import { FormattedMessage } from 'react-intl';
import { MAX_WORK_NAME_LENGTH } from '../../lib/classroom-work-name.js';
import styles from './student-submit-confirm.css';

/**
 * 提出の確認の「作品の名前」の欄（EPIC #5545）。
 * @param {object} props - component props
 * @param {boolean} [props.disabled] - 送っているあいだ
 * @param {string} props.value - 欄に出す文字
 * @param {Function} props.onChange - 書いたとき (text)
 * @param {Function} props.onLeave - 欄を離れたとき（Esc などで、欄のまま画面が閉じたときも）
 * @returns {React.ReactElement} the field
 */
const StudentWorkNameField = ({ disabled = false, value, onChange, onLeave }) => {
    const id = useId();
    const handleChange = useCallback((e) => onChange(e.target.value), [onChange]);
    const onLeaveRef = useRef(onLeave);
    onLeaveRef.current = onLeave;
    useEffect(() => () => onLeaveRef.current(), []);
    return (
        <div className={styles.nameField}>
            <label className={styles.nameLabel} htmlFor={id}>
                <FormattedMessage
                    defaultMessage="Project name"
                    description="Label of the name of the project on the submit confirmation"
                    id="gui.classroom.submitConfirm.workName"
                />
            </label>
            <input
                aria-describedby={`${id}-hint`}
                autoComplete="off"
                className={styles.nameInput}
                data-testid="classroom-submit-work-name"
                disabled={disabled}
                id={id}
                maxLength={MAX_WORK_NAME_LENGTH}
                type="text"
                value={value}
                onBlur={onLeave}
                onChange={handleChange}
            />
            <div className={styles.nameHint} id={`${id}-hint`}>
                <div>
                    <FormattedMessage
                        defaultMessage="A name that says who and what it is for tells your teacher about your project."
                        description="First line under the project name field: how to name the project"
                        id="gui.classroom.submitConfirm.workNameHint"
                    />
                </div>
                <div>
                    <FormattedMessage
                        defaultMessage="You can submit without changing it. Do not write anyone's name."
                        description="Second line under the project name field: optional, and no names of people"
                        id="gui.classroom.submitConfirm.workNameNote"
                    />
                </div>
            </div>
        </div>
    );
};

StudentWorkNameField.propTypes = {
    disabled: PropTypes.bool,
    onChange: PropTypes.func.isRequired,
    onLeave: PropTypes.func.isRequired,
    value: PropTypes.string.isRequired,
};

export default StudentWorkNameField;
