"""Sincroniza o acervo com a pasta pública do Google Drive.

Uso:  python atualizar.py            (atualiza site/dados.js e dados/catalogo.json)
      python atualizar.py --arvore   (só mostra a árvore de pastas e arquivos)

Lê a visão pública https://drive.google.com/embeddedfolderview?id=<ID> de cada
pasta, sem chave de API. A pasta raiz precisa estar como
"Qualquer pessoa com o link - Leitor".
"""
from __future__ import annotations

import concurrent.futures as cf
import datetime as dt
import html
import json
import re
import sys
import time
import urllib.error
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

RAIZ_ID = "17jDI45ABxpQsr5515MHiAiOn_G42QxLx"
# pasta de livros: só nomes e links (nunca abrir/baixar o conteúdo)
LIVROS_ID = "1T7WHJOV85FJc1Tsvrb_ukPF5S_jgPjks"
# pastas da raiz do acervo que não entram no site (pedido do usuário)
FORA_DO_SITE = {"Resumos de Veteranos"}
AQUI = Path(__file__).resolve().parent
SAIDA_JS = AQUI / "site" / "dados.js"
SAIDA_JSON = AQUI / "dados" / "catalogo.json"
LIVROS_JS = AQUI / "site" / "livros.js"
LIVROS_JSON = AQUI / "dados" / "livros.json"
EXTRAS = AQUI / "extras.json"
URL_PASTA = "https://drive.google.com/embeddedfolderview?id={id}&hl=pt-BR"
EM_ACTIONS = bool(__import__("os").environ.get("GITHUB_ACTIONS"))
AGENTE ="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AcervoMonitoria/1.0"

EXT_VIDEO = {"mp4", "mov", "m4v", "webm", "mkv", "avi", "wmv", "3gp"}
EXT_AUDIO = {"mp3", "m4a", "wav", "ogg", "aac", "opus"}
EXT_IMAGEM = {"png", "jpg", "jpeg", "gif", "webp", "heic", "bmp", "svg"}
EXT_DOC = {"doc", "docx", "odt", "rtf", "txt"}
EXT_SLIDES = {"ppt", "pptx", "odp", "key"}
EXT_PLANILHA = {"xls", "xlsx", "ods", "csv"}


class PastaPrivada(Exception):
    pass


# --------------------------------------------------------------------- leitura
class _Leitor(HTMLParser):
    """Extrai (href, título, rótulo do ícone, data) de cada .flip-entry."""

    def __init__(self):
        super().__init__()
        self.itens: list[dict] = []
        self._atual: dict | None = None
        self._campo: str | None = None
        self._prof = 0

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        classes = (a.get("class") or "").split()
        if tag == "div" and "flip-entry" in classes:
            self._atual = {"href": "", "titulo": "", "icone": "", "data": ""}
            self.itens.append(self._atual)
            return
        if self._atual is None:
            return
        if tag == "a" and not self._atual["href"]:
            self._atual["href"] = a.get("href") or ""
        elif tag == "div" and "flip-entry-title" in classes:
            self._campo = "titulo"
        elif tag == "div" and "flip-entry-last-modified" in classes:
            self._campo = "data"
        elif tag == "div" and a.get("aria-label") and not self._atual["icone"]:
            self._atual["icone"] = a["aria-label"]

    def handle_endtag(self, tag):
        if tag == "div" and self._campo == "titulo":
            self._campo = None

    def handle_data(self, data):
        if self._atual is not None and self._campo:
            self._atual[self._campo] += data.strip()
            if self._campo == "data" and self._atual["data"]:
                self._campo = None


def baixar(url: str, tentativas: int = 4) -> str:
    for n in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(req, timeout=30) as r:
                final = r.geturl()
                corpo = r.read().decode("utf-8", "replace")
            if "accounts.google.com" in final or "ServiceLogin" in final:
                raise PastaPrivada(url)
            return corpo
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 404):
                raise PastaPrivada(url) from e
            if n == tentativas - 1:
                raise
        except (urllib.error.URLError, TimeoutError):
            if n == tentativas - 1:
                raise
        time.sleep(1.5 * (n + 1))
    raise RuntimeError(url)


