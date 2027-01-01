'use strict';
/**
 * blocked-panel.js — モニターの「止まっている worker」の欄（#2387）。
 *
 * monitor.js の HTML に差し込む自己完結の断片（CSS・HTML・JS）。`GET /blocked` を 5 秒ごとに読み、
 * AI が NG と判定して一時停止した worker の画面と選択肢を出す。人間は選択肢のボタン・キー・文で
 * 答えられる（`POST /blocked/answer`）。待っている worker が無いときは何も出さない。
 * 現在地（指揮役の artifact）には出さず、ここだけに出す（EPIC #2384 の決まり）。
 */

const BLOCKED_PANEL_HTML = `
<style>
/* 何件止まっていても「次の 1 件」が画面に残る高さにし、中でスクロールする */
#blockedpanel { margin: 8px 0; max-height: min(300px, 36vh); overflow: auto; }
#blockedpanel .bw { border: 1px solid var(--ap-line); border-left: 3px solid var(--ap-stop); border-radius: 6px; padding: 8px; margin: 6px 0;
  background: var(--ap-surface); }
#blockedpanel .bw h3 { margin: 0 0 4px; font-size: 14px; }
#blockedpanel pre { max-height: 110px; margin: 4px 0; overflow: auto; background: var(--ap-term-bg); color: var(--ap-term-ink); padding: 6px; font-size: 11px; white-space: pre-wrap; }
#blockedpanel .opts button { margin: 2px 4px 2px 0; }
#blockedpanel input[type=text] { width: 40%; }
#blockedpanel .bh { font-size: 11px; color: var(--ap-muted); }
</style>
<div id="blockedpanel" data-testid="blocked-panel"></div>
<script data-panel="blocked">
(() => {
  const el = document.getElementById('blockedpanel');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let last = '';
  // モニターの操作の部品（runOp・monitor.js）を通す: 押した直後にボタンを回る印にし、済んだらトースト（#2874）
  async function answer(key, body, btn) {
    const who = String(key);
    await runOp({ op: 'blocked/answer', key: 'blocked/answer:' + who, btn, body: Object.assign({ key: who }, body),
      ok: () => '止まっている worker に答えを送りました', err: (m) => '止まっている worker に答えを送れませんでした: ' + m });
    load();
  }
  window.__blockedAnswer = answer;
  function render(d) {
    const w = d.waiting || [];
    if (!w.length) { el.innerHTML = ''; return; }
    el.innerHTML = '<b>⏸ 止まっている worker（' + w.length + '）</b>' + w.map((x) => {
      const k = esc(JSON.stringify(String(x.key))); // onclick 属性の中の文字列（& も逃がす。&quot; が " に戻らないように・#2903）
      const id = String(x.key).replace(/[^a-zA-Z0-9_-]/g, '_');
      const title = x.issue ? '#' + x.issue : esc(x.session);
      const opts = (x.options || []).map((o) => {
        return o.number != null ? '<button data-testid="blocked-option" onclick="__blockedAnswer(' + k + ', {keys: [' + Number(o.number) + ']}, this)">'
          + esc(o.number + '. ' + o.label) + '</button>' : '';
      }).join('');
      return '<div class="bw" data-key="' + esc(x.key) + '"><h3>' + title + ' ' + esc(x.phase) + ' — ' + esc(x.reason) + '</h3>'
        + '<div class="bh">' + esc(x.since) + ' から待っています（60 分の上限は止めています）' + (x.answerPending ? ' · 答えを送っています…' : '') + '</div>'
        + '<pre>' + esc(x.screen) + '</pre>'
        + '<div class="opts">' + opts
        + ' キー: <input type="text" data-testid="blocked-keys" placeholder="例: down enter" id="bk' + id + '">'
        + '<button data-testid="blocked-send-keys" onclick="__blockedAnswer(' + k + ', {keys: document.getElementById(\\'bk' + id + '\\').value.trim().split(/\\\\s+/)}, this)">キーを送る</button>'
        + ' 文: <input type="text" data-testid="blocked-text" id="bt' + id + '">'
        + '<button data-testid="blocked-send-text" onclick="__blockedAnswer(' + k + ', {text: document.getElementById(\\'bt' + id + '\\').value}, this)">文を送る</button>'
        + '</div></div>';
    }).join('');
    el.querySelectorAll('pre').forEach((p) => { p.scrollTop = p.scrollHeight; }); // プロンプトは画面の下にある
  }
  async function load() {
    try {
      const d = await fetch('/blocked').then((r) => r.json());
      const key = JSON.stringify(d.waiting || []);
      // 入力中に書きかえないよう、中身が変わったときだけ描き直す
      if (key !== last) {
        last = key;
        render(d);
        // 作業机の件数に入れ、同じ Issue の行を重ねないために知らせる（#6028）
        // この応答が作業机のスクリプトより先に来ることもあるので、最後の値も残す
        window.__apBlocked = (d.waiting || []).map((x) => ({ key: x.key, issue: x.issue }));
        window.dispatchEvent(new CustomEvent('ap-blocked', { detail: window.__apBlocked }));
      }
    } catch (e) { /* daemon が止まっている */ }
  }
  load(); setInterval(load, 5000);
})();
</script>
`;

module.exports = { BLOCKED_PANEL_HTML };
