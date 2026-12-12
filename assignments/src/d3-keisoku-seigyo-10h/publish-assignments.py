# -*- coding: utf-8 -*-
"""render-assignments.mjs が作った PDF を、smalruby3-editor の assignments/ へ置く。

    python3 assignments/src/d3-keisoku-seigyo-10h/publish-assignments.py assignments <版> [--replace-unreleased] [--only=<id>,...]

- assignments/<id>/<版>/ に固定の版を置き、assignments/<id>/ （最新）にも同じものを置く。
  既にある版のディレクトリは上書きしない（固定の版は変えない。直したら版を上げる）。
- --replace-unreleased: その版がまだ公開されていない（リポジトリの origin/develop に無い＝PR が
  マージされていない）ときだけ、置き直す。origin/develop にある版は、この指定があっても変えない。
- 課題の説明（assignment.json）はここで作る。
- --only=<id>,...: 直した課題（シリーズの id も書ける）だけを置く。ほかの課題の版は上げない。
"""
import json, os, shutil, subprocess, sys

DIR = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(DIR, 'out', 'assignments')
SERIES = 'jhs-tech-d3-control'

COMMON = {
    'schoolType': 'jhs',
    'subject': '技術・家庭科〈技術分野〉',
    'curriculum': 'D(3) 計測・制御のプログラミングによる問題解決',
    'grade': 3,
    'hours': 1,
    'starter': None,
    'license': 'CC0-1.0',
}

KYOU = {'course': 'kyou-kara-programmer'}
CTRL = 'jidou-sensor-motor'
L5 = ['ctrl-l5-hallway', 'ctrl-l5-fridge', 'ctrl-l5-trash-can', 'ctrl-l5-slow-car', 'ctrl-l5-doorbell']
BUILD_LESSONS = [{'course': CTRL, 'lessons': ['ctrl-l5'], 'challenges': L5}]