def listar_pasta(pasta_id: str) -> list[dict]:
    leitor = _Leitor()
    leitor.feed(baixar(URL_PASTA.format(id=pasta_id)))
    return [i for i in leitor.itens if i["href"]]


# --------------------------------------------------------------- classificação
_RE_PASTA = re.compile(r"/folders/([\w-]+)")
_RE_ARQ = re.compile(r"/(?:file|document|presentation|spreadsheets|forms|drawings)/d/(?:e/)?([\w-]+)")
_RE_YT = re.compile(r"(?:youtu\.be/|youtube\.com/(?:watch\?v=|embed/|shorts/|live/))([\w-]{11})")


def classificar(href: str, titulo: str, icone: str) -> tuple[str, str]:
    """Devolve (tipo, id). Tipos: pasta, video, pdf, form, doc, slides,
    planilha, imagem, audio, link, outro."""
    href = html.unescape(href)
    m = _RE_PASTA.search(href)
    if m:
        return "pasta", m.group(1)
    yt = _RE_YT.search(href)
    if yt:
        return "youtube", yt.group(1)
    m = _RE_ARQ.search(href)
    ident = m.group(1) if m else ""
    ic = icone.lower()
    ext = titulo.rsplit(".", 1)[-1].lower() if "." in titulo else ""
    if "/forms/" in href or "form" in ic:
        return "form", ident
    if "/document/" in href:
        return "doc", ident
    if "/presentation/" in href:
        return "slides", ident
    if "/spreadsheets/" in href:
        return "planilha", ident
    if ext == "pdf" or "pdf" in ic:
        return "pdf", ident
    if ext in EXT_VIDEO or "video" in ic:
        return "video", ident
    if ext in EXT_AUDIO or "audio" in ic:
        return "audio", ident
    if ext in EXT_IMAGEM or "image" in ic:
        return "imagem", ident
    if ext in EXT_SLIDES or "powerpoint" in ic or "presentation" in ic:
        return "slides", ident
    if ext in EXT_DOC or "word" in ic or "document" in ic:
        return "doc", ident
    if ext in EXT_PLANILHA or "excel" in ic or "spreadsheet" in ic:
        return "planilha", ident
    if "shortcut" in ic or "link" in ic:
        return "link", ident
    return "outro", ident


def limpar_nome(titulo: str, tipo: str) -> str:
    if tipo in ("pasta", "form", "doc", "slides", "planilha") and not re.search(r"\.\w{2,4}$", titulo):
        return titulo
    return re.sub(r"\.(pdf|mp4|mov|m4v|webm|mkv|avi|docx?|pptx?|xlsx?|png|jpe?g|mp3|m4a)$", "", titulo, flags=re.I)


# --------------------------------------------------------------------- árvore
def percorrer(raiz_id: str) -> dict:
    """Percorre a árvore em paralelo. Devolve o nó raiz {id, nome, pastas, arquivos}."""
    raiz = {"id": raiz_id, "nome": "Acervo", "pastas": [], "arquivos": [], "privada": False}
    pendentes = {raiz_id: raiz}
    privadas: list[str] = []
    with cf.ThreadPoolExecutor(max_workers=8) as ex:
        futuros = {ex.submit(listar_pasta, raiz_id): raiz}
        while futuros:
            feitos, _ = cf.wait(futuros, return_when=cf.FIRST_COMPLETED)
            for f in feitos:
                no = futuros.pop(f)
                try:
                    itens = f.result()
                except PastaPrivada:
                    no["privada"] = True
                    privadas.append(no["nome"])
                    continue
                for it in itens:
                    tipo, ident = classificar(it["href"], it["titulo"], it["icone"])
                    if tipo == "pasta":
                        if no is raiz and it["titulo"].strip() in FORA_DO_SITE:
                            continue
                        if ident in pendentes:
                            continue
                        filho = {"id": ident, "nome": it["titulo"], "pastas": [], "arquivos": [], "privada": False}
                        pendentes[ident] = filho
                        no["pastas"].append(filho)
                        futuros[ex.submit(listar_pasta, ident)] = filho
                    else:
                        no["arquivos"].append({
                            "id": ident,
                            "nome": limpar_nome(it["titulo"], tipo),
                            "arquivo": it["titulo"],
                            "tipo": tipo,
                            "url": html.unescape(it["href"]),
                            "data": it["data"],
                        })
                if not EM_ACTIONS:
                    print(f"\r  pastas lidas: {len(pendentes) - len(futuros)}/{len(pendentes)}   ", end="", flush=True)
    print()
    raiz["_privadas"] = privadas
    return raiz


