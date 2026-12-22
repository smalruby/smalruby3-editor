// 標準課題のページの題名・説明と、単元の構造化データ（schema.org の LearningResource・JSON-LD）を、目録から作る。
// 先生用のページ（pages/build.mjs）と生徒向けの単元の入口（unit-page.mjs）が使う。
// 語は「先生が検索の箱に打つ言葉」（学校の種類・教科・学習指導要領の項目・資料の種類・無料）で選ぶ。
// 決まりの正は docs/standard-assignments/README.md の「題名と説明（検索の語）」。jest からも読むので import.meta を使わない。

export const SITE_SUFFIX = ' | スモウルビー標準課題';
export const LICENSE_URL = 'https://creativecommons.org/publicdomain/zero/1.0/';

// 資料の名前（種類と、生徒用か先生用か）。並びは、説明に並べる順
export const FILE_LABELS = {
    worksheet: { student: 'ワークシート', teacher: '記入例' },
    map: { student: 'スモウルビーの地図', teacher: 'スモウルビーの地図' },
    script: { student: '台本', teacher: '最初の5分の台本' },
    'lesson-plan': { student: '指導案', teacher: '指導案' },
    rubric: { student: '評価規準とルーブリック', teacher: '評価規準とルーブリック' },
};
const KIND_ORDER = Object.keys(FILE_LABELS);
const AUDIENCE_ORDER = ['student', 'teacher'];

export const fileLabel = (f) => (FILE_LABELS[f.kind] || {})[f.audience] || f.file;

const unitFiles = (unit) => [...(unit.files || []), ...unit.times.flatMap((t) => t.files)];

/**
 * 単元の資料の名前を、決まった順に重ならないように並べる。
 * @param {object} unit - 目録の単元（`files` と `times[].files`）。
 * @param {Array<string>} [audiences] - 入れる相手（`student`・`teacher`）。
 * @returns {Array<string>} 資料の名前。
 */
export const materialLabels = (unit, audiences = AUDIENCE_ORDER) => {
    const files = unitFiles(unit).filter((f) => audiences.includes(f.audience));
    const sorted = files
        .map((f) => ({ f, key: KIND_ORDER.indexOf(f.kind) * 2 + AUDIENCE_ORDER.indexOf(f.audience) }))
        .sort((a, b) => a.key - b.key)
        .map(({ f }) => fileLabel(f));
    return [...new Set(sorted)];
};

// 題名に出す資料の呼び方。ワークシートがあれば「ワークシート」、無ければ「教材」
const headMaterial = (unit) => (unitFiles(unit).some((f) => f.kind === 'worksheet') ? 'ワークシート' : '教材');

// 学習指導要領の項目の名前。告示の文の名前（site.json の curriculumNames）があればそれを、無ければ目録の名前を使う
const curriculumName = (school, c) => (school.curriculumNames || {})[c.item] || c.title;
const curriculumText = (school, unit) =>
    unit.curriculum.map((c) => `${c.item}「${curriculumName(school, c)}」`).join('・');

const lead = (school) => `${school.name}の${school.searchSubject}で使うプログラミングの教材。`;

/**
 * 先生向けの入口（/assignments/）の題名と説明。
 * @param {object} site - site.json。
 * @returns {{title: string, description: string}} 題名と説明。
 */
export const entranceText = (site) => ({
    title: `${site.searchTitle}${SITE_SUFFIX}`,
    description: site.searchDescription,
});

/**
 * 学校の種類のページの題名と説明。単元があれば項目と時間数、無ければ準備中の単元を並べる。
 * @param {object} school - site.json の学校の種類。
 * @param {Array<object>} units - その学校の種類の単元。
 * @param {Array<object>} upcoming - その学校の種類の準備中の単元。
 * @returns {{title: string, description: string}} 題名と説明。
 */
export const schoolText = (school, units, upcoming) => {
    let body;
    if (units.length) {
        const items = units.map((u) => `${curriculumText(school, u)}（${u.hours}時間）`).join('・');
        const materials = [...new Set(units.flatMap((u) => materialLabels(u)))].join('・');
        body = `${items}の授業の${materials}を無料（CC0）で公開しています。`;
    } else {
        body = `準備中: ${upcoming.map((u) => u.title).join('・')}。`;
    }
    return {
        title: `${school.searchTitle}${SITE_SUFFIX}`,
        description: `${lead(school)}${body}${school.lead}`,
    };
};

/**
 * 単元の先生用のページの題名と説明。
 * @param {object} school - site.json の学校の種類。
 * @param {object} unit - 目録の単元。
 * @returns {{title: string, description: string}} 題名と説明。
 */
export const teacherText = (school, unit) => ({
    title: `${school.name} ${school.searchShort}「${unit.title}」の${headMaterial(unit)}（先生用）${SITE_SUFFIX}`,
    description: `${lead(school)}${curriculumText(school, unit)}の授業、全${unit.hours}時間。${materialLabels(
        unit,
    ).join('・')}を無料（CC0）で公開しています。`,
});

/**
 * 生徒向けの単元の入口の題名と説明。検索や共有で先生が見ても中身が分かるようにする。
 * @param {object} school - site.json の学校の種類。
 * @param {object} unit - 目録の単元。
 * @returns {{title: string, description: string}} 題名と説明。
 */
export const studentText = (school, unit) => {
    const student = materialLabels(unit, ['student']);
    const first = student[0] || '資料';
    return {
        title: `${school.name} ${school.searchShort}「${unit.title}」の${headMaterial(unit)}（生徒用）${SITE_SUFFIX}`,
        description: `${lead(school)}${curriculumText(school, unit)}の授業、全${unit.hours}時間の${
            student.join('・') || '資料'
        }（生徒用の入口・無料）。時間を選ぶと、その時間の${first}が開きます。`,
    };
};

/**
 * 時間（分）を ISO 8601 の期間にする（例: 400 分 → PT6H40M）。
 * @param {number} minutes - 分。
 * @returns {string} 期間。
 */
export const isoDuration = (minutes) => {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `PT${h ? `${h}H` : ''}${m || !h ? `${m}M` : ''}`;
};

/**
 * 単元の LearningResource（schema.org）。値はすべて目録と site.json から作る。
 * @param {object} school - site.json の学校の種類。
 * @param {object} unit - 目録の単元。
 * @param {object} page - ページ。
 * @param {string} page.url - ページの URL（canonical と同じ）。
 * @param {string} page.description - ページの説明（meta description と同じ）。
 * @returns {object} JSON-LD のもの。
 */
export const learningResource = (school, unit, { url, description }) => ({
    '@context': 'https://schema.org',
    '@type': 'LearningResource',
    name: unit.title,
    description,
    url,
    educationalLevel: school.name,
    learningResourceType: materialLabels(unit),
    timeRequired: isoDuration(unit.hours * school.minutesPerHour),
    educationalAlignment: unit.curriculum.map((c) => ({
        '@type': 'AlignmentObject',
        alignmentType: 'educationalSubject',
        educationalFramework: school.courseOfStudy,
        targetName: `${c.item} ${curriculumName(school, c)}`,
    })),
    inLanguage: 'ja',
    isAccessibleForFree: true,
    license: LICENSE_URL,
});

/**
 * JSON-LD の script の tag。`<` を逃がして、文字が script を閉じないようにする。
 * @param {object} data - JSON-LD のもの。
 * @returns {string} HTML。
 */
export const jsonLdScript = (data) =>
    `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
