#!/usr/bin/env python3
"""catalog/paths/*.yaml(정본)에서 스튜디오가 쓰는 요약본 studio/data/catalog.json을 만든다.
   저장소 루트에서:  python3 studio/tools/build-catalog.py
   경로를 추가·수정했다면 다시 실행해 함께 커밋한다."""
import glob, json, re, yaml

def one_line(s): return ' '.join(str(s).split())
def lead(s, min_len=30):
    """첫 문장. 너무 짧으면(예: '두 가지 실수가 연쇄된다.') 다음 문장까지 붙인다."""
    parts = re.split(r'(?<=[.다])\s+(?=[^a-z])', one_line(s))
    out = parts[0]
    for p in parts[1:]:
        if len(out) >= min_len: break
        out += ' ' + p
    return out if out.endswith('.') else out + '.'

paths = []
for f in sorted(glob.glob('catalog/paths/*.yaml')):
    d = yaml.safe_load(open(f, encoding='utf-8'))
    paths.append({
        'id': d['id'], 'name': d['name'], 'stage': d['stage'], 'attack': d['attack'],
        'rootCause': lead(d['learn']['root_cause'])[:200],
        'signal': one_line(d['detect']['signals'][0])[:200],
        'harden': one_line(d['harden'][0]['plain'])[:200],
    })
json.dump({'schema': 'ss-studio/catalog@1', 'source': 'catalog/paths/*.yaml', 'paths': paths},
          open('studio/data/catalog.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(f'{len(paths)} paths → studio/data/catalog.json')