def _chave_natural(s: str):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def ordenar(no: dict):
    no["pastas"].sort(key=lambda p: _chave_natural(p["nome"]))
    no["arquivos"].sort(key=lambda a: _chave_natural(a["nome"]))
    for p in no["pastas"]:
        ordenar(p)


def mostrar_arvore(no: dict, nivel: int = 0):
    cont: dict[str, int] = {}
    for a in no["arquivos"]:
        cont[a["tipo"]] = cont.get(a["tipo"], 0) + 1
    resumo = ", ".join(f"{v} {k}" for k, v in sorted(cont.items()))
    marca = " [PRIVADA]" if no.get("privada") else ""
    print("  " * nivel + f"- {no['nome']}{marca}" + (f"  ({resumo})" if resumo else ""))
    for p in no["pastas"]:
        mostrar_arvore(p, nivel + 1)


# --------------------------------------------------------------------- extras
def aplicar_extras(raiz: dict):
    """extras.json: lista de {"caminho": ["2º Período", "Anatomia"], "nome": ..., "url": ...}."""
    if not EXTRAS.exists():
        return 0
    extras = json.loads(EXTRAS.read_text(encoding="utf-8"))
    n = 0
    for e in extras.get("itens", []):
        no = raiz
        for parte in e.get("caminho", []):
            prox = next((p for p in no["pastas"] if p["nome"] == parte), None)
            if prox is None:
                prox = {"id": "extra-" + parte, "nome": parte, "pastas": [], "arquivos": [], "privada": False}
                no["pastas"].append(prox)
            no = prox
        tipo, ident = classificar(e["url"], e.get("nome", ""), e.get("tipo", ""))
        if tipo in ("outro", "link") and e.get("tipo"):
            tipo = e["tipo"]
        no["arquivos"].append({
            "id": ident or e["url"], "nome": e.get("nome") or e["url"], "arquivo": "",
            "tipo": tipo, "url": e["url"], "data": "", "extra": True,
        })
        n += 1
    return n


# --------------------------------------------------------------------- saída
def achatar(no: dict, caminho=()) -> dict[str, tuple]:
    out = {}
    for a in no["arquivos"]:
        out[a["id"] + "|" + a["nome"]] = (" / ".join(caminho), a["nome"], a["tipo"])
    for p in no["pastas"]:
        out.update(achatar(p, caminho + (p["nome"],)))
    return out


def lista_livros(no: dict, caminho=()) -> list[dict]:
    """Achata a pasta de livros em {nome, pasta, url}. Só nomes e links do Drive."""
    out = []
    for a in no["arquivos"]:
        url = a["url"] or (f"https://drive.google.com/file/d/{a['id']}/view" if a["id"] else "")
        out.append({"nome": a["nome"], "pasta": " / ".join(caminho), "url": url})
    for p in no["pastas"]:
        if p.get("privada"):
            out.append({"nome": p["nome"], "pasta": " / ".join(caminho), "url": f"https://drive.google.com/drive/folders/{p['id']}", "pastaPrivada": True})
        else:
            out.extend(lista_livros(p, caminho + (p["nome"],)))
    return out


