/* eslint-env jest */
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { IntlProvider } from 'react-intl';
import SharedAssignmentCatalog, {
    TAG_FILTER_DELAY_MS,
} from '../../../src/components/classroom-modal/shared-assignment-catalog.jsx';

const item = (over = {}) => ({
    sharedId: 's1',
    title: 'ねこあつめ入門',
    summary: 'はじめてのゲームづくり',
    schoolLevel: 'junior-high',
    grades: [1, 2],
    subject: '技術・家庭（技術分野）',
    tags: ['甲子園'],
    authorName: 'るびお',
    reuseCount: 4,
    status: 'published',
    ...over,
});

const detail = (over = {}) => ({
    ...item(),
    pages: [{ text: 'ページ1', imageUrl: null }],
    starterUrl: 'https://signed.example/starter',
    hasStarter: true,
    supplementUrl: 'https://docs.google.com/document/d/abc/view',
    isMine: false,
    ...over,
});

const sharedState = (over = {}) => ({
    showCatalog: true,
    catalogTab: 'all',
    catalogItems: [item()],
    catalogCursor: null,
    catalogLoading: false,
    sharedDetail: null,
    lastImported: null,
    reportSent: false,
    handleOpenCatalog: jest.fn(),
    handleCloseCatalog: jest.fn(),
    handleCatalogTabChange: jest.fn(),
    handleApplyCatalogFilters: jest.fn(),
    handleLoadMoreCatalog: jest.fn(),
    handleOpenSharedDetail: jest.fn(),
    handleCloseSharedDetail: jest.fn(),
    handleImportShared: jest.fn(),
    handleSetSharedStatus: jest.fn(),
    handleReportShared: jest.fn(),
    broadenTarget: null,
    broadenDone: false,
    handleOpenBroaden: jest.fn(),
    handleCloseBroaden: jest.fn(),
    handleBroadenShared: jest.fn(),
    ...over,
});

const group = { groupId: 'g1', name: '技術', year: 2026 };

const renderCatalog = (shared) =>
    render(
        <IntlProvider locale="en">
            <SharedAssignmentCatalog group={group} isLoading={false} shared={shared} />
        </IntlProvider>,
    );

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

const openMoreMenu = () => fireEvent.click(byTestId('shared-detail-more-menu'));

describe('SharedAssignmentCatalog — the focus after cancelling the publish form (#5482)', () => {
    test('it goes back to the ⋮ of the shared item', () => {
        const mine = detail({ isMine: true, visibility: 'limited' });
        const Stateful = () => {
            const [broadenTarget, setBroadenTarget] = React.useState(null);
            const shared = sharedState({
                sharedDetail: mine,
                broadenTarget,
                handleOpenBroaden: () => setBroadenTarget(mine),
                handleCloseBroaden: () => setBroadenTarget(null),
            });
            return (
                <IntlProvider locale="en">
                    <SharedAssignmentCatalog group={group} isLoading={false} shared={shared} />
                </IntlProvider>
            );
        };
        render(<Stateful />);
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-broaden'));
        expect(byTestId('shared-detail-more-menu')).not.toBeInTheDocument();
        const cancel = byTestId('shared-form-cancel');
        cancel.focus();
        fireEvent.click(cancel);
        expect(document.activeElement).toBe(byTestId('shared-detail-more-menu'));
    });
});

