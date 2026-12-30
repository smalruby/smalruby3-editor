import PropTypes from 'prop-types';
import { useEffect } from 'react';
import { connect } from 'react-redux';
import { meshBoostContextOf } from '../lib/mesh-boost-screen.js';
import { getMesh } from '../lib/use-mesh-boost-status.js';
import { useMeshV2Presence } from '../lib/use-mesh-v2-presence.js';

/**
 * Tells the mesh extension whether the student is in an assignment and the stage is in full screen:
 * the conditions of the mesh boost mode the VM cannot know (#5222). Tells it again when the
 * extension is added, because a new one starts with neither.
 * @param {object} props - props.
 * @param {boolean} props.fullScreen - the stage is in full screen.
 * @param {boolean} props.inAssignment - the student is in an assignment.
 * @param {?object} props.vm - the VM.
 * @returns {null} renders nothing.
 */
const MeshBoostContext = ({ fullScreen, inAssignment, vm }) => {
    const { loaded } = useMeshV2Presence(vm);
    useEffect(() => {
        const mesh = getMesh(vm);
        if (!loaded || !mesh || typeof mesh.setBoostContext !== 'function') return;
        mesh.setBoostContext({ inAssignment, fullScreen });
    }, [fullScreen, inAssignment, loaded, vm]);
    return null;
};

MeshBoostContext.propTypes = {
    fullScreen: PropTypes.bool.isRequired,
    inAssignment: PropTypes.bool.isRequired,
    vm: PropTypes.object,
};

const mapStateToProps = (state) => ({ ...meshBoostContextOf(state), vm: state.scratchGui.vm });

export { MeshBoostContext };
export default connect(mapStateToProps)(MeshBoostContext);
