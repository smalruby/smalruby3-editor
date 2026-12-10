# -*- coding: utf-8 -*-
"""render.mjs が作った PDF を、smalruby3-editor の assignments/ へ置く。

    python3 assignments/src/first-step/publish.py assignments <版>

- シリーズ es-pg-kyou-kara-programmer（スモウルビーのレッスン「きょうからプログラマー」と合わせて使う、
  小学校のプログラミングの時間）の 1 つめの課題「はじめの一歩」を置く。
- assignments/<id>/<版>/ に固定の版を置き、assignments/<id>/ （最新）にも同じものを置く。
  既にある版のディレクトリは上書きしない（固定の版は変えない。直したら版を上げる）。
- 置き方は ../d2-bidirectional-content-8h/publish-assignments.py の put と同じ。
"""
import json, os, shutil, sys

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments')
SERIES = 'es-pg-kyou-kara-programmer'

COMMON = {
    'schoolType': 'es',
    'subject': '教科を問わない（総合的な学習の時間・算数・理科などのプログラミング）',
    'curriculum': 'プログラミング体験（スモウルビーのレッスン「きょうからプログラマー」）',
    'grade': 4,
    'hours': 1,
    'starter': None,
    'license': 'CC0-1.0',
}

HOURS = [
    {
        'id': f'{SERIES}-01-first-step',
        'title': 'はじめの一歩（スモウルビーの地図と最初の 5 分）',
        'goal': 'スモウルビーの画面の部分の名前と、ヒントを見ながら進めるレッスンの進め方を知る。',
        # レッスン 0「スモウルビーをたんけんしよう」（blocks-l0・コースの数に入れない warmup）→ レッスン 1 の順（0.1.1 から）
        'lessons': [{'course': 'kyou-kara-programmer', 'lessons': ['blocks-l0', 'blocks-l1']}],
        'submit': {'project': None, 'worksheet': False},
        'files': [
            {'file': 'map.pdf', 'kind': 'map', 'audience': 'student'},
            {'file': 'script.pdf', 'kind': 'script', 'audience': 'teacher'},
        ],
    },
]


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)
        f.write('\n')


def put(dest_root, item_id, version, files, meta_name, meta):
    """<id>/<版>/ と <id>/ に同じものを置く。"""
    fixed = os.path.join(dest_root, item_id, version)
    if os.path.exists(fixed):
        print(f'skip (fixed version exists): {fixed}')
    else:
        os.makedirs(fixed)
        for src, name in files:
            shutil.copyfile(src, os.path.join(fixed, name))
        write_json(os.path.join(fixed, meta_name), meta)
    latest = os.path.join(dest_root, item_id)
    for _, name in files:
        shutil.copyfile(os.path.join(fixed, name), os.path.join(latest, name))
    shutil.copyfile(os.path.join(fixed, meta_name), os.path.join(latest, meta_name))


def main():
    dest, version = sys.argv[1], sys.argv[2]
    ids = []
    for n, h in enumerate(HOURS, start=1):
        meta = {
            'schemaVersion': 1,
            'id': h['id'],
            'version': version,
            'series': SERIES,
            'number': n,
            'title': h['title'],
            'goal': h['goal'],
            **COMMON,
            'lessons': h['lessons'],
            'submit': h['submit'],
            'files': h['files'],
        }
        src = [(os.path.join(OUT, h['id'], f['file']), f['file']) for f in h['files']]
        put(dest, h['id'], version, src, 'assignment.json', meta)
        ids.append(h['id'])

    series = {
        'schemaVersion': 1,
        'id': SERIES,
        'version': version,
        'title': 'きょうからプログラマー（小学校）',
        'description': (
            'スモウルビーのレッスン「きょうからプログラマー」と合わせて使う、小学 4〜6 年のプログラミングの時間。'
            '最初の時間は、プロジェクターで「スモウルビーの地図」を見せて画面の部分の名前を覚え、'
            'ヒントを見ながら進めるレッスンの進め方をやって見せてから、レッスン 0「スモウルビーをたんけんしよう」に進む。'
            '1 時間が 1 つの課題。'
        ),
        **{k: COMMON[k] for k in ('schoolType', 'subject', 'curriculum', 'grade', 'license')},
        'hours': len(HOURS),
        'assignments': ids,
        'files': [],
    }
    put(dest, SERIES, version, [], 'series.json', series)
    print('done')


if __name__ == '__main__':
    main()
