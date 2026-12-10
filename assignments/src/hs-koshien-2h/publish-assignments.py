# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/ へ置く。

    python3 assignments/src/hs-koshien-2h/publish-assignments.py assignments <版> [--replace-unreleased] [--only=<id>,...]

- assignments/<id>/<版>/ に固定の版を置き、assignments/<id>/ （最新）にも同じものを置く。
  既にある版のディレクトリは上書きしない（固定の版は変えない。直したら版を上げる）。
- --replace-unreleased: その版がまだ公開されていない（リポジトリの origin/develop に無い＝PR が
  マージされていない）ときだけ、置き直す。origin/develop にある版は、この指定があっても変えない。
- --only=<id>,...: 直した課題（シリーズの id も書ける）だけを置く。ほかの課題の版は上げない。
- 課題の説明（assignment.json）はここで作る。
"""
import json, os, shutil, subprocess, sys

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments')
SERIES = 'hs-pg-koshien-ni-chousen'

# 高校生向け・2 時間の特別授業。教科の単元が決まっていないので、ID の教科を pg、単元をレッスンのコースの名前にする
COMMON = {
    'schoolType': 'hs',
    'subject': '特別授業（プログラミング）',
    'curriculum': 'スモウルビー甲子園にちょうせん',
    'grade': 1,
    'hours': 1,
    'starter': None,
    'license': 'CC0-1.0',
}

COURSE = 'koshien-ni-chousen'

HOURS = [
    {
        'id': 'hs-pg-koshien-ni-chousen-01-search-goal',
        'title': '1 時間目 調べてゴールへ進む AI を作ろう',
        'goal': (
            '練習ゲームのパネルで 1 ターンずつ確かめながら、座標の文字列・変数・リストを使い、'
            '毎ターン調べてゴールまで最短の道で進む AI を作る（レッスン 1〜6）。'
        ),
        'worksheetPages': [0, 1],
        'lessons': [{'course': COURSE, 'lessons': [f'koshien-l{n}' for n in range(1, 7)]}],
        'submit': {'project': '01_しらべてゴールへ', 'worksheet': False},
    },
    {
        'id': 'hs-pg-koshien-ni-chousen-02-strategy',
        'title': '2 時間目 作戦を立てて対戦しよう',
        'goal': (
            '作戦シートで点数の取り方を比べて作戦を決め、アイテム・減点・ターンの数を考えた AI に育て（レッスン 7〜11）、'
            '練習ゲームで対戦する。「AI を保存」で .rb にして提出する。'
        ),
        'worksheetPages': [2, 3],
        'lessons': [{'course': COURSE, 'lessons': [f'koshien-l{n}' for n in range(7, 12)]}],
        'submit': {'project': '02_甲子園AI.rb', 'worksheet': True},
    },
]

FILES = [
    {'file': 'worksheet.pdf', 'kind': 'worksheet', 'audience': 'student'},
    {'file': 'worksheet-teacher.pdf', 'kind': 'worksheet', 'audience': 'teacher'},
]


def write_json(path, data):
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, indent=4)
        f.write('\n')


RELEASED_REF = 'origin/develop'


def is_released(path):
    """その版のディレクトリが公開済み（RELEASED_REF にある）か。確かめられないときは公開済みとみなす。"""
    try:
        top = subprocess.run(['git', '-C', path, 'rev-parse', '--show-toplevel'],
                             capture_output=True, text=True, check=True).stdout.strip()
        rel = os.path.relpath(os.path.realpath(path), os.path.realpath(top))
        out = subprocess.run(['git', '-C', top, 'ls-tree', '-d', RELEASED_REF, '--', rel],
                             capture_output=True, text=True, check=True).stdout.strip()
        return bool(out)
    except (subprocess.CalledProcessError, OSError):
        return True


REPLACE_UNRELEASED = False


def put(dest_root, item_id, version, files, meta_name, meta):
    """<id>/<版>/ と <id>/ に同じものを置く。"""
    fixed = os.path.join(dest_root, item_id, version)
    if os.path.exists(fixed) and REPLACE_UNRELEASED and not is_released(fixed):
        print(f'replace (not released yet): {fixed}')
        shutil.rmtree(fixed)
    if os.path.exists(fixed):
        print(f'skip (fixed version exists): {fixed}')
    else:
        os.makedirs(fixed)
        for src, name in files:
            shutil.copyfile(src, os.path.join(fixed, name))
        write_json(os.path.join(fixed, meta_name), meta)
    latest = os.path.join(dest_root, item_id)
    for src, name in files:
        shutil.copyfile(os.path.join(fixed, name), os.path.join(latest, name))
    shutil.copyfile(os.path.join(fixed, meta_name), os.path.join(latest, meta_name))


def parse_only(argv):
    """--only=<id>[,<id>...]: 直した課題（とシリーズ）だけを新しい版で置く。指定が無ければ全部。"""
    for a in argv:
        if a.startswith('--only='):
            return set(x for x in a[len('--only='):].split(',') if x)
    return set()


def main():
    global REPLACE_UNRELEASED
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    REPLACE_UNRELEASED = '--replace-unreleased' in sys.argv[1:]
    dest, version = args[0], args[1]
    only = parse_only(sys.argv[1:])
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
            'worksheetPages': h['worksheetPages'],
            'lessons': h['lessons'],
            'submit': h['submit'],
            'files': FILES,
        }
        ids.append(h['id'])
        if only and h['id'] not in only:
            continue
        src = [(os.path.join(OUT, h['id'], f['file']), f['file']) for f in FILES]
        put(dest, h['id'], version, src, 'assignment.json', meta)

    series = {
        'schemaVersion': 1,
        'id': SERIES,
        'version': version,
        'title': 'スモウルビー甲子園にちょうせん（高校 2 時間の特別授業）',
        'description': (
            '高校生向けの 2 時間の特別授業。スモウルビー甲子園の AI を、練習ゲームで 1 ターンずつ確かめながら作り、'
            '作戦を立てて対戦する。1 時間が 1 つの課題。ワークシートは、画面と一緒に手もとで見るチートシート・座標の方眼・'
            '作戦シート・練習マップ集。'
        ),
        **{k: COMMON[k] for k in ('schoolType', 'subject', 'curriculum', 'grade', 'license')},
        'hours': len(HOURS),
        'assignments': ids,
        'files': [],
    }
    if not only or SERIES in only:
        put(dest, SERIES, version, [], 'series.json', series)
    print('done')


if __name__ == '__main__':
    main()
