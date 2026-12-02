#!/usr/bin/env python3
"""직접 테스트용 파일을 만든다 → studio/samples/test-files/
   저장소 루트에서:  python3 studio/tools/make-test-files.py   (Pillow 필요)

모든 파일은 이 스크립트가 만든 가짜 데이터다. 사진의 위치 정보는 공공장소(서울시청)의 좌표이고,
카메라 이름도 실제 기기가 아니다. 개인 사진을 테스트에 쓰지 않아도 되도록 만든 것이다."""
import struct, zlib, pathlib
from PIL import Image, ImageDraw, ImageFont

OUT = pathlib.Path('studio/samples/test-files')
OUT.mkdir(parents=True, exist_ok=True)
try:
    FONT = ImageFont.load_default(size=44)
except TypeError:
    FONT = ImageFont.load_default()

def labeled(w, h, bg, lines, mode='RGB'):
    img = Image.new(mode, (w, h), bg)
    d = ImageDraw.Draw(img)
    step = 54
    for x in range(0, w, step):
        d.line([(x, 0), (x, h)], fill=(255, 255, 255, 40) if mode == 'RGBA' else tuple(min(255, c + 22) for c in bg[:3]))
    for y in range(0, h, step):
        d.line([(0, y), (w, y)], fill=(255, 255, 255, 40) if mode == 'RGBA' else tuple(min(255, c + 22) for c in bg[:3]))
    y = 40
    for t in lines:
        d.text((40, y), t, fill=(241, 237, 228, 255), font=FONT)
        y += 60
    return img

# 01 정상 PNG (가로형 화면 캡처 크기)
labeled(1600, 900, (30, 58, 90), ['TEST 01 - normal PNG', '1600 x 900', 'should load OK']).save(OUT / '01-normal.png')

# 02 정상 JPEG + 가짜 EXIF(카메라 이름 · GPS 위치 · 촬영 시각)
img = labeled(1200, 800, (40, 92, 60), ['TEST 02 - JPEG with GPS', 'EXIF: fake camera + location', 'saved card must have 0 metadata'])
exif = Image.Exif()
exif[0x010F] = 'SpearShield'          # Make
exif[0x0110] = 'TestCam (fake)'       # Model
exif[0x0132] = '2026:12:02 09:00:00'  # DateTime
exif[0x8825] = {                      # GPS IFD — 서울시청 좌표(공공장소, 가짜 데이터)
    1: 'N', 2: (37.0, 33.0, 59.4),
    3: 'E', 4: (126.0, 58.0, 41.0),
}
img.save(OUT / '02-photo-with-gps.jpg', quality=90, exif=exif)

# 03 SVG — 스크립트를 담을 수 있는 벡터 문서 (거부되어야 함)
(OUT / '03-vector.svg').write_text(
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">\n'
    '  <rect width="200" height="200" fill="#e8553f"/>\n'
    '  <!-- 실제 공격이었다면 여기에 스크립트가 들어간다. 이 파일에는 실행 코드가 없다. -->\n'
    '</svg>\n', encoding='utf-8')

# 04 GIF — 지원하지 않는 이미지 형식 (거부되어야 함)
Image.new('RGB', (200, 200), (242, 179, 61)).save(OUT / '04-animation.gif')

# 05 이름만 .png인 HTML 문서 — 확장자 위장 (거부되어야 함, 실행 코드 없음)
(OUT / '05-disguised-html.png').write_text(
    '<!doctype html>\n<html><body><h1>이 파일은 그림이 아니라 HTML 문서입니다</h1></body></html>\n', encoding='utf-8')

# 06 픽셀 폭탄 모양 — 머리말에 30000×30000이라고 적힌 아주 작은 PNG (거부되어야 함)
def chunk(t, data):
    return struct.pack('>I', len(data)) + t + data + struct.pack('>I', zlib.crc32(t + data) & 0xFFFFFFFF)
ihdr = struct.pack('>IIBBBBB', 30000, 30000, 8, 6, 0, 0, 0)
(OUT / '06-pixel-bomb.png').write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', ihdr) + chunk(b'IEND', b''))

# 07 세로형 · 08 가로형 · 09 투명 PNG
labeled(300, 2400, (110, 40, 40), ['07', 'TALL', '300x', '2400']).save(OUT / '07-tall.png')
labeled(2400, 300, (40, 40, 110), ['TEST 08 - WIDE 2400 x 300']).save(OUT / '08-wide.png')
t = Image.new('RGBA', (800, 800), (0, 0, 0, 0))
d = ImageDraw.Draw(t)
d.ellipse([150, 150, 650, 650], fill=(79, 179, 232, 160))
d.text((180, 380), 'TEST 09 - transparent', fill=(255, 255, 255, 255), font=FONT)
t.save(OUT / '09-transparent.png')

for p in sorted(OUT.iterdir()):
    print(f'{p.name:28s} {p.stat().st_size:>8,d} bytes')
