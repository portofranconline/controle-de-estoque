// Checklist de serviço: aferição por bomba e bico (com giro em 360°), papel filtrante e visitas do técnico.
// Usa as variáveis e funções do checklist-servico.html (S, api, token, AUTH, LS, K, esc, uuid, toast, estado, render, carregaDia, agora, mudaAba).
const TEC = {afs: null, man: null, calMes: null, pump: null, bico: null, rot: 1, form: {}, laudo: null};
const FRAMES = 36;
const ITENS_AFERICAO = ["Equipamento de combate a incêndio", "Utilização de EPI's", "Rápido - 20 L", "Lenta - 20 L",
  "Plano de selagem - lacres cabeça bomba", "Plano de selagem - lacres bloco", "Iluminação do dispositivo (lâmpada cabeça bomba)",
  "Dispositivo medidor - vazamento bloco", "Dispositivo medidor - vazamento flexível", "Vazamento - mangueira", "Vazamento - bico", "Necessidade de calibragem"];

/* bombas 11 a 20: 11, 13, 15, 17 e 19 são S500; as demais S10. Cada bomba tem 2 bicos (ajustável em Papel filtrante) */
function bombasPadrao(){ return [11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map(n => ({nome: "Bomba " + n, produto: [11, 13, 15, 17, 19].includes(n) ? "S500" : "S10", bicos: 2})); }
function normBombas(lista){
  if (!Array.isArray(lista) || !lista.length) return bombasPadrao();
  return lista.map(x => typeof x === "string" ? {nome: x, produto: "", bicos: 2} : {nome: x.nome, produto: x.produto || "", bicos: x.bicos || 2});
}
const bicosDe = b => Array.from({length: b.bicos || 2}, (_, i) => i + 1);
const pad = n => String(n).padStart(2, "0");
function agendaPapel(){ return (S.agenda && Array.isArray(S.agenda.papel)) ? S.agenda.papel : []; }
/* itens que aparecem sozinhos no checklist: papel no dia marcado e aferição todo dia */
function autoItens(){
  const out = [];
  if (agendaPapel().includes(S.dia)) out.push({id: "papel", texto: "🔧 Trocar papel filtrante", auto: true});
  out.push({id: "afericao", texto: "📏 Aferição das bombas", auto: true, abre: true});
  return out;
}

/* ---------- fotos (bucket privado "servico"; o caminho começa pelo código da filial) ---------- */
function comprime(file){
  return new Promise((ok, no) => {
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
      c.toBlob(b => b ? ok(b) : no(new Error("Não consegui preparar a foto.")), "image/jpeg", 0.82);
    };
    img.onerror = () => no(new Error("Não consegui ler a foto."));
    img.src = u;
  });
}
async function enviaFoto(file, pasta){
  const blob = await comprime(file), path = S.filial + "/" + pasta + "/" + uuid() + ".jpg";
  const r = await fetch(AUTH.url + "/storage/v1/object/servico/" + path, {method: "POST", headers: {apikey: AUTH.key, Authorization: "Bearer " + await token(), "Content-Type": "image/jpeg"}, body: blob});
  if (!r.ok) throw new Error("Foto não enviada (erro " + r.status + "). Confira se o SQL 13 foi rodado.");
  return path;
}
async function urlFoto(path){
  const r = await fetch(AUTH.url + "/storage/v1/object/sign/servico/" + path, {method: "POST", headers: {apikey: AUTH.key, Authorization: "Bearer " + await token(), "Content-Type": "application/json"}, body: JSON.stringify({expiresIn: 3600})});
  const j = await r.json().catch(() => ({})); return j.signedURL ? AUTH.url + "/storage/v1" + j.signedURL : "";
}

