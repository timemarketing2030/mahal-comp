# جرد قراية بس لمشاريع Firebase: أسامي المجموعات وعددها وآخر تعديل، وحركة القراية والكتابة، من غير محتوى أي مستند.
# التشغيل من Cloud Shell: python3 firebase-inventory.py [project ...]
# المقارنة: python3 firebase-inventory.py --vs <brandId> = اللي في القديم ومش في المنصة، واللي اتعدّل في القديم بعد نسخة المنصة (أرقام وأسامي بس)
import datetime as dt
import json
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

TOKEN = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
F = 'https://firestore.googleapis.com/v1/'
NOW = dt.datetime.now(dt.timezone.utc)


def call(url, project, body=None, retried=False):
    global TOKEN
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'x-goog-user-project': project}
    req = urllib.request.Request(url, headers=headers, data=None if body is None else json.dumps(body).encode())
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
        if e.code == 401 and not retried:
            TOKEN = subprocess.check_output(['gcloud', 'auth', 'print-access-token'], text=True).strip()
            return call(url, project, body, True)
        return {'err': f'{e.code} ' + e.read().decode()[:160].replace('\n', ' ')}


def last_update(root, col, project):
    times, tok = [], ''
    while True:
        # mask على حقل مش موجود: بيرجّع وقت التعديل بس من غير المحتوى
        r = call(f'{root}/{col}?pageSize=300&mask.fieldPaths=zz' + (f'&pageToken={tok}' if tok else ''), project)
        times += [d.get('updateTime', '') for d in r.get('documents', [])]
        tok = r.get('nextPageToken', '')
        if not tok:
            return max(times or [''])[:16]


def stamps(root, col, project):
    out, tok = {}, ''
    while True:
        r = call(f'{root}/{col}?pageSize=300&mask.fieldPaths=zz' + (f'&pageToken={tok}' if tok else ''), project)
        if 'err' in r:
            print('  ', col, r)
        out.update({d['name'].split('/')[-1]: d.get('updateTime', '') for d in r.get('documents', [])})
        tok = r.get('nextPageToken', '')
        if not tok:
            return out


if sys.argv[1:2] == ['--vs']:
    host = 'ajdad-products'
    brand = f'{F}projects/{host}/databases/mahal/documents/workspaces/mahal/brands/{sys.argv[2]}'
    cfg = call(f'{brand}?mask.fieldPaths=modules', host).get('fields', {}).get('modules', {}).get('mapValue', {}).get('fields', {})
    for m, keys in {'accounting': ['productsCollection'], 'products': ['legacyV2'], 'sales': ['legacyUrl', 'native'], 'content': ['legacyUrl', 'studioApi', 'native'], 'fulfillment': ['legacyUrl', 'legacyBoard']}.items():
        f = cfg.get(m, {}).get('mapValue', {}).get('fields', {})
        print(m, {k: f.get(k) for k in keys})
    pairs = [('ajdad-studio', 'rows', 'm/studio/rows'), ('ajdad-studio', 'chat', 'm/studio/chat'),
             (host, 'v2_products', 'm/products/items'), (host, 'v2_requests', 'm/products/requests'), (host, 'products', 'm/products/items')]
    pairs += [('ajdad-sales', c, 'm/sales/' + c) for c in ('customers', 'pace', 'replies', 'carts', 'contacts', 'followups', 'leads', 'owners', 'plans', 'proofs', 'sends', 'stats', 'config', 'dayreports')]
    only = sys.argv[3:]
    for p, old, new in [x for x in pairs if not only or x[1] in only]:
        a = {k.lower(): v for k, v in stamps(f'{F}projects/{p}/databases/(default)/documents', old, p).items()}
        b = {k.lower(): v for k, v in stamps(brand, new, host).items()}
        miss = sorted(k for k in a if k not in b)
        late = sorted(k for k in a if k in b and a[k] > b[k])
        print(f'{p}/{old}: old {len(a)} new {len(b)} missing {len(miss)} {miss[:8]} changed-later {len(late)} {[(k, a[k][:16]) for k in late[:6]]}')
    sys.exit()

for p in sys.argv[1:] or ['ajdad-products', 'ajdad-sales', 'ajdad-studio', 'ajdad-orders']:
    dbs = call(F + f'projects/{p}/databases', p)
    print('=====', p, dbs.get('err', ''))
    for d in dbs.get('databases', []):
        name = d['name'].split('/')[-1]
        print('-- db', name, d.get('locationId'), 'protect', d.get('deleteProtectionState'))
        root = F + d['name'] + '/documents'
        cols = call(root + ':listCollectionIds', p, {'pageSize': 200})
        for c in cols.get('collectionIds', []):
            a = call(root + ':runAggregationQuery', p, {'structuredAggregationQuery': {
                'structuredQuery': {'from': [{'collectionId': c}]}, 'aggregations': [{'alias': 'n', 'count': {}}]}})
            try:
                n = int(a[0]['result']['aggregateFields']['n']['integerValue'])
            except Exception:
                n = str(a)[:120]
            print(f'  {c:<22} {n!s:>6}  {last_update(root, c, p) if isinstance(n, int) and n <= 1200 and name != "mahal" else ""}')
        if 'err' in cols:
            print('  ', cols)
    q = urllib.parse.urlencode({
        'interval.startTime': (NOW - dt.timedelta(days=8)).strftime('%Y-%m-%dT%H:%M:%SZ'),
        'interval.endTime': NOW.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'aggregation.alignmentPeriod': '86400s', 'aggregation.perSeriesAligner': 'ALIGN_SUM',
        'aggregation.crossSeriesReducer': 'REDUCE_SUM', 'aggregation.groupByFields': 'resource.label.database_id'})
    for mt in ('read_ops_count', 'write_ops_count'):
        flt = urllib.parse.quote(f'metric.type="firestore.googleapis.com/document/{mt}"')
        r = call(f'https://monitoring.googleapis.com/v3/projects/{p}/timeSeries?{q}&filter={flt}', p)
        if 'err' in r:
            print(' ', mt, r)
        for s in r.get('timeSeries', []):
            pts = [f"{x['interval']['endTime'][5:10]}:{x['value'].get('int64Value', 0)}" for x in s['points']]
            print(' ', mt, s.get('resource', {}).get('labels', {}).get('database_id'), ' '.join(pts))
    b = call('https://storage.googleapis.com/storage/v1/b?project=' + p, p)
    print('  buckets', b.get('err') or [(x['name'], x['timeCreated'][:10]) for x in b.get('items', [])])
    h = call(f'https://firebasehosting.googleapis.com/v1beta1/projects/{p}/sites', p)
    print('  hosting', h.get('err') or [x['name'].split('/')[-1] for x in h.get('sites', [])])
    u = call(f'https://identitytoolkit.googleapis.com/v1/projects/{p}/accounts:query', p, {'returnUserInfo': False})
    print('  auth users', u.get('recordsCount', u))
    w = call(f'https://cloudbilling.googleapis.com/v1/projects/{p}/billingInfo', p)
    print('  billing', w.get('billingEnabled', w))
