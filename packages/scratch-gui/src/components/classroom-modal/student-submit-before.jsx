import PropTypes from 'prop-types';
import React, { useCallback, useState } from 'react';
import { FormattedMessage } from 'react-intl';
import styles from './student-submit-confirm.css';

/**
 * 提出の確認で、いまの作品の左に並べる「前に出した作品」の絵と矢印（#6019）。
 * @param {object} props - component props
 * @param {?string} [props.src] - 前に出した作品の画像（null = 無い・読めない: そう書く。undefined = 読んでいるところ: 枠だけ）
 * @returns {React.ReactElement} the image
 */
const StudentSubmitBefore = ({ src }) => {
    const [failedSrc, setFailedSrc] = useState(null);
    const handleError = useCallback(() => setFailedSrc(src), [src]);
    return (
        <>
            <div className={styles.figure}>
                <div className={styles.nameLabel}>
                    <FormattedMessage
                        defaultMessage="Submitted before"
                        description="Submit confirmation: label of the image of the submitted project that will be replaced"
                        id="gui.classroom.submitConfirm.before"
                    />
                </div>
                <div className={styles.thumbnail}>
                    {src && src !== failedSrc && (
                        <img alt="" data-testid="classroom-submit-before" src={src} onError={handleError} />
                    )}
                    {(src === null || (src && src === failedSrc)) && (
                        <div className={styles.noImage}>
                            <FormattedMessage
                                defaultMessage="No image"
                                description="Look back: shown where the stage or the program image of a submission is missing"
                                id="gui.classroom.reflection.noImage"
                            />
                        </div>
                    )}
                </div>
            </div>
            <div aria-hidden="true" className={styles.arrow}>
                {'→'}
            </div>
        </>
    );
};

StudentSubmitBefore.propTypes = {
    src: PropTypes.string,
};

export default StudentSubmitBefore;
