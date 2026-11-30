"""Read-only production asset diagnostics. Never print cookies or raw access logs."""
import collections
import json
from pathlib import Path
import re
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, '/opt/crafton-preview')
from gate import COOKIE, sign

record = json.loads(Path('/opt/crafton-preview/secrets/credentials.json').read_text())
token = sign(record, 'session', 120)
opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
target = '/assets/ClientProjectEditor-CvgVp040.css'

def check(path, authenticated=True):
    request = urllib.request.Request('https://thecrafton.com' + path,
        headers={'Cookie': COOKIE + '=' + token} if authenticated else {})
    try:
        response = opener.open(request, timeout=15)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        body = response.read()
        print(json.dumps({'path': path, 'authorized': authenticated, 'status': response.status,
            'type': response.headers.get('Content-Type'), 'bytes': len(body)}))
        return response.status, body

check(target, False)
assert check(target)[0] == 200, 'Reported stylesheet unavailable with authorization'
status, html = check('/')
assert status == 200
assets = set(re.findall(rb'(?:src|href)="(/assets/[^"?#]+\.(?:js|css))', html))
styles = set()
for asset in sorted(assets):
    status, body = check(asset.decode())
    assert status == 200
    if asset.endswith(b'.js'):
        styles.update(re.findall(rb'["\'](?:/?assets/)([^"\']+\.css)["\']', body))
for style in sorted(styles):
    assert check('/assets/' + style.decode())[0] == 200
for root in ['/var/www/html', '/var/www/crafton-ai']:
    path = Path(root)
    print(json.dumps({'root': root, 'reported_css_exists': (path / target.lstrip('/')).is_file(),
        'version': (path / 'release-version.txt').read_text().strip() if (path / 'release-version.txt').exists() else None}))

logs = subprocess.run(['docker', 'logs', '--since', '24h', '--tail', '20000', 'crafton-edge'],
    text=True, capture_output=True, check=True)
counts = collections.Counter()
recent = []
for line in (logs.stdout + logs.stderr).splitlines():
    match = re.search(r'\[([^]]+)\].*"(?:GET|HEAD) (/assets/ClientProjectEditor-[^ ?"]+\.css)(?:\?[^ ]*)? HTTP/[^" ]+" (\d{3})', line)
    if match:
        when, path, status = match.groups()
        counts[status] += 1
        recent.append({'time': when, 'path': path, 'status': status})
print(json.dumps({'stylesheet_log_status_counts': counts, 'recent_requests': recent[-14:]}))
print('WORKSPACE_ASSET_CHECKS_PASSED')
