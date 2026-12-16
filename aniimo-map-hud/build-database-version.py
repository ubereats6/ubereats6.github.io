from pathlib import Path
import hashlib
import json
import re

# Keep the schema and path rules compatible with HUD V21.
root = Path(__file__).resolve().parent.parent / 'egg-map'
required = ['maps.json', 'features.json', 'marker-layers.json']
map_path = re.compile(r'(?:maps|clean-maps)/(?:easy|hard|nightmare|chaos)/[0-9]+\.webp')
icon_path = re.compile(r'marker-icons/[a-z]+-[a-f0-9]+\.webp')


def build():
    manifest = json.loads((root / 'maps.json').read_text(encoding='utf-8'))
    layers = json.loads((root / 'marker-layers.json').read_text(encoding='utf-8'))
    paths = list(required)
    for m in manifest['maps']:
        for key in ('image', 'cleanImage'):
            name = m[key]
            if not map_path.fullmatch(name):
                raise ValueError('V21 incompatible map path: ' + name)
            if name not in paths:
                paths.append(name)
    icons = set()
    for m in layers['maps']:
        for group in m['groups']:
            for element in group['elements']:
                name = element.get('attrs', {}).get('href')
                if name:
                    if not icon_path.fullmatch(name):
                        raise ValueError('V21 incompatible icon path: ' + name)
                    icons.add(name)
    paths.extend(sorted(icons))
    files = []
    for name in paths:
        data = (root / name).read_bytes()
        if not 0 < len(data) <= 16 * 1024 * 1024:
            raise ValueError('Invalid file size: ' + name)
        if name.endswith('.webp') and (data[:4] != b'RIFF' or data[8:12] != b'WEBP'):
            raise ValueError('Invalid WebP: ' + name)
        files.append({'path': name, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
    if len(files) > 15000 or sum(f['bytes'] for f in files) > 512 * 1024 * 1024:
        raise ValueError('V21 database size limit exceeded')
    version = hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest()[:24]
    output = json.dumps({'schema': 1, 'version': version, 'files': files}, ensure_ascii=False, indent=2) + '\n'
    if len(output.encode('utf-8')) > 2 * 1024 * 1024:
        raise ValueError('V21 index size limit exceeded')
    target = root / 'database-version.json'
    temp = target.with_suffix('.json.tmp')
    temp.write_text(output, encoding='utf-8')
    temp.replace(target)
    print('Updated database-version.json:', version)
    print('Maps:', len(manifest['maps']), '| Files:', len(files))


if __name__ == '__main__':
    build()
