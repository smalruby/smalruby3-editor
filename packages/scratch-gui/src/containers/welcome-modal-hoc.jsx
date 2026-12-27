import PropTypes from 'prop-types';
import React, { useCallback, useEffect, useRef } from 'react';
import { connect } from 'react-redux';
import WelcomeModal from '../components/welcome-modal/welcome-modal.jsx';
import analytics from '../lib/analytics';
import { COURSES, courseSize } from '../lib/lessons/courses';
import { openLessonsLibraryToStart } from '../lib/lessons/open-lessons-library';
import { useOrientationGate } from '../lib/mobile-orientation-gate-state.js';
import { getUrlParams } from '../lib/url-params.js';
import useIsMobileGui from '../lib/use-is-mobile-gui.js';
import useIsNarrowScreen from '../lib/use-is-narrow-screen.js';
import { closeWelcomeModal, openWelcomeModal } from '../reducers/modals.js';

const sendModalEvent = (action, label) => {
    try {
        analytics.event({ category: 'welcome', action, label });
    } catch (_e) {
        // Swallow analytics failures so the editor never breaks.
    }
};

// コースの案内に出す、はじめの一歩のコース（並びの先頭）。数はコースのデータから出す
const FIRST_COURSE = COURSES[0] ? { name: COURSES[0].name, ...courseSize(COURSES[0]) } : null;

const WelcomeModalContainer = ({ isOpen, onCloseWelcomeModal, onOpenWelcomeModal, onStartLessons }) => {
    const isNarrow = useIsNarrowScreen();
    const isMobileGui = useIsMobileGui();
    const orientationGate = useOrientationGate();

    // Open once on mount when ?welcome=1 was given. The ref keeps the effect
    // dep list empty without triggering eslint's exhaustive-deps complaint.
    const onOpenRef = useRef(onOpenWelcomeModal);
    onOpenRef.current = onOpenWelcomeModal;
    useEffect(() => {
        if (getUrlParams().showWelcome) {
            onOpenRef.current();
        }
    }, []);

    useEffect(() => {
        if (isOpen) sendModalEvent('modal_shown', 'modal');
    }, [isOpen]);

    // ウェルカムを閉じてレッスン表を開き、次にやるチャレンジに「次はこれ！」を付ける（#1888）
    const handleStartLessons = useCallback(() => {
        sendModalEvent('modal_action', 'start_lessons');
        onCloseWelcomeModal();
        onStartLessons();
    }, [onCloseWelcomeModal, onStartLessons]);

    const handleLearnMore = useCallback(() => {
        sendModalEvent('modal_action', 'learn_more');
        onCloseWelcomeModal();
        if (typeof window !== 'undefined') {
            window.open('about.html', '_blank', 'noopener,noreferrer');
        }
    }, [onCloseWelcomeModal]);

    const handleLater = useCallback(() => {
        sendModalEvent('modal_action', 'later');
        onCloseWelcomeModal();
    }, [onCloseWelcomeModal]);

    if (!isOpen) return null;

    // Defer to MobileOrientationGate while it is on the screen — it covers the
    // screen and any modal underneath would be invisible anyway. Once the user
    // taps 「このまま使う」 the gate is gone, so the welcome shows in portrait too.
    if (isMobileGui && orientationGate.shown) return null;

    return (
        <WelcomeModal
            course={FIRST_COURSE}
            isNarrow={isNarrow}
            onLater={handleLater}
            onLearnMore={handleLearnMore}
            onStartLessons={handleStartLessons}
        />
    );
};

WelcomeModalContainer.propTypes = {
    isOpen: PropTypes.bool.isRequired,
    onCloseWelcomeModal: PropTypes.func.isRequired,
    onOpenWelcomeModal: PropTypes.func.isRequired,
    onStartLessons: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    isOpen: Boolean(state.scratchGui.modals.welcomeModal),
});

const mapDispatchToProps = (dispatch) => ({
    onOpenWelcomeModal: () => dispatch(openWelcomeModal()),
    onCloseWelcomeModal: () => dispatch(closeWelcomeModal()),
    onStartLessons: () => openLessonsLibraryToStart(dispatch),
});

export default connect(mapStateToProps, mapDispatchToProps)(WelcomeModalContainer);
