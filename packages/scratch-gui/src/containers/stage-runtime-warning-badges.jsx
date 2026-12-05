// === Smalruby: This file is Smalruby-specific (badges of the runtime warnings of the Ruby tab) ===
//
// The badges "⚠ count" on the sprites on the stage that the runtime checks of the Ruby tab warned
// about (Issue #2920). They are put over the stage, not drawn by the renderer, and follow the
// sprites each frame while there are any. Pressing one goes to the warnings of its sprite.
import PropTypes from 'prop-types';
import React, { useEffect, useState } from 'react';
import { connect } from 'react-redux';
import RuntimeWarningBadge from '../components/runtime-warning-badge/runtime-warning-badge.jsx';
import { badgeAnchorOf, badgePosition } from '../lib/ruby-runtime-warning-badges';
import { focusRubyRuntimeWarning } from '../reducers/ruby-runtime-warning-badges';

/** No warnings (one object, so the badges are not placed again for nothing). */
const NO_COUNTS = {};

/**
 * The bounds of a drawable, or null when the renderer cannot give them (a drawable without its
 * costume yet, or one being taken away): the badges are placed in an effect and in each frame,
 * where a throw would take down the editor or stop the badges from following the sprites.
 * @param {object} renderer - The renderer of the VM.
 * @param {number} drawableID - The id of the drawable.
 * @returns {?object} The bounds in stage units.
 */
const boundsOf = (renderer, drawableID) => {
    try {
        return renderer.getBounds(drawableID);
    } catch (error) {
        return null;
    }
};

/**
 * Where the badges go now.
 * @param {object} vm - The VM.
 * @param {object} counts - The count of the warnings of each target id.
 * @param {number} stageWidth - The width the stage is shown at.
 * @param {number} stageHeight - The height the stage is shown at.
 * @returns {Array<object>} `{targetId, count, left, top}` of each badge.
 */
const placeBadges = (vm, counts, stageWidth, stageHeight) => {
    if (!vm || !vm.renderer) return [];
    const nativeSize = vm.renderer.getNativeSize();
    const badges = [];
    for (const targetId of Object.keys(counts)) {
        const anchor = badgeAnchorOf(vm.runtime, targetId);
        if (!anchor) continue;
        const bounds = boundsOf(vm.renderer, anchor.drawableID);
        if (!bounds) continue;
        const { left, top } = badgePosition(bounds, { nativeSize, stageWidth, stageHeight });
        badges.push({ targetId, count: counts[targetId], left, top });
    }
    return badges;
};

const sameBadges = (a, b) =>
    a.length === b.length &&
    a.every(
        (badge, i) =>
            badge.targetId === b[i].targetId &&
            badge.count === b[i].count &&
            badge.left === b[i].left &&
            badge.top === b[i].top,
    );

const StageRuntimeWarningBadges = ({ className, counts, isFullScreen, stageHeight, stageWidth, vm, onFocus }) => {
    const [badges, setBadges] = useState([]);
    useEffect(() => {
        if (Object.keys(counts).length === 0) {
            setBadges([]);
            return;
        }
        let frame = null;
        const place = () => {
            const next = placeBadges(vm, counts, stageWidth, stageHeight);
            setBadges((last) => (sameBadges(last, next) ? last : next));
            frame = window.requestAnimationFrame(place);
        };
        place();
        return () => window.cancelAnimationFrame(frame);
    }, [counts, stageHeight, stageWidth, vm]);
    if (badges.length === 0) return null;
    return (
        <div
            className={className}
            style={{
                position: 'absolute',
                top: 0,
                left: 0,
                width: `${stageWidth}px`,
                height: `${stageHeight}px`,
                pointerEvents: 'none',
            }}
        >
            {badges.map(({ targetId, count, left, top }) => (
                <RuntimeWarningBadge
                    key={targetId}
                    count={count}
                    style={{
                        position: 'absolute',
                        left: `${left}px`,
                        top: `${top}px`,
                        transform: 'translate(-50%, -50%)',
                        pointerEvents: isFullScreen ? 'none' : 'auto',
                    }}
                    targetId={targetId}
                    // In the full screen the editor is not seen: the badge only tells.
                    onClick={isFullScreen ? null : onFocus}
                />
            ))}
        </div>
    );
};

StageRuntimeWarningBadges.propTypes = {
    className: PropTypes.string,
    counts: PropTypes.objectOf(PropTypes.number).isRequired,
    isFullScreen: PropTypes.bool,
    stageHeight: PropTypes.number.isRequired,
    stageWidth: PropTypes.number.isRequired,
    vm: PropTypes.object,
    onFocus: PropTypes.func.isRequired,
};

const mapStateToProps = (state) => ({
    counts: state.scratchGui.rubyRuntimeWarningBadges?.counts ?? NO_COUNTS,
    vm: state.scratchGui.vm,
});

const mapDispatchToProps = (dispatch) => ({
    onFocus: (targetId) => dispatch(focusRubyRuntimeWarning(targetId)),
});

export { StageRuntimeWarningBadges, placeBadges };
export default connect(mapStateToProps, mapDispatchToProps)(StageRuntimeWarningBadges);
