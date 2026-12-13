/* eslint-env jest */
import '@testing-library/jest-dom';
import { fireEvent, render } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import SharedAssignmentForm from '../../../src/components/classroom-modal/shared-assignment-form.jsx';

const classroom = (over = {}) => ({
    classroomId: 'c1',
    className: '技術',
    assignmentName: 'ねこあつめ',
    ...over,
});

const defaultProps = () => ({
    selectedClassroom: classroom(),
    isLoading: false,
    onCancel: jest.fn(),
    onShare: jest.fn(),
});

const renderForm = (props) =>
    render(
        <IntlProvider locale="en">
            <SharedAssignmentForm {...defaultProps()} {...props} />
        </IntlProvider>,
    );

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

const fillRequired = () => {
    fireEvent.change(byTestId('shared-form-subject'), {
        target: { value: '技術・家庭（技術分野）' },
    });
    fireEvent.change(byTestId('shared-form-author-name'), { target: { value: 'るびお' } });
    fireEvent.click(byTestId('shared-form-consent'));
};

describe('SharedAssignmentForm (issue #1069)', () => {
    beforeEach(() => {
        window.localStorage.clear();
    });

    test('prefills the title from the assignment name and shows the URL guidance (D4)', () => {
        renderForm();
        expect(byTestId('shared-form-title')).toHaveValue('ねこあつめ');
        expect(byTestId('shared-form-url-hint').textContent).toContain('lesson plan');
    });

    test('submit stays disabled until subject, author name and CC BY consent are given (D2)', () => {
        renderForm();
        expect(byTestId('shared-form-submit')).toBeDisabled();
        fillRequired();
        expect(byTestId('shared-form-submit')).not.toBeDisabled();
    });

    test('rejects a non-https supplement URL client-side', () => {
        renderForm();
        fillRequired();
        fireEvent.change(byTestId('shared-form-url'), { target: { value: 'http://example.com' } });
        expect(byTestId('shared-form-url-error')).toBeInTheDocument();
        expect(byTestId('shared-form-submit')).toBeDisabled();
    });

    test('submits the normalized payload (grades sorted, tags parsed, license consent)', () => {
        const onShare = jest.fn();
        renderForm({ onShare });
        fillRequired();
        fireEvent.click(byTestId('shared-form-grade-2'));
        fireEvent.click(byTestId('shared-form-grade-1'));
        fireEvent.change(byTestId('shared-form-tags'), { target: { value: '甲子園, 入門' } });
        fireEvent.change(byTestId('shared-form-url'), {
            target: { value: 'https://docs.google.com/document/d/x/view' },
        });
        fireEvent.click(byTestId('shared-form-submit'));

        expect(onShare).toHaveBeenCalledWith(
            expect.objectContaining({
                classroomId: 'c1',
                title: 'ねこあつめ',
                schoolLevel: 'junior-high',
                grades: [1, 2],
                subject: '技術・家庭（技術分野）',
                tags: ['甲子園', '入門'],
                supplementUrl: 'https://docs.google.com/document/d/x/view',
                authorName: 'るびお',
                licenseConsent: true,
            }),
        );
    });

    test('changing the school level resets subject and grades', () => {
        renderForm();
        fillRequired();
        fireEvent.click(byTestId('shared-form-grade-3'));
        fireEvent.change(byTestId('shared-form-level'), { target: { value: 'high' } });
        expect(byTestId('shared-form-subject')).toHaveValue('');
        expect(byTestId('shared-form-grade-3')).not.toBeChecked();
        // High school vocabulary is offered now.
        expect(byTestId('shared-form-subject').textContent).toContain('情報Ⅰ');
    });

    test('the "other" school level switches the subject to free text input', () => {
        renderForm();
        fireEvent.change(byTestId('shared-form-level'), { target: { value: 'other' } });
        expect(byTestId('shared-form-subject')).not.toBeInTheDocument();
        expect(byTestId('shared-form-subject-free')).toBeInTheDocument();
    });

    test('remembers the author profile for the next share (D6)', () => {
        window.localStorage.setItem(
            'smalruby:sharedAuthorProfile',
            JSON.stringify({ authorName: '記憶済み', authorAffiliation: '島根県' }),
        );
        renderForm();
        expect(byTestId('shared-form-author-name')).toHaveValue('記憶済み');
        expect(byTestId('shared-form-author-affiliation')).toHaveValue('島根県');
    });

    test('every field has a visible label and placeholders are only examples (#2791 A5)', () => {
        renderForm();
        const ids = [
            'shared-form-title',
            'shared-form-summary',
            'shared-form-level',
            'shared-form-subject',
            'shared-form-lesson-count',
            'shared-form-tags',
            'shared-form-url',
            'shared-form-author-name',
            'shared-form-author-affiliation',
        ];
        ids.forEach((id) => {
            const label = byTestId(id).closest('label');
            expect(label).not.toBeNull();
            // ラベルの文字は入力欄の外にある（値を入れても消えない）。
            expect(label.textContent.trim().length).toBeGreaterThan(0);
            const placeholder = byTestId(id).getAttribute('placeholder');
            if (placeholder) expect(placeholder.startsWith('e.g.')).toBe(true);
        });
        expect(byTestId('shared-form-summary').closest('label').textContent).toContain('(optional)');
        expect(byTestId('shared-form-title').closest('label').textContent).not.toContain('(optional)');
    });

    test('folds the rarely changed fields and shows their current values while closed (#2791 A8・R3)', () => {
        window.localStorage.setItem(
            'smalruby:sharedAuthorProfile',
            JSON.stringify({ authorName: 'るびお', authorAffiliation: '島根県' }),
        );
        renderForm();
        const advanced = byTestId('shared-form-advanced');
        expect(advanced.tagName).toBe('DETAILS');
        expect(advanced).not.toHaveAttribute('open');
        expect(advanced.contains(byTestId('shared-form-tags'))).toBe(true);
        expect(advanced.contains(byTestId('shared-form-author-affiliation'))).toBe(true);
        // 題名・教科・表示名（必須）・同意・［共有する］は畳まない（#3013）。
        expect(advanced.contains(byTestId('shared-form-title'))).toBe(false);
        expect(advanced.contains(byTestId('shared-form-subject'))).toBe(false);
        expect(advanced.contains(byTestId('shared-form-author-name'))).toBe(false);
        expect(advanced.contains(byTestId('shared-form-consent'))).toBe(false);
        expect(advanced.contains(byTestId('shared-form-submit'))).toBe(false);
        fireEvent.change(byTestId('shared-form-tags'), { target: { value: '甲子園' } });
        const summary = byTestId('shared-form-advanced-summary').textContent;
        expect(summary).toContain('Tags: 甲子園');
        expect(summary).toContain('Lessons: none');
        expect(summary).toContain('Affiliation: 島根県');
    });

    test('starts with the advanced settings closed even when the display name is still empty (#3013)', () => {
        renderForm();
        expect(byTestId('shared-form-advanced')).not.toHaveAttribute('open');
        // 必須の表示名は畳む側の外にあるので、閉じていても空の欄が見える。
        expect(byTestId('shared-form-author-name')).toHaveValue('');
        expect(byTestId('shared-form-advanced').contains(byTestId('shared-form-author-name'))).toBe(false);
        expect(byTestId('shared-form-advanced-summary').textContent).toContain('Affiliation: none');
    });

    test('fills the display name from the previous own post when nothing is remembered (#3013)', () => {
        renderForm({ previousProfile: { authorName: '前の投稿', authorAffiliation: '松江市' } });
        expect(byTestId('shared-form-author-name')).toHaveValue('前の投稿');
        expect(byTestId('shared-form-author-affiliation')).toHaveValue('松江市');
    });

    test('a previous profile that arrives later fills the still untouched display name (#3013)', () => {
        const { rerender } = renderForm();
        expect(byTestId('shared-form-author-name')).toHaveValue('');
        const later = { authorName: '前の投稿', authorAffiliation: '松江市' };
        rerender(
            <IntlProvider locale="en">
                <SharedAssignmentForm {...defaultProps()} previousProfile={later} />
            </IntlProvider>,
        );
        expect(byTestId('shared-form-author-name')).toHaveValue('前の投稿');
        expect(byTestId('shared-form-author-affiliation')).toHaveValue('松江市');
    });

    test('a previous profile that arrives later does not overwrite what the teacher typed (#3013)', () => {
        const { rerender } = renderForm();
        fireEvent.change(byTestId('shared-form-author-name'), { target: { value: '自分で入力' } });
        rerender(
            <IntlProvider locale="en">
                <SharedAssignmentForm {...defaultProps()} previousProfile={{ authorName: '前の投稿' }} />
            </IntlProvider>,
        );
        expect(byTestId('shared-form-author-name')).toHaveValue('自分で入力');
    });

    test('the remembered profile wins over the previous own post (#3013)', () => {
        window.localStorage.setItem(
            'smalruby:sharedAuthorProfile',
            JSON.stringify({ authorName: '記憶済み', authorAffiliation: '' }),
        );
        renderForm({ previousProfile: { authorName: '前の投稿', authorAffiliation: '松江市' } });
        expect(byTestId('shared-form-author-name')).toHaveValue('記憶済み');
        expect(byTestId('shared-form-author-affiliation')).toHaveValue('');
    });

    test('broadening a limited post without a display name uses the previous profile (#3013 R11)', () => {
        renderForm({
            selectedClassroom: null,
            initialValues: { title: '限定公開の課題', authorName: '', authorAffiliation: null },
            previousProfile: { authorName: '前の投稿', authorAffiliation: '' },
        });
        expect(byTestId('shared-form-author-name')).toHaveValue('前の投稿');
        expect(byTestId('shared-form-advanced')).not.toHaveAttribute('open');
    });

    test('marks the supplement URL input invalid and points it at the error text (#3015)', () => {
        renderForm();
        const input = byTestId('shared-form-url');
        expect(input).not.toHaveAttribute('aria-invalid');
        expect(input).not.toHaveAttribute('aria-describedby');
        fireEvent.change(input, { target: { value: 'http://example.com' } });
        expect(input).toHaveAttribute('aria-invalid', 'true');
        const errorId = input.getAttribute('aria-describedby');
        expect(errorId).toBeTruthy();
        expect(document.getElementById(errorId)).toBe(byTestId('shared-form-url-error'));
        fireEvent.change(input, { target: { value: 'https://example.com' } });
        expect(input).not.toHaveAttribute('aria-invalid');
        expect(input).not.toHaveAttribute('aria-describedby');
        expect(byTestId('shared-form-url-error')).toBeNull();
    });

    test('only the wrong part of the folded summary is marked as an error (#3015)', () => {
        renderForm();
        expect(byTestId('shared-form-advanced-summary-url-error')).toBeNull();
        fireEvent.change(byTestId('shared-form-url'), { target: { value: 'http://example.com' } });
        const part = byTestId('shared-form-advanced-summary-url-error');
        expect(part).toHaveTextContent('must start with https://');
        expect(byTestId('shared-form-advanced-summary')).toContainElement(part);
        expect(byTestId('shared-form-advanced-summary').textContent).toContain('Lessons:');
    });

    test('a non-https URL is visible on the folded summary too', () => {
        renderForm();
        fireEvent.change(byTestId('shared-form-url'), { target: { value: 'http://example.com' } });
        expect(byTestId('shared-form-advanced-summary').textContent).toContain('must start with https://');
    });

    test('shows the heading only when one is passed (the share step has its own title)', () => {
        renderForm();
        expect(document.querySelector('[data-testid="shared-form"] h3')).toBeNull();
        renderForm({ heading: 'Publish to みんなの課題' });
        expect(document.querySelector('[data-testid="shared-form"] h3')).toHaveTextContent('Publish to みんなの課題');
    });

    test('what is published is said in the button row, between cancel and share (#3013 R6)', () => {
        renderForm();
        const hint = byTestId('shared-form-hint');
        expect(hint.textContent).toContain('Submissions and student data are never shared');
        expect(hint.parentElement).toBe(byTestId('shared-form-submit').parentElement);
    });

    test('the cancel button calls onCancel and the submit button is a submit button (#2791 A4)', () => {
        const onCancel = jest.fn();
        renderForm({ onCancel });
        expect(byTestId('shared-form-submit')).toHaveAttribute('type', 'submit');
        expect(byTestId('shared-form-cancel')).toHaveAttribute('type', 'button');
        fireEvent.click(byTestId('shared-form-cancel'));
        expect(onCancel).toHaveBeenCalled();
    });

    test('編集モード: initialValues が初期値になり classroomId を送らない (#1110)', () => {
        const onShare = jest.fn();
        renderForm({
            selectedClassroom: null,
            initialValues: {
                title: '限定公開の課題',
                summary: '説明',
                schoolLevel: 'high',
                grades: [2],
                subject: '情報Ⅰ',
                tags: ['AI'],
                lessonCount: 3,
                supplementUrl: 'https://docs.google.com/document/d/x/view',
                authorName: 'るびお',
                authorAffiliation: '島根県',
            },
            onShare,
        });
        expect(byTestId('shared-form-title')).toHaveValue('限定公開の課題');
        expect(byTestId('shared-form-subject')).toHaveValue('情報Ⅰ');
        expect(byTestId('shared-form-tags')).toHaveValue('AI');
        // CC BY 同意は編集モードでも改めて必要。
        expect(byTestId('shared-form-submit')).toBeDisabled();
        fireEvent.click(byTestId('shared-form-consent'));
        fireEvent.click(byTestId('shared-form-submit'));

        const payload = onShare.mock.calls[0][0];
        expect(payload.classroomId).toBeUndefined();
        expect(payload).toEqual(
            expect.objectContaining({
                title: '限定公開の課題',
                schoolLevel: 'high',
                grades: [2],
                subject: '情報Ⅰ',
                lessonCount: 3,
                licenseConsent: true,
            }),
        );
    });
});

