import React from 'react';

/* Higher Order Component to throttle updates to specific props.
 * Why? Because certain prop updates are expensive, and need to be throttled.
 * This allows renders when other properties change, and will use the last
 * rendered value of a prop for comparison.
 * @param {string} propName the name of the prop to throttle updates from.
 * @param {string} throttleTime the minimum time between updates to that specific property.
 * @returns {function} a function that accepts a component to wrap.
 */
const ThrottledPropertyHOC = function (propName, throttleTime) {
    /**
     * The function to be called with a React component to wrap it.
     * @param {React.Component} WrappedComponent - Component to wrap with throttler.
     * @returns {React.Component} the component wrapped with the throttler.
     */
    return function (WrappedComponent) {
        class ThrottledPropertyWrapper extends React.Component {
            shouldComponentUpdate (nextProps) {
                for (const property in nextProps) {
                    if (property !== propName && this.props[property] !== nextProps[property]) {
                        return true; // Always update if another property has changed
                    }
                }

                // If only that prop has changed, allow update to go to render based
                // on _lastRenderedTime and _lastRenderTime are updated in render
                if (nextProps[propName] !== this._lastRenderedValue &&
                    Date.now() - this._lastRenderTime > throttleTime
                ) {
                    return true; // Allow this update to go to render
                }

                // === Smalruby: Start of deliver the last throttled value ===
                // Upstream drops this update. If it is the last one (e.g. the costume of a project that
                // has just loaded), nothing renders it later, so render it when the throttle time is over.
                if (nextProps[propName] !== this._lastRenderedValue) this._scheduleTrailingUpdate();
                // === Smalruby: End of deliver the last throttled value ===

                return false;
            }
            // === Smalruby: Start of deliver the last throttled value ===
            componentDidUpdate () {
                this._cancelTrailingUpdate();
            }
            componentWillUnmount () {
                this._cancelTrailingUpdate();
            }
            _scheduleTrailingUpdate () {
                if (this._trailingUpdateTimer) return;
                this._trailingUpdateTimer = setTimeout(() => {
                    this._trailingUpdateTimer = null;
                    if (this.props[propName] !== this._lastRenderedValue) this.forceUpdate();
                }, throttleTime - (Date.now() - this._lastRenderTime));
            }
            _cancelTrailingUpdate () {
                clearTimeout(this._trailingUpdateTimer);
                this._trailingUpdateTimer = null;
            }
            // === Smalruby: End of deliver the last throttled value ===
            render () {
                this._lastRenderTime = Date.now();
                this._lastRenderedValue = this.props[propName];
                return (
                    <WrappedComponent {...this.props} />
                );
            }
        }

        return ThrottledPropertyWrapper;
    };
};

export default ThrottledPropertyHOC;
