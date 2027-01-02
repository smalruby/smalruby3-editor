'use strict';
/**
 * monitor-answer-view.js — モニターで質問に答えるときの、書きかけと送り方（#6129）。判断は answer-draft.js（iPhone と同じ関数）。
 *
 * - 選ぶ・書くたびに、少し待って daemon に写す（知らせは出さない）。iPhone の新しい書きかけも、読み直しで出る（D27）。
 * - 送るときは、見ていた質問の回と、書いた時刻の印を付ける。回が替わっていた・もう片方が新しかったら、daemon が断る（D20・D27）。
 */
const ANSWER_VIEW_SCRIPT = String.raw`
const qDraft = {};                      // 質問の書きかけ: issue → answer-draft.js の形
const qPick = {};                       // 画面に出す、選んだもの: issue → { 質問 id → key }
const qNote = {};                       // 画面に出す、メモ: issue → { 質問 id → 文 }
const qTimers = {};
const qRefused = new Set();             // 写すのを断られた書きかけの番号（同じものを送り続けない）
const Q_SAVE_MS = 800;
const Q_NOTE_MAX = 2000;                // phases.js の MAX_MONITOR_NOTE
const newAnswerId = () => crypto.randomUUID();
function putQ(issue, d) {
  const picks = {}, notes = {};
  Object.keys(d.items).forEach((q) => { if (d.items[q].key) picks[q] = d.items[q].key; if (d.items[q].note) notes[q] = d.items[q].note; });
  qDraft[issue] = d;
  qPick[issue] = picks;
  qNote[issue] = notes;
}
function dropQ(issue) { clearTimeout(qTimers[issue]); delete qDraft[issue]; delete qPick[issue]; delete qNote[issue]; }
// 打っている途中の欄は描き直さないので、中身も替えない（見えていないものを送らない）
function typingQ(issue) { const a = document.activeElement; return Boolean(a && a.dataset && a.dataset.act === 'note' && Number(a.dataset.issue) === issue); }
function seedAnswers(entry) {
  const was = qDraft[entry.issue];
  if (was && typingQ(entry.issue)) return;
  putQ(entry.issue, adoptAnswers(was || null, entry, Date.now(), newAnswerId()));
}
const renewedQ = (issue) => Boolean(qDraft[issue] && qDraft[issue].carried);
function writeQ(issue, q, change) {
  if (!qDraft[issue]) { const entry = questionEntry(issue); if (!entry) return; seedAnswers(entry); }
  putQ(issue, writeAnswer(qDraft[issue], q, change, Date.now(), newAnswerId()));
  clearTimeout(qTimers[issue]);
  qTimers[issue] = setTimeout(() => saveQ(issue), Q_SAVE_MS);
}
async function saveQ(issue) {
  clearTimeout(qTimers[issue]);
  const d = qDraft[issue];
  if (!d || !unsavedAnswers(d) || qRefused.has(d.id) || Object.keys(d.items).some((q) => String(d.items[q].note || '').trim().length > Q_NOTE_MAX)) return;
  await runOp({ op: 'answer', issue, key: 'answer-draft:' + issue, body: answerBody(d, Date.now(), false), ok: () => '', err: () => null,
    onOk: (j) => { if (qDraft[issue] && !typingQ(issue)) putQ(issue, applySaved(qDraft[issue], d, j.answers)); else if (qDraft[issue]) putQ(issue, applySaved(qDraft[issue], d, (j.answers || []).filter((a) => d.items[a.q] && sameAnswer(d.items[a.q], a)))); },
    onErr: (e) => { if (e && e.status) qRefused.add(d.id); } });
}
// 板を読み直したあと: 届いた・終わった質問の書きかけを片づけ、写せていない分を写す
function settleQuestions(board) {
  Object.keys(qDraft).forEach((k) => {
    const issue = Number(k), d = qDraft[k];
    const step = draftStep(d, board, { now: Date.now(), limitMs: 0 });
    if (step === 'keep' || step === 'replaced') { if (step === 'keep') saveQ(issue); return; }
    if ((step === 'elsewhere' || step === 'gone') && unsavedAnswers(d)) {
      toast('#' + issue + (step === 'gone' ? ' は、もう答えを待っていません。' : ' は、ほかで答えずみです。') + 'この言葉は送っていません: ' + draftWords(d).join(' / '), true, { list: false });
    }
    dropQ(issue);
  });
}
// 答えに、見ていた回・書いた時刻の印を付ける。まだ見ていない言葉が置き場にあれば、daemon が送らずに返す
function stampedAnswers(issue, answers, withWords) {
  const entry = questionEntry(issue) || assistEntry(issue);
  const d = qDraft[issue] && !withWords ? qDraft[issue] : adoptAnswers(null, entry || { issue, round: undefined, answers: [] }, Date.now(), newAnswerId());
  const now = Date.now();
  return { round: d.round, id: newAnswerId(), answers: answers.map((a) => {
    const x = d.items[a.q];
    const note = a.note || (withWords && x && x.note) || null;
    return { q: a.q, key: a.key || null, note, ...(x && x.at === null ? { age: Math.max(0, now - x.wrote) } : { at: x ? x.at : 0 }) };
  }) };
}
// 質問に答える（POST /answer）。proceed=false は「メモだけ保存」（GitHub に書かない・🙋 も外さない）
// 答えて先へ進めるのは GitHub に何度も書くので後ろで続ける。メモだけの保存は daemon の手元に書くだけなので待つ
// withWords: 言葉の欄が無い頼み（🤝）。iPhone で書いた言葉があれば、一緒に届ける
async function sendAnswer(issue, answers, proceed, btn, withWords) {
  // 設計がまだの EPIC（#6029）は、答えを書いただけで始めない。daemon の文をそのまま出す
  const answered = (j) => j && j.held ? '#' + issue + ': ' + j.message : '#' + issue + ' に答えて先へ進めました';
  const sent = stampedAnswers(issue, answers, withWords);
  const before = qDraft[issue];
  // 届いたかは、板の「届いた番号」で見分けて消す（受け付けただけで消すと、あとで断られたときに言葉が消える）
  if (proceed && before) qDraft[issue] = Object.assign({}, before, { id: sent.id });
  await runOp({ op: 'answer', issue, btn, background: proceed, body: { issue, round: sent.round, ...(proceed ? { id: sent.id } : {}), answers: sent.answers, proceed },
    accepted: '#' + issue + ' の答えを受け付けました',
    ok: (j) => (proceed ? answered(j) : '#' + issue + ' のメモを保存しました'), done: answered,
    err: (m) => '#' + issue + ' に答えられませんでした: ' + m,
    onOk: (j) => { if (!proceed && before && qDraft[issue]) putQ(issue, applySaved(qDraft[issue], before, j.answers)); } });
  lastQuestionsHtml = '';
  refresh();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) Object.keys(qDraft).forEach((k) => saveQ(Number(k))); });
`;

module.exports = { ANSWER_VIEW_SCRIPT };
