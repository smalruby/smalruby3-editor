import VM from '@smalruby/scratch-vm';
import React from 'react';
import { Provider } from 'react-redux';
import configureStore from 'redux-mock-store';
import MenuBar from '../../../src/components/menu-bar/menu-bar';
import { PLATFORM } from '../../../src/lib/platform';
import { DEFAULT_MODE } from '../../../src/lib/settings/color-mode';
import { lessonModeInitialState } from '../../../src/reducers/lesson-mode';
import { menuInitialState } from '../../../src/reducers/menus';
import { LoadingState } from '../../../src/reducers/project-state';
import { tutorialOnboardingInitialState } from '../../../src/reducers/tutorial-onboarding';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

// The welcome balloon is hidden during class hours (mon-fri 08:00-17:00 on the device clock).
// Keep these tests outside class hours, or they fail when CI runs on a weekday daytime clock.
jest.mock('../../../src/lib/class-hours.js', () => ({
    __esModule: true,
    isClassHours: () => false,
}));

jest.mock('../../../src/lib/classroom-api', () => ({
    __esModule: true,
    default: {},
    isClassroomConfigured: () => true,
}));

// The welcome balloon hides during class hours (textbook layout), which
// follow the runner's clock. Pin the clock outside class hours so the test
// does not depend on when it runs.
jest.mock('../../../src/lib/class-hours.js', () => ({
    __esModule: true,
    isClassHours: () => false,
}));

// The real container restores the login on mount. Stub it so the test only
// checks what the menu bar renders.
jest.mock('../../../src/containers/classroom-teacher-menu.jsx', () => {
    const { useSelector } = require('react-redux');
    const Stub = () => {
        const loggedIn = useSelector((state) => state.scratchGui.classroom.teacherLoggedIn);
        return loggedIn ? <div data-testid="classroom-teacher-menu-button" /> : null;
    };
    return { __esModule: true, default: Stub };
});

const buildStore = (classroom, textbookLayout = { handyFeatures: false, classroomUsed: true }) =>
    configureStore()({
        locales: { isRtl: false, locale: 'en-US' },
        scratchGui: {
            menus: { ...menuInitialState, fileMenu: true },
            projectState: { loadingState: LoadingState.NOT_LOADED },
            settings: { colorMode: DEFAULT_MODE },
            timeTravel: { year: 'NOW' },
            vm: new VM(),
            platform: { platform: PLATFORM.WEB },
            targets: { editingTarget: 'target-id' },
            rubyCode: { target: null, code: '', modified: false, errors: [], markers: [], fontSize: 16 },
            koshienFile: { extensionLoadCounter: 0, aiSaveStatus: {} },
            googleDriveFile: { isGoogleDriveFile: false },
            meshV2: { domain: null },
            cards: { visible: false, activeDeckId: null, step: 0 },
            tutorialOnboarding: tutorialOnboardingInitialState,
            lessonMode: lessonModeInitialState,
            classroom: { className: null, seatNumber: null, ...classroom },
            textbookLayout,
            projectChanged: false,
            projectTitle: 'Untitled',
        },
        session: {
            session: { user: { username: 'test-user', membership_avatar_badge: null, thumbnailUrl: '' } },
            permissions: { educator: false, student: false },
        },
    });

const renderMenuBar = (classroom, props = {}) =>
    renderWithIntl(
        <Provider store={buildStore(classroom)}>
            <MenuBar {...props} />
        </Provider>,
    );

