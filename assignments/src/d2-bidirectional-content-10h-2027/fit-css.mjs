/**
 * 描画のときだけ足す CSS。原本（worksheet.html）の文と割り付けは人間と同意したものなので、変えない。
 *
 * 先生用の 0 ページは、指導メモの分だけ A4 より 12px（約 3mm）高く、印刷すると次のページへあふれる。
 * 表の行の上下の余白を 0.1mm ずつ詰めて、1 枚に収める（文・行の折り返し・並びは変わらない）。
 * 原本を直して収まるようになったら、このファイルは要らない。
 */
export const FIT_CSS = `
body.teacher .sheet:first-of-type :is(td, th){ padding-top:.9mm !important; padding-bottom:.9mm !important; }
`;
