"""Local server for Volna. Only public music links are supported."""
import base64
import json
import os
import re
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, parse_qs, quote, urlencode
from urllib.request import build_opener, HTTPRedirectHandler, Request, urlopen

HOST = '127.0.0.1:8765'
CLIENT = os.getenv('SOUNDCLOUD_CLIENT_ID', '').strip()
SECRET = os.getenv('SOUNDCLOUD_CLIENT_SECRET', '').strip()
lock = threading.Lock()
token = {}
SC_HOSTS = {'soundcloud.com', 'm.soundcloud.com', 'www.soundcloud.com'}
SHORT_HOSTS = {'on.soundcloud.com', 'soundcloud.app.goo.gl'}


def playlist(link):
    u = urlsplit(link.strip())
    if u.hostname not in ['music.yandex.ru', 'music.yandex.com', 'music.yandex.kz', 'music.yandex.by']:
        raise ValueError()
    m = re.fullmatch(r'/users/([\w.@-]+)/playlists/(\d+)/?', u.path)
    if m:
        path = 'users/' + quote(m[1]) + '/playlists/' + m[2]
    elif re.fullmatch(r'/playlists/[\w.-]+/?', u.path):
        path = 'playlist/' + quote(u.path.split('/')[2])
    else:
        raise ValueError()
    with urlopen('https://api.music.yandex.net/' + path, timeout=15) as response:
        return json.load(response)['result']


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


http = build_opener(NoRedirect())


def expand(link):
    # Never follow arbitrary redirects from a local server.
    for _ in range(4):
        u = urlsplit(link)
        if u.scheme != 'https':
            raise ValueError()
        if u.netloc in SC_HOSTS:
            return {'link': 'https://soundcloud.com' + u.path}
        if u.netloc not in SHORT_HOSTS or not re.fullmatch(r'/[a-zA-Z0-9_-]+/?', u.path):
            raise ValueError()
        try:
            with http.open('https://' + u.netloc + u.path, timeout=6):
                break
        except HTTPError as exc:
            with exc:
                if exc.code not in (301, 302, 303, 307, 308):
                    raise
                link = exc.headers.get('Location', '')
    raise ValueError()


def access_token():
    with lock:
        if token.get('until', 0) > time.monotonic():
            return token['access_token']
        headers = {'Accept': 'application/json'}
        if token.get('refresh_token'):
            fields = dict(grant_type='refresh_token', client_id=CLIENT,
                          client_secret=SECRET, refresh_token=token['refresh_token'])
        else:
            auth = base64.b64encode((CLIENT + ':' + SECRET).encode()).decode()
            headers['Authorization'] = 'Basic ' + auth
            fields = dict(grant_type='client_credentials')
        req = Request('https://secure.soundcloud.com/oauth/token',
                      data=urlencode(fields).encode(), headers=headers)
        try:
            with http.open(req, timeout=10) as response:
                data = json.load(response)
        except HTTPError:
            token.clear()
            raise
        token.update(data, until=time.monotonic() + int(data.get('expires_in', 3600)) - 60)
        return token['access_token']


def desktop_catalog(args):
    kind = args['kind'][0]
    if kind == 'vibe' and 1 <= len(args['q'][0].strip()) <= 200:
        route = '/search/vibe?limit=48&q=' + quote(args['q'][0].strip(), safe='')
    elif kind in ('catalog', 'tracks'):
        q = args['q'][0].strip()
        if not 1 <= len(q) <= 200:
            raise ValueError()
        path = '/search/db/tracks' if kind == 'catalog' else '/tracks'
        route = path + '?limit=20&page=0&q=' + quote(q, safe='')
    elif kind in ('stream', 'related') and re.fullmatch('[1-9][0-9]{0,14}', args['id'][0]):
        route = '/tracks/' + quote('soundcloud:tracks:' + args['id'][0], safe='')
        route += '/stream?quality=sq' if kind == 'stream' else '/related?limit=20&page=0'
    else:
        raise ValueError()
    endpoint = 'https://api.scnative.dev' + route
    try:
        with http.open(endpoint, timeout=4) as result:
            if kind == 'stream':
                raise ValueError()
            data = result.read(2000001)
            if len(data) > 2000000:
                raise ValueError()
            return json.loads(data)
    except HTTPError as exc:
        with exc:
            if kind != 'stream' or exc.code not in (301, 302, 303, 307, 308) or not exc.headers.get('Location'):
                raise
            return {'location': urljoin(endpoint, exc.headers['Location'])}