def atualizar_livros():
    print("\nLendo os nomes da pasta de livros…")
    try:
        raiz = percorrer(LIVROS_ID)
    except PastaPrivada:
        print("AVISO: a pasta de livros pede login; a busca de livros não foi atualizada.")
        return
    raiz.pop("_privadas")
    ordenar(raiz)
    livros = lista_livros(raiz)
    dados = {"pasta": f"https://drive.google.com/drive/folders/{LIVROS_ID}", "livros": livros}
    antigo = json.loads(LIVROS_JSON.read_text(encoding="utf-8")) if LIVROS_JSON.exists() else None
    if antigo != dados or not LIVROS_JS.exists():
        LIVROS_JSON.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
        LIVROS_JS.write_text("window.LIVROS = " + json.dumps(dados, ensure_ascii=False) + ";\n", encoding="utf-8")
        print(f"Livros: {len(livros)} arquivos (gravado em {LIVROS_JS.relative_to(AQUI)})")
    else:
        print(f"Livros: {len(livros)} arquivos, sem alteração.")


def main():
    so_arvore = "--arvore" in sys.argv
    print("Lendo a pasta do Google Drive…")
    try:
        raiz = percorrer(RAIZ_ID)
    except PastaPrivada:
        sys.exit("ERRO: a pasta raiz pede login. No Drive: Compartilhar → "
                 "'Qualquer pessoa com o link' → Leitor, e rode de novo.")
    privadas = raiz.pop("_privadas")
    ordenar(raiz)
    n_extras = aplicar_extras(raiz)
    if so_arvore:
        mostrar_arvore(raiz)
        return

    agora = dt.datetime.now().astimezone()
    catalogo = {"atualizado": agora.isoformat(timespec="minutes"), "raiz": raiz}

    antigo, raiz_antiga = {}, None
    if SAIDA_JSON.exists():
        raiz_antiga = json.loads(SAIDA_JSON.read_text(encoding="utf-8"))["raiz"]
        antigo = achatar(raiz_antiga)
    novo = achatar(raiz)

    # só regrava (e muda a data "atualizado") quando o conteúdo do Drive mudou
    if raiz_antiga != raiz or not SAIDA_JS.exists():
        SAIDA_JSON.parent.mkdir(parents=True, exist_ok=True)
        SAIDA_JSON.write_text(json.dumps(catalogo, ensure_ascii=False, indent=1), encoding="utf-8")
        SAIDA_JS.parent.mkdir(parents=True, exist_ok=True)
        SAIDA_JS.write_text("window.ACERVO = " + json.dumps(catalogo, ensure_ascii=False) + ";\n", encoding="utf-8")

    cont: dict[str, int] = {}
    for _, _, t in novo.values():
        cont[t] = cont.get(t, 0) + 1
    print(f"\nTotal: {len(novo)} itens — " + ", ".join(f"{v} {k}" for k, v in sorted(cont.items())))
    if n_extras:
        print(f"  ({n_extras} vindos de extras.json)")
    if privadas:
        print(f"\nATENÇÃO: {len(privadas)} pasta(s) pedem login; aparecem só como link para o Drive: " + "; ".join(privadas))
    if antigo:
        add = [novo[k] for k in novo.keys() - antigo.keys()]
        rem = [antigo[k] for k in antigo.keys() - novo.keys()]
        if not add and not rem:
            print("\nNenhuma alteração desde a última atualização.")
        for titulo, lista in (("Novos", add), ("Removidos", rem)):
            if lista:
                print(f"\n{titulo} ({len(lista)}):")
                for cam, nome, tipo in sorted(lista):
                    print(f"  + [{tipo}] {cam} / {nome}" if titulo == "Novos" else f"  - [{tipo}] {cam} / {nome}")
    if raiz_antiga != raiz:
        print(f"\nGravado: {SAIDA_JS.relative_to(AQUI)} e {SAIDA_JSON.relative_to(AQUI)}")
    atualizar_livros()


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")
    main()
