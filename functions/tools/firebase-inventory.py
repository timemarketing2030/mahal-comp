# جرد قراية بس لمشاريع Firebase: أسامي المجموعات وعددها وآخر تعديل، وحركة القراية والكتابة، من غير محتوى أي مستند.
# التشغيل من Cloud Shell: python3 firebase-inventory.py [project ...]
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


def call(url, project, body=None):
    headers = {'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'x-goog-user-project': project}
    req = urllib.request.Request(url, headers=headers, data=None if body is None else json.dumps(body).encode())
    try:
        return json.load(urllib.request.urlopen(req, timeout=60))
    except urllib.error.HTTPError as e:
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
