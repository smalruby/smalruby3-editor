import PropTypes from 'prop-types';
import React, { createContext, useContext } from 'react';
import { useSelector } from 'react-redux';
import styles from '../components/classroom-teacher-modal/classroom-teacher-modal.css';
import CrashMessage from '../components/crash-message/crash-message.jsx';
import { shouldMountTeacherModal } from '../lib/classroom-teacher-work.js';
import ConnectedIntlProvider from '../lib/connected-intl-provider.jsx';
import log from '../lib/log.js';
import ClassroomTeacherIntl from './classroom-teacher-intl.jsx';
import ClassroomTeacherModal from './classroom-teacher-modal.jsx';

/**
 * True below ClassroomTeacherModalAboveGui: class management is kept outside
 * <GUI>, so the host inside <GUI> draws nothing (#3878).
 */
const HostedAboveGuiContext = createContext(false);

/**
 * The error boundary for class management above <GUI> (#3878).
 *
 * Inside <GUI>, its error boundary ('Top Level App') caught an error of class
 * management and showed the crash page. Above <GUI> nothing would catch it, and
 * the whole page would go blank. This shows the same crash page over the page.
 * An error boundary has to be a class component.
 */
class AboveGuiErrorBoundary extends React.Component {
    static getDerivedStateFromError(error) {
        return { error };
    }

    constructor(props) {
        super(props);
        this.state = { error: null };
    }

    componentDidCatch(error, errorInfo) {
        log.error(
            [
                `Unhandled Error with action='Classroom Teacher': ${error && error.stack}`,
                `Component stack: ${errorInfo && errorInfo.componentStack}`,
            ].join('\n'),
        );
    }

    handleReload() {
        window.location.replace(window.location.origin + window.location.pathname);
    }

    render() {
        if (this.state.error) {
            return (
                <div className={styles.aboveGuiCrash}>
                    <CrashMessage onReload={this.handleReload} />
                </div>
            );
        }
        return this.props.children;
    }
}

AboveGuiErrorBoundary.propTypes = {
    children: PropTypes.node,
};

/**
 * Keeps the teacher's class management mounted after its first open (#1990).
 *
 * Opening a work closes the modal; unmounting it then would drop the class,
 * assignment, tab, seat and the grading drafts. So once opened, the container
 * stays mounted (hidden), and opening it again shows the same screen. Only a
 * logout on purpose unmounts it while hidden, so the next login starts fresh.
 * An expired login keeps it: the teacher logs in again in it and finds the
 * drafts. It is not mounted before the first open, so nothing is fetched for a
 * page where class management is never opened.
 *
 * Whether it was opened is `teacherModalOpened` in the reducer, the same value
 * the teacher menu reads to offer「クラス管理に戻る」(#3220): one source, so the
 * menu offers it exactly while the hidden screen is kept here.
 *
 * <GUI> places one host. When ResponsiveGui places one above <GUI>
 * (ClassroomTeacherModalAboveGui), the one in <GUI> draws nothing (#3878).
 * @param {object} props - component props
 * @param {boolean} [props.aboveGui] - this is the host placed above <GUI>
 * @returns {React.ReactElement|null} the (maybe hidden) class management
 */
const ClassroomTeacherModalHost = ({ aboveGui = false }) => {
    const hostedAboveGui = useContext(HostedAboveGuiContext);
    const visible = useSelector((state) => !!state.scratchGui.classroom.teacherModalVisible);
    const opened = useSelector((state) => !!state.scratchGui.classroom.teacherModalOpened);

    if (hostedAboveGui && !aboveGui) return null;
    if (!shouldMountTeacherModal({ visible, opened })) return null;
    return <ClassroomTeacherModal visible={visible} />;
};

ClassroomTeacherModalHost.propTypes = {
    aboveGui: PropTypes.bool,
};

/**
 * Places class management next to <GUI> / <MobileGui> instead of inside it (#3878).
 *
 * ResponsiveGui swaps <GUI> and <MobileGui> when the window width crosses the
 * phone layout's line (e.g. 1300×600 ↔ 844×390, a tablet turned, a window put
 * on half the screen), and <GUI> is made again then. Inside it, class
 * management would be made again too, and the teacher would land on the class
 * list instead of the class and tab that were open. Here, at the same place in
 * both layouts, it stays as it was. <GUI> brings its own IntlProvider and error
 * boundary, so this one brings them too. Like the one in <GUI>, it is shown in
 * ja on ja-Hira (ClassroomTeacherIntl, #3750).
 * @param {object} props - component props
 * @param {React.ReactNode} props.children - <GUI> or <MobileGui>
 * @returns {React.ReactElement} the children and class management
 */
const ClassroomTeacherModalAboveGui = ({ children }) => (
    <HostedAboveGuiContext.Provider value>
        {children}
        <ConnectedIntlProvider>
            <AboveGuiErrorBoundary>
                <ClassroomTeacherIntl>
                    <ClassroomTeacherModalHost aboveGui />
                </ClassroomTeacherIntl>
            </AboveGuiErrorBoundary>
        </ConnectedIntlProvider>
    </HostedAboveGuiContext.Provider>
);

ClassroomTeacherModalAboveGui.propTypes = {
    children: PropTypes.node,
};

export default ClassroomTeacherModalHost;
export { ClassroomTeacherModalAboveGui };
