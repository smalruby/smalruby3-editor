/* eslint-env jest */
import { createEscapeLayers, nextEscapeOrder } from '../../../src/lib/classroom-escape-layers.js';

describe('createEscapeLayers (#3484)', () => {
    test('top is the layer opened last, whatever order they were added in', () => {
        const layers = createEscapeLayers();
        expect(layers.top()).toBeNull();
        const outer = { order: nextEscapeOrder(), close: jest.fn() };
        const inner = { order: nextEscapeOrder(), close: jest.fn() };
        // Effects run children first: the inner part can be added before the outer one.
        const removeInner = layers.add(inner);
        const removeOuter = layers.add(outer);
        expect(layers.size()).toBe(2);
        expect(layers.top()).toBe(inner);
        removeInner();
        expect(layers.top()).toBe(outer);
        removeOuter();
        removeOuter();
        expect(layers.top()).toBeNull();
        expect(layers.size()).toBe(0);
    });

    test('orders only grow', () => {
        const a = nextEscapeOrder();
        expect(nextEscapeOrder()).toBeGreaterThan(a);
    });
});
