/* Acervo da Monitoria — lê window.ACERVO (gerado por atualizar.py) e monta as telas. */
(function () {
  "use strict";

  const dados = window.ACERVO;
  const ENVIAR = "https://forms.gle/Q8jqydA56zLxZvwE6";
  const main = document.getElementById("conteudo");
  const regua = document.getElementById("regua");
  const campoBusca = document.getElementById("campo-busca");

  if (!dados) {
    main.innerHTML = '<div class="vazio"><p>O catálogo não foi encontrado.</p><p>Rode <b>atualizar.bat</b> na pasta do acervo para gerar <code>site/dados.js</code>.</p></div>';
    return;
  }

  /* ------------------------------------------------------------ tipos */
  const ICONES = {
    video: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l11-6.5z"/></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15.5h6M9 19h4"/></svg>',
    form: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 1.5 1.5L12 8M8 15.5l1.5 1.5L12 14.5M14.5 9.5H17M14.5 16H17"/></svg>',
    outro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></svg>',
    pasta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 6.5h6l2 2h10V19H3z"/></svg>',
  };
  // categoria usada nos filtros e contagens
  const CATEGORIA = { video: "video", youtube: "video", audio: "video", pdf: "pdf", form: "form" };
  const cat = (t) => CATEGORIA[t] || "outro";
  const ROTULO = { video: ["vídeo", "vídeos"], pdf: ["PDF", "PDFs"], form: ["formulário", "formulários"], outro: ["outro", "outros"] };
  const ACAO = { video: "Assistir", pdf: "Ler", form: "Responder", outro: "Abrir" };
  const DESCR = {
    video: "Vídeo", youtube: "Vídeo do YouTube", audio: "Áudio", pdf: "PDF", form: "Formulário",
    doc: "Documento", slides: "Apresentação", planilha: "Planilha", imagem: "Imagem", link: "Atalho", outro: "Arquivo", pasta: "Pasta",
  };

  /* ------------------------------------------------------------ índice */
  const ehPeriodo = (nome) => /^\s*\d+\s*º?\s*per[ií]odo/i.test(nome);
  const numPeriodo = (nome) => (nome.match(/\d+/) || [""])[0];
  // tira o sufixo de turma do Drive: "Anatomia III-A" → "Anatomia III", "Biologia Celular - A" → "Biologia Celular"
  const nomeDisc = (nome) => nome.replace(/\s*-\s*A\s*$/, "").trim() || nome;

  const secoes = [];          // períodos e demais pastas de 1º nível
  const porId = new Map();    // id -> seção | disciplina | item
  const itens = [];

  function coletar(no, disc, secao, grupo) {
    for (const a of no.arquivos) {
      const it = Object.assign({}, a, { disc, secao, grupo, chave: a.id || a.url });
      itens.push(it);
      disc.itens.push(it);
      if (!porId.has("v:" + it.chave)) porId.set("v:" + it.chave, it);
    }
    for (const p of no.pastas) {
      const g = grupo ? grupo + " / " + p.nome : p.nome;
      if (p.privada) {
        const it = { id: p.id, chave: p.id, nome: p.nome, tipo: "pasta", url: "https://drive.google.com/drive/folders/" + p.id, data: "", disc, secao, grupo: grupo, privada: true };
        itens.push(it); disc.itens.push(it);
      } else coletar(p, disc, secao, g);
    }
  }

  for (const s of dados.raiz.pastas) {
    const secao = { tipo: "secao", id: s.id, nome: s.nome, periodo: ehPeriodo(s.nome), num: numPeriodo(s.nome), disciplinas: [], soltos: null, privada: s.privada };
    porId.set("s:" + s.id, secao);
    for (const d of s.pastas) {
      const disc = { tipo: "disc", id: d.id, nome: nomeDisc(d.nome), secao, itens: [], privada: d.privada };
      if (!d.privada) coletar(d, disc, secao, "");
      secao.disciplinas.push(disc);
      porId.set("d:" + d.id, disc);
    }
    if (s.arquivos.length) { // arquivos soltos na pasta do período
      const disc = { tipo: "disc", id: s.id + "-geral", nome: "Material geral", secao, itens: [] };
      coletar({ arquivos: s.arquivos, pastas: [] }, disc, secao, "");
      secao.disciplinas.unshift(disc);
      porId.set("d:" + disc.id, disc);
    }
    secoes.push(secao);
  }
  for (const a of dados.raiz.arquivos) { // arquivos na raiz: viram "Material geral" do acervo
    itens.push(Object.assign({}, a, { disc: null, secao: null, grupo: "", chave: a.id || a.url }));
  }
  secoes.sort((a, b) => (b.periodo - a.periodo) || ((+a.num || 0) - (+b.num || 0)));

  function contar(lista) {
    const c = { video: 0, pdf: 0, form: 0, outro: 0 };
    for (const it of lista) if (!it.privada) c[cat(it.tipo)]++;
    return c;
  }
  const totalSecao = (s) => s.disciplinas.reduce((n, d) => n + d.itens.length, 0);

  /* ------------------------------------------------------------ util */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const semAcento = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const plural = (n, k) => `${n} ${ROTULO[k][n === 1 ? 0 : 1]}`;
  const natural = (a, b) => a.localeCompare(b, "pt-BR", { numeric: true, sensitivity: "base" });

  function pilulas(c) {
    return ["video", "pdf", "form", "outro"].filter((k) => c[k])
      .map((k) => `<span class="pilula">${plural(c[k], k)}</span>`).join("");
  }

  function nomeSecao(s) { return s.periodo ? `${s.num}º período` : s.nome; }

  function embed(it) {
    const u = it.url || "";
    const id = it.id;
    if (it.tipo === "youtube") return `https://www.youtube-nocookie.com/embed/${id}`;
    if (it.tipo === "form") {
      const m = u.match(/forms\/d\/(e\/)?([\w-]+)/);
      return m ? `https://docs.google.com/forms/d/${m[1] || ""}${m[2]}/viewform?embedded=true` : u;
    }
    if (/docs\.google\.com\/document\//.test(u)) return `https://docs.google.com/document/d/${id}/preview`;
    if (/docs\.google\.com\/presentation\//.test(u)) return `https://docs.google.com/presentation/d/${id}/preview`;
    if (/docs\.google\.com\/spreadsheets\//.test(u)) return `https://docs.google.com/spreadsheets/d/${id}/preview`;
    if (/drive\.google\.com\/file\//.test(u)) return `https://drive.google.com/file/d/${id}/preview`;
    return null; // sem visualização embutida
  }

  function linkItem(it) {
    return it.privada || !embed(it) ? it.url : `#/v/${encodeURIComponent(it.chave)}`;
  }

  function linhaItem(it, destaque) {
    const k = cat(it.tipo);
    const externo = it.privada || !embed(it);
    const ico = it.tipo === "pasta" ? ICONES.pasta : ICONES[k];
    const nome = destaque ? destacar(it.nome, destaque) : esc(it.nome);
    const onde = [];
    if (destaque && it.disc) onde.push(esc(it.disc.nome), esc(nomeSecao(it.secao)));
    if (destaque && it.grupo) onde.push(esc(it.grupo));
    onde.push(DESCR[it.tipo] || "Arquivo");
    if (it.data) onde.push("enviado em " + esc(it.data));
    const acao = it.privada ? "Abrir no Drive ↗" : externo ? "Abrir ↗" : ACAO[k];
    return `<li class="item t-${esc(it.tipo)}"><a href="${esc(linkItem(it))}"${externo ? ' target="_blank" rel="noopener"' : ""}>
      <span class="ico">${ico}</span>
      <span><span class="tit">${nome}</span><br><span class="meta">${onde.join(" · ")}</span></span>
      <span class="acao">${acao}</span></a></li>`;
  }

  function destacar(texto, termos) {
    let html = esc(texto);
    const base = semAcento(texto);
    // marca os trechos que batem, preservando acentos do original
    const marcas = [];
    for (const t of termos) {
      let i = base.indexOf(t);
      while (t && i >= 0) { marcas.push([i, i + t.length]); i = base.indexOf(t, i + t.length); }
    }
    if (!marcas.length) return html;
    marcas.sort((a, b) => a[0] - b[0]);
    let out = "", pos = 0;
    for (const [a, b] of marcas) {
      if (a < pos) continue;
      out += esc(texto.slice(pos, a)) + "<mark>" + esc(texto.slice(a, b)) + "</mark>";
      pos = b;
    }
    return out + esc(texto.slice(pos));
  }

  function trilha(partes) {
    return `<p class="trilha">${partes.map(([t, h]) => h ? `<a href="${h}">${esc(t)}</a>` : esc(t)).join("<span>/</span>")}</p>`;
  }

  /* ------------------------------------------------------------ régua */
  function montarRegua(atual) {
    const per = secoes.filter((s) => s.periodo);
    const outras = secoes.filter((s) => !s.periodo);
    const li = (s) => {
      const n = totalSecao(s);
      const sub = n ? plural(n, "outro").replace(/outros?/, n === 1 ? "item" : "itens") : "sem material";
      return `<li><a href="#/p/${s.id}" class="${n ? "tem" : ""}"${atual === s ? ' aria-current="page"' : ""}>
        <span class="num">${esc(s.num)}</span><span class="rot">${s.num}º período<small>${sub}</small></span></a></li>`;
    };
    regua.innerHTML = `<ol>${per.map(li).join("")}</ol>` +
      (outras.length ? `<div class="extra">${outras.map((s) => `<a href="#/p/${s.id}"${atual === s ? ' aria-current="page"' : ""}>${esc(s.nome)}</a>`).join("")}</div>` : "");
    const ativo = regua.querySelector('[aria-current="page"]');
    if (ativo && window.matchMedia("(max-width: 760px)").matches) ativo.scrollIntoView({ inline: "center", block: "nearest" });
  }

  /* ------------------------------------------------------------ telas */
  function telaInicio() {
    const c = contar(itens);
    const comMaterial = [];
    for (const s of secoes) for (const d of s.disciplinas) if (d.itens.length && !d.privada) comMaterial.push(d);
    document.title = "Acervo da Monitoria · Medicina UFF";
    return `
      <h1>Material da monitoria, do 1º ao 12º período</h1>
      <p class="lead">Escolha o período na régua ao lado para ver as disciplinas. Vídeos, PDFs e formulários abrem aqui mesmo, sem baixar nada.</p>
      <ul class="numeros">
        <li><b>${c.video}</b>${ROTULO.video[c.video === 1 ? 0 : 1]}</li>
        <li><b>${c.pdf}</b>${ROTULO.pdf[c.pdf === 1 ? 0 : 1]}</li>
        <li><b>${c.form}</b>${ROTULO.form[c.form === 1 ? 0 : 1]}</li>
        <li><b>${comMaterial.length}</b>${comMaterial.length === 1 ? "disciplina com material" : "disciplinas com material"}</li>
      </ul>
      <h2>Disciplinas com material</h2>
      ${comMaterial.length ? `<ul class="disciplinas">${comMaterial.map((d) => linhaDisc(d, true)).join("")}</ul>`
        : '<div class="vazio"><p>Ainda não há material publicado.</p></div>'}`;
  }

  function linhaDisc(d, comPeriodo) {
    if (d.privada) {
      return `<li><a href="https://drive.google.com/drive/folders/${esc(d.id)}" target="_blank" rel="noopener">
        <span class="nome">${esc(d.nome)}</span><span class="cont"><span class="pilula">abrir no Drive ↗</span></span></a></li>`;
    }
    const c = contar(d.itens);
    const vazia = !d.itens.length;
    return `<li class="${vazia ? "vazia" : ""}"><a href="#/d/${esc(d.id)}">
      <span class="nome">${esc(d.nome)}${comPeriodo && d.secao.periodo ? `<span class="per">${esc(nomeSecao(d.secao))}</span>` : ""}</span>
      <span class="cont">${vazia ? "ainda sem material" : pilulas(c)}</span></a></li>`;
  }

  function telaSecao(s) {
    document.title = `${nomeSecao(s)} · Acervo da Monitoria`;
    const titulo = s.periodo ? `<span class="grande">${esc(s.num)}º</span>período` : esc(s.nome);
    const n = totalSecao(s);
    const lead = s.periodo
      ? (n ? `${s.disciplinas.length} disciplinas; as que estão em cinza ainda não têm material.` : "Nenhuma disciplina deste período tem material ainda.")
      : "Pastas mantidas por outros estudantes. Elas abrem no Google Drive e podem pedir acesso.";
    return `${trilha([["Início", "#/"], [nomeSecao(s)]])}
      <h1>${titulo}</h1><p class="lead">${lead}</p>
      ${s.disciplinas.length ? `<ul class="disciplinas">${s.disciplinas.map((d) => linhaDisc(d)).join("")}</ul>` : '<div class="vazio"><p>Esta pasta está vazia.</p></div>'}`;
  }

  let filtroAtual = "todos";

  function telaDisc(d) {
    document.title = `${d.nome} · Acervo da Monitoria`;
    const c = contar(d.itens);
    const disponiveis = ["video", "pdf", "form", "outro"].filter((k) => c[k]);
    if (filtroAtual !== "todos" && !c[filtroAtual]) filtroAtual = "todos";
    const visiveis = d.itens.filter((it) => filtroAtual === "todos" || cat(it.tipo) === filtroAtual);

    // agrupa pelo caminho dentro da disciplina (ex.: 2026, 2025); anos mais recentes primeiro
    const grupos = new Map();
    for (const it of visiveis) {
      const g = it.grupo || "";
      if (!grupos.has(g)) grupos.set(g, []);
      grupos.get(g).push(it);
    }
    const ordem = [...grupos.keys()].sort((a, b) => {
      const ya = /^\d{4}/.test(a), yb = /^\d{4}/.test(b);
      if (ya && yb) return natural(b, a);
      if (!a) return -1; if (!b) return 1;
      return natural(a, b);
    });

    const filtros = disponiveis.length > 1
      ? `<div class="filtros" role="group" aria-label="Filtrar por tipo">
          <button type="button" data-filtro="todos" aria-pressed="${filtroAtual === "todos"}">Tudo (${d.itens.length})</button>
          ${disponiveis.map((k) => `<button type="button" data-filtro="${k}" aria-pressed="${filtroAtual === k}">${ROTULO[k][1][0].toUpperCase() + ROTULO[k][1].slice(1)} (${c[k]})</button>`).join("")}
        </div>` : "";

    const corpo = d.itens.length
      ? ordem.map((g) => `${g ? `<h3>${esc(g)}</h3>` : ""}<ul class="itens">${grupos.get(g).map((it) => linhaItem(it)).join("")}</ul>`).join("")
      : `<div class="vazio"><p>Ainda não há material desta disciplina.</p><p>Tem resumo, questões ou vídeo desta disciplina? <a href="${ENVIAR}" target="_blank" rel="noopener">Envie seu material</a> para a monitoria.</p></div>`;

    return `${trilha([["Início", "#/"], [nomeSecao(d.secao), `#/p/${d.secao.id}`], [d.nome]])}
      <h1>${esc(d.nome)}</h1>
      ${d.itens.length ? `<p class="lead">${pilulas(c)}</p>` : ""}
      ${filtros}${corpo}`;
  }

  function telaItem(it) {
    document.title = `${it.nome} · Acervo da Monitoria`;
    const url = embed(it);
    const k = cat(it.tipo);
    const irmaos = it.disc ? it.disc.itens.filter((x) => !x.privada && embed(x)) : [];
    const i = irmaos.indexOf(it);
    const ant = i > 0 ? irmaos[i - 1] : null, prox = i >= 0 && i < irmaos.length - 1 ? irmaos[i + 1] : null;
    const partes = [["Início", "#/"]];
    if (it.secao) partes.push([nomeSecao(it.secao), `#/p/${it.secao.id}`]);
    if (it.disc) partes.push([it.disc.nome, `#/d/${it.disc.id}`]);
    if (it.grupo) partes.push([it.grupo]);
    const permite = k === "form" ? "" : ' allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen';
    return `${trilha(partes)}
      <div class="leitor-topo">
        <h1>${esc(it.nome)}</h1>
        <div class="botoes">
          <a class="botao" href="${esc(k === "form" ? it.url.replace(/\/edit.*$/, "/viewform") : it.url)}" target="_blank" rel="noopener">Abrir no ${it.tipo === "youtube" ? "YouTube" : k === "form" ? "Google Forms" : "Drive"} ↗</a>
        </div>
      </div>
      ${k === "form" ? `<p class="aviso">Se aparecer uma tela de login em vez das perguntas, <a href="${esc(it.url.replace(/\/edit.*$/, "/viewform"))}" target="_blank" rel="noopener">abra o formulário em uma nova aba</a> e entre com sua conta Google.</p>` : ""}
      <div class="moldura ${k === "video" && it.tipo !== "audio" ? "video" : ""}">
        <iframe src="${esc(url)}" title="${esc(it.nome)}" loading="lazy"${permite}></iframe>
      </div>
      <nav class="vizinhos" aria-label="Outros materiais da disciplina">
        ${ant ? `<a href="#/v/${encodeURIComponent(ant.chave)}">← ${esc(ant.nome)}</a>` : ""}
        ${prox ? `<a class="dir" href="#/v/${encodeURIComponent(prox.chave)}">${esc(prox.nome)} →</a>` : ""}
      </nav>`;
  }

  function telaBusca(q) {
    document.title = `Busca: ${q} · Acervo da Monitoria`;
    const termos = semAcento(q).split(/\s+/).filter(Boolean);
    const achados = itens.filter((it) => {
      const alvo = semAcento([it.nome, it.disc?.nome, it.secao ? nomeSecao(it.secao) : "", it.grupo].join(" "));
      return termos.every((t) => alvo.includes(t));
    });
    const discs = [];
    for (const s of secoes) for (const d of s.disciplinas) {
      const alvo = semAcento(d.nome + " " + nomeSecao(s));
      if (termos.every((t) => alvo.includes(t))) discs.push(d);
    }
    const achLivros = achaLivros(termos);
    return `${trilha([["Início", "#/"], ["Busca"]])}
      <h1>Busca por “${esc(q)}”</h1>
      ${discs.length ? `<h2>Disciplinas</h2><ul class="disciplinas">${discs.map((d) => linhaDisc(d, true)).join("")}</ul>` : ""}
      ${achLivros.length ? `<h2>Livros</h2><ul class="itens">${achLivros.map((l) => linhaLivro(l, termos)).join("")}</ul>` : ""}
      <h2>Materiais</h2>
      ${achados.length ? `<ul class="itens">${achados.map((it) => linhaItem(it, termos)).join("")}</ul>`
        : '<div class="vazio"><p>Nenhum material com esses termos.</p><p>Tente uma palavra só, o nome da disciplina ou o nome do monitor.</p></div>'}`;
  }

  /* ------------------------------------------------------------ livros
     Só nome, pasta e link do Drive: o site não abre nem mostra o conteúdo. */
  const livros = (window.LIVROS && window.LIVROS.livros) || [];
  const pastasLivros = [...new Set(livros.map((l) => l.pasta).filter(Boolean))].sort(natural);
  let pastaLivro = "todas";

  function achaLivros(termos) {
    return livros.filter((l) => {
      const alvo = semAcento(l.nome + " " + l.pasta);
      return termos.every((t) => alvo.includes(t));
    });
  }

  function linhaLivro(l, termos) {
    const ico = l.pastaPrivada ? ICONES.pasta : ICONES.pdf;
    const nome = termos && termos.length ? destacar(l.nome, termos) : esc(l.nome);
    return `<li class="item"><a href="${esc(l.url)}" target="_blank" rel="noopener">
      <span class="ico">${ico}</span>
      <span><span class="tit">${nome}</span><br><span class="meta">${esc(l.pasta || "Livros")}</span></span>
      <span class="acao">Abrir no Drive ↗</span></a></li>`;
  }

  function listaLivros(q) {
    const termos = semAcento(q).split(/\s+/).filter(Boolean);
    const achados = achaLivros(termos).filter((l) => pastaLivro === "todas" || l.pasta === pastaLivro);
    const n = achados.length;
    return `<p class="meta" aria-live="polite">${n} ${n === 1 ? "arquivo" : "arquivos"}</p>` +
      (n ? `<ul class="itens">${achados.map((l) => linhaLivro(l, termos)).join("")}</ul>`
        : '<div class="vazio"><p>Nenhum livro com esses termos.</p><p>Tente uma palavra só, o autor ou a matéria.</p></div>');
  }

  function telaLivros() {
    document.title = "Livros · Acervo da Monitoria";
    if (!livros.length) return `${trilha([["Início", "#/"], ["Livros"]])}<h1>Livros</h1><div class="vazio"><p>A lista de livros ainda não foi gerada.</p></div>`;
    const filtros = `<div class="filtros" role="group" aria-label="Filtrar por matéria">
      <button type="button" data-pasta="todas" aria-pressed="${pastaLivro === "todas"}">Todas (${livros.length})</button>
      ${pastasLivros.map((p) => `<button type="button" data-pasta="${esc(p)}" aria-pressed="${pastaLivro === p}">${esc(p)} (${livros.filter((l) => l.pasta === p).length})</button>`).join("")}
    </div>`;
    return `${trilha([["Início", "#/"], ["Livros"]])}
      <h1>Livros</h1>
      <p class="lead">Pesquise pelo nome do livro, autor ou matéria. Os arquivos abrem no Google Drive.</p>
      <label for="campo-livros" class="sr">Pesquisar livros</label>
      <input id="campo-livros" class="campo-livros" type="search" placeholder="Ex.: Guyton, Netter, farmacologia" autocomplete="off">
      ${filtros}
      <div id="lista-livros">${listaLivros("")}</div>
      <p class="meta"><a href="${esc(window.LIVROS.pasta)}" target="_blank" rel="noopener">Abrir a pasta inteira no Drive ↗</a></p>`;
  }

  main.addEventListener("input", (e) => {
    if (e.target.id !== "campo-livros") return;
    document.getElementById("lista-livros").innerHTML = listaLivros(e.target.value);
  });
  main.addEventListener("click", (e) => {
    const b = e.target.closest("[data-pasta]");
    if (!b) return;
    pastaLivro = b.dataset.pasta;
    main.querySelectorAll("[data-pasta]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    document.getElementById("lista-livros").innerHTML = listaLivros(document.getElementById("campo-livros").value);
  });

  function telaNaoAchou() {
    return `<div class="vazio"><p>Este link não leva a nenhum material do acervo. Ele pode ter sido removido ou renomeado no Drive.</p><p><a href="#/">Voltar ao início</a></p></div>`;
  }

  /* ------------------------------------------------------------ rotas */
  function rotear() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const [r, ...resto] = h.split("/");
    const arg = resto.join("/");
    let html, secaoAtual = null;
    if (!r) html = telaInicio();
    else if (r === "p" && porId.has("s:" + arg)) { secaoAtual = porId.get("s:" + arg); html = telaSecao(secaoAtual); }
    else if (r === "d" && porId.has("d:" + arg)) { const d = porId.get("d:" + arg); secaoAtual = d.secao; html = telaDisc(d); }
    else if (r === "v" && porId.has("v:" + arg)) { const it = porId.get("v:" + arg); secaoAtual = it.secao; html = telaItem(it); }
    else if (r === "busca" && arg.trim()) { html = telaBusca(arg.trim()); }
    else if (r === "livros") { html = telaLivros(); }
    else html = telaNaoAchou();
    if (r !== "busca" && document.activeElement !== campoBusca) campoBusca.value = "";
    if (r !== "d") filtroAtual = "todos";
    main.innerHTML = html;
    main.classList.remove("entra"); void main.offsetWidth; main.classList.add("entra");
    montarRegua(secaoAtual);
    const ll = document.querySelector(".livros-link");
    if (ll) { if (r === "livros") ll.setAttribute("aria-current", "page"); else ll.removeAttribute("aria-current"); }
    if (r !== "busca") { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
  }

  main.addEventListener("click", (e) => {
    const b = e.target.closest("[data-filtro]");
    if (!b) return;
    filtroAtual = b.dataset.filtro;
    const y = window.scrollY;
    rotear();
    window.scrollTo(0, y);
    const novo = main.querySelector(`[data-filtro="${filtroAtual}"]`);
    if (novo) novo.focus();
  });

  let espera;
  campoBusca.addEventListener("input", () => {
    clearTimeout(espera);
    espera = setTimeout(() => {
      const q = campoBusca.value.trim();
      location.hash = q ? "#/busca/" + encodeURIComponent(q) : "#/";
    }, 220);
  });
  document.getElementById("form-busca").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = campoBusca.value.trim();
    if (q) location.hash = "#/busca/" + encodeURIComponent(q);
  });

  const quando = new Date(dados.atualizado);
  document.getElementById("atualizado").textContent = "Acervo atualizado em " +
    quando.toLocaleDateString("pt-BR", { day: "numeric", month: "long", year: "numeric" }) + ".";

  window.addEventListener("hashchange", rotear);
  rotear();
})();
