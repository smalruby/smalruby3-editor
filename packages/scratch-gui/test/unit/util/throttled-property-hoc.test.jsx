import React from 'react';
// === Smalruby: Start of deliver the last throttled value ===
import {act, render} from '@testing-library/react';
// === Smalruby: End of deliver the last throttled value ===

import ThrottledPropertyHOC from '../../../src/lib/throttled-property-hoc.jsx';

describe('VMListenerHOC', () => {
    let component;
    const throttleTime = 500;
    let WrappedComponent;
    beforeEach(() => {
        const Component = ({propToThrottle, doNotThrottle}) => (
            <input
                name={doNotThrottle}
                value={propToThrottle}
            />
        );
        WrappedComponent = ThrottledPropertyHOC('propToThrottle', throttleTime)(Component);

        global.Date.now = () => 0;

        component = render(
            <WrappedComponent
                doNotThrottle="oldvalue"
                propToThrottle={0}
            />
        );
    });

    test('it passes the props on initial render ', () => {
        const {container} = component;
        expect(container.querySelector('input').value).toEqual('0');
        expect(container.querySelector('input').name).toEqual('oldvalue');
    });

    test('it does not rerender if throttled prop is updated too soon', () => {
        const {container, rerender} = component;
        global.Date.now = () => throttleTime / 2;
        rerender(
            <WrappedComponent
                doNotThrottle="oldvalue"
                propToThrottle={1}
            />
        );
        expect(container.querySelector('input').value).toEqual('0');
    });

    test('it does rerender if throttled prop is updated after throttle timeout', () => {
        const {container, rerender} = component;
        global.Date.now = () => throttleTime * 2;
        rerender(
            <WrappedComponent
                doNotThrottle="oldvalue"
                propToThrottle={1}
            />
        );
        expect(container.querySelector('input').value).toEqual('1');
    });

    test('it does rerender if a non-throttled prop is changed', () => {
        const {container, rerender} = component;
        global.Date.now = () => throttleTime / 2;
        rerender(
            <WrappedComponent
                doNotThrottle="newvalue"
                propToThrottle={2}
            />
        );
        expect(container.querySelector('input').value).toEqual('2');
        expect(container.querySelector('input').name).toEqual('newvalue');
    });
});

// === Smalruby: Start of deliver the last throttled value ===
describe('ThrottledPropertyHOC trailing update', () => {
    const throttleTime = 500;
    let now;
    let renderCount;
    let WrappedComponent;

    const tick = ms => {
        now += ms;
        act(() => {
            jest.advanceTimersByTime(ms);
        });
    };

    beforeEach(() => {
        jest.useFakeTimers();
        // The tests above replace Date.now for good, so drive it by hand together with the timers
        now = 1000;
        jest.spyOn(Date, 'now').mockImplementation(() => now);
        renderCount = 0;
        const Component = ({propToThrottle}) => {
            renderCount++;
            return <span>{propToThrottle}</span>;
        };
        WrappedComponent = ThrottledPropertyHOC('propToThrottle', throttleTime)(Component);
    });

    afterEach(() => {
        jest.restoreAllMocks();
        jest.useRealTimers();
    });

    test('it renders the last throttled value once the throttle time has passed', () => {
        const {container, rerender} = render(<WrappedComponent />);
        tick(100);
        rerender(<WrappedComponent propToThrottle="first" />);
        tick(100);
        rerender(<WrappedComponent propToThrottle="last" />);
        expect(container.textContent).toEqual('');

        tick(throttleTime);
        expect(container.textContent).toEqual('last');
        expect(renderCount).toEqual(2);
    });

    test('it does not rerender later if the value went back to the rendered one', () => {
        const {rerender} = render(<WrappedComponent propToThrottle="a" />);
        rerender(<WrappedComponent propToThrottle="b" />);
        rerender(<WrappedComponent propToThrottle="a" />);
        tick(throttleTime * 2);
        expect(renderCount).toEqual(1);
    });

    test('it keeps the throttle time after a render caused by another prop', () => {
        const {container, rerender} = render(<WrappedComponent propToThrottle="a" />);
        tick(100);
        rerender(<WrappedComponent propToThrottle="b" />);
        tick(300);
        rerender(
            <WrappedComponent
                other
                propToThrottle="c"
            />
        );
        rerender(
            <WrappedComponent
                other
                propToThrottle="d"
            />
        );
        tick(throttleTime - 1);
        expect(container.textContent).toEqual('c');
        tick(1);
        expect(container.textContent).toEqual('d');
    });

    test('it leaves no timer behind after unmount', () => {
        const {rerender, unmount} = render(<WrappedComponent propToThrottle="a" />);
        rerender(<WrappedComponent propToThrottle="b" />);
        expect(jest.getTimerCount()).toEqual(1);
        unmount();
        expect(jest.getTimerCount()).toEqual(0);
    });
});
// === Smalruby: End of deliver the last throttled value ===
