'use strict';
/**
 * monitor-host.js — モニターの「🖥 ホストですること」の行と、手順の案内の判断の純粋関数（#6032・EPIC #5985 の M9）。
 *
 * だれの番か（止まっている・ホストで進めている・止まっているかもしれない・確かめる）は、daemon が板の item の `host` に載せる
 * （host-turn.js）。ここでは、行に出すかと、案内のどの手順が済んだか・何をコピーするかだけを決める。
 *
 * monitor.js がブラウザへ `fn.toString()` で埋め込むので、どの関数も**モジュールの外を参照しない**
 * （一緒に埋め込む関数は呼んでよい）。I/O・`Date.now()` は持ち込まない。
 */

// ブラウザでは、同じ名前の関数が並べて埋め込まれている
const { planPasteText } = require('./human-plan');

/**
 * 行に出すホストの様子。板の読み直しより先に分かるもの（ラベル・開いている頼み）でも出し、もう済んだものは出さない。
 * @param {object} it 板の item
 * @param {object|null} entry 開いているホストへの頼み（質問の置き場の 1 件）
 * @returns {object|null} host-turn.js の hostState の形。ホストの手が要らなければ null
 */
function hostRowOf(it, entry) {
    const x = it || {};
    if (x.status === 'Close' || x.status === 'Done') return null;
    const h = x.host || null;
    const plain = (kind, state) => ({ kind, state, at: 0, movedAt: 0, findings: [], comment: null, outsideAt: 0, reread: false, pr: null, readUrl: null });
    if (h && h.kind === 'outside') return h;
    if ((x.labels || []).indexOf('🖥 ホストで続ける') >= 0) {
        return plain('outside', ['In Progress', 'Review', 'DoD'].indexOf(x.status) >= 0 ? 'working' : 'stopped');
    }
    if (entry) return h && h.kind === 'ask' ? h : plain('ask', 'stopped');
    return h && h.kind !== 'ask' && x.hitl ? h : null;
}

/**
 * ホストの Claude に貼る 1 行。
 * @param {object} p { issue, host }
 * @returns {string}
 */
function hostPasteText(p) {
    const n = '#' + p.issue;
    if (p.host.kind === 'plan') return planPasteText(p.host.batch);
    // 相談のページからの頼み（#6139）。GitHub には何も無いので、指示書の場所と sha256 をここで渡す（形は .claude/rules/host-handoff.md）
    if (p.host.kind === 'design') {
        const dir = 'path/to/smalruby3-editor/' + p.host.dir;
        return ['コンテナの Claude からの作業の依頼です（' + n + ' の設計の、ホストへの頼み ' + p.host.n + '）。次の指示書を読んで作業してください。',
            '指示書: ' + dir + '/INSTRUCTIONS.md', 'sha256: ' + p.host.sha256, '',
            '- 最初に `shasum -a 256 <指示書>` で sha256 が一致するかを確かめ、一致しなければ何もせずに止まってください。',
            '- 指示書の全文と、行うコマンドの一覧を、行う前に私（人間）に見せて、承認を得てから行ってください。',
            '- 秘密の値を画面・ファイル・コミット・コメントに出さないでください。',
            '- 終わったら（断るときも）、同じディレクトリに RESULT.md を書いてください（書き方は指示書にあります）。'].join('\n');
    }
    if (p.host.kind === 'push') return n + ' の workflow のファイルの変更を引き継いで、push してください。差分は、Issue の Bot のコメントにあります。';
    if (p.host.kind === 'outside') return n + ' を引き継いでください。やりたいことは、Issue の人間のコメントに書きました。';
    return n + ' のホストへの頼みを引き継いでください。頼みと指示書の場所は、Issue の Bot のコメントにあります。';
}

/**
 * このブラウザに残した、案内の途中の記録（D4）。止め直したら使わない。サーバーの時刻は、コメントとラベルのどちらで読めたかで
 * 少しずれるので、10 分までは同じものとみなす。
 * @param {object} store 番号 → { at, read, text, paste }
 * @param {number} issue
 * @param {object} host
 * @returns {{at:number, read?:number, text?:string, paste?:string}}
 */
function hostLocal(store, issue, host) {
    const l = (store || {})[issue];
    if (!l) return { at: host.at };
    // 0 は、GitHub を読めず時刻が分からないあいだ。そのあいだに書いた文を、読めるようになったときに捨てない（D26）
    if (!l.at || !host.at) return Object.assign({}, l, { at: l.at || host.at });
    return Math.abs(l.at - host.at) <= 600000 ? l : { at: host.at };
}

/**
 * 手順の案内の中身。
 * @param {object} p { issue, host }
 * @param {object} local hostLocal の結果。read は読んだときの外の人の最後の書きこみの時刻（無ければ 0）、text は書きかけの文、
 *   paste は貼る 1 行をコピーしたときの様子（pasteKey）
 * @returns {{title:string, lead:string, strong:string, notice:string, steps:{key:string, done:boolean}[], canPaste:boolean, paste:string, pasteKey:string, after:string}}
 */