describe('SharedAssignmentCatalog (issue #1070)', () => {
    test('renders catalog cards with author and reuse count', () => {
        renderCatalog(sharedState());
        const card = byTestId('shared-catalog-item-s1');
        expect(card).toBeInTheDocument();
        expect(card.textContent).toContain('ねこあつめ入門');
        expect(card.textContent).toContain('るびお');
        expect(card.textContent).toContain('4');
    });

    test('a choice filters at once; there is no［絞り込む］button (#2789 A6)', () => {
        const shared = sharedState();
        renderCatalog(shared);
        expect(byTestId('shared-catalog-filter-apply')).not.toBeInTheDocument();
        fireEvent.change(byTestId('shared-catalog-filter-level'), { target: { value: 'junior-high' } });
        expect(shared.handleApplyCatalogFilters).toHaveBeenLastCalledWith({ schoolLevel: 'junior-high' });
        fireEvent.change(byTestId('shared-catalog-filter-subject'), {
            target: { value: '技術・家庭（技術分野）' },
        });
        expect(shared.handleApplyCatalogFilters).toHaveBeenLastCalledWith({
            schoolLevel: 'junior-high',
            subject: '技術・家庭（技術分野）',
        });
        fireEvent.change(byTestId('shared-catalog-filter-grade'), { target: { value: '2' } });
        expect(shared.handleApplyCatalogFilters).toHaveBeenLastCalledWith({
            schoolLevel: 'junior-high',
            subject: '技術・家庭（技術分野）',
            grade: '2',
        });
    });

    test('the tag filters after typing pauses, or at once on Enter (#2789 A6)', () => {
        jest.useFakeTimers();
        try {
            const shared = sharedState();
            renderCatalog(shared);
            fireEvent.change(byTestId('shared-catalog-filter-tag'), { target: { value: '甲子' } });
            fireEvent.change(byTestId('shared-catalog-filter-tag'), { target: { value: '甲子園' } });
            expect(shared.handleApplyCatalogFilters).not.toHaveBeenCalled();
            act(() => {
                jest.advanceTimersByTime(TAG_FILTER_DELAY_MS);
            });
            expect(shared.handleApplyCatalogFilters).toHaveBeenCalledTimes(1);
            expect(shared.handleApplyCatalogFilters).toHaveBeenCalledWith({ tag: '甲子園' });

            fireEvent.change(byTestId('shared-catalog-filter-tag'), { target: { value: 'メッシュ' } });
            fireEvent.keyDown(byTestId('shared-catalog-filter-tag'), { key: 'Enter' });
            expect(shared.handleApplyCatalogFilters).toHaveBeenLastCalledWith({ tag: 'メッシュ' });
            act(() => {
                jest.advanceTimersByTime(TAG_FILTER_DELAY_MS);
            });
            // The pending timer was cancelled by Enter.
            expect(shared.handleApplyCatalogFilters).toHaveBeenCalledTimes(2);
        } finally {
            jest.useRealTimers();
        }
    });

    test('the tag waits for an IME conversion to finish; its Enter does not filter (#2789)', () => {
        jest.useFakeTimers();
        try {
            const shared = sharedState();
            renderCatalog(shared);
            const input = byTestId('shared-catalog-filter-tag');
            fireEvent.compositionStart(input);
            fireEvent.change(input, { target: { value: 'こうしえん' } });
            fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
            act(() => {
                jest.advanceTimersByTime(TAG_FILTER_DELAY_MS * 2);
            });
            expect(shared.handleApplyCatalogFilters).not.toHaveBeenCalled();

            fireEvent.change(input, { target: { value: '甲子園' } });
            fireEvent.compositionEnd(input, { target: { value: '甲子園' } });
            act(() => {
                jest.advanceTimersByTime(TAG_FILTER_DELAY_MS);
            });
            expect(shared.handleApplyCatalogFilters).toHaveBeenCalledTimes(1);
            expect(shared.handleApplyCatalogFilters).toHaveBeenCalledWith({ tag: '甲子園' });
        } finally {
            jest.useRealTimers();
        }
    });

    test('a pending tag filter is dropped when the tab changes (#2789)', () => {
        jest.useFakeTimers();
        try {
            const shared = sharedState();
            renderCatalog(shared);
            fireEvent.change(byTestId('shared-catalog-filter-tag'), { target: { value: '甲子園' } });
            fireEvent.click(byTestId('shared-catalog-tab-mine'));
            act(() => {
                jest.advanceTimersByTime(TAG_FILTER_DELAY_MS);
            });
            expect(shared.handleCatalogTabChange).toHaveBeenCalledWith('mine');
            expect(shared.handleApplyCatalogFilters).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    test('the filters stay enabled while the list loads, so typing is not cut off (#2789)', () => {
        renderCatalog(sharedState({ catalogLoading: true }));
        expect(byTestId('shared-catalog-filter-tag')).not.toBeDisabled();
        expect(byTestId('shared-catalog-filter-level')).not.toBeDisabled();
        expect(byTestId('shared-catalog-filter-grade')).not.toBeDisabled();
    });

    test('every filter has a visible label (#2789 A6・R1)', () => {
        renderCatalog(sharedState());
        expect(screen.getByLabelText('School level')).toBe(byTestId('shared-catalog-filter-level'));
        expect(screen.getByLabelText('Subject')).toBe(byTestId('shared-catalog-filter-subject'));
        expect(screen.getByLabelText('Grade')).toBe(byTestId('shared-catalog-filter-grade'));
        expect(screen.getByLabelText('Tag')).toBe(byTestId('shared-catalog-filter-tag'));
    });

    test('opening a card requests its detail; import passes the current group', () => {
        const shared = sharedState();
        renderCatalog(shared);
        fireEvent.click(byTestId('shared-catalog-open-s1'));
        expect(shared.handleOpenSharedDetail).toHaveBeenCalledWith('s1');

        const withDetail = sharedState({ sharedDetail: detail() });
        renderCatalog(withDetail);
        fireEvent.click(byTestId('shared-detail-import'));
        expect(withDetail.handleImportShared).toHaveBeenCalledWith('s1', 'g1');
    });

    test('the supplement URL opens only after an explicit confirmation naming the domain (D4)', () => {
        renderCatalog(sharedState({ sharedDetail: detail() }));
        expect(byTestId('shared-detail-url-open')).not.toBeInTheDocument();

        fireEvent.click(byTestId('shared-detail-url'));
        expect(byTestId('shared-detail-url-confirm').textContent).toContain('docs.google.com');
        const anchor = byTestId('shared-detail-url-open');
        expect(anchor).toHaveAttribute('href', 'https://docs.google.com/document/d/abc/view');
        expect(anchor).toHaveAttribute('rel', 'noopener noreferrer');
        expect(anchor).toHaveAttribute('target', '_blank');
    });

    test('the supplement confirmation is a dialog: question, domain, focus on Open, Cancel closes only it (#3000)', () => {
        const shared = sharedState({ sharedDetail: detail() });
        renderCatalog(shared);
        // The button carries the external link icon, not the「↗」character.
        expect(byTestId('shared-detail-url').textContent).not.toContain('↗');
        expect(byTestId('shared-detail-url').querySelector('[data-testid="external-link-icon"]'))
            .toBeInTheDocument();

        fireEvent.click(byTestId('shared-detail-url'));
        const dialog = byTestId('shared-detail-url-confirm');
        expect(dialog).toHaveAttribute('role', 'dialog');
        expect(dialog.textContent).toContain('Open an external site?');
        expect(dialog.textContent).toContain('The linked content is managed by the author.');
        expect(dialog.textContent).not.toContain('↗');
        expect(byTestId('shared-detail-url-open')).toHaveFocus();

        fireEvent.click(byTestId('shared-detail-url-cancel'));
        expect(byTestId('shared-detail-url-confirm')).not.toBeInTheDocument();
        expect(byTestId('shared-catalog-detail')).toBeInTheDocument();
        expect(shared.handleCloseSharedDetail).not.toHaveBeenCalled();

        // Open closes it after opening the new tab.
        fireEvent.click(byTestId('shared-detail-url'));
        fireEvent.click(byTestId('shared-detail-url-open'));
        expect(byTestId('shared-detail-url-confirm')).not.toBeInTheDocument();
    });

    test('shows the CC BY credit line on the detail', () => {
        renderCatalog(sharedState({
            sharedDetail: detail({ authorAffiliation: '島根県 公立中学校' }),
        }));
        expect(byTestId('shared-detail-credit').textContent).toBe(
            '© るびお（島根県 公立中学校） / CC BY 4.0',
        );
    });

    test('a limited post with a name shows the name without CC BY (#3021)', () => {
        renderCatalog(sharedState({
            sharedDetail: detail({ visibility: 'limited', authorAffiliation: '島根県 公立中学校' }),
        }));
        expect(byTestId('shared-detail-credit').textContent).toBe('© るびお（島根県 公立中学校）');
    });

    test('a limited post without a name has no credit line, no "Other" and no "undefined" (#3021)', () => {
        const bare = {
            visibility: 'limited',
            authorName: undefined,
            schoolLevel: undefined,
            subject: undefined,
            grades: [],
        };
        renderCatalog(sharedState({ sharedDetail: detail(bare) }));
        expect(byTestId('shared-detail-credit')).not.toBeInTheDocument();
        expect(byTestId('shared-detail-attrs')).not.toBeInTheDocument();
        const body = byTestId('shared-catalog-detail').textContent;
        expect(body).not.toContain('undefined');
        expect(body).not.toContain('CC BY');
        expect(body).not.toContain('Other');
    });

    test('a card without a name shows only the reuse count; no "Other" (#3021)', () => {
        renderCatalog(sharedState({
            catalogTab: 'mine',
            catalogItems: [item({
                visibility: 'limited',
                authorName: undefined,
                schoolLevel: undefined,
                subject: undefined,
                grades: [],
                tags: [],
            })],
        }));
        const card = byTestId('shared-catalog-item-s1');
        // No empty attribute row is left to add a gap (CSS modules are mocked, so look for empty rows).
        const rows = Array.from(card.querySelector('button').children);
        expect(rows.filter((row) => row.textContent === '')).toEqual([]);
        expect(card.textContent).toContain('imported 4 times');
        expect(card.textContent).not.toContain('by ');
        expect(card.textContent).not.toContain('undefined');
        expect(card.textContent).not.toContain('Other');
        expect(byTestId('shared-card-limited-badge')).toBeInTheDocument();
    });

    test('the "Other" level and a level the catalog does not know both read "Other"', () => {
        renderCatalog(sharedState({
            catalogItems: [
                item({ schoolLevel: 'other', subject: undefined, grades: [] }),
                item({ sharedId: 's2', schoolLevel: 'kindergarten', subject: undefined, grades: [] }),
            ],
        }));
        expect(byTestId('shared-catalog-item-s1').textContent).toContain('Other');
        expect(byTestId('shared-catalog-item-s2').textContent).toContain('Other');
    });

    test('strangers report from ⋮ in a small dialog with a labelled reason (#2789 A7)', () => {
        const shared = sharedState({ sharedDetail: detail() });
        renderCatalog(shared);
        expect(byTestId('shared-report-form')).not.toBeInTheDocument();
        openMoreMenu();
        expect(byTestId('shared-detail-unlist')).not.toBeInTheDocument();
        fireEvent.click(byTestId('shared-detail-report'));
        expect(byTestId('shared-report-form')).toHaveAttribute('role', 'dialog');
        expect(screen.getByLabelText('Reason for the report')).toBe(byTestId('shared-report-reason'));
        expect(byTestId('shared-report-submit')).toBeDisabled();
        fireEvent.change(byTestId('shared-report-reason'), { target: { value: '不適切な内容' } });
        fireEvent.click(byTestId('shared-report-submit'));
        expect(shared.handleReportShared).toHaveBeenCalledWith('s1', '不適切な内容');
    });

    test('the report dialog is the classroom confirm dialog: hint beside the label, an example as placeholder (#3009)', () => {
        renderCatalog(sharedState({ sharedDetail: detail() }));
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        const dialog = byTestId('shared-report-form');
        expect(dialog).toHaveAttribute('aria-modal', 'true');
        expect(document.getElementById(dialog.getAttribute('aria-labelledby')).textContent).toBe(
            'Report this assignment?',
        );
        const reason = byTestId('shared-report-reason');
        expect(reason).toHaveFocus();
        expect(reason).toHaveAttribute('maxLength', '200');
        expect(reason.getAttribute('placeholder')).toMatch(/^e\.g\. /);
        const hint = byTestId('shared-report-reason-hint');
        expect(hint.textContent).toBe('(required, up to 200 characters)');
        expect(reason.getAttribute('aria-describedby')).toBe(hint.id);
        const buttons = Array.from(dialog.querySelectorAll('button'));
        expect(buttons.indexOf(byTestId('shared-report-cancel'))).toBeLessThan(
            buttons.indexOf(byTestId('shared-report-submit')),
        );
        expect(byTestId('shared-report-cancel').parentElement).toBe(byTestId('shared-report-submit').parentElement);
    });

    test('a reason of only spaces cannot be sent; the sent reason is trimmed', () => {
        const shared = sharedState({ sharedDetail: detail() });
        renderCatalog(shared);
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        fireEvent.change(byTestId('shared-report-reason'), { target: { value: '   ' } });
        expect(byTestId('shared-report-submit')).toBeDisabled();
        fireEvent.change(byTestId('shared-report-reason'), { target: { value: '  理由  ' } });
        fireEvent.click(byTestId('shared-report-submit'));
        expect(shared.handleReportShared).toHaveBeenCalledWith('s1', '理由');
    });

    test('a failed report is shown in the dialog above its buttons, and the reason stays (#3277)', () => {
        const shared = sharedState({ sharedDetail: detail() });
        const { rerender } = renderCatalog(shared);
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        fireEvent.change(byTestId('shared-report-reason'), { target: { value: '不適切な内容' } });
        fireEvent.click(byTestId('shared-report-submit'));
        rerender(
            <IntlProvider locale="en">
                <SharedAssignmentCatalog
                    group={group}
                    isLoading={false}
                    shared={{ ...shared, reportError: 'Could not connect to the server.' }}
                />
            </IntlProvider>,
        );
        const dialog = byTestId('shared-report-form');
        const error = dialog.querySelector('[data-testid="classroom-error"]');
        expect(error).not.toBeNull();
        expect(error.textContent).toContain('Could not connect to the server.');
        expect(error.closest('[role="alert"]')).not.toBeNull();
        // The failure sits before the buttons, so the teacher reads it before sending again.
        expect(error.compareDocumentPosition(byTestId('shared-report-submit')) & Node.DOCUMENT_POSITION_FOLLOWING)
            .toBeTruthy();
        expect(byTestId('shared-report-reason').value).toBe('不適切な内容');
        expect(byTestId('shared-report-submit')).not.toBeDisabled();
        fireEvent.click(byTestId('shared-report-submit'));
        expect(shared.handleReportShared).toHaveBeenCalledTimes(2);
    });

    test('the report dialog has no alert while nothing has failed (#3277)', () => {
        renderCatalog(sharedState({ sharedDetail: detail() }));
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        const dialog = byTestId('shared-report-form');
        expect(dialog.querySelector('[role="alert"]')).toBeNull();
        expect(dialog.querySelector('[data-testid="classroom-error"]')).toBeNull();
    });

    test('opening and cancelling the report dialog forget an earlier failure (#3277)', () => {
        const handleClearReportError = jest.fn();
        renderCatalog(sharedState({ sharedDetail: detail(), handleClearReportError }));
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        expect(handleClearReportError).toHaveBeenCalledTimes(1);
        fireEvent.click(byTestId('shared-report-cancel'));
        expect(handleClearReportError).toHaveBeenCalledTimes(2);
    });

    test('the report dialog closes with Cancel', () => {
        renderCatalog(sharedState({ sharedDetail: detail() }));
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        fireEvent.click(byTestId('shared-report-cancel'));
        expect(byTestId('shared-report-form')).not.toBeInTheDocument();
    });

    test('Escape in the report dialog is left to class management (the teacher screen closes it as Cancel, #3484)', () => {
        const onModalKeyDown = jest.fn();
        render(
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div onKeyDown={onModalKeyDown}>
                <IntlProvider locale="en">
                    <SharedAssignmentCatalog
                        group={group}
                        isLoading={false}
                        shared={sharedState({ sharedDetail: detail() })}
                    />
                </IntlProvider>
            </div>,
        );
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-report'));
        fireEvent.keyDown(byTestId('shared-report-reason'), { key: 'Escape', keyCode: 27 });
        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
    });

    test('own published posts offer unlist in ⋮; own unlisted posts offer republish (no import)', () => {
        const mine = sharedState({ sharedDetail: detail({ isMine: true }) });
        const { unmount } = renderCatalog(mine);
        openMoreMenu();
        expect(byTestId('shared-detail-report')).not.toBeInTheDocument();
        fireEvent.click(byTestId('shared-detail-unlist'));
        // Withdrawing asks first (#3214).
        expect(mine.handleSetSharedStatus).not.toHaveBeenCalled();
        fireEvent.click(byTestId('shared-unlist-confirm'));
        expect(mine.handleSetSharedStatus).toHaveBeenCalledWith('s1', 'unlisted', 'ねこあつめ入門');
        expect(byTestId('shared-unlist-dialog')).not.toBeInTheDocument();
        unmount();

        const unlisted = sharedState({
            sharedDetail: detail({ isMine: true, status: 'unlisted' }),
        });
        renderCatalog(unlisted);
        expect(byTestId('shared-detail-import')).not.toBeInTheDocument();
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-republish'));
        // Republishing only puts the post back, so it does not ask (like restoring an archived class).
        expect(unlisted.handleSetSharedStatus).toHaveBeenCalledWith('s1', 'published', 'ねこあつめ入門');
    });

    test('the detail is a sub view: ✕ and［キャンセル］go back to the list (#2789 A2/A3)', () => {
        const shared = sharedState({ sharedDetail: detail() });
        renderCatalog(shared);
        expect(byTestId('shared-catalog-detail').textContent).toContain('ねこあつめ入門');
        expect(byTestId('shared-detail-close')).toHaveAttribute('aria-label', 'Back to みんなの課題');
        fireEvent.click(byTestId('shared-detail-close'));
        fireEvent.click(byTestId('shared-detail-cancel'));
        expect(shared.handleCloseSharedDetail).toHaveBeenCalledTimes(2);
        // The list (tabs, filters) is hidden while the detail is open.
        expect(byTestId('shared-catalog-tab-all')).not.toBeInTheDocument();
    });

    test('shows load-more only when a cursor is present', () => {
        renderCatalog(sharedState());
        expect(byTestId('shared-catalog-load-more')).not.toBeInTheDocument();

        const shared = sharedState({ catalogCursor: 'abc' });
        renderCatalog(shared);
        fireEvent.click(byTestId('shared-catalog-load-more'));
        expect(shared.handleLoadMoreCatalog).toHaveBeenCalled();
    });

    test('✕ at the top left goes back to the assignment list (#2789 A1)', () => {
        const shared = sharedState();
        renderCatalog(shared);
        const back = byTestId('shared-catalog-close');
        expect(back).toHaveAttribute('aria-label', 'Back to the assignments');
        expect(byTestId('shared-catalog').textContent).toContain('Find in みんなの課題');
        // Clicking it only closes the catalog, returning to the assignment
        // board (課題一覧) — it must not navigate to the class list.
        fireEvent.click(back);
        expect(shared.handleCloseCatalog).toHaveBeenCalled();
    });

    test('the attributes are one quiet line and tags read "#tag" (#2789 A10/A11)', () => {
        renderCatalog(sharedState());
        const card = byTestId('shared-catalog-item-s1');
        expect(card.textContent).toContain('Junior high school · 技術・家庭（技術分野） · Grade 1, 2');
        expect(card.textContent).toContain('#甲子園');
    });

    test('the catalog tabs are role="tab" and mark the selected one (#1922)', () => {
        renderCatalog(sharedState({ catalogTab: 'mine' }));
        expect(byTestId('shared-catalog-tab-all')).toHaveAttribute('role', 'tab');
        expect(byTestId('shared-catalog-tab-all')).toHaveAttribute('aria-selected', 'false');
        expect(byTestId('shared-catalog-tab-mine')).toHaveAttribute('role', 'tab');
        expect(byTestId('shared-catalog-tab-mine')).toHaveAttribute('aria-selected', 'true');
    });

    test('the mine tab hides the filters and marks unlisted items', () => {
        renderCatalog(sharedState({
            catalogTab: 'mine',
            catalogItems: [item({ status: 'unlisted' })],
        }));
        expect(byTestId('shared-catalog-filter-level')).not.toBeInTheDocument();
        expect(byTestId('shared-catalog-item-s1').textContent).toContain('Unlisted');
    });

    test('限定公開と推薦のバッジがカードに出る (#1110)', () => {
        renderCatalog(sharedState({
            catalogTab: 'mine',
            catalogItems: [item({ visibility: 'limited', recommended: true })],
        }));
        expect(byTestId('shared-card-limited-badge')).toBeInTheDocument();
        expect(byTestId('shared-card-recommended-badge')).toBeInTheDocument();
    });

    test('自分の限定公開の詳細に「みんなの課題に公開する」CTA が出る (#1110)', () => {
        const shared = sharedState({
            sharedDetail: detail({ isMine: true, visibility: 'limited', recommended: true }),
        });
        renderCatalog(shared);
        // 推薦済みの注記 + CTA。
        expect(byTestId('shared-detail-recommended-note')).toBeInTheDocument();
        openMoreMenu();
        // 「みんなの課題に公開」is the first item of ⋮ (#2789 A3).
        expect(byTestId('shared-detail-more-menu-list').firstChild).toBe(byTestId('shared-detail-broaden'));
        fireEvent.click(byTestId('shared-detail-broaden'));
        expect(shared.handleOpenBroaden).toHaveBeenCalledWith(
            expect.objectContaining({ sharedId: 's1' }),
        );
    });

    test('推薦の帯は青の提案の帯で、［みんなの課題に公開する］でフォームを開く (#3020)', () => {
        window.localStorage.clear();
        const shared = sharedState({
            sharedDetail: detail({ isMine: true, visibility: 'limited', recommended: true }),
        });
        renderCatalog(shared);
        const banner = byTestId('shared-detail-recommended-note');
        expect(banner).toHaveAttribute('data-kind', 'suggestion');
        expect(banner.textContent).toContain('The operators recommended this assignment');
        // 本文（課題のページ）の上に出し、長いページでもスクロールせずに見えるようにする（見本の案 A）。
        const page = screen.getByText('ページ1');
        expect(banner.compareDocumentPosition(page) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        fireEvent.click(byTestId('shared-detail-recommended-note-action'));
        expect(shared.handleOpenBroaden).toHaveBeenCalledWith(expect.objectContaining({ sharedId: 's1' }));
    });

    test('［あとで］を押すと、その投稿では推薦の帯を出さない (#3020)', () => {
        window.localStorage.clear();
        const shared = sharedState({
            sharedDetail: detail({ isMine: true, visibility: 'limited', recommended: true }),
        });
        const { unmount } = renderCatalog(shared);
        fireEvent.click(byTestId('shared-detail-recommended-note-later'));
        expect(byTestId('shared-detail-recommended-note')).not.toBeInTheDocument();
        // ⋮ の「みんなの課題に公開する」は残る。
        openMoreMenu();
        expect(byTestId('shared-detail-broaden')).toBeInTheDocument();
        unmount();
        // 開き直しても出ない。ほかの投稿には出る。
        const again = renderCatalog(shared);
        expect(byTestId('shared-detail-recommended-note')).not.toBeInTheDocument();
        again.unmount();
        renderCatalog(sharedState({
            sharedDetail: detail({ sharedId: 's2', isMine: true, visibility: 'limited', recommended: true }),
        }));
        expect(byTestId('shared-detail-recommended-note')).toBeInTheDocument();
        window.localStorage.clear();
    });

    test('公開項目や他人の詳細には broaden CTA を出さない (#1110)', () => {
        const publicMine = sharedState({ sharedDetail: detail({ isMine: true }) });
        const { unmount } = renderCatalog(publicMine);
        openMoreMenu();
        expect(byTestId('shared-detail-broaden')).not.toBeInTheDocument();
        unmount();

        const someoneElses = sharedState({
            sharedDetail: detail({ isMine: false, visibility: 'limited' }),
        });
        renderCatalog(someoneElses);
        openMoreMenu();
        expect(byTestId('shared-detail-broaden')).not.toBeInTheDocument();
    });

    test('broadenTarget が立つと公開フォームが編集モードで出る (#1110)', () => {
        const shared = sharedState({
            broadenTarget: detail({ isMine: true, visibility: 'limited', title: 'ねこあつめ入門' }),
        });
        renderCatalog(shared);
        const form = byTestId('shared-form');
        expect(form).toBeInTheDocument();
        expect(byTestId('shared-form-title').value).toBe('ねこあつめ入門');
        // 全体公開には CC BY 同意が改めて必要 (未チェックなので submit 不可)。
        expect(byTestId('shared-form-submit')).toBeDisabled();
    });

    test('the withdraw dialog names the post and does nothing on cancel (#3214)', () => {
        const mine = sharedState({ sharedDetail: detail({ isMine: true }) });
        renderCatalog(mine);
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-unlist'));
        const dialog = byTestId('shared-unlist-dialog');
        expect(dialog).toHaveTextContent('Withdraw "ねこあつめ入門"?');
        expect(dialog).toHaveTextContent('Republish');
        fireEvent.click(byTestId('shared-unlist-cancel'));
        expect(byTestId('shared-unlist-dialog')).not.toBeInTheDocument();
        expect(mine.handleSetSharedStatus).not.toHaveBeenCalled();
    });

    test('Escape in the withdraw dialog is left to class management (the teacher screen closes it as Cancel, #3484)', () => {
        const mine = sharedState({ sharedDetail: detail({ isMine: true }) });
        const onModalKeyDown = jest.fn();
        render(
            // eslint-disable-next-line jsx-a11y/no-static-element-interactions
            <div onKeyDown={onModalKeyDown}>
                <IntlProvider locale="en">
                    <SharedAssignmentCatalog group={group} isLoading={false} shared={mine} />
                </IntlProvider>
            </div>,
        );
        openMoreMenu();
        fireEvent.click(byTestId('shared-detail-unlist'));
        fireEvent.keyDown(byTestId('shared-unlist-confirm'), { key: 'Escape', keyCode: 27 });
        expect(onModalKeyDown).toHaveBeenCalledTimes(1);
        expect(mine.handleSetSharedStatus).not.toHaveBeenCalled();
    });

    test.each([
        ['unlisted', 'Withdrew "ねこあつめ入門".'],
        ['published', 'Republished "ねこあつめ入門".'],
    ])('a %s post shows the result as a toast (#3214)', (status, text) => {
        const handleDismissSharedStatusChanged = jest.fn();
        renderCatalog(
            sharedState({
                catalogTab: 'mine',
                sharedStatusChanged: { id: 1, status, title: 'ねこあつめ入門' },
                handleDismissSharedStatusChanged,
            }),
        );
        const toast = byTestId('shared-status-done');
        expect(toast).toHaveTextContent(text);
        expect(toast.parentElement.id).toBe('classroom-toast-region');
        fireEvent.click(byTestId('shared-status-done-close'));
        expect(handleDismissSharedStatusChanged).toHaveBeenCalledTimes(1);
    });

    test('broadenDone で一覧に完了メッセージが出る (#1110)', () => {
        const handleDismissBroaden = jest.fn();
        renderCatalog(sharedState({ catalogTab: 'mine', broadenDone: true, handleDismissBroaden }));
        const toast = byTestId('shared-broaden-done');
        expect(toast).toHaveAttribute('role', 'status');
        // 操作の結果は左下のトースト (#3011)。✕ で閉じる。
        expect(toast.parentElement.id).toBe('classroom-toast-region');
        fireEvent.click(byTestId('shared-broaden-done-close'));
        expect(handleDismissBroaden).toHaveBeenCalledTimes(1);
    });
});
