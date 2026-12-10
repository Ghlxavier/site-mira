# Gera "Mira Beauty - site.html": o site inteiro num arquivo só
# (CSS, JavaScript, logo e fotos embutidos), para mandar pelo WhatsApp.
# Uso: python gerar-arquivo-unico.py
import base64, io, os, re
from PIL import Image

PASTA = os.path.dirname(os.path.abspath(__file__))
SAIDA = os.path.join(PASTA, 'Mira Beauty - site.html')


def ler(caminho):
    with open(os.path.join(PASTA, caminho), encoding='utf-8') as f:
        return f.read()


def imagem_embutida(caminho):
    # Reduz a foto para no máximo 900 px, para o arquivo ficar leve
    im = Image.open(os.path.join(PASTA, caminho)).convert('RGB')
    im.thumbnail((900, 900))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=82, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()


html = ler('index.html')
html = html.replace('<link rel="stylesheet" href="css/style.css">', '<style>\n' + ler('css/style.css') + '\n</style>')
for js in re.findall(r'<script src="(js/[^"]+)"></script>', html):
    codigo = ler(js)
    assert '</script' not in codigo, js
    html = html.replace(f'<script src="{js}"></script>', '<script>\n' + codigo + '\n</script>')

for img in sorted(set(re.findall(r'assets/[\w/.-]+\.(?:jpg|jpeg|png|webp)', html))):
    if os.path.exists(os.path.join(PASTA, img)):  # ignora exemplos dos comentários
        html = html.replace(f"'{img}'", f"'{imagem_embutida(img)}'").replace(f'"{img}"', f'"{imagem_embutida(img)}"')

with open(SAIDA, 'w', encoding='utf-8') as f:
    f.write(html)
print(f'{SAIDA} ({os.path.getsize(SAIDA) // 1024} KB)')
