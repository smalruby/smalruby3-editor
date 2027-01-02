import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import styles from './classroom-teacher-panel.css';

// Two rows of ten. More than this is told by the count: a long list cannot be read at a glance.
const MAX_MESH_NUMBERS = 20;

const meshStatusShape = PropTypes.shape({
    counts: PropTypes.shape({
        connected: PropTypes.number.isRequired,
        missing: PropTypes.arrayOf(PropTypes.number).isRequired,
        total: PropTypes.number.isRequired,
    }),
    failed: PropTypes.bool,
});

/**
 * The tag "メッシュ 13 / 27", next to the seated / submitted tags (#5763).
 * @param {object} props - component props
 * @param {object} props.mesh - useClassroomMeshStatus result
 * @param {?object} props.mesh.counts - summarizeMeshStatus result, null until read
 * @returns {React.ReactElement} the tag
 */
const PanelMeshTag = ({ mesh: { counts } }) => (
    <span className={classNames(styles.summaryItem, styles.tagMesh)} data-testid="classroom-teacher-panel-mesh">
        <FormattedMessage
            defaultMessage="Mesh {connected} / {total}"
            description="Teacher status panel: students on the mesh / seated students (#5763)"
            id="gui.classroomTeacherPanel.mesh"
            values={{ connected: counts ? counts.connected : '-', total: counts ? counts.total : '-' }}
        />
    </span>
);

PanelMeshTag.propTypes = { mesh: meshStatusShape.isRequired };

/**
 * The seat numbers not on the mesh yet (#5763). The box has the same height for any number of students, so the
 * seats below never move while they connect.
 * @param {object} props - component props
 * @param {object} props.mesh - useClassroomMeshStatus result
 * @param {?object} props.mesh.counts - summarizeMeshStatus result, null until read
 * @param {boolean} props.mesh.failed - the last read failed
 * @returns {React.ReactElement} the box, and a small note under it when the last read failed
 */
const PanelMeshBox = ({ mesh: { counts, failed } }) => {
    const missing = counts ? counts.missing : [];
    const listed = missing.length > 0 && missing.length <= MAX_MESH_NUMBERS;
    return (
        <React.Fragment>
            <div className={styles.meshBox} data-testid="classroom-teacher-panel-mesh-box">
                <div className={styles.meshTitle}>
                    <FormattedMessage
                        defaultMessage="Not connected to mesh yet"
                        description="Teacher status panel: title of the seat numbers not on the mesh yet (#5763)"
                        id="gui.classroomTeacherPanel.meshMissing"
                    />
                </div>
                {listed ? (
                    <div className={styles.meshNumbers}>
                        {missing.map((seat) => (
                            <span data-testid="classroom-teacher-panel-mesh-missing" key={seat}>
                                {seat}
                            </span>
                        ))}
                    </div>
                ) : null}
                {counts && !listed ? (
                    <div className={styles.meshCount}>
                        <FormattedMessage
                            defaultMessage="{count, plural, one {# student} other {# students}}"
                            description="Teacher status panel: how many are not on the mesh yet, when not listed (#5763)"
                            id="gui.classroomTeacherPanel.meshMissingCount"
                            values={{ count: missing.length }}
                        />
                    </div>
                ) : null}
                {missing.length > MAX_MESH_NUMBERS ? (
                    <div className={styles.meshHint}>
                        <FormattedMessage
                            defaultMessage="See the numbers in [Now]"
                            description="Teacher status panel: where to see the numbers when too many; [Now] = tabNow (#5763)"
                            id="gui.classroomTeacherPanel.meshMissingHint"
                        />
                    </div>
                ) : null}
            </div>
            {failed ? (
                <div className={styles.meshError} data-testid="classroom-teacher-panel-mesh-error">
                    <FormattedMessage
                        defaultMessage="Could not read the mesh status"
                        description="Teacher status panel: the last read of the mesh failed; the old numbers stay (#5763)"
                        id="gui.classroomTeacherPanel.meshFailed"
                    />
                </div>
            ) : null}
        </React.Fragment>
    );
};

PanelMeshBox.propTypes = { mesh: meshStatusShape.isRequired };

export { MAX_MESH_NUMBERS, PanelMeshBox, PanelMeshTag, meshStatusShape };