/* ---------- dados: aferições e visitas ---------- */
async function garantirTec(){
  if (TEC.afs === null) { TEC.afs = []; try { TEC.afs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=200") || []; render(); } catch (e) { toast("Não consegui ler as aferições: " + e.message); } }
  if (TEC.man === null) { TEC.man = []; try { TEC.man = await api("GET", "/rest/v1/sv_manutencoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=100") || []; render(); } catch (e) { toast("Não consegui ler as visitas: " + e.message); } }
}
/* registro mais recente de uma bomba+bico (lista vem do mais novo para o mais antigo) */
function ultimoBico(nome, bico){
  for (const a of (TEC.afs || [])) for (const b of a.bombas) if (b.bomba === nome && b.bico === bico) return {a, b};
  return null;
}
const reparoAberto = (nome, bico) => { const u = ultimoBico(nome, bico); return !!(u && u.b.reparo); };

/* ---------- aferição: bombas → 360° → bico → formulário → laudo ---------- */
function abreAfericao(){ TEC.pump = null; S.aba = "afericao"; render(); window.scrollTo(0, 0); }
function viewAferCarros(){
  garantirTec();
  return `<div class="card"><h2>📏 Aferição das bombas</h2><p class="meta">Toque na bomba para ver em 360° e escolher o bico aferido. Bico com ⚠️ está para reparo.</p>
    <div class="grade-bombas">${S.bombas.map((b, i) => { const ab = bicosDe(b).some(n => reparoAberto(b.nome, n));
      return `<button class="bomba-btn ${ab ? "alerta" : ""}" onclick="abreBomba(${i})"><b>${esc(b.nome)}</b><span>${esc(b.produto)}</span>${ab ? "<em>⚠️ reparo</em>" : ""}</button>`; }).join("")}</div></div>`;
}
function abreBomba(i){ TEC.pump = i; TEC.rot = 1; S.aba = "bomba"; render(); window.scrollTo(0, 0); }
function giraPara(r){
  TEC.rot = ((r - 1) % FRAMES + FRAMES) % FRAMES + 1;
  const img = document.getElementById("giroImg"), sl = document.getElementById("giroSl");
  if (img) img.src = "bombas/360/f" + pad(TEC.rot) + ".webp";
  if (sl) sl.value = TEC.rot;
}
let arrasto = null;
function giroDown(e){ arrasto = {x: e.clientX, r: TEC.rot}; }
function giroMove(e){ if (!arrasto) return; giraPara(arrasto.r + Math.round((e.clientX - arrasto.x) / 12)); }
function giroUp(){ arrasto = null; }
function viewBomba(){
  const b = S.bombas[TEC.pump]; if (!b) return viewAferCarros();
  return `<div class="card"><h2>${esc(b.nome)} · ${esc(b.produto)}</h2>
    <div class="giro" onpointerdown="giroDown(event)" onpointermove="giroMove(event)" onpointerup="giroUp()" onpointerleave="giroUp()">
      <img id="giroImg" src="bombas/360/f${pad(TEC.rot)}.webp" alt="${esc(b.nome)} em 360°" draggable="false"></div>
    <input id="giroSl" type="range" min="1" max="${FRAMES}" value="${TEC.rot}" class="inp" oninput="giraPara(+this.value)">
    <p class="meta">Arraste a imagem ou use a barra para girar a bomba.</p>
    <div class="bicos">${bicosDe(b).map(n => { const ab = reparoAberto(b.nome, n); return `<button class="t ${ab ? "f" : ""}" onclick="abreBico(${n})">Bico ${n}${ab ? " ⚠️" : ""}</button>`; }).join("")}</div>
    <button class="btn sec" onclick="abreAfericao()">← Voltar às bombas</button></div>`;
}
function abreBico(n){ TEC.bico = n; TEC.form = {itens: {}, fotos: [], obs: ""}; S.aba = "bico"; render(); window.scrollTo(0, 0); }
function marcaItem(i, s){ TEC.form.itens[i] = s; render(); }
function viewBico(){
  const b = S.bombas[TEC.pump], f = TEC.form;
  return `<div class="card"><h2>${esc(b.nome)} · Bico ${TEC.bico}</h2>
    <p class="meta">Marque cada item do papel. Se algum estiver fora, o bico fica para reparo e precisa de foto.</p>
    <label class="f">Quem está fazendo<input id="afNome" class="inp" value="${esc(LS.get(K.nome, ""))}"></label></div>
    <div class="card">${ITENS_AFERICAO.map((t, i) => `<div class="item2"><div class="nome">${esc(t)}</div>
      <div class="seg"><button class="${f.itens[i] === "ok" ? "on ok" : ""}" onclick="marcaItem(${i}, 'ok')">OK</button><button class="${f.itens[i] === "nok" ? "on nok" : ""}" onclick="marcaItem(${i}, 'nok')">Fora</button></div></div>`).join("")}</div>
    <div class="card"><label class="f">Observação<textarea class="inp" rows="3" oninput="TEC.form.obs = this.value">${esc(f.obs)}</textarea></label>
      <label class="f">Fotos (obrigatórias se algum item estiver fora)<input type="file" accept="image/*" multiple class="inp" onchange="TEC.form.fotos = [...this.files]"></label>
      <button class="btn" onclick="salvaBico()">📄 Salvar aferição e gerar laudo</button>
      <button class="btn sec" onclick="abreBomba(TEC.pump)">Cancelar</button></div>`;
}
async function salvaBico(){
  const f = TEC.form, b = S.bombas[TEC.pump], nome = (document.getElementById("afNome").value || "").trim();
  if (!nome) return toast("Digite quem está fazendo.");
  const itens = ITENS_AFERICAO.map((t, i) => ({nome: t, status: f.itens[i] || ""}));
  if (itens.some(x => !x.status)) return toast("Marque OK ou Fora em todos os itens.");
  const reparo = itens.some(x => x.status === "nok");
  if (reparo && !(f.fotos || []).length) return toast("Há item fora: tire pelo menos uma foto.");
  LS.set(K.nome, nome);
  try {
    const fotos = []; for (const x of (f.fotos || [])) fotos.push(await enviaFoto(x, "afericao"));
    const reg = {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "", bombas: [{bomba: b.nome, bico: TEC.bico, produto: b.produto, itens, reparo, obs: (f.obs || "").trim(), fotos}]};
    await api("POST", "/rest/v1/sv_afericoes", reg, {prefer: "return=minimal"});
    await api("POST", "/rest/v1/sv_marcacoes", {id: uuid(), filial: S.filial, dia: S.dia, item_id: "afericao", acao: "feito", nome, hora_br: agora()}, {prefer: "return=minimal"});
    TEC.afs = null; TEC.form = {}; await carregaDia(); await abreLaudo(reg.id, reg);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- laudo: tela e PDF ---------- */
async function abreLaudo(id, af){
  try {
    if (!af) { const r = await api("GET", "/rest/v1/sv_afericoes?select=*&id=eq." + id); af = r && r[0]; }
    if (!af) return toast("Laudo não encontrado.");
    const urls = {};
    for (const b of af.bombas) for (const p of b.fotos) urls[p] = await urlFoto(p);
    TEC.laudo = {af, urls}; S.aba = "laudo"; render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não consegui abrir o laudo: " + e.message); }
}
function laudoCorpo(a, urls){
  return a.bombas.map(b => `<div class="reg"><b>${esc(b.bomba)} · Bico ${b.bico}</b> ${esc(b.produto)} ${b.reparo ? '<span class="tag pen">⚠️ PARA REPARO</span>' : '<span class="tag ok">sem reparo</span>'}
      <table class="tbl">${b.itens.map(x => `<tr><td>${esc(x.nome)}</td><td class="${x.status === "nok" ? "v" : ""}">${x.status === "nok" ? "FORA" : "OK"}</td></tr>`).join("")}</table>
      ${b.obs ? `<p>${esc(b.obs)}</p>` : ""}
      <div class="fotos">${b.fotos.map(p => `<figure><img src="${urls[p] || ""}" alt=""></figure>`).join("")}</div></div>`).join("")
    + `<p class="meta">${esc(a.dia)} · responsável: ${esc(a.nome)}</p>`;
}
function viewLaudo(){
  const L = TEC.laudo; if (!L) { S.aba = "afericao"; return viewAferCarros(); }
  return `<div class="card"><h2>📄 Laudo da aferição</h2>${laudoCorpo(L.af, L.urls)}
    <button class="btn" onclick="imprimeLaudo()">🖨️ Baixar laudo em PDF</button>
    <button class="btn sec" onclick="abreAfericao()">Voltar às bombas</button></div>`;
}
function imprimeLaudo(){
  const L = TEC.laudo; if (!L) return;
  const w = window.open("", "_blank");
  if (!w) return toast("O navegador bloqueou a janela. Permita pop-ups para baixar o PDF.");
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Laudo de aferição ${esc(L.af.dia)}</title>
    <style>body{font-family:Arial,sans-serif;margin:24px;color:#111}table.tbl{width:100%;border-collapse:collapse;margin:8px 0}td{border:1px solid #bbb;padding:5px;font-size:13px}.v{color:#b91c1c;font-weight:bold}.fotos img{width:220px;height:160px;object-fit:cover;border:1px solid #ccc;margin:4px}.tag{font-weight:bold}@media print{body{margin:12mm}}</style></head><body>
    <h1>Laudo de aferição das bombas · Posto Aldo</h1>${laudoCorpo(L.af, L.urls)}</body></html>`);
  w.document.close(); setTimeout(() => w.print(), 600);
}

/* ---------- papel filtrante: calendário e bombas ---------- */
async function salvaAgenda(){
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, agenda: S.agenda, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); }
  catch (e) { toast("Não foi possível salvar o calendário: " + e.message); }
}
async function tocaPapel(iso){
  const lista = agendaPapel().slice(), i = lista.indexOf(iso);
  if (i >= 0) lista.splice(i, 1); else lista.push(iso);
  S.agenda = Object.assign({}, S.agenda, {papel: lista.sort()});
  await salvaAgenda(); render();
}
function mudaMes(n){ const d = TEC.calMes; TEC.calMes = new Date(d.getFullYear(), d.getMonth() + n, 1); render(); }
function calendarioHTML(){
  if (!TEC.calMes) { const h = new Date(); TEC.calMes = new Date(h.getFullYear(), h.getMonth(), 1); }
  const m = TEC.calMes, ano = m.getFullYear(), mes = m.getMonth(), ini = new Date(ano, mes, 1).getDay(), dias = new Date(ano, mes + 1, 0).getDate();
  const marcados = agendaPapel(), cel = [];
  for (let i = 0; i < ini; i++) cel.push("<span></span>");
  for (let d = 1; d <= dias; d++) {
    const iso = ano + "-" + pad(mes + 1) + "-" + pad(d);
    cel.push(`<button class="dia ${marcados.includes(iso) ? "on" : ""} ${iso === S.dia ? "hoje" : ""}" onclick="tocaPapel('${iso}')">${d}</button>`);
  }
  return `<div class="cal-nav"><button class="btn sm" onclick="mudaMes(-1)">◀</button><b>${m.toLocaleDateString("pt-BR", {month: "long", year: "numeric"})}</b><button class="btn sm" onclick="mudaMes(1)">▶</button></div>
    <div class="cal">${["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(x => `<b class="dsem">${x}</b>`).join("")}${cel.join("")}</div>
    <p class="meta">Toque no dia da troca. Nesse dia o item aparece sozinho no checklist.</p>`;
}
function viewPapel(){
  return `<div class="card"><h2>🔧 Troca do papel filtrante</h2>${calendarioHTML()}</div>
  <div class="card"><h2>Bombas e bicos</h2><p class="meta">Uma bomba por linha: <b>nome; produto; número de bicos</b>. Ex.: Bomba 11; S500; 2</p>
    <textarea id="txtBombas" class="inp" rows="11">${esc(S.bombas.map(b => `${b.nome}; ${b.produto}; ${b.bicos}`).join("\n"))}</textarea>
    <button class="btn" onclick="salvaBombas()">💾 Salvar bombas</button></div>`;
}
async function salvaBombas(){
  const lista = document.getElementById("txtBombas").value.split("\n").map(s => s.trim()).filter(Boolean).map(l => {
    const p = l.split(";").map(x => x.trim());
    return {nome: p[0], produto: p[1] || "", bicos: Math.max(1, parseInt(p[2], 10) || 2)};
  }).filter(b => b.nome);
  if (!lista.length) return toast("Cadastre pelo menos uma bomba.");
  S.bombas = lista;
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, bombas: lista, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); toast("✅ Bombas salvas."); render(); }
  catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- visitas do técnico ---------- */
function viewTecnico(){
  garantirTec();
  const opts = S.bombas.flatMap(b => bicosDe(b).map(n => `<option>${esc(b.nome)} · Bico ${n}</option>`)).join("");
  return `<div class="card"><h2>🛠️ Registrar visita do técnico</h2>
    <p class="meta">Registre o que foi mexido no bico. Fica no histórico e não se apaga.</p>
    <label class="f">Data<input type="date" id="mData" class="inp" value="${S.dia}"></label>
    <label class="f">Técnico<input id="mTec" class="inp" placeholder="Nome do técnico"></label>
    <label class="f">Bomba e bico<select id="mBomba" class="inp">${opts}</select></label>
    <label class="f">O que foi feito / trocado / mexido<textarea id="mServ" class="inp" rows="4"></textarea></label>
    <label class="f">Fotos<input type="file" accept="image/*" multiple id="mFotos" class="inp"></label>
    <button class="btn" onclick="salvaManutencao()">💾 Salvar visita</button></div>
  <div class="card"><h2>Histórico de visitas</h2>
    ${TEC.man === null ? "<p class=\"meta\">Carregando…</p>" : TEC.man.length ? TEC.man.map(m => `<div class="reg"><b>${esc(m.dia)} ${esc(m.hora_br || "")}</b> · ${esc(m.tecnico)} · ${esc(m.bomba)}<div>${esc(m.servico)}</div></div>`).join("") : '<p class="meta">Nenhuma visita registrada.</p>'}</div>`;
}
async function salvaManutencao(){
  const tec = (document.getElementById("mTec").value || "").trim(), serv = (document.getElementById("mServ").value || "").trim();
  if (!tec || !serv) return toast("Preencha o técnico e o que foi feito.");
  const fs = [...(document.getElementById("mFotos").files || [])];
  try {
    const fotos = []; for (const f of fs) fotos.push(await enviaFoto(f, "manutencao"));
    await api("POST", "/rest/v1/sv_manutencoes", {id: uuid(), filial: S.filial, dia: document.getElementById("mData").value || S.dia, hora_br: agora(), tecnico: tec, bomba: document.getElementById("mBomba").value, servico: serv, fotos}, {prefer: "return=minimal"});
    TEC.man = null; toast("✅ Visita registrada."); render();
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}
