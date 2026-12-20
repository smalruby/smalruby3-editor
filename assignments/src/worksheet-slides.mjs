/**
 * ワークシートの原本（worksheet.html）から、時間ごとの PowerPoint（.pptx・A4 縦）を作る。
 * 各単元の render-assignments.mjs が、PDF の横に置く（out/assignments/<単元>/<時間>/<聞き手>/worksheet.pptx）。
 *
 * - 1 ページ = 1 枚のスライド。紙面は画像にしてスライドの背景にする（Google スライドに直しても崩れない）。
 * - 生徒用は、記入欄（罫線・空欄・枠・名前の欄・空の表のセル・「終わった □」）の位置に空のテキストボックスを置く。
 *   Google Classroom の「生徒ごとにコピーを作成」で配ると、生徒は Chromebook で欄をクリックして書きこめる。
 * - 先生用（記入例）は紙面だけ（書きこむ欄は置かない）。
 */
import fs from "fs";
import path from "path";
import { buildPptx } from "./pptx.mjs";

// 画面に出す大きさの 2 倍（≒ 192dpi）。画面で読むのに足り、1 ページ 300KB 前後に収まる
const DEVICE_SCALE = 2;
const JPEG_QUALITY = 85;

// 撮るときだけ、紙面を A4 の大きさちょうどにする（ツールバー・影・余白を外す）
const CAPTURE_CSS = `
.toolbar{ display:none !important; }
html{ background:#fff !important; }
body{ padding:0 !important; margin:0 !important; }
.sheet{ margin:0 !important; border:0 !important; box-shadow:none !important;
  width:210mm !important; height:297mm !important; min-height:297mm !important; overflow:hidden !important; }
`;

/**
 * ブラウザの中で、紙面ごとの記入欄を測る（紙面の左上からの mm）。page.evaluate に渡す。
 * @returns {Array<{fields: Array<object>, overflow: boolean}>} 紙面ごとの記入欄
 */
const measureFields = () => {
    const PX_PER_MM = 96 / 25.4;
    const shown = (el) => {
        const r = el.getBoundingClientRect();
        return (
            r.width > 0 &&
            r.height > 0 &&
            getComputedStyle(el).visibility !== "hidden"
        );
    };
    return [...document.querySelectorAll(".sheet")].map((sheet) => {
        const base = sheet.getBoundingClientRect();
        const fields = [];
        const taken = [];
        const add = (el, kind, extra = {}) => {
            if (
                !shown(el) ||
                taken.some((t) => t.contains(el) || el.contains(t))
            )
                return;
            const r = el.getBoundingClientRect();
            taken.push(el);
            fields.push({
                kind,
                x: (r.left - base.left) / PX_PER_MM,
                y: (r.top - base.top) / PX_PER_MM,
                w: r.width / PX_PER_MM,
                h: r.height / PX_PER_MM,
                ...extra,
            });
        };
        // 枠（中に罫線があっても枠ごと 1 つ）
        sheet.querySelectorAll(".write").forEach((el) => add(el, "box"));
        // 罫線（行の間かくを文字の行の間にする）
        sheet.querySelectorAll(".rules").forEach((el) => {
            const row = el.querySelector("div");
            add(
                el,
                "rules",
                row
                    ? { lineMm: row.getBoundingClientRect().height / PX_PER_MM }
                    : {},
            );
        });
        // 文の中の空欄・名前の欄・答えの欄
        sheet
            .querySelectorAll(".blank, .name-line span, .ans-in")
            .forEach((el) => add(el, "line"));
        // 「終わった □」
        sheet.querySelectorAll(".chk-box").forEach((el) => add(el, "check"));
        // 表のセルの記入欄: 空のセル（地の色を塗ったセル・図の入ったセルは外す）と、先生用の記入例（.ans）が入るのに
        // 生徒用では手がかり（.note）しか見えないセル（「どのセンサーで何をはかる？」など）。先生の確認の欄は外す
        const squash = (s) => s.replace(/\s+/g, "");
        sheet.querySelectorAll("td").forEach((td) => {
            if (td.closest(".foot-eval")) return;
            if (td.querySelector("img, svg")) return;
            const text = squash(td.innerText);
            const hints = squash(
                [...td.querySelectorAll(".note")]
                    .map((n) => n.innerText)
                    .join(""),
            );
            const example = td.querySelector(".ans") && text === hints;
            if (
                !example &&
                (text !== "" || td.style.background || td.style.backgroundColor)
            )
                return;
            const r = td.getBoundingClientRect();
            if (r.width / PX_PER_MM < 8 || r.height / PX_PER_MM < 4) return;
            add(td, "cell");
        });
        fields.sort((a, b) => a.y - b.y || a.x - b.x);
        return {
            fields,
            overflow: sheet.scrollHeight > sheet.clientHeight + 1,
        };
    });
};

/**
 * ワークシートの紙面を全部撮り、記入欄を測る。
 * @param {import('playwright').Browser} browser - chromium
 * @param {string} html - worksheet.html のパス
 * @param {boolean} teacher - 先生用（body.teacher）か
 * @returns {Promise<Array<{image: object, fields: Array<object>}>>} 紙面ごとの画像と記入欄
 */
export const captureSheets = async (browser, html, teacher) => {
    const context = await browser.newContext({
        viewport: { width: 900, height: 1200 },
        deviceScaleFactor: DEVICE_SCALE,
    });
    try {
        const p = await context.newPage();
        await p.goto(`file://${html}`, { waitUntil: "load" });
        await p.waitForTimeout(2000);
        await p.evaluate(
            (t) => document.body.classList.toggle("teacher", t),
            teacher,
        );
        await p.addStyleTag({ content: CAPTURE_CSS });
        await p.waitForTimeout(300);
        const measured = await p.evaluate(measureFields);
        const sheets = p.locator(".sheet");
        const result = [];
        for (let i = 0; i < measured.length; i++) {
            if (measured[i].overflow)
                console.warn(
                    `warning: sheet ${i} is taller than A4; the slide cuts it off`,
                );
            const data = await sheets
                .nth(i)
                .screenshot({ type: "jpeg", quality: JPEG_QUALITY });
            result.push({
                image: { data, type: "jpeg" },
                fields: teacher ? [] : measured[i].fields,
            });
        }
        return result;
    } finally {
        await context.close();
    }
};

/**
 * 時間ごとの .pptx を書く。
 * @param {import('playwright').Browser} browser - chromium
 * @param {object} options - 中身
 * @param {string} options.html - worksheet.html のパス
 * @param {Array<{name: string, pages: Array<number>}>} options.hours - 時間とワークシートのページ
 * @param {string} options.outDir - out/assignments/<単元>
 * @param {number} options.sheets - 紙面の数（違えば止める）
 * @param {string} options.title - 文書の題
 */
export const writeWorksheetSlides = async (
    browser,
    { html, hours, outDir, sheets, title },
) => {
    for (const teacher of [false, true]) {
        const captured = await captureSheets(browser, html, teacher);
        if (captured.length !== sheets)
            throw new Error(
                `expected ${sheets} sheets, got ${captured.length}`,
            );
        for (const h of hours) {
            const dir = path.join(
                outDir,
                h.name,
                teacher ? "teacher" : "student",
            );
            fs.mkdirSync(dir, { recursive: true });
            const file = path.join(dir, "worksheet.pptx");
            const buf = buildPptx({
                title: `${title}${teacher ? "（記入例）" : ""}`,
                slides: h.pages.map((i) => captured[i]),
            });
            fs.writeFileSync(file, buf);
            console.log(`${file}  ${(buf.length / 1024).toFixed(0)} KB`);
        }
    }
};
