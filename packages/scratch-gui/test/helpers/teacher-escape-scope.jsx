/**
 * Wraps parts the way the teacher's class management does for Escape (#3484):
 * the list of open parts and the one Escape handler on window. Escape then
 * closes only the innermost open part, as on the real screen.
 */
import PropTypes from 'prop-types';
import React, { useRef, useState } from 'react';
import { EscapeLayersContext } from '../../src/components/classroom-modal/use-escape-layer.js';
import useEscapeToClose from '../../src/components/classroom-teacher-modal/use-escape-to-close.js';
import { createEscapeLayers } from '../../src/lib/classroom-escape-layers.js';

const TeacherEscapeScope = ({ children }) => {
    const rootRef = useRef(null);
    const [layers] = useState(createEscapeLayers);
    useEscapeToClose(rootRef, layers);
    return (
        <EscapeLayersContext.Provider value={layers}>
            <div ref={rootRef}>{children}</div>
        </EscapeLayersContext.Provider>
    );
};

TeacherEscapeScope.propTypes = {
    children: PropTypes.node,
};

/**
 * Press Escape where the focus is (the body when nothing has it).
 * @param {object} fireEvent - from @testing-library/react
 */
const pressEscape = (fireEvent) =>
    fireEvent.keyDown(document.activeElement || document.body, { key: 'Escape', code: 'Escape', keyCode: 27 });

export { pressEscape };
export default TeacherEscapeScope;
