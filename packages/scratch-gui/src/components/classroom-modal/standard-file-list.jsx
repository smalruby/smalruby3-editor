/**
 * 標準課題の資料の一覧（#3036・#3037）。資料ごとに「先生だけ」「生徒にも見せる」の札を付ける。
 * 先生用の資料（`teacher/`）は生徒の画面に出さないが公開（CC0）の資料なので、札の横にそう書く（#3442）。
 * 名前は `standardFileLabel` で決める。先生用のワークシートは「ワークシート（記入例）」にして生徒用と見分ける（#3471）。
 * 「標準課題から作成」の右の枠と、作った課題の［説明］のタブで使う。
 */
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { standardFileUrl } from '../../lib/classroom-standard-assignments.js';
import { standardFileLabel, standardMessages } from '../../lib/classroom-standard-messages.js';
import styles from './classroom-modal.css';

/**
 * @param {object} props - component props
 * @param {object} props.assignment - assignment.json（版を固定した URL を作る）
 * @param {string} props.baseUrl - standardAssignmentsBaseUrl
 * @param {Array<object>} props.files - 出す資料
 * @param {string} props.testId - data-testid
 * @returns {React.ReactElement} 資料の一覧
 */
const StandardFileList = ({ assignment, baseUrl, files, testId }) => {
    const intl = useIntl();
    return (
        <ul className={styles.standardFiles} data-testid={testId}>
            {files.map((f) => (
                <li data-audience={f.audience} key={f.file}>
                    <a href={standardFileUrl(baseUrl, assignment, f.file)} rel="noopener noreferrer" target="_blank">
                        {standardFileLabel(intl, f)}
                    </a>
                    {f.audience === 'student' ? (
                        <span className={styles.standardAudience}>
                            <FormattedMessage
                                defaultMessage="Shown to students"
                                description="Tag of a material that the students also see"
                                id="gui.classroom.standard.audienceStudent"
                            />
                        </span>
                    ) : (
                        <>
                            <span className={styles.standardAudienceTeacher}>
                                <FormattedMessage
                                    defaultMessage="Teacher only"
                                    description="Tag of a material that only the teacher sees"
                                    id="gui.classroom.standard.audienceTeacher"
                                />
                            </span>
                            <span
                                className={styles.standardAudienceNote}
                                data-testid="classroom-standard-teacher-note"
                            >
                                <FormattedMessage {...standardMessages.audienceTeacherNote} />
                            </span>
                        </>
                    )}
                </li>
            ))}
        </ul>
    );
};

StandardFileList.propTypes = {
    assignment: PropTypes.shape({
        unit: PropTypes.string,
        name: PropTypes.string,
        version: PropTypes.string,
    }).isRequired,
    baseUrl: PropTypes.string.isRequired,
    files: PropTypes.arrayOf(
        PropTypes.shape({ file: PropTypes.string, kind: PropTypes.string, audience: PropTypes.string }),
    ).isRequired,
    testId: PropTypes.string,
};

export default StandardFileList;