function hostGuide(p, local) {
    const h = p.host;
    const l = local || {};
    const stale = h.state === 'stale';
    // 頼む分が変わったら、もう一度貼ってもらう（#6182）
    const pasteKey = stale ? 'stale:' + h.movedAt : h.kind === 'plan' ? 'plan:' + h.batch.map((b) => b.issue + '/' + b.at + '/' + b.what).join() : 'stopped';
    const paste = { key: 'paste', done: h.state === 'done' || l.paste === pasteKey };
    const words = {
        outside: ['外の人の文があったので、AI は読まずに止めました', 'AI をだます文かもしれないので、', '人間が先に読んで、続けるかを決めます。'],
        ask: ['コンテナではできない作業を、ホストに頼んでいます', '中身を見てから、', 'ホストの Claude に貼ります。'],
        task: ['定期の作業の続きを、ホストに頼んでいます', '中身を見てから、', 'ホストの Claude に貼ります。'],
        plan: ['ホストの Claude が行う作業です', '人間がするのは、中身を見て貼ることと、', 'ホストの Claude に聞かれたときの返事とログインだけです。'],
        push: ['workflow のファイルは、AI では push できないので止めました', '差分を見てから、', 'ホストの Claude に貼ります。'],
        design: ['コンテナではできないことを、ホストに頼みます', '中身を見てから、', 'ホストの Claude に貼ります。'],
    }[h.kind];
    const out = { title: words[0], lead: words[1], strong: words[2], notice: '', steps: [], canPaste: true, paste: hostPasteText(p), pasteKey, after: '' };
    if (stale) out.notice = 'ホストで止まっているかもしれません。動きがしばらくありません。続けるなら、下の 1 行をもう一度貼ってください。';
    else if (h.state === 'done') out.notice = 'ホストの AI が、済んだと知らせています。結果を見て、続けてください。';
    else if (h.reread) out.notice = '外の人の新しい書きこみがあります。読んでから続けてください。';
    const readKey = h.outsideAt || 0;
    if (h.kind !== 'outside') {
        out.steps = [{ key: 'read', done: l.read != null || paste.done }, paste];
        if (h.kind === 'design') out.canPaste = Boolean(h.ready);
        out.after = h.kind === 'design' ? '結果か断りが戻ると、相談のページの「ホストに頼むこと」に出ます。見て送るまで、先へは進みません。'
            : h.kind === 'plan' ? 'ホストの作業が済んだら、作業机の行の［今回の分は済んだ］を、Issue ごとに押します。次の予定の日まで、行が消えます。'
            : h.kind === 'ask' ? 'ホストの AI が引き取ると、「ホストで進めています」に変わり、人間の番から外れます。済んだら、もう一度ここに出ます。'
            : 'ホストの AI が引き取ると、「ホストで進めています」に変わり、人間の番から外れます。済んだら、GitHub で 🙋 を外すと AI が続きを進めます。';
        return out;
    }
    const commented = Boolean(h.comment);
    // 読まなくても書ける（D29）。書いたあとに外の人がまた書いたら、「読む」だけを戻す（D30・D43）
    const read = l.read != null && l.read >= readKey ? true : commented && !h.reread;
    out.steps = [
        { key: 'read', done: read },
        { key: 'decide', done: commented || Boolean(String(l.text || '').trim()) },
        { key: 'write', done: commented },
        paste,
    ];
    out.canPaste = commented || stale;
    out.after = 'ホストの AI が引き取ると、ここは「ホストで進めています」に変わり、人間の番から外れます。';
    return out;
}

/**
 * 作業机の行の「いま」の一文。
 * @param {object} h
 * @param {object} [entry] 頼み
 * @returns {string}
 */
function hostNow(h, entry) {
    if (h.state === 'stale') return 'ホストで止まっているかもしれません。手順を開いて、もう一度貼ってください';
    if (h.state === 'done') return 'ホストの作業が済みました。結果を見て、続けてください';
    if (h.kind === 'push') return 'workflow のファイルは、AI では push できません。ホストの Claude に頼んでください';
    if (h.kind !== 'outside') return (entry && entry.assist && entry.assist.what) || 'コンテナではできない作業を、ホストに頼んでいます';
    return h.comment ? 'してほしいことは書けています。ホストの Claude に貼ってください' : '外の人の文があったので、AI は読まずに止めました。読んで、続けるかを決めてください';
}

/** ブラウザへ埋め込む関数（monitor.js の SHARED_CLIENT_FNS） */
const HOST_CLIENT_FNS = [hostRowOf, hostPasteText, hostLocal, hostGuide, hostNow];

module.exports = { hostRowOf, hostPasteText, hostLocal, hostGuide, hostNow, HOST_CLIENT_FNS };
