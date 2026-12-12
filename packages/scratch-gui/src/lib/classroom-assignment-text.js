/**
 * Light formatting of an assignment page's text (the teacher's words).
 *
 * Students closed the assignment panel without reading it, so the teacher's
 * plain text is shown with a few marks the teacher can type in the textarea
 * (docs/classroom/ui-ux.md 「課題のページの書き方」):
 *   - the first line is a heading (unless it is a list item, or longer than
 *     HEADING_MAX_LENGTH: a long first line is a paragraph, not a title)
 *   - `*words*` (or `**words**`) is highlighted
 *   - lines starting with `1.` (any number and `.`), `・` or `- ` are list items
 *   - `【…】` is a coloured label
 *   - a blank line breaks paragraphs
 * Everything else is literal text: no HTML, and no links except one case: with `linkBase` (the
 * place of the standard assignments of the open editor), a list item 「・<kind> <URL>」 whose URL is a
 * student file of a standard assignment with a fixed version (`<place><unit>/v<x.y.z>/<time>/student/<file>`)
 * or the students' entrance of its unit (`<place><unit>/#<time>`) becomes a link piece (#3426, #3442).
 * The place is `linkBase`, production (`https://smalruby.app/assignments/`) or a branch preview
 * (`https://preview.smalruby.app/<slug>/assignments/`): an assignment made on production and opened on a
 * preview (or the other way) still shows its materials as links (#3474).
 * Teacher files (`teacher/`) never become links: the student's screen shows `student/` only.
 * Other URLs (what teachers or shared posts wrote) stay text. The result is plain
 * data that a React component renders as elements (never as HTML), and it is
 * made at display time only, so the stored text stays as the teacher wrote it
 * and old assignments get the formatting too.
 */

// A first line longer than this is a whole paragraph (a teacher who wrote one long sentence), not a
// title: shown as a heading it is large, bold and pushes the start button below 1300x600.
export const HEADING_MAX_LENGTH = 40;

// `*words*` / `**words**`: the words do not start or end with a space (so 「2 * 3 * 4」 stays as it is)
// and hold no `*`. `【…】` holds no bracket and is not empty.
const INLINE_RE = /(\*{1,2})(?![\s*])([^*\n]*?[^*\s])\1|【([^【】\n]+)】/g;
const ORDERED_RE = /^\s*([0-9０-９]+)[.．](?![0-9０-９])\s*(.*)$/;
const BULLET_RE = /^\s*(?:・|- )\s*(.*)$/;

// 「<kind> <URL>」: the kind, one space, then the URL as the last word.
const MATERIAL_ITEM_RE = /^(\S(?:.*\S)?)\s+(\S+)$/;
// After linkBase: `<unit>/v<x.y.z>/<time>/student/<file>`. The file is one name (no folder, no `..`, no
// query), and only in `student/`.
const MATERIAL_PATH_RE =
    /^[a-z0-9][a-z0-9-]*\/v\d+\.\d+\.\d+\/[a-z0-9][a-z0-9-]*\/student\/([A-Za-z0-9][A-Za-z0-9_-]*(?:\.([A-Za-z0-9]+))?)$/;
// After linkBase: `<unit>/#<time>` (the students' entrance of the unit, with the time as today).
const UNIT_ENTRY_RE = /^[a-z0-9][a-z0-9-]*\/#[a-z0-9][a-z0-9-]*$/;
// The places of the standard assignments besides the open editor's own (#3474): production, and a branch
// preview `https://preview.smalruby.app/<slug>/assignments/`. The slug has the form of
// scripts/preview-slug.mjs (lowercase a-z / 0-9 / '-', no '-' at either end, at most 63 characters).
const PRODUCTION_PLACE = 'https://smalruby.app/assignments/';
const PREVIEW_PLACE_RE = /^https:\/\/preview\.smalruby\.app\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\/assignments\//;

/**
 * The part of a URL after the place of the standard assignments it points to.
 * @param {string} url - the URL written on the page
 * @param {string} linkBase - the place of the open editor (ends with `/`)
 * @returns {?string} the rest after the place, or null when the URL is in no place of the standard assignments
 */
const restAfterPlace = (url, linkBase) => {
    if (url.startsWith(linkBase)) return url.slice(linkBase.length);
    if (url.startsWith(PRODUCTION_PLACE)) return url.slice(PRODUCTION_PLACE.length);
    const preview = PREVIEW_PLACE_RE.exec(url);
    return preview ? url.slice(preview[0].length) : null;
};

