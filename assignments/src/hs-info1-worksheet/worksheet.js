// 画面の上の「生徒用 / 先生用」の切りかえ。URL に ?teacher を付けると先生用で開く。
// 印刷（render.mjs の PDF）では切りかえの帯を出さない（worksheet.css の @media print）。
(() => {
    const bar = document.createElement('div');
    bar.className = 'toolbar';
    const make = (label, teacher) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => set(teacher));
        bar.appendChild(b);
        return b;
    };
    const student = make('生徒用', false);
    const teacherButton = make('先生用（答えと教員用メモ）', true);
    const set = (teacher) => {
        document.body.classList.toggle('teacher', teacher);
        student.setAttribute('aria-pressed', String(!teacher));
        teacherButton.setAttribute('aria-pressed', String(teacher));
    };
    document.body.prepend(bar);
    set(new URLSearchParams(location.search).has('teacher'));
})();