HOURS = [
    {
        'id': 'jhs-tech-d3-control-01-intro',
        'title': '計測・制御システムとスモウルビー',
        'goal': '単元の見通しをもち、計測・制御システムの言葉と流れ（計測 → 判断 → 仕事のくり返し）と、スモウルビーの画面を知る。',
        'worksheetPages': [0, 1, 2],
        'lessons': [dict(KYOU, lessons=['blocks-l1', 'blocks-l2', 'blocks-l3'])],
        'submit': {'project': '00_れんしゅう', 'worksheet': False},
    },
    {
        'id': 'jhs-tech-d3-control-02-sensor-led',
        'title': '機器をつなぎ、センサーと LED をためそう',
        'goal': (
            'スタディーノ（Studuino）にセンサーと LED をつなぎ、赤外線センサー（フォトリフレクタ）の値を数値で読み取り、'
            'LED をつけたり消したりする。'
        ),
        'worksheetPages': [3, 4],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l1'],
            'challenges': ['ctrl-l1-measure', 'ctrl-l1-blink', 'ctrl-l1-touch-led', 'ctrl-l1-threshold'],
        }],
        'submit': {'project': '01_明るさ', 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d3-control-03-auto-light',
        'title': '自動点灯 LED ライトを作ろう',
        'goal': '計測（センサー）と制御（LED）を分岐と反復でつなぎ、暗くなったら自動で点くライトを作る。',
        'worksheetPages': [5],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l2'],
            'challenges': ['ctrl-l2-auto-light', 'ctrl-l2-near-light', 'ctrl-l2-read-diagram'],
        }],
        'submit': {'project': '03_自動点灯ライト', 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d3-control-04-motor',
        'title': 'モーターでスイッチを動かそう',
        'goal': 'DC モーターとサーボモーターを動かし、本物のスイッチを押せるか試して、力（トルク）の不足を工夫で解決する方法を考える。',
        'worksheetPages': [6],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l3'],
            'challenges': ['ctrl-l3-dc-motor', 'ctrl-l3-servo', 'ctrl-l3-auto-switch', 'ctrl-l3-bumper-car'],
        }],
        'submit': {'project': '04_モーター', 'worksheet': True},
    },
    {
        'id': 'jhs-tech-d3-control-05-iot',
        'title': 'はなれた場所から計測・制御しよう（IoT）',
        'goal': 'メッシュを使って、ペアの相手が計測した値で自分の機器を動かす。',
        'worksheetPages': [7],
        'lessons': [{
            'course': CTRL,
            'lessons': ['ctrl-l4'],
            'challenges': ['ctrl-l4-send', 'ctrl-l4-receive-led', 'ctrl-l4-signal-motor'],
        }],
        'submit': {'project': '05_IoT', 'worksheet': True},
    },
    {
        # 問題解決の第 6〜10 時は 1 つの課題（5 時間）。1 つの作品をとちゅうで保存しながら仕上げる
        'id': 'jhs-tech-d3-control-06-problem-solving',
        'title': '問題を解決する計測・制御システムを作ろう',
        'goal': (
            '身のまわりの問題を見つけて、それを解決する計測・制御システムを 5 時間かけて作る。'
            '課題発見（8 ページ）→ 設計（9 ページ）→ 制作とデバッグ（10 ページ・2 時間）→ 発表・評価（11 ページ）'
            '→ 改修とまとめ（12 ページ）の順に進め、1 つの作品をとちゅうで保存しながら仕上げて提出する。'
        ),
        'hours': 5,
        'worksheetPages': [8, 9, 10, 11, 12],
        'schedule': [
            {
                'title': '問題を見つけて課題を決めよう',
                'goal': '身のまわりの問題を見つけ、前半で学んだ技術で解決できる課題に決める。',
                'worksheetPages': [8],
            },
            {
                'title': 'システムを構想しよう',
                'goal': '制作工程表を作り、作るものを入力・処理・出力とアクティビティ図で設計する。',
                'worksheetPages': [9],
            },
            {
                'title': '作ろう（制作とデバッグ 1）',
                'goal': '制作工程表のとおりに作り、思ったとおりに動かないところを見つけて直す（デバッグ）。次の時間にやることを書く。',
                'worksheetPages': [10],
            },
            {
                'title': '作ろう（制作とデバッグ 2・発表の準備）',
                'goal': (
                    '制作とデバッグを続けてシステムを仕上げ（とちゅうでもよい）、'
                    'できたところ・できなかったところを記録して、発表の準備をする。'
                ),
                'worksheetPages': [10],
            },
            {
                'title': '発表・評価・改善とまとめ',
                'goal': '作ったシステムを動かして見せ、おたがいに評価し、評価をもとに改善して、単元をふりかえる。',
                'worksheetPages': [11, 12],
            },
        ],
        'lessons': BUILD_LESSONS,
        'submit': {'project': '06_◯◯システム', 'worksheet': True},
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


def parse_only(argv):
    """--only=<id>[,<id>...]: 直した課題（とシリーズ）だけを新しい版で置く。指定が無ければ全部。"""
    for a in argv:
        if a.startswith('--only='):
            return set(x for x in a[len('--only='):].split(',') if x)
    return set()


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


def main():
    global REPLACE_UNRELEASED
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    REPLACE_UNRELEASED = '--replace-unreleased' in sys.argv[1:]
    only = parse_only(sys.argv[1:])
    dest, version = args[0], args[1]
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
            'hours': h.get('hours', COMMON['hours']),
            'worksheetPages': h['worksheetPages'],
            **({'schedule': h['schedule']} if 'schedule' in h else {}),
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
        'title': '計測・制御のプログラミングによる問題解決（自動でセンサーとモーターでうごかそう）',
        'description': (
            '中学校 技術・家庭科〈技術分野〉D(3) の 10 時間の単元。アーテックロボの Studuino 基板で、'
            'センサーの計測と LED・モーターの制御、ネットワーク（メッシュ）でつなぐ IoT を学び、'
            '問題の発見・構想・制作・評価・改善を一巡する。第 1〜5 時は 1 時間が 1 つの課題、'
            '問題解決の第 6〜10 時（ワークシート 8〜12 ページ）は 1 つの課題（5 時間）。'
        ),
        **{k: COMMON[k] for k in ('schoolType', 'subject', 'curriculum', 'grade', 'license')},
        'hours': sum(h.get('hours', COMMON['hours']) for h in HOURS),
        'assignments': ids,
        'files': [{'file': 'rubric.pdf', 'kind': 'rubric', 'audience': 'teacher'}],
    }
    if not only or SERIES in only:
        put(dest, SERIES, version, [(os.path.join(OUT, f'{SERIES}-rubric.pdf'), 'rubric.pdf')], 'series.json', series)
    print('done')


if __name__ == '__main__':
    main()