def sound_meta(path):
    if not re.fullmatch(r'/[A-Za-z0-9_-]{1,120}/(?:sets/)?[A-Za-z0-9_-]{1,255}', path):
        raise ValueError()
    link = 'https://soundcloud.com' + path
    with http.open(link, timeout=7) as response:
        page = response.read(2000000).decode('utf-8', 'replace')
    raw = re.search(r'window\.__sc_hydration\s*=\s*(\[.*?\])\s*;?\s*</script>', page, re.S)
    if not raw:
        return {}
    for entry in json.loads(raw[1]):
        if entry.get('hydratable') != ('playlist' if path.count('/') == 3 else 'sound'):
            continue
        t = entry.get('data') or {}
        if t.get('permalink_url') != link or t.get('sharing') != 'public':
            return {}
        p = t.get('publisher_metadata') or {}
        return dict(album=t.get('is_album'), count=t.get('track_count'),
                    id=t.get('id'), title=t.get('title'), artist=(t.get('user') or {}).get('username'),
                    credit=p.get('artist'), isrc=p.get('isrc'), duration=t.get('duration'),
                    fullDuration=t.get('full_duration'), image=t.get('artwork_url'),
                    policy=t.get('policy'), embed=t.get('embeddable_by'), streamable=t.get('streamable'))
    return {}


def find_public(query, kind='sounds'):
    if kind not in ('sounds', 'people', 'sets'):
        raise ValueError()
    if not 1 <= len(query) <= 200:
        raise ValueError()
    with http.open('https://soundcloud.com/search/' + kind + '?q=' + quote(query, safe=''), timeout=12) as response:
        html = response.read(3000000).decode('utf-8', 'replace')
    path = dict(sounds=r'/[\w-]+/[\w-]+', people=r'/[\w-]+', sets=r'/[\w-]+/sets/[\w-]+')[kind]
    return re.findall(r'<h2>\s*<a href="(' + path + r')"[^>]*>([^<]+)</a>', html, re.I)[:20]


def search(query):
    if not CLIENT or not SECRET or not 1 <= len(query) <= 200:
        raise ValueError()
    params = urlencode(dict(q=query, limit=15, access='playable', linked_partitioning='true'))
    req = Request('https://api.soundcloud.com/tracks?' + params,
                  headers={'Authorization': 'OAuth ' + access_token(), 'Accept': 'application/json'})
    with http.open(req, timeout=12) as response:
        data = json.load(response)
    rows = data.get('collection', []) if isinstance(data, dict) else data
    return [{'id': t.get('id'), 'title': t.get('title'), 'user': {'username': (t.get('user') or {}).get('username')},
             'permalink_url': t.get('permalink_url'), 'artwork_url': t.get('artwork_url')}
            for t in rows if t.get('permalink_url') and t.get('embeddable_by') != 'none']


class Player(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass  # Keep playlist URLs and searches out of the console.

    def do_GET(self):
        if self.headers.get('Host') != HOST or self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return self.send_error(403)
        if self.headers.get('Origin', 'http://' + HOST) != 'http://' + HOST:
            return self.send_error(403)
        u = urlsplit(self.path)
        args = parse_qs(u.query)
        mime = 'application/json'
        try:
            if u.path == '/':
                body = Path(__file__).with_name('Volna.html').read_bytes()
                mime = 'text/html'
            elif u.path == '/import':
                body = json.dumps(playlist(args['url'][0])).encode()
            elif u.path == '/ya/tracks':
                ids = args['ids'][0]
                if self.headers.get('X-Volna') != '1' or not re.fullmatch(r'[0-9]{1,15}(,[0-9]{1,15}){0,49}', ids):
                    return self.send_error(400)
                req = Request('https://api.music.yandex.net/tracks', data=('track-ids=' + ids).encode())
                with http.open(req, timeout=12) as result:
                    body = result.read(4000000)
            elif u.path == '/sc/config':
                body = json.dumps({'search': bool(CLIENT and SECRET)}).encode()
            elif u.path == '/sc/expand':
                body = json.dumps(expand(args['url'][0])).encode()
            elif u.path == '/sc/desktop':
                if self.headers.get('X-Volna') != '1':
                    return self.send_error(403)
                body = json.dumps(desktop_catalog(args)).encode()
            elif u.path == '/sc/meta':
                if self.headers.get('X-Volna') != '1':
                    return self.send_error(403)
                body = json.dumps(sound_meta(args['path'][0])).encode()
            elif u.path == '/sc/find':
                if self.headers.get('X-Volna') != '1':
                    return self.send_error(403)
                body = json.dumps(find_public(args['q'][0].strip(), args.get('kind', ['sounds'])[0])).encode()
            elif u.path == '/sc/search':
                if self.headers.get('X-Volna') != '1':
                    return self.send_error(403)
                body = json.dumps(search(args['q'][0].strip())).encode()
            else:
                return self.send_error(404)
        except HTTPError as exc:
            return self.send_error(exc.code if 400 <= exc.code <= 599 else 502)
        except (URLError, OSError):
            return self.send_error(502)
        except (KeyError, ValueError, TypeError):
            return self.send_error(400)
        self.send_response(200)
        self.send_header('Content-Type', mime + '; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Frame-Options', 'DENY')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)


if __name__ == '__main__':
    url = 'http://' + HOST + '/'
    with ThreadingHTTPServer(('127.0.0.1', 8765), Player) as server:
        print('Волна  •  ' + url + '   |   Для выхода нажми Ctrl+C')
        threading.Timer(.5, webbrowser.open, args=[url]).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
