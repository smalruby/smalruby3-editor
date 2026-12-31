/* eslint-env jest */
import {
    loadStandardPlans,
    saveStandardPlan,
    STANDARD_PLAN_STORAGE_KEY,
} from '../../../src/lib/classroom-standard-plan-storage.js';

const token = (claims) => `h.${btoa(JSON.stringify(claims))}.s`;
const A = token({ sub: 'teacher-a', email: 'a@example.com' });
const B = token({ sub: 'teacher-b' });
const plan = { units: ['chat'], unsent: [] };

describe('classroom-standard-plan-storage', () => {
    beforeEach(() => window.localStorage.clear());

    test('keeps the plan of each class apart, and of each teacher', () => {
        saveStandardPlan(A, 'g1', plan);
        saveStandardPlan(A, 'g2', { units: ['chat', 'sensor'], unsent: ['c1'] });
        expect(loadStandardPlans(A)).toEqual({ g1: plan, g2: { units: ['chat', 'sensor'], unsent: ['c1'] } });
        expect(loadStandardPlans(B)).toEqual({});
        saveStandardPlan(B, 'g1', plan);
        saveStandardPlan(A, 'g1', { units: [], unsent: [] });
        expect(Object.keys(loadStandardPlans(A))).toEqual(['g2']);
        expect(Object.keys(loadStandardPlans(B))).toEqual(['g1']);
    });

    test('leaves nothing when all is done, and never the address of the teacher', () => {
        saveStandardPlan(A, 'g1', plan);
        expect(window.localStorage.getItem(STANDARD_PLAN_STORAGE_KEY)).not.toContain('example.com');
        saveStandardPlan(A, 'g1', { units: [], unsent: [] });
        expect(window.localStorage.getItem(STANDARD_PLAN_STORAGE_KEY)).toBeNull();
    });

    test('a broken value is read as nothing', () => {
        window.localStorage.setItem(STANDARD_PLAN_STORAGE_KEY, '{');
        expect(loadStandardPlans(A)).toEqual({});
        window.localStorage.setItem(STANDARD_PLAN_STORAGE_KEY, '{"teacher-a":{"g1":3,"g2":{"units":"x"}}}');
        expect(loadStandardPlans(A)).toEqual({});
        saveStandardPlan(A, 'g1', plan);
        expect(loadStandardPlans(A)).toEqual({ g1: plan });
    });
});
