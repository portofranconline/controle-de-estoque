// Checklist de serviço: papel filtrante (calendário), aferição de bombas com laudo em PDF e visitas do técnico.
// Usa as variáveis e funções do checklist-servico.html (S, api, token, AUTH, LS, K, esc, uuid, toast, estado, render, carregaDia).
const TEC = {af: {}, afs: null, man: null, calMes: null, laudo: null};

function agendaPapel(){ return (S.agenda && Array.isArray(S.agenda.papel)) ? S.agenda.papel : []; }
/* itens que aparecem sozinhos no checklist: papel no dia marcado no calendário, e aferição todo dia */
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

/* ---------- papel filtrante: calendário ---------- */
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
    const iso = ano + "-" + String(mes + 1).padStart(2, "0") + "-" + String(d).padStart(2, "0");
    cel.push(`<button class="dia ${marcados.includes(iso) ? "on" : ""} ${iso === S.dia ? "hoje" : ""}" onclick="tocaPapel('${iso}')">${d}</button>`);
  }
  return `<div class="cal-nav"><button class="btn sm" onclick="mudaMes(-1)">◀</button><b>${m.toLocaleDateString("pt-BR", {month: "long", year: "numeric"})}</b><button class="btn sm" onclick="mudaMes(1)">▶</button></div>
    <div class="cal">${["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map(x => `<b class="dsem">${x}</b>`).join("")}${cel.join("")}</div>
    <p class="meta">Toque no dia da troca do papel filtrante. Nesse dia o item aparece sozinho no checklist.</p>`;
}
async function salvaBombas(){
  const lista = [...new Set(document.getElementById("txtBombas").value.split("\n").map(s => s.trim()).filter(Boolean))];
  S.bombas = lista;
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, bombas: lista, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); toast("✅ Bombas salvas."); render(); }
  catch (e) { toast("Não foi possível salvar: " + e.message); }
}
async function garantirTec(){
  if (TEC.afs === null) { TEC.afs = []; try { TEC.afs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=60") || []; render(); } catch (e) { toast("Não consegui ler as aferições: " + e.message); } }
  if (TEC.man === null) { TEC.man = []; try { TEC.man = await api("GET", "/rest/v1/sv_manutencoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=100") || []; render(); } catch (e) { toast("Não consegui ler as visitas: " + e.message); } }
}
function viewTec(){
  garantirTec();
  return `<div class="card"><h2>📅 Papel filtrante</h2>${calendarioHTML()}</div>
  <div class="card"><h2>💧 Bombas</h2><p class="meta">Uma bomba por linha. Elas aparecem na aferição e nas visitas do técnico.</p>
    <textarea id="txtBombas" class="inp" rows="6">${esc(S.bombas.join("\n"))}</textarea>
    <button class="btn" onclick="salvaBombas()">💾 Salvar bombas</button></div>
  <div class="card"><h2>📏 Aferições feitas</h2>
    ${TEC.afs === null || TEC.afs.length === 0 ? `<p class="meta">${TEC.afs === null ? "Carregando…" : "Nenhuma aferição ainda."}</p>` : TEC.afs.map(a => `<div class="reg"><b>${esc(a.dia)}</b> · ${esc(a.nome)} · ${a.bombas.some(b => b.vazamento) ? '<span class="tag pen">⚠️ vazamento</span>' : '<span class="tag ok">sem vazamento</span>'}
      <button class="btn sm" onclick="abreLaudo('${a.id}')">📄 Laudo</button></div>`).join("")}</div>`;
}

/* ---------- aferição de bombas ---------- */
function abreAfericao(){ TEC.af = {}; S.aba = "afericao"; render(); window.scrollTo(0, 0); }
function viewAfericao(){
  if (!S.bombas.length) return `<div class="card"><h2>📏 Aferição das bombas</h2><p class="meta">Cadastre as bombas em 🔧 Papel e aferição antes de começar.</p><button class="btn sec" onclick="mudaAba('tec')">Ir para as bombas</button></div>`;
  return `<div class="card"><h2>📏 Aferição das bombas</h2><p class="meta">Para cada bomba: o valor medido, a foto da bomba e se há vazamento (com foto).</p>
    <label class="f">Quem está fazendo<input id="afNome" class="inp" value="${esc(LS.get(K.nome, ""))}"></label></div>
    ${S.bombas.map((b, i) => { const a = TEC.af[i] || {}; return `<div class="card"><h2>${esc(b)}</h2>
      <label class="f">Valor medido<input class="inp" id="afv${i}" value="${esc(a.valor || "")}" onchange="TEC.af[${i}] = Object.assign(TEC.af[${i}] || {}, {valor: this.value})"></label>
      <label class="f">Foto da bomba<input type="file" accept="image/*" id="aff${i}" onchange="TEC.af[${i}] = Object.assign(TEC.af[${i}] || {}, {foto: this.files[0]})"></label>
      <div class="seg"><button class="${a.vaz === false ? "on" : ""}" onclick="TEC.af[${i}] = Object.assign(TEC.af[${i}] || {}, {vaz: false}); render()">Sem vazamento</button>
        <button class="${a.vaz === true ? "on" : ""}" onclick="TEC.af[${i}] = Object.assign(TEC.af[${i}] || {}, {vaz: true}); render()">⚠️ Há vazamento</button></div>
      ${a.vaz === true ? `<label class="f">Foto do vazamento (obrigatória)<input type="file" accept="image/*" id="afz${i}" onchange="TEC.af[${i}] = Object.assign(TEC.af[${i}] || {}, {fotoVaz: this.files[0]})"></label>` : ""}
    </div>`; }).join("")}
    <div class="card"><label class="f">Observação<textarea class="inp" id="afObs" rows="3"></textarea></label>
      <button class="btn" onclick="salvaAfericao()">📄 Salvar aferição e gerar laudo</button>
      <button class="btn sec" onclick="mudaAba('checklist')">Cancelar</button></div>`;
}
function leValoresAf(){ S.bombas.forEach((b, i) => { const v = document.getElementById("afv" + i), f = document.getElementById("aff" + i), z = document.getElementById("afz" + i); TEC.af[i] = Object.assign(TEC.af[i] || {}, {valor: v ? v.value : (TEC.af[i] || {}).valor, foto: f && f.files[0] ? f.files[0] : (TEC.af[i] || {}).foto, fotoVaz: z && z.files[0] ? z.files[0] : (TEC.af[i] || {}).fotoVaz}); }); }
async function salvaAfericao(){
  leValoresAf();
  const nome = (document.getElementById("afNome").value || "").trim();
  if (!nome) return toast("Digite quem está fazendo.");
  for (let i = 0; i < S.bombas.length; i++) {
    const a = TEC.af[i] || {};
    if (!a.foto) return toast("Falta a foto da bomba: " + S.bombas[i]);
    if (a.vaz === undefined) return toast("Marque se há vazamento em: " + S.bombas[i]);
    if (a.vaz && !a.fotoVaz) return toast("Falta a foto do vazamento em: " + S.bombas[i]);
  }
  LS.set(K.nome, nome);
  try {
    const bombas = [];
    for (let i = 0; i < S.bombas.length; i++) {
      const a = TEC.af[i], fotos = [{tipo: "bomba", path: await enviaFoto(a.foto, "afericao")}];
      if (a.vaz) fotos.push({tipo: "vazamento", path: await enviaFoto(a.fotoVaz, "afericao")});
      bombas.push({nome: S.bombas[i], valor: a.valor || "", vazamento: !!a.vaz, fotos});
    }
    const af = {id: uuid(), filial: S.filial, dia: S.dia, nome, bombas, obs: document.getElementById("afObs").value.trim()};
    await api("POST", "/rest/v1/sv_afericoes", af, {prefer: "return=minimal"});
    await api("POST", "/rest/v1/sv_marcacoes", {id: uuid(), filial: S.filial, dia: S.dia, item_id: "afericao", acao: "feito", nome, hora_br: agora()}, {prefer: "return=minimal"});
    TEC.af = {}; TEC.afs = null; await carregaDia(); await abreLaudo(af.id, af);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- laudo (tela e PDF) ---------- */
async function abreLaudo(id, af){
  try {
    if (!af) { const r = await api("GET", "/rest/v1/sv_afericoes?select=*&id=eq." + id); af = r && r[0]; }
    if (!af) return toast("Laudo não encontrado.");
    const urls = {};
    for (const b of af.bombas) for (const f of b.fotos) urls[f.path] = await urlFoto(f.path);
    TEC.laudo = {af, urls}; S.aba = "laudo"; render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não consegui abrir o laudo: " + e.message); }
}
function viewLaudo(){
  const L = TEC.laudo; if (!L) { S.aba = "checklist"; return viewChecklist(); }
  const a = L.af, vaz = a.bombas.filter(b => b.vazamento).length;
  return `<div class="card"><h2>📄 Laudo da aferição</h2>
    <p class="meta">${esc(a.dia)} · ${esc(a.nome)} · ${a.bombas.length} bombas · ${vaz ? `<b style="color:var(--bad)">${vaz} com vazamento</b>` : "sem vazamento"}</p>
    ${a.obs ? `<p>${esc(a.obs)}</p>` : ""}
    ${a.bombas.map(b => `<div class="reg"><b>${esc(b.nome)}</b> · valor ${esc(b.valor)} ${b.vazamento ? '<span class="tag pen">⚠️ VAZAMENTO</span>' : '<span class="tag ok">OK</span>'}
      <div class="fotos">${b.fotos.map(f => `<figure><img src="${L.urls[f.path] || ""}" alt=""><figcaption>${f.tipo === "vazamento" ? "Vazamento" : "Bomba"}</figcaption></figure>`).join("")}</div></div>`).join("")}
    <button class="btn" onclick="imprimeLaudo()">🖨️ Baixar laudo em PDF</button>
    <button class="btn sec" onclick="mudaAba('checklist')">Voltar ao checklist</button></div>`;
}
function imprimeLaudo(){
  const L = TEC.laudo; if (!L) return;
  const a = L.af, w = window.open("", "_blank");
  if (!w) return toast("O navegador bloqueou a janela. Permita pop-ups para baixar o PDF.");
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Laudo de aferição ${esc(a.dia)}</title>
    <style>body{font-family:Arial,sans-serif;margin:24px;color:#111}h1{font-size:20px;margin:0 0 4px}.m{color:#555;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:14px}td,th{border:1px solid #bbb;padding:6px;font-size:13px;text-align:left;vertical-align:top}.v{color:#b91c1c;font-weight:bold}.f{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}.f img{width:200px;height:150px;object-fit:cover;border:1px solid #ccc}@media print{body{margin:12mm}}</style></head><body>
    <h1>Laudo de aferição das bombas</h1><div class="m">Posto Aldo · ${esc(a.dia)} · responsável: ${esc(a.nome)}</div>
    ${a.obs ? `<p>${esc(a.obs)}</p>` : ""}
    <table><tr><th>Bomba</th><th>Valor medido</th><th>Situação</th><th>Fotos</th></tr>
    ${a.bombas.map(b => `<tr><td>${esc(b.nome)}</td><td>${esc(b.valor)}</td><td class="${b.vazamento ? "v" : ""}">${b.vazamento ? "VAZAMENTO" : "OK"}</td><td><div class="f">${b.fotos.map(f => `<img src="${L.urls[f.path] || ""}" alt="">`).join("")}</div></td></tr>`).join("")}
    </table></body></html>`);
  w.document.close(); setTimeout(() => w.print(), 600);
}

/* ---------- visitas do técnico ---------- */
function viewTecnico(){
  garantirTec();
  const opts = ["Geral", ...S.bombas].map(b => `<option>${esc(b)}</option>`).join("");
  return `<div class="card"><h2>🛠️ Registrar visita do técnico</h2>
    <p class="meta">Registre o que foi mexido. Fica no histórico para sempre.</p>
    <label class="f">Data<input type="date" id="mData" class="inp" value="${S.dia}"></label>
    <label class="f">Técnico<input id="mTec" class="inp" placeholder="Nome do técnico"></label>
    <label class="f">Bomba<select id="mBomba" class="inp">${opts}</select></label>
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
    const fotos = [];
    for (const f of fs) fotos.push(await enviaFoto(f, "manutencao"));
    const reg = {id: uuid(), filial: S.filial, dia: document.getElementById("mData").value || S.dia, hora_br: agora(), tecnico: tec, bomba: document.getElementById("mBomba").value, servico: serv, fotos};
    await api("POST", "/rest/v1/sv_manutencoes", reg, {prefer: "return=minimal"});
    TEC.man = null; toast("✅ Visita registrada."); render();
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}
