'use strict';
/**
 * monitor-phone.js — モニターの［スマホの入口］と、その説明（#6125・EPIC #6007 の J11・f2）。文字列だけ。
 *
 * 「スマホの入口」は、Mac で動く中継（phone-gate）が出す別のページ。モニターはコンテナから来るので、乗っ取られても
 * スマホを覚えさせられないように、ここには操作を置かず、別のタブで開くリンクだけを置く（D1）。
 */
const PHONE_DOOR_URL = 'http://localhost:8790/';

/** 押すと別のタブで開く */
const PHONE_LINK_HTML = `<a class="ibtn phone-door" href="${PHONE_DOOR_URL}" target="_blank" rel="noopener noreferrer" data-testid="phone-door" title="iPhone を覚えさせる・忘れさせる・入口を閉じる（別のタブで開く）">スマホの入口</a>`;

/** ［お知らせ］の窓の下に置く（見出しの帯に札を足すと、1470px の幅で 2 段になる） */
const PHONE_HELP_HTML = `<div class="aw-door">${PHONE_LINK_HTML}</div><details class="aw-help" data-testid="phone-help"><summary>スマホをなくしたとき・スマホで開くとき</summary>
      <ol><li>［スマホの入口］を押し、なくしたスマホの［忘れさせる］を押します。そのスマホだけが、すぐ開けなくなります。</li>
      <li>どのスマホか分からないときは、［入口を閉じる］を押します。全部のスマホが開けなくなります。</li>
      <li>電波の届かないスマホに見えている画面は、つながるまで残ります。iPhone の［探す］で、画面をロックしてください。</li></ol>
      <p>スマホの画面では、パスワードや秘密の値を聞きません。聞かれたら、にせものです。何も書かずに閉じてください。</p>
      <p>［スマホの入口］が開かないときは、Mac のターミナルで <code>bin/devc phone</code> を実行してください。</p></details>`;

const PHONE_CSS = `
  .aw-door { margin-top: 10px; border-top: 1px solid var(--ap-line); padding-top: 10px; }
  .phone-door { text-decoration: none; display: inline-block; }
  .aw-help { margin-top: 8px; }
  .aw-help summary { cursor: pointer; }
  .aw-help ol { margin: 8px 0; padding-left: 1.5em; }
  .aw-help li, .aw-help p { margin: 4px 0; }
`;

module.exports = { PHONE_DOOR_URL, PHONE_HELP_HTML, PHONE_CSS };
