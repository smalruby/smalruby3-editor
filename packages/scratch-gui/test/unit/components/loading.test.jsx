/* eslint-env jest */
import '@testing-library/jest-dom';
import { render } from '@testing-library/react';
import React from 'react';
import { LoadingStatus, LoadingWhole, Skeleton } from '../../../src/components/loading/loading.jsx';

const byTestId = (id) => document.querySelector(`[data-testid="${id}"]`);

describe('loading shapes (#3572)', () => {
    test('the whole shape says its label as a status, with the ring hidden from screen readers', () => {
        render(<LoadingWhole label="Loading…" testId="whole" />);
        const whole = byTestId('whole');
        expect(whole).toHaveAttribute('role', 'status');
        expect(whole).toHaveTextContent('Loading…');
        expect(whole.querySelector('[aria-hidden="true"]')).not.toBeNull();
    });

    test('a skeleton is hidden from screen readers and takes the given size', () => {
        render(<Skeleton height="4rem" testId="sk" variant="block" width="50%" />);
        const sk = byTestId('sk');
        expect(sk).toHaveAttribute('aria-hidden', 'true');
        expect(sk.style.width).toBe('50%');
        expect(sk.style.height).toBe('4rem');
    });

    test('the status text is said to screen readers', () => {
        render(<LoadingStatus testId="st">Loading assignments…</LoadingStatus>);
        expect(byTestId('st')).toHaveAttribute('role', 'status');
        expect(byTestId('st')).toHaveTextContent('Loading assignments…');
    });
});
