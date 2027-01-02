# نسخة كاملة (قراية بس) من قاعدة Firestore القديمة لملف jsonl.gz، ومعاها عدّ كل مستندات القاعدة من السيرفر (بالمجموعات الفرعية): لو فيه مجموعة فرعية فاتتنا العدد مابيطابقش ويطلع MISMATCH.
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
import urllib.parse
import urllib.request

os.umask(0o077)
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
KEYISH = re.compile(r'token|secret|passw|api_?key|private_?key', re.I)
ALL = {'from': [{'allDescendants': True}]}


def fresh_token():
    return subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()


TOKEN = fresh_token()


def call(project, path, body=None):
    global TOKEN
    url = f'https://firestore.googleapis.com/v1/projects/{project}/databases/(default)/documents{path}{'&' if '?' in path else '?'}prettyPrint=false'
    for i in range(6):
        headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'x-goog-user-project': project, 'Accept-Encoding': 'gzip', 'User-Agent': 'firestore-dump (gzip)'}
        try:
            r = urllib.request.urlopen(urllib.request.Request(url, headers=headers, data=None if body is None else json.dumps(body).encode()), timeout=45)
            raw = r.read()
            return json.loads(gzip.decompress(raw) if r.headers.get('Content-Encoding') == 'gzip' else raw)
        except urllib.error.HTTPError as e:
            if e.code == 401 and i < 3:  # المفتاح المؤقت خلص في النص
                TOKEN = fresh_token()
            elif e.code < 500 and e.code != 429:
                sys.exit(f'{project} {path.split("?")[0]} HTTP {e.code}')
            why = e.code
        except (OSError, ValueError) as e:
            why = type(e).__name__
        print('   retry', i, path.split('?')[0], why, flush=True)
        time.sleep(2 ** i)
    sys.exit(f'{project}: failed after retries')


def docs_of(project, col):
    tok = ''
    size = 2 if re.match(r'tabs|board', col) else 10 if re.match(r'uploads|proofs|thumbs', col) else 50  # مستندات كبيرة: دفعات صغيرة
    while True:
        r = call(project, f'/{col}?pageSize={size}' + (f'&pageToken={urllib.parse.quote(tok)}' if tok else ''))
        yield from r.get('documents', [])
        tok = r.get('nextPageToken', '')
        if not tok:
            return


def count(project):
    r = call(project, ':runAggregationQuery', {'structuredAggregationQuery': {'structuredQuery': ALL, 'aggregations': [{'alias': 'n', 'count': {}}]}})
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
    before, seen, cols, secret, found = count(p), 0, collections.Counter(), 0, set()
    path = os.path.join(OUT, p + '.jsonl.gz')
    with gzip.open(path, 'wt', encoding='utf-8') as f:
        for col in call(p, ':listCollectionIds', {'pageSize': 300}).get('collectionIds', []):
            for d in docs_of(p, col):
                seen += 1
                if col == 'secrets':
                    secret += 1
                    continue
                cols[col] += 1
                keyish(d.get('fields', {}), col, found)
                f.write(json.dumps(d, ensure_ascii=False) + '\n')
            print('  ', p, col, seen, '/', before, flush=True)
    # قراية الملف من الأول عشان نتأكد إنه سليم ومكتمل
    with gzip.open(path, 'rt', encoding='utf-8') as f:
        names = {json.loads(line)['name'] for line in f}
    after, kept = count(p), sum(cols.values())
    ok = len(names) == kept and before == after == seen
    sha = hashlib.sha256(open(path, 'rb').read()).hexdigest()
    print(f"== {p} {'OK' if ok else 'MISMATCH'} server {before}->{after} read {seen} file {len(names)} secrets-skipped {secret} size {os.path.getsize(path) / 1e6:.1f}MB sha {sha[:12]}")
    print('  ', dict(cols))
    print('   key-like fields:', sorted(found) or 'none')
