/**
 * 「メッシュの様子」 of the projector screen (#5765): the button that shows it, and the box with the seat numbers
 * not on the mesh yet, large enough to read from the back of the classroom.
 */
import classNames from 'classnames';
import PropTypes from 'prop-types';
import React from 'react';
import { FormattedMessage } from 'react-intl';
import { MAX_MESH_NUMBERS, meshStatusShape } from '../classroom-teacher-panel/panel-mesh.jsx';
import ClassroomButton from './classroom-button.jsx';
import styles from './classroom-modal.css';

/**
 * @param {object} props - component props
 * @param {boolean} props.failed - the last read failed: say so while the (old) numbers are shown
 * @param {boolean} props.pressed - the box is shown
 * @param {Function} props.onClick - shows / hides the box
 * @returns {React.ReactElement} the button, with a small note on its left when the read failed
 */
const ProjectionMeshButton = ({ failed, pressed, onClick }) => (
    <React.Fragment>
        {pressed && failed ? (
            <span className={styles.projectionMeshFailed} data-testid="classroom-projection-mesh-failed">
                <FormattedMessage
                    defaultMessage="Could not read the mesh status"
                    description="Teacher status panel: the last read of the mesh failed; the old numbers stay (#5763)"
                    id="gui.classroomTeacherPanel.meshFailed"
                />
            </span>
        ) : null}
        <ClassroomButton
            ariaPressed={pressed}
            className={classNames(styles.projectionMeshButton, pressed && styles.projectionMeshButtonOn)}
            dataTestId="classroom-projection-mesh-button"
            onClick={onClick}
        >
            {pressed ? <span aria-hidden="true">{'✓'}</span> : null}
            <FormattedMessage
                defaultMessage="Mesh status"
                description="Projector screen: button that shows / hides who is not on the mesh yet (#5765)"
                id="gui.classroom.projection.mesh"
            />
        </ClassroomButton>
    </React.Fragment>
);

ProjectionMeshButton.propTypes = {
    failed: PropTypes.bool,
    pressed: PropTypes.bool.isRequired,
    onClick: PropTypes.func.isRequired,
};

/**
 * The box has the same size for any number of students, and its size never moves the join code or the seats.
 * @param {object} props - component props
 * @param {object} props.mesh - useClassroomMeshStatus result
 * @param {?object} props.mesh.counts - summarizeMeshStatus result, null until read
 * @returns {React.ReactElement} the box
 */
const ProjectionMeshBox = ({ mesh: { counts } }) => {
    const missing = counts ? counts.missing : [];
    const byCount = counts && (missing.length === 0 || missing.length > MAX_MESH_NUMBERS);
    return (
        <div className={styles.projectionMeshArea}>
            <div className={styles.projectionMesh} data-testid="classroom-projection-mesh">
                <div className={styles.projectionMeshHead}>
                    <span className={styles.projectionMeshCount}>
                        <FormattedMessage
                            defaultMessage="Mesh {connected} / {total}"
                            description="Teacher status panel: students on the mesh / seated students (#5763)"
                            id="gui.classroomTeacherPanel.mesh"
                            values={{
                                connected: counts ? counts.connected : '-',
                                total: counts ? counts.total : '-',
                            }}
                        />
                    </span>
                    <span className={styles.projectionMeshLabel}>
                        {byCount ? (
                            <FormattedMessage
                                defaultMessage="Not connected yet"
                                description="Projector screen: title of how many students are not on the mesh yet (#5765)"
                                id="gui.classroom.projection.meshMissingPeople"
                            />
                        ) : (
                            <FormattedMessage
                                defaultMessage="Not connected yet"
                                description="Projector screen: title of the seat numbers not on the mesh yet (#5765)"
                                id="gui.classroom.projection.meshMissing"
                            />
                        )}
                    </span>
                </div>
                {byCount ? (
                    <div className={styles.projectionMeshPeople}>
                        <FormattedMessage
                            defaultMessage="{count, plural, one {# student} other {# students}}"
                            description="Teacher status panel: how many are not on the mesh yet, when not listed (#5763)"
                            id="gui.classroomTeacherPanel.meshMissingCount"
                            values={{ count: missing.length }}
                        />
                    </div>
                ) : (
                    <div className={styles.projectionMeshNumbers}>
                        {missing.map((seat) => (
                            <span data-testid="classroom-projection-mesh-missing" key={seat}>
                                {seat}
                            </span>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
};

ProjectionMeshBox.propTypes = { mesh: meshStatusShape.isRequired };

export { ProjectionMeshBox, ProjectionMeshButton };
