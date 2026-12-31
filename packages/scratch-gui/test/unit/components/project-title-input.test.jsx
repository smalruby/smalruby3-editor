// === Smalruby: This file is Smalruby-specific (project title input disabled when Google Drive file) ===
import { fireEvent } from '@testing-library/react';
import React from 'react';
import configureStore from 'redux-mock-store';
import ProjectTitleInput from '../../../src/components/menu-bar/project-title-input.jsx';
import { renderWithIntl } from '../../helpers/intl-helpers.jsx';

describe('ProjectTitleInput', () => {
    const mockStore = configureStore();

    test('should be disabled with title tooltip when isGoogleDriveFile is true', () => {
        const store = mockStore({
            scratchGui: {
                projectTitle: 'my-long-project-name',
                googleDriveFile: {
                    isGoogleDriveFile: true,
                },
            },
        });

        const { container } = renderWithIntl(<ProjectTitleInput store={store} />);

        const input = container.querySelector('input');
        expect(input).not.toBeNull();
        expect(input.disabled).toBe(true);
        expect(input.title).toBe('my-long-project-name');
    });

    test('should be editable without title tooltip when isGoogleDriveFile is false', () => {
        const store = mockStore({
            scratchGui: {
                projectTitle: 'test-project',
                googleDriveFile: {
                    isGoogleDriveFile: false,
                },
            },
        });

        const { container } = renderWithIntl(<ProjectTitleInput store={store} />);

        const input = container.querySelector('input');
        expect(input).not.toBeNull();
        expect(input.disabled).toBe(false);
        expect(input.title).toBe('');
    });

    // EPIC #5545: a name written here is the name of the work, unlike the title taken from an opened file.
    describe('the name written by the user', () => {
        const submit = (value) => {
            const store = mockStore({ scratchGui: { projectTitle: 'chat-v2', googleDriveFile: null } });
            const { container } = renderWithIntl(<ProjectTitleInput store={store} />);
            const input = container.querySelector('input');
            fireEvent.change(input, { target: { value: 'typing' } });
            fireEvent.change(input, { target: { value } });
            fireEvent.blur(input);
            return store.getActions();
        };

        test('is kept as the name of the work', () => {
            expect(submit('ねこの絵本')).toEqual([
                { type: 'scratch-gui/classroom/SET_STUDENT_WORK_NAME', name: 'ねこの絵本' },
                { type: 'projectTitle/SET_PROJECT_TITLE', title: 'ねこの絵本' },
            ]);
        });

        test('typed back to the same title: not written', () => {
            expect(submit('chat-v2').map(({ type }) => type)).toEqual(['projectTitle/SET_PROJECT_TITLE']);
        });
    });
});