/**
 * A material of a standard assignment written on page 1 (`standardPageText`): 「<kind> <URL>」.
 * @param {string} itemText - the text of a list item (without 「・」)
 * @param {?string} linkBase - the place of the standard assignments of the open editor (ends with `/`).
 *   Without it nothing is a link.
 * @returns {?{type: 'link', text: string, href: string, fileType: ?string}} the link piece, or null
 */
export const standardMaterialLink = (itemText, linkBase) => {
    if (!linkBase) return null;
    const match = MATERIAL_ITEM_RE.exec(String(itemText || '').trim());
    const rest = match ? restAfterPlace(match[2], linkBase) : null;
    if (rest === null) return null;
    if (UNIT_ENTRY_RE.test(rest)) return { type: 'link', text: match[1], href: match[2], fileType: null };
    const file = MATERIAL_PATH_RE.exec(rest);
    if (!file) return null;
    return { type: 'link', text: match[1], href: match[2], fileType: file[2] ? file[2].toUpperCase() : null };
};

const toHalfWidthDigits = (s) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

/**
 * Splits one line into text, highlighted words and labels.
 * @param {string} line - one line (no newline)
 * @returns {Array<{type: ('text'|'highlight'|'label'), text: string}>} the pieces (empty for an empty line)
 */
export const parseInline = (line) => {
    const pieces = [];
    const source = String(line || '');
    let last = 0;
    INLINE_RE.lastIndex = 0;
    let match;
    while ((match = INLINE_RE.exec(source)) !== null) {
        if (match.index > last) pieces.push({ type: 'text', text: source.slice(last, match.index) });
        if (typeof match[3] === 'string') pieces.push({ type: 'label', text: match[3] });
        else pieces.push({ type: 'highlight', text: match[2] });
        last = match.index + match[0].length;
    }
    if (last < source.length) pieces.push({ type: 'text', text: source.slice(last) });
    return pieces;
};

/**
 * @param {string} line - one line
 * @returns {?{ordered: boolean, number: ?number, text: string}} the list item, or null when it is not one
 */
const listItemOf = (line) => {
    const ordered = ORDERED_RE.exec(line);
    if (ordered) return { ordered: true, number: Number(toHalfWidthDigits(ordered[1])), text: ordered[2] };
    const bullet = BULLET_RE.exec(line);
    if (bullet) return { ordered: false, number: null, text: bullet[1] };
    return null;
};

/**
 * Parses a page's text into a heading and blocks (paragraphs and lists).
 * @param {?string} text - the page text as stored
 * @param {object} [options] - options
 * @param {?string} [options.linkBase] - the place of the standard assignments: list items that
 *   point to its files become link pieces (standardMaterialLink). Without it nothing is a link.
 * @returns {{heading: ?Array<object>, blocks: Array<object>}} the heading's pieces (null when there is
 *   none) and the blocks: `{type: 'paragraph', lines: Array<Array<piece>>}` or
 *   `{type: 'list', ordered: boolean, items: Array<{number: ?number, pieces: Array<piece>}>}`
 */
export const parseAssignmentText = (text, { linkBase = null } = {}) => {
    const lines = String(text || '')
        .replace(/\r\n?/g, '\n')
        .split('\n');
    let start = 0;
    while (start < lines.length && !lines[start].trim()) start++;
    let heading = null;
    if (
        start < lines.length &&
        !listItemOf(lines[start]) &&
        Array.from(lines[start].trim()).length <= HEADING_MAX_LENGTH
    ) {
        heading = parseInline(lines[start].trim());
        start++;
    }
    const blocks = [];
    let current = null;
    for (let i = start; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) {
            current = null;
            continue;
        }
        const item = listItemOf(line);
        if (item) {
            if (!current || current.type !== 'list' || current.ordered !== item.ordered) {
                current = { type: 'list', ordered: item.ordered, items: [] };
                blocks.push(current);
            }
            const link = item.ordered ? null : standardMaterialLink(item.text, linkBase);
            current.items.push({ number: item.number, pieces: link ? [link] : parseInline(item.text) });
            continue;
        }
        if (!current || current.type !== 'paragraph') {
            current = { type: 'paragraph', lines: [] };
            blocks.push(current);
        }
        current.lines.push(parseInline(line));
    }
    return { heading, blocks };
};

/**
 * One line without the marks (`*words*` → `words`, `【ポイント】` stays), for places that show
 * the text in one plain line (the opened row of the assignment board).
 * @param {?string} line - one line
 * @returns {string} the plain text
 */
export const plainAssignmentLine = (line) =>
    parseInline(line)
        .map((piece) => (piece.type === 'label' ? `【${piece.text}】` : piece.text))
        .join('');
