# Acervo da Monitoria – Medicina UFF

Site com os vídeos, PDFs e formulários da monitoria, organizado por período e
disciplina. O conteúdo vem da pasta do Google Drive da monitoria.

## Abrir no computador
Dê dois cliques em `site/index.html`.

## Atualizar depois de mexer no Drive
- Não precisa fazer nada: o site lê o Drive todo dia.
- Para ver na hora o que entrou e saiu, peça ao Claude: "atualize o acervo".

## Regras para a pasta do Drive
- A pasta principal precisa estar em **Compartilhar → Qualquer pessoa com o link → Leitor**. Arquivos novos herdam isso.
- Estrutura: `Nº Período / Disciplina / (ano ou tema) / arquivos`. Subpastas viram seções dentro da disciplina.
- Formulários: coloque o Google Form dentro da pasta e, nas configurações do Form, **desmarque "Restringir a usuários da UFF"** (ou similar) se quiser que abra embutido para todos.
- Vídeos grandes podem levar alguns minutos para o Drive liberar a prévia.
- Links de fora do Drive (YouTube): copie `extras.exemplo.json` para `extras.json` e preencha.

## Site na internet
- Fica no GitHub Pages e se atualiza sozinho todo dia às 6 h, lendo o Drive.
- Para atualizar na hora: no GitHub, aba **Actions → Publicar → Run workflow** (ou peça ao Claude).
