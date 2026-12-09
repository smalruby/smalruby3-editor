/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import TeacherShareStep from '../../../src/components/classroom-modal/teacher-share-step.jsx';

const defaultProps = (over = {}) => ({
    classroom: { classroomId: 'c1', assignmentName: 'ねこを動かそう', className: '技術' },
    isLoading: false,
    lastShared: null,
    onCancel: jest.fn(),
    onShare: jest.fn(),
    ...over,
});

const renderStep = (props) =>
    render(
        <IntlProvider locale="en">
            <TeacherShareStep {...defaultProps()} {...props} />
        </IntlProvider>,
    );

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('TeacherShareStep (#1109)', () => {
    test('defaults to limited (合言葉) mode and shares with visibility:limited', () => {
        const onShare = jest.fn();
        renderStep({ onShare });
        // Title prefilled from the assignment name.
        expect(byTestId('classroom-share-limited-title').value).toBe('ねこを動かそう');
        fireEvent.click(byTestId('classroom-share-limited-submit'));
        expect(onShare).toHaveBeenCalledWith({
            classroomId: 'c1',
            title: 'ねこを動かそう',
            visibility: 'limited',
        });
    });

    test('the limited submit is disabled when the title is empty', () => {
        renderStep({ classroom: { classroomId: 'c1', assignmentName: '', className: '' } });
        expect(byTestId('classroom-share-limited-submit')).toBeDisabled();
    });

    test('switching to public shows the full SharedAssignmentForm', () => {
        renderStep();
        expect(byTestId('shared-form')).not.toBeInTheDocument();
        fireEvent.click(byTestId('classroom-share-mode-public'));
        expect(byTestId('shared-form')).toBeInTheDocument();
    });

    test('after a limited share, the passcode is shown and Close calls onCancel', () => {
        const onCancel = jest.fn();
        renderStep({ lastShared: { title: 'ねこを動かそう', visibility: 'limited', passcode: 'crehle' }, onCancel });
        expect(byTestId('classroom-share-passcode-value')).toHaveTextContent('crehle');
        fireEvent.click(byTestId('classroom-share-done'));
        expect(onCancel).toHaveBeenCalled();
    });

    test('after a public share (no passcode), shows the published confirmation', () => {
        renderStep({ lastShared: { title: 'ねこを動かそう', visibility: 'public' } });
        expect(byTestId('classroom-share-passcode')).not.toBeInTheDocument();
        expect(byTestId('shared-form-success')).toHaveTextContent('ねこを動かそう');
    });
});

describe('TeacherShareStep keeps the entered values across a hide (#3235)', () => {
    // Hiding class management unmounts the screen; the container keeps the draft store.
    const remount = (draft) => {
        const first = renderStep({ draft });
        return () => {
            first.unmount();
            return renderStep({ draft });
        };
    };

    test('the limited title stays changed', () => {
        const again = remount(new Map());
        fireEvent.change(byTestId('classroom-share-limited-title'), { target: { value: '変えた題名' } });
        again();
        expect(byTestId('classroom-share-mode-limited')).toBeInTheDocument();
        expect(byTestId('classroom-share-limited-title').value).toBe('変えた題名');
    });

    test('public stays selected with the entered fields', () => {
        const again = remount(new Map());
        fireEvent.click(byTestId('classroom-share-mode-public'));
        fireEvent.change(byTestId('shared-form-summary'), { target: { value: '入れた説明' } });
        fireEvent.change(byTestId('shared-form-title'), { target: { value: '全体の題名' } });
        fireEvent.change(byTestId('shared-form-author-name'), { target: { value: 'るびお' } });
        fireEvent.click(byTestId('shared-form-grade-2'));
        fireEvent.click(byTestId('shared-form-consent'));
        again();
        expect(byTestId('shared-form')).toBeInTheDocument();
        expect(byTestId('shared-form-summary').value).toBe('入れた説明');
        expect(byTestId('shared-form-title').value).toBe('全体の題名');
        expect(byTestId('shared-form-author-name').value).toBe('るびお');
        expect(byTestId('shared-form-grade-2')).toBeChecked();
        expect(byTestId('shared-form-consent')).toBeChecked();
    });

    test('a name the teacher cleared is not refilled from the own posts after a hide', () => {
        const draft = new Map();
        const first = renderStep({ draft });
        fireEvent.click(byTestId('classroom-share-mode-public'));
        fireEvent.change(byTestId('shared-form-author-name'), { target: { value: 'るびお' } });
        fireEvent.change(byTestId('shared-form-author-name'), { target: { value: '' } });
        first.unmount();
        // The own posts arrive while class management is hidden.
        renderStep({ draft, previousProfile: { authorName: '前の投稿', authorAffiliation: '松江市' } });
        expect(byTestId('shared-form-author-name').value).toBe('');
    });

    test('a new draft (another share) starts from the defaults', () => {
        const first = renderStep({ draft: new Map() });
        fireEvent.click(byTestId('classroom-share-mode-public'));
        first.unmount();
        renderStep({ draft: new Map() });
        expect(byTestId('shared-form')).not.toBeInTheDocument();
        expect(byTestId('classroom-share-limited-title').value).toBe('ねこを動かそう');
    });
});
