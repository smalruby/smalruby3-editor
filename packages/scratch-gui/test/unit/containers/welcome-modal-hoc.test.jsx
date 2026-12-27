/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MobileOrientationGate from '../../../src/components/mobile-orientation-gate/mobile-orientation-gate.jsx';
import WelcomeModalHOC from '../../../src/containers/welcome-modal-hoc.jsx';
import { COURSES, courseSize } from '../../../src/lib/lessons/courses';
import { focusLessonsLibraryStart } from '../../../src/reducers/lesson-mode';
import { closeWelcomeModal, openLessonsLibrary, openTipsLibrary } from '../../../src/reducers/modals';
import { markTutorialSeen } from '../../../src/reducers/tutorial-onboarding';

const renderHoc = (isOpen = true) => {
    const store = configureStore()({ scratchGui: { modals: { welcomeModal: isOpen } } });
    const utils = render(
        <Provider store={store}>
            <IntlProvider locale="en">
                <WelcomeModalHOC />
            </IntlProvider>
        </Provider>,
    );
    return { ...utils, store };
};

describe('WelcomeModal container (#1888)', () => {
    beforeEach(() => {
        window.dataLayer = [];
    });

    test('renders nothing while closed', () => {
        const { queryByTestId } = renderHoc(false);
        expect(queryByTestId('welcome-modal')).not.toBeInTheDocument();
    });

    test('「レッスンを始める」 closes the welcome and opens the lessons library at the next challenge', () => {
        const { getByTestId, store } = renderHoc();
        fireEvent.click(getByTestId('welcome-modal-start-lessons'));
        expect(store.getActions()).toEqual([
            closeWelcomeModal(),
            markTutorialSeen(),
            focusLessonsLibraryStart(),
            openLessonsLibrary(),
        ]);
        expect(store.getActions()).not.toContainEqual(openTipsLibrary());
    });

    test('sends modal_action with the label start_lessons', () => {
        const { getByTestId } = renderHoc();
        fireEvent.click(getByTestId('welcome-modal-start-lessons'));
        expect(window.dataLayer).toContainEqual(
            expect.objectContaining({ event: 'welcome', action: 'modal_action', label: 'start_lessons' }),
        );
    });

    test('the course guide counts come from the first course', () => {
        const { getByTestId } = renderHoc();
        const { lessonCount, challengeCount } = courseSize(COURSES[0]);
        const guide = getByTestId('welcome-modal-course-guide');
        expect(guide).toHaveTextContent(`${lessonCount} lessons`);
        expect(guide).toHaveTextContent(`${challengeCount} challenges`);
    });
});

// スマホの縦向きでは「横向きにしてください」の画面が先。それが出ているあいだだけウェルカムを出さない（#4833）
describe('WelcomeModal container on a phone in portrait (#4833)', () => {
    const PORTRAIT = '(orientation: portrait)';
    const originalMatchMedia = window.matchMedia;
    let matches;
    let listeners;

    const setMedia = (narrow, portrait) => {
        matches = { narrow, portrait };
        listeners.forEach(({ query, handler }) =>
            handler({ matches: query === PORTRAIT ? matches.portrait : matches.narrow }),
        );
    };

    const renderWithGate = ({ gate = true } = {}) => {
        const store = configureStore()({ scratchGui: { modals: { welcomeModal: true } } });
        return render(
            <Provider store={store}>
                <IntlProvider locale="en">
                    <>
                        <WelcomeModalHOC />
                        {gate && <MobileOrientationGate />}
                    </>
                </IntlProvider>
            </Provider>,
        );
    };

    beforeEach(() => {
        window.dataLayer = [];
        window.localStorage.clear();
        window.sessionStorage.clear();
        listeners = [];
        matches = { narrow: true, portrait: true };
        window.matchMedia = (query) => ({
            matches: query === PORTRAIT ? matches.portrait : matches.narrow,
            addEventListener: (_event, handler) => listeners.push({ query, handler }),
            removeEventListener: (_event, handler) => {
                listeners = listeners.filter((l) => l.handler !== handler);
            },
        });
    });

    afterEach(() => {
        window.matchMedia = originalMatchMedia;
        window.localStorage.clear();
        window.sessionStorage.clear();
        jest.restoreAllMocks();
    });

    test('stays hidden while the orientation gate is shown', () => {
        const { getByTestId, queryByTestId } = renderWithGate();
        expect(getByTestId('mobile-orientation-gate')).toBeInTheDocument();
        expect(queryByTestId('welcome-modal')).not.toBeInTheDocument();
    });

    test('appears as soon as the gate is dismissed with "Use as is"', () => {
        const { getByTestId, queryByTestId } = renderWithGate();
        fireEvent.click(getByTestId('mobile-orientation-gate-dismiss'));
        expect(queryByTestId('mobile-orientation-gate')).not.toBeInTheDocument();
        expect(getByTestId('welcome-modal')).toBeInTheDocument();
    });

    test('appears after the dismissal even when sessionStorage cannot be written', () => {
        jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
            throw new Error('disabled');
        });
        const { getByTestId } = renderWithGate();
        fireEvent.click(getByTestId('mobile-orientation-gate-dismiss'));
        expect(getByTestId('welcome-modal')).toBeInTheDocument();
    });

    test('appears when the gate was dismissed earlier in the session', () => {
        window.sessionStorage.setItem('smalruby:mobileOrientationGateDismissed', 'true');
        const { getByTestId } = renderWithGate();
        expect(getByTestId('welcome-modal')).toBeInTheDocument();
    });

    test('appears when the phone is rotated to landscape', () => {
        const { getByTestId, queryByTestId } = renderWithGate();
        expect(queryByTestId('welcome-modal')).not.toBeInTheDocument();
        act(() => setMedia(true, false));
        expect(getByTestId('welcome-modal')).toBeInTheDocument();
    });

    // PC モードに固定した縦向きのスマホには「横向きにしてください」の画面が無い
    test('appears in portrait when the display mode is fixed to PC', () => {
        window.localStorage.setItem('smalruby:displayMode', 'desktop');
        const { getByTestId } = renderWithGate({ gate: false });
        expect(getByTestId('welcome-modal')).toBeInTheDocument();
    });

    // スマホモードに固定すると、広い縦長の画面でも「横向きにしてください」の画面が出る
    test('stays hidden under the gate when the display mode is fixed to smartphone', () => {
        window.localStorage.setItem('smalruby:displayMode', 'mobile');
        matches = { narrow: false, portrait: true };
        const { getByTestId, queryByTestId } = renderWithGate();
        expect(getByTestId('mobile-orientation-gate')).toBeInTheDocument();
        expect(queryByTestId('welcome-modal')).not.toBeInTheDocument();
    });
});
