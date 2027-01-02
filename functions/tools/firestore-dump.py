# نسخة كاملة (قراية بس) من قاعدة Firestore القديمة لملف jsonl.gz، بكل المجموعات الفرعية، ومعاها عدّ من السيرفر للمقارنة.
# مجموعات secrets مابتتنسخش. بيطبع أسامي المجموعات والأعداد وأسامي أي حقول شكلها مفتاح، من غير أي محتوى.
# التشغيل من Cloud Shell: python3 firestore-dump.py <folder> [project ...]
import collections
import gzip
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

os.umask(0o077)
TOKEN = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
KEYISH = re.compile(r'token|secret|passw|api_?key|private_?key', re.I)
ALL = {'from': [{'allDescendants': True}]}


def post(project, verb, body):
    url = f'https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents:{verb}'
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'x-goog-user-project': project}
    for i in range(5):
        try:
            return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=headers, data=json.dumps(body).encode()), timeout=60))
        except urllib.error.HTTPError as e:
            if e.code < 500 and e.code != 429:
                sys.exit(f'{project} {e.code} ' + e.read().decode()[:200])
            why = e.code
        except (OSError, ValueError) as e:
            why = type(e).__name__
        print('   retry', i, why, flush=True)
        time.sleep(2 ** i)
    sys.exit(f'{project}: failed after retries')


def count(project):
    r = post(project, 'runAggregationQuery', {'structuredAggregationQuery': {'structuredQuery': ALL, 'aggregations': [{'alias': 'n', 'count': {}}]}})
    return int(r[0]['result']['aggregateFields']['n']['integerValue'])


def keyish(v, path, found):
    if isinstance(v, dict):
        for k, x in v.items():
            if KEYISH.search(k):
                found.add(path + ':' + k)
            keyish(x, path, found)
    elif isinstance(v, list):
        for x in v:
            keyish(x, path, found)


for p in sys.argv[2:] or ['ajdad-products', 'ajdad-sales', 'ajdad-studio', 'ajdad-orders']:
    before, last, seen, cols, secret, found = count(p), None, 0, collections.Counter(), 0, set()
    path = os.path.join(OUT, p + '.jsonl.gz')
    with gzip.open(path, 'wt', encoding='utf-8') as f:
        while True:
            q = {**ALL, 'orderBy': [{'field': {'fieldPath': '__name__'}, 'direction': 'ASCENDING'}], 'limit': 25}
            if last:
                q['startAt'] = {'values': [{'referenceValue': last}], 'before': False}
            docs = [r['document'] for r in post(p, 'runQuery', {'structuredQuery': q}) if 'document' in r]
            if not docs:
                break
            for d in docs:
                parts = d['name'].split('/documents/', 1)[1].split('/')
                seen += 1
                if 'secrets' in parts[::2]:
                    secret += 1
                    continue
                col = '/*/'.join(parts[::2])
                cols[col] += 1
                keyish(d.get('fields', {}), col, found)
                f.write(json.dumps(d, ensure_ascii=False) + '\n')
            last = docs[-1]['name']
            if seen % 500 < 25:
                print('  ', p, seen, '/', before, col, flush=True)
    # قراية الملف من الأول عشان نتأكد إنه سليم ومكتمل
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        names = {json.loads(line)['name'] for line in f}
    after, kept = count(p), sum(cols.values())
    ok = len(names) == kept and before == after == seen
    sha = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    print(f"== {p} {'OK' if ok else 'MISMATCH'} server {before}->{after} read {seen} file {len(names)} secrets-skipped {secret} size {os.path.getsize(path) / 1e6:.1f}MB sha {sha[:12]}")
    print('  ', dict(cols))
    print('   key-like fields:', sorted(found) or 'none')
