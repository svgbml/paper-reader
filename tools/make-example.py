# Makes example.js: three invented papers with highlights and notes. Needs reportlab.
#   python3 tools/make-example.py
import base64, io, os, re
from reportlab.pdfgen import canvas
from reportlab.pdfbase.pdfmetrics import stringWidth

W, H, L, SIZE, LEAD = 595, 842, 72, 11, 16
YELLOW, GREEN, BLUE, PINK = [1, .88, .3], [.55, .88, .5], [.5, .78, 1], [1, .6, .78]

# In the text, <y|note>words</> marks a highlight in yellow with an optional note.
PAPERS = [
    dict(file='example-1-door-handles.pdf', title='Touch DNA on metal door handles: an indoor persistence series', authors='Noor Velthuis, Imre Castella and Tomke Aldenrade', year=2021, doi='10.5555/example.2021.014', first=14, pages=[
        [('Abstract', 'Forty volunteers held a steel door handle for ten seconds. Handles were swabbed after 1, 3, 7 and 14 days in an unheated corridor. <y|>The median DNA yield fell from 1.8 ng on day 1 to 0.3 ng on day 14.</> Full profiles were rare after the first week.'),
         ('Methods', '<b|>Handles were sampled with a double swab, first moistened and then dry, and DNA was quantified by qPCR.</> Negative controls were taken from handles that had been cleaned and left untouched.')],
        [('Results', '<y|Only indoors, no sunlight>After seven days, 22 of 40 handles still gave a usable partial profile.</> <g|>Handles beside the radiator lost DNA about twice as fast as handles in the cold part of the corridor.</> Differences between volunteers were large.'),
         ('Discussion', '<p|Useful for the introduction?>Persistence alone does not show when a surface was touched.</> The series covers a single building and one type of steel.')]]),
    dict(file='example-2-outdoor-tools.pdf', title='Rain, sunlight and the loss of skin cell DNA from outdoor tools', authors='Pelle Oosterwolde and Sanna Brekelind', year=2023, doi='10.5555/example.2023.207', first=203, pages=[
        [('Abstract', 'Screwdrivers with plastic grips were handled and placed on a roof, half of them under a transparent cover. <g|>Uncovered tools lost 90% of their DNA within 48 hours of rain, against 35% for covered tools.</> Sunlight had a smaller effect.'),
         ('Methods', '<b|V3: compare with the double swab in the first paper>Grips were sampled with adhesive tape, because the ribbed plastic held cells in the grooves.</> Weather was logged every ten minutes.')],
        [('Results', '<y|>On covered tools, DNA was still detectable after six weeks in 9 of 24 cases.</> <g|>Each extra hour of direct sunlight lowered the yield by roughly 4%.</> No effect of wind was found.'),
         ('Limitations', 'All tools were handled by two people, so shedder status was not studied.')]]),
    dict(file='example-3-washed-textile.pdf', title='What remains after washing: transferred DNA on cotton', authors='Ilse Marwijk, Joost Tervoorde, Ayla Demirsoy and Finn Raaphorst', year=2024, doi='10.5555/example.2024.051', first=51, pages=[
        [('Abstract', 'Worn cotton shirts were washed at 30 or 60 degrees with an unworn shirt in the same load. <g|>At 60 degrees the yield from worn shirts dropped by 97%, and at 30 degrees by 80%.</> <y|V1, V2: also relevant for the scenario with the jacket>In 12 of 30 loads, the unworn shirt carried DNA of the wearer after washing.</>')],
        [('Methods', '<b|>Cuttings of 1 cm2 were extracted directly, without swabbing.</> Every load was repeated three times on separate days.'),
         ('Discussion', 'Finding DNA on textile therefore does not prove that the garment was worn. The machines were household models of one brand.')]]),
]
COLOURS = dict(y=YELLOW, g=GREEN, b=BLUE, p=PINK)

def paper(p):
    out = io.BytesIO()
    c = canvas.Canvas(out, pagesize=(W, H), invariant=1)
    c.setTitle(p['title']); c.setAuthor(p['authors']); c.setSubject('doi:' + p['doi'])
    for n, sections in enumerate(p['pages']):
        c.setFont('Helvetica', 8.5)
        c.drawString(L, H - 45, 'Invented example, not a real paper')
        c.drawRightString(W - L, H - 45, str(p['first'] + n))
        y = H - 95
        if n == 0:
            c.setFont('Times-Bold', 19)
            line = ''
            for w in p['title'].split() + [None]:
                if w is None or stringWidth(f'{line} {w}', 'Times-Bold', 19) > W - 2 * L:
                    c.drawString(L, y, line); y -= 24; line = w or ''
                else: line = f'{line} {w}'.strip()
            c.setFont('Times-Roman', 11.5); c.drawString(L, y - 4, p['authors']); y -= 22
            c.setFont('Times-Italic', 9.5); c.drawString(L, y - 2, f"Journal of Invented Examples ({p['year']}), doi: {p['doi']}"); y -= 40
        for head, text in sections:
            c.setFont('Times-Bold', 13); c.drawString(L, y, head); y -= 20
            c.setFont('Times-Roman', SIZE)
            mark, x, quads = None, L, []
            def close():
                nonlocal quads
                if not quads: return
                q = [v for a, b, t in quads for v in (a, t + 9, b, t + 9, a, t - 3, b, t - 3)]
                rect = [min(q[0::2]), min(q[1::2]), max(q[0::2]), max(q[1::2])]
                c.highlightAnnotation(mark[1], rect, QuadPoints=q, Color=COLOURS[mark[0]])
                quads = []
            for part in re.split(r'(<\w\|[^>]*>|</>)', text):
                m = re.match(r'<(\w)\|([^>]*)>', part)
                if m: mark = m.groups(); continue
                if part == '</>': close(); mark = None; continue
                if x > L and part[:1] == ' ': c.drawString(x, y, ' '); x += stringWidth(' ', 'Times-Roman', SIZE)
                for w in re.findall(r'\S+\s*', part):
                    if x + stringWidth(w.strip(), 'Times-Roman', SIZE) > W - L: x = L; y -= LEAD
                    c.drawString(x, y, w)
                    end = x + stringWidth(w.strip(), 'Times-Roman', SIZE)
                    if mark:
                        if quads and quads[-1][2] == y: quads[-1][1] = end
                        else: quads.append([x, end, y])
                    x += stringWidth(w, 'Times-Roman', SIZE)
            y -= 34
        c.showPage()
    c.save()
    return out.getvalue()

here = os.path.dirname(os.path.abspath(__file__))
with open(f'{here}/../example.js', 'w') as f:
    f.write("'use strict';\n// Made by tools/make-example.py. The papers, authors and numbers are invented.\nconst Example = [\n")
    for p in PAPERS: f.write(f"  {{ name: '{p['file']}', pdf: '{base64.b64encode(paper(p)).decode()}' }},\n")
    f.write("];\nif (typeof module !== 'undefined') globalThis.Example = Example;\n")