describe('MenuBar classroom entries (#1199)', () => {
    // Textbook layout: a device that has never used a class does not show 「クラス」.
    test('hides the class button on a device that has never used a class', () => {
        const { container } = renderWithIntl(
            <Provider store={buildStore({ teacherLoggedIn: false }, { handyFeatures: false, classroomUsed: false })}>
                <MenuBar />
            </Provider>,
        );
        expect(container.querySelector('[data-testid="classroom-menu-button"]')).toBeFalsy();
    });

    test('shows only the student button when no teacher is logged in', () => {
        const { container } = renderMenuBar({ teacherLoggedIn: false });
        expect(container.querySelector('[data-testid="classroom-menu-button"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="classroom-teacher-menu-button"]')).toBeFalsy();
    });

    // A teacher also joins a class to show students how it works, so the
    // student button must stay next to the teacher menu.
    test('shows the student button next to the teacher menu while a teacher is logged in', () => {
        const { container } = renderMenuBar({ teacherLoggedIn: true });
        expect(container.querySelector('[data-testid="classroom-teacher-menu-button"]')).toBeTruthy();
        expect(container.querySelector('[data-testid="classroom-menu-button"]')).toBeTruthy();
    });

    // M2 (#1299): the student "クラス" menu keeps its place so a class can be
    // told the same thing, and the teacher entry moves to the right end, just
    // left of the "?" button.
    test('puts the teacher menu at the right end, just left of the "?" button', () => {
        const { container } = renderMenuBar({ teacherLoggedIn: true }, { onClickAbout: jest.fn() });
        const teacher = container.querySelector('[data-testid="classroom-teacher-menu-button"]');
        const student = container.querySelector('[data-testid="classroom-menu-button"]');
        expect(teacher.parentElement).not.toBe(student.parentElement);
        expect(student.compareDocumentPosition(teacher) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        const about = teacher.nextElementSibling;
        expect(about).toBeTruthy();
        expect(about.querySelector('img')).toBeTruthy();
        expect(about.nextElementSibling).toBeNull();
    });

    // The first-visit welcome balloon sits just left of "?", so it would cover
    // the teacher menu there. A teacher is not a first-time user (#1299).
    test('hides the welcome balloon while a teacher is logged in', () => {
        const aboutItems = [{ title: 'About', onClick: jest.fn() }];
        window.localStorage.clear();
        const { container, unmount } = renderMenuBar({ teacherLoggedIn: false }, { onClickAbout: aboutItems });
        expect(container.textContent).toContain('Welcome to Smalruby');
        unmount();
        window.localStorage.clear();
        const teacher = renderMenuBar({ teacherLoggedIn: true }, { onClickAbout: aboutItems });
        expect(teacher.container.textContent).not.toContain('Welcome to Smalruby');
    });

    // #1795: 参加中はいつも「提出する」を出す。ラベル（クラスの画面を開く）とは別のボタン。
    test('shows the submit button next to the class label while the student is joined', () => {
        const { container } = renderMenuBar({
            role: 'student',
            sessionToken: 'tok',
            className: '8年1組',
            seatNumber: 3,
            submissionStatus: null,
        });
        const submit = container.querySelector('[data-testid="classroom-menu-submit"]');
        const label = container.querySelector('[data-testid="classroom-menu-button"]');
        expect(submit).toBeTruthy();
        expect(label.contains(submit)).toBe(false);
        expect(label.compareDocumentPosition(submit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // The button carries the state, so no status icon repeats it next to the label.
        const mark = container.querySelector('[data-testid="classroom-menu-submission-status"]');
        expect(mark.querySelector('[data-status]')).toBeNull();
    });

    test('does not show the submit button before joining', () => {
        const { container } = renderMenuBar({});
        expect(container.querySelector('[data-testid="classroom-menu-submit"]')).toBeFalsy();
    });

    // #1795: the balloon would cover 「提出する」 on narrow menu bars (iPad).
    test('hides the welcome balloon while a student is joined', () => {
        const aboutItems = [{ title: 'About', onClick: jest.fn() }];
        window.localStorage.clear();
        const { container } = renderMenuBar(
            { role: 'student', sessionToken: 'tok', className: '8年1組', seatNumber: 3 },
            { onClickAbout: aboutItems },
        );
        expect(container.textContent).not.toContain('Welcome to Smalruby');
    });

    // 「作品をスマホで見せる」（EPIC #5707 A1・A12）: 「ファイル」メニューの中だけ
    const student = { role: 'student', sessionToken: 'tok', classroomId: 'c1', className: '8年1組', seatNumber: 3 };
    const opened = { teacherLoggedIn: true, teacherPlaySource: { classroomId: 'c9', groupId: 'g9', enabled: true } };
    test.each([
        ['a student of a class with the setting on', { ...student, playShareEnabled: true }, true],
        ['a student of a class with the setting off', { ...student, playShareEnabled: false }, false],
        ['a student of a class without the setting', student, false],
        ['nobody joined', { playShareEnabled: true }, false],
        ['a teacher with a work opened from the class', opened, true],
        [
            'a teacher whose class has the setting off',
            { ...opened, teacherPlaySource: { ...opened.teacherPlaySource, enabled: false } },
            false,
        ],
        ['a teacher with their own work', { teacherLoggedIn: true }, false],
    ])('offers showing the work on a phone: %s', (_name, classroom, shown) => {
        const { container } = renderMenuBar(classroom, { canManageFiles: true });
        const item = container.querySelector('[data-testid="file-menu-play-share"]');
        expect(Boolean(item)).toBe(shown);
    });
});
