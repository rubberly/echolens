"""Checks a submission PDF against the 2027 Presidential SI Challenge limits.

    python tools/check-pdf.py Sightline.pdf [--no-links]

Checks: at most 11 pages (a title page plus 10), at most 30 MB, no text under 12 point,
the required section names, a video link on the title page, unfilled template boxes,
and that every web link in the PDF opens.
"""
import re
import sys
import urllib.request
from pathlib import Path

from pypdf import PdfReader

MAX_PAGES, MAX_MB, MIN_PT = 11, 30, 11.95
SECTIONS = ['Summary', 'Objective', 'Solution', 'Safety', 'Learning Achievements', 'Next Steps', 'References']


def sizes_on(page):
    found = []

    def visit(text, cm, tm, font, size):
        if not text.strip() or not size:
            return
        scale = (abs(tm[3]) or abs(tm[0]) or 1) * (abs(cm[3]) or abs(cm[0]) or 1)
        found.append((round(size * scale, 2), text.strip()))

    text = page.extract_text(visitor_text=visit)
    return text, found


def links_in(reader):
    urls = set()
    for page in reader.pages:
        for a in page.get('/Annots') or []:
            a = a.get_object()
            uri = (a.get('/A') or {}).get('/URI')
            if uri:
                urls.add(str(uri))
    return sorted(urls)


def opens(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (link check)'})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.status < 400, r.status
    except Exception as e:  # noqa: BLE001
        return False, getattr(e, 'code', str(e)[:60])


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(2)
    path = Path(sys.argv[1])
    reader = PdfReader(str(path))
    problems, notes = [], []
    pages = len(reader.pages)
    mb = path.stat().st_size / 1024 / 1024
    (problems if pages > MAX_PAGES else notes).append(f'{pages} pages (limit: title page + 10 = {MAX_PAGES})')
    (problems if mb > MAX_MB else notes).append(f'{mb:.1f} MB (limit {MAX_MB} MB)')

    all_text, small = [], []
    for i, page in enumerate(reader.pages, 1):
        text, found = sizes_on(page)
        all_text.append(text)
        for size, t in found:
            if size < MIN_PT:
                small.append(f'page {i}: {size}pt "{t[:40]}"')
    if small:
        problems.append(f'{len(small)} pieces of text under 12 point, for example: ' + '; '.join(small[:5]))
    else:
        notes.append('all text is 12 point or larger')

    text = '\n'.join(all_text)
    missing = [s for s in SECTIONS if s.lower() not in text.lower()]
    if missing:
        problems.append('section names not found: ' + ', '.join(missing))
    else:
        notes.append('all required sections are named')
    if re.search(r'Write this yourselves|Add yourselves|\[paste the video link', text):
        problems.append('template boxes are still unfilled ("Write this yourselves" is still in the text)')
    first = all_text[0] if all_text else ''
    if not re.search(r'https?://|youtu|drive\.google|vimeo', first, re.I):
        problems.append('no video link found on the title page')

    if '--no-links' not in sys.argv:
        for url in links_in(reader):
            ok, status = opens(url)
            (notes if ok else problems).append(f'link {"opens" if ok else "BROKEN"} ({status}): {url}')

    print(f'Checked {path.name}')
    for n in notes:
        print('  ok   ', n)
    for p in problems:
        print('  FIX  ', p)
    print('READY to submit' if not problems else f'{len(problems)} thing(s) to fix before submitting')
    sys.exit(1 if problems else 0)


if __name__ == '__main__':
    main()