describe('SharedAssignmentForm: opening the advanced settings (#3014)', () => {
    beforeEach(() => {
        window.localStorage.clear();
        jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
            cb();
            return 1;
        });
    });
    afterEach(() => window.requestAnimationFrame.mockRestore());

    test('brings the "Advanced settings" heading to the top of the scroll box only when opened', () => {
        const { container } = renderForm();
        // jsdom has no layout: make the wrapper a 600px box that scrolls, with the heading low in it.
        const box = container;
        box.style.overflowY = 'auto';
        Object.defineProperty(box, 'scrollHeight', { configurable: true, value: 1500 });
        Object.defineProperty(box, 'clientHeight', { configurable: true, value: 600 });
        box.getBoundingClientRect = () => ({ top: 0, bottom: 600 });
        box.scrollTo = jest.fn();
        const summary = byTestId('shared-form-advanced-toggle');
        summary.getBoundingClientRect = () => ({ top: 450, bottom: 480 });
        byTestId('shared-form-advanced').getBoundingClientRect = () => ({ top: 450, bottom: 900 });

        fireEvent.click(summary);
        expect(box.scrollTo).toHaveBeenCalledWith({ top: 450, behavior: expect.any(String) });

        // Closing it does not move the screen.
        byTestId('shared-form-advanced').open = true;
        box.scrollTo.mockClear();
        fireEvent.click(summary);
        expect(box.scrollTo).not.toHaveBeenCalled();
    });
});
