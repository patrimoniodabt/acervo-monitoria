# Acervo da Monitoria MedUFF

Site estático (`site/`) que mostra o material da pasta pública do Google Drive
`17jDI45ABxpQsr5515MHiAiOn_G42QxLx` (Período → Disciplina → ano → arquivos).

## Acesso ao Google Drive (regra do usuário)

Na **pasta de livros** (`1T7WHJOV85FJc1Tsvrb_ukPF5S_jgPjks`) o Claude só pode ler **os nomes das pastas e dos arquivos**: nunca abrir, baixar, ler ou fazer captura de tela do conteúdo. Ela não ganha área com PDFs no site. A pasta da monitoria não tem essa restrição.

A pasta "Resumos de Veteranos" fica fora do site (`FORA_DO_SITE` em `atualizar.py`), a pedido do usuário.

## Quando o usuário pedir para atualizar o acervo

O site está em https://patrimoniodabt.github.io/acervo-monitoria/ (repositório `patrimoniodabt/acervo-monitoria`; no `gh`, use `gh auth switch -u patrimoniodabt` antes de dar push) e o workflow `.github/workflows/publicar.yml` já lê o Drive sozinho todo dia às 6 h. Quando o usuário pedir na hora:

1. `git pull` (o robô pode ter feito commits de atualização).
2. Rode `python atualizar.py` (lê o Drive sem login; só regrava `site/dados.js` e `dados/catalogo.json` se algo mudou).
3. Mostre o total, os **Novos** e **Removidos** que o script imprime, e qualquer aviso de pasta que pede login.
4. Se mudou: `git add -A`, commit "Atualiza acervo" e `git push` — o push publica o site em ~1 min.

`python atualizar.py --arvore` mostra a árvore sem gravar nada.

## Código

- `atualizar.py` — só biblioteca padrão. Lê `https://drive.google.com/embeddedfolderview?id=<ID>`; `classificar` decide o tipo (pdf, video, form, doc, slides, planilha, imagem, audio, youtube, link, outro). Pastas privadas ficam no catálogo com `privada: true` e viram link para o Drive.
- `extras.json` (opcional, modelo em `extras.exemplo.json`) — links fora do Drive (YouTube etc.), encaixados por `caminho`.
- `site/app.js` — rotas por hash: `#/` início, `#/p/<id>` período, `#/d/<id>` disciplina, `#/v/<id>` visualizador, `#/busca/<termos>`. Embeds: Drive `/file/d/<id>/preview`, Forms `/viewform?embedded=true`, Docs/Slides/Sheets `/preview`.
- `site/estilo.css` — paleta verde de campo + marca-texto amarelo; fonte Bricolage Grotesque (Google Fonts).
- Pré-visualização: `.claude/launch.json` ("acervo", porta 8080).
