/**
 * The click handler of the right column of the editor and of the lesson task bar: takes the focus away from a button that was pressed by the
 * mouse or a finger, so that the next keys (Space in most games) go to the project. The editor does not give the
 * project the keys of a part that has the focus (`vm-listener-hoc.jsx`, docs/adr/0012-let-space-switch-checkboxes.ja.md).
 * A press by the keyboard keeps the focus: the person goes on from there. A browser goes on with Tab from the button
 * after `blur()` too, as long as the button is still on the screen.
 * @param {object} e - The click event (React), on the column, on the bar or on the button.
 */
const releaseButtonFocus = (e) => {
    // the count of the clicks: 0 when the click comes from a key (or from `element.click()`)
    if (!e.detail) return;
    const button = e.target.closest('button');
    // not a button that moved the focus elsewhere, nor one of a dialog, whose clicks come here through the React tree
    if (button && button === document.activeElement && e.currentTarget.contains(button)) button.blur();
};

export { releaseButtonFocus };
