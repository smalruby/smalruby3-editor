/**
 * Renders furigana annotations in Monaco Editor using ViewZones.
 *
 * Each line with annotations gets a ViewZone inserted above it.
 * The zone's DOM element contains absolutely-positioned spans for each token's furigana label,
 * aligned to the token's column position using the editor's monospace font metrics.
 */
class FuriganaRenderer {
    constructor() {
        this._viewZoneIds = [];
        this._enabled = false;
    }

    get enabled() {
        return this._enabled;
    }

    /**
     * Render furigana ViewZones for all annotated lines.
     * @param {object} editor - Monaco editor instance
     * @param {object} monaco - Monaco namespace
     * @param {Map} annotations - Map<lineNumber, Array<{startColumn, label}>> from FuriganaAnnotator
     */
    render(editor, monaco, annotations) {
        this.clear(editor);
        this._enabled = true;

        if (!annotations || annotations.size === 0) return;

        const fontInfo = editor.getOption(monaco.editor.EditorOption.fontInfo);
        const charWidth = fontInfo.typicalHalfwidthCharacterWidth;
        const lineHeight = editor.getOption(monaco.editor.EditorOption.lineHeight);

        // Height for each furigana zone: half a line height, minimum 12px
        const zoneHeight = Math.max(12, Math.floor(lineHeight * 0.55));
        const fontSize = Math.max(9, Math.floor(zoneHeight * 0.75 * 1.25));

        // The vertical scrollbar covers the right end of the zones. Monaco adds its width to the width
        // of the code, but not to `minWidthInPx`
        const { verticalScrollbarWidth } = editor.getLayoutInfo();

        editor.changeViewZones((accessor) => {
            for (const [lineNumber, anns] of annotations) {
                const { domNode, width } = this._createZoneDom(anns, charWidth, zoneHeight, fontSize);

                const zoneId = accessor.addZone({
                    afterLineNumber: lineNumber - 1, // insert above this line
                    heightInPx: zoneHeight,
                    // The labels can end to the right of the code: let the editor scroll as far as them
                    minWidthInPx: Math.ceil(width + verticalScrollbarWidth),
                    domNode,
                });
                this._viewZoneIds.push(zoneId);
            }
        });
    }

    /**
     * Remove all furigana ViewZones from the editor.
     * @param {object} editor - Monaco editor instance
     */
    clear(editor) {
        this._enabled = false;
        if (this._viewZoneIds.length === 0) return;
        editor.changeViewZones((accessor) => {
            this._viewZoneIds.forEach((id) => accessor.removeZone(id));
        });
        this._viewZoneIds = [];
    }

    /**
     * Re-render with updated annotations (clear then render).
     * @param {object} editor - Monaco editor instance
     * @param {object} monaco - Monaco namespace
     * @param {Map} annotations - Map from FuriganaAnnotator
     */
    update(editor, monaco, annotations) {
        this.render(editor, monaco, annotations);
    }

    _createZoneDom(anns, charWidth, zoneHeight, fontSize) {
        const div = document.createElement('div');
        div.style.position = 'relative';
        div.style.height = `${zoneHeight}px`;
        div.style.overflow = 'hidden';
        div.style.pointerEvents = 'none';

        const GAP = 4; // minimum gap between adjacent labels (px)
        let prevRight = 0; // right edge (px) of previous label

        for (const ann of anns) {
            const span = document.createElement('span');
            span.style.position = 'absolute';
            // .view-zones container is already offset by contentLeft,
            // so span.left = column * charWidth (no contentLeft needed).
            // Push right if needed to avoid overlapping the previous label.
            const naturalLeft = ann.startColumn * charWidth;
            const left = Math.max(naturalLeft, prevRight);
            span.style.left = `${left}px`;
            span.style.bottom = '1px';
            span.style.fontSize = `${fontSize}px`;
            span.style.lineHeight = '1';
            span.style.color = '#888888';
            span.style.fontFamily = 'sans-serif';
            span.style.whiteSpace = 'nowrap';
            span.style.userSelect = 'none';

            // Render ⚑ (green flag) in green (#4CBF56)
            if (ann.label.includes('⚑')) {
                this._appendColoredLabel(span, ann.label, '⚑', '#4CBF56');
            } else {
                span.textContent = ann.label;
            }

            div.appendChild(span);

            prevRight = left + this._measureTextWidth(ann.label, fontSize) + GAP;
        }

        return { domNode: div, width: prevRight };
    }

    /**
     * Append label text to a span, coloring occurrences of a special character.
     * @param {HTMLElement} span - parent span element
     * @param {string} label - full label text
     * @param {string} char - character to color differently
     * @param {string} color - CSS color for the special character
     */
    _appendColoredLabel(span, label, char, color) {
        const parts = label.split(char);
        for (let i = 0; i < parts.length; i++) {
            if (parts[i]) {
                span.appendChild(document.createTextNode(parts[i]));
            }
            if (i < parts.length - 1) {
                const coloredSpan = document.createElement('span');
                coloredSpan.textContent = char;
                coloredSpan.style.color = color;
                span.appendChild(coloredSpan);
            }
        }
    }

    /**
     * Measure text width using an offscreen canvas (no DOM insertion needed).
     * The canvas context is cached for performance.
     * @param {string} text - The text to measure.
     * @param {number} fontSize - The font size in pixels.
     */
    _measureTextWidth(text, fontSize) {
        if (!this._measureCanvas) {
            this._measureCanvas = document.createElement('canvas');
        }
        const ctx = this._measureCanvas.getContext('2d');
        ctx.font = `${fontSize}px sans-serif`;
        return ctx.measureText(text).width;
    }
}

export default FuriganaRenderer;
