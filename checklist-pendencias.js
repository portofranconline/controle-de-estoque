/* pendências do checklist (tabela sv_pendencias, SQL 16):
   - reparo: bico que saiu do normal na aferição; aparece na área do técnico até ser arrumado;
   - aferir: bico sem aferição nos últimos 10 dias, ou marcado à mão (cliente, dúvida). */
const PEND_DIAS = 10;
TEC.pend = null; TEC.pendAf = null;
const encF = v => encodeURIComponent(v);

/* ---------- área do técnico: bombas para mexer ---------- */
const AFER_DIAS_OK = 5;
/* data da última aferição com relatório nos últimos 5 dias (null se não houver) */
function aferidaRecente(bomba, bico){
  const P = TEC.pendAf;
  if (!P || !P.pronto) return null;
  const d = P.feitos.get(bomba + "|" + bico);
  return d && d >= addDias(S.dia, -(AFER_DIAS_OK - 1)) ? d : null;
}
async function carregaPend(silencioso){
  if (!TEC.pend) TEC.pend = [];
  try {
    const todas = await api("GET", "/rest/v1/sv_pendencias?select=*&filial=eq." + encF(S.filial) + "&tipo=eq.reparo&order=criado_em.asc&limit=1000") || [];
    TEC.pend = todas.filter(p => !p.resolvida_em);
    TEC.pendBaixa = new Map();   // bico -> último dia em que foi arrumado
    for (const p of todas) if (p.resolvida_em) { const d = String(p.resolvida_em).slice(0, 10), k = p.bomba + "|" + p.bico; if (!TEC.pendBaixa.has(k) || d > TEC.pendBaixa.get(k)) TEC.pendBaixa.set(k, d); }
  } catch (e) { if (!silencioso) toast("Não consegui ler as bombas para mexer: " + e.message); }
  if (silencioso && typeof atualizaAvisos === "function") atualizaAvisos(); else render();
}
/* última leitura de cada bico nas aferições com relatório */
function leiturasAtuais(){
  const ult = new Map();
  for (const x of TEC.rels || []) for (const e of (x.f.lista || [])) {
    const k = e.bomba + "|" + e.bico, dia = x.f.dia || "", prev = ult.get(k);
    if (!prev || dia >= prev.dia) ult.set(k, {dia, e, quem: x.f.nome_frentista || "", fotosObs: x.f.fotos_obs || [], obsGeral: x.f.obs_geral || ""});
  }
  return ult;
}
/* fila do técnico: pendências abertas + bombas fora do normal na última aferição e ainda não arrumadas */
function filaTecnico(){
  const base = (TEC.pend || []).slice();
  if (!TEC.rels) return base;
  const ks = new Set(base.map(p => p.bomba + "|" + p.bico));
  for (const [k, u] of leiturasAtuais()) {
    if (!u.e.reparo || ks.has(k)) continue;
    const baixa = (TEC.pendBaixa || new Map()).get(k);
    if (baixa && baixa >= u.dia) continue;
    const [bomba, bico] = k.split("|");
    base.push({id: "v|" + k, virtual: true, tipo: "reparo", bomba, bico: +bico, dia: u.dia, motivos: u.e.motivos || [], quem: u.quem, ultima_visita: ""});
  }
  return base;
}
/* chamada ao gerar o aviso de reparo: uma pendência por bico (se já houver aberta, atualiza) */
async function criaPendReparo(bomba, bico, motivos, quem){
  const ja = await api("GET", "/rest/v1/sv_pendencias?select=id&filial=eq." + encF(S.filial) + "&tipo=eq.reparo&bomba=eq." + encF(bomba) + "&bico=eq." + bico + "&resolvida_em=is.null&limit=1") || [];
  if (ja.length) return api("PATCH", "/rest/v1/sv_pendencias?id=eq." + ja[0].id, {dia: S.dia, motivos, quem}, {prefer: "return=minimal"});
  return api("POST", "/rest/v1/sv_pendencias", {id: uuid(), filial: S.filial, dia: S.dia, tipo: "reparo", bomba, bico, motivos, quem}, {prefer: "return=minimal"});
}
function pendTecHTML(V){
  if (TEC.pend === null) return "";
  const lista = filaTecnico();
  if (!lista.length) return `<div class="card"><h2>🔧 Bombas para mexer</h2><p class="meta">${TEC.rels ? "Nenhuma bomba para mexer. ✅" : "Carregando as bombas…"}</p></div>`;
  const dec = V.dec || {};
  return `<div class="card" style="border:2px solid #dc2626"><h2>🔧 Bombas para mexer (${lista.length})</h2>
    <p class="meta">Arrume uma por uma. Toque na bomba: <b>✅ Está OK</b> (arrumada) ou <b>⏳ Não finalizou</b> (fica pendente para a próxima vinda, com a observação do que faltou).</p>
    ${lista.map(p => {
      const d = dec[p.id] || {}, ok = d.estado === "arrumado", pe = d.estado === "pendente";
      const ant = aferidaRecente(p.bomba, p.bico);
      return `<div style="border-top:1px solid #e2e8f0;padding:8px 0">
        <b>${esc(p.bomba)} · Bico ${p.bico}</b> <span class="meta">desde ${dataBr(p.dia)}</span>
        ${ant ? `<div style="color:#166534;font-weight:700;font-size:13px">✅ Já aferida em ${dataBr(ant)} (com relatório)</div>` : ""}
        <div class="meta">${esc((p.motivos || []).join(" · "))}</div>
        ${p.ultima_visita ? `<div class="meta">Última visita: ${esc(p.ultima_visita)}</div>` : ""}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">
          <button class="btn ${ok ? "" : "sec"}" style="margin:0;width:auto;${ok ? "background:#16a34a;color:#fff" : ""}" onclick="decidePend('${p.id}','arrumado')">✅ Está OK</button>
          <button class="btn ${pe ? "" : "sec"}" style="margin:0;width:auto;${pe ? "background:#d97706;color:#fff" : ""}" onclick="decidePend('${p.id}','pendente')">⏳ Não finalizou</button></div>
        ${d.estado ? `<textarea class="inp" rows="2" placeholder="${pe ? "O que fez e o que faltou (obrigatório)" : "O que foi feito (opcional)"}" oninput="setPendTxt('${p.id}', this.value)">${esc(d.texto || "")}</textarea>` : ""}
      </div>`;
    }).join("")}</div>`;
}
function decidePend(id, estado){ const V = visitaAtual(); V.dec = V.dec || {}; V.dec[id] = {...(V.dec[id] || {}), estado}; render(); }
function setPendTxt(id, t){ const V = visitaAtual(); V.dec = V.dec || {}; V.dec[id] = {...(V.dec[id] || {}), texto: t}; }

/* grava a visita: arrumadas saem da fila; as que ficaram pendentes continuam com a data da última visita */
async function salvaManutencao(){
  const V = visitaAtual(), tec = (V.tec || "").trim(), dia = V.dia || S.dia, dec = V.dec || {};
  let pend = filaTecnico();
  if (!tec) return toast("Digite o nome do técnico.");
  const sem = pend.find(p => !dec[p.id] || !dec[p.id].estado);
  if (sem) return toast("Falta decidir: " + sem.bomba + " · Bico " + sem.bico + " (arrumada ou fica pendente).");
  const semTxt = pend.find(p => dec[p.id].estado === "pendente" && !((dec[p.id].texto || "").trim()));
  if (semTxt) return toast("Escreva o que fez e o que faltou em " + semTxt.bomba + " · Bico " + semTxt.bico + ".");
  if (V.itens.some(x => !(x.servico || "").trim())) return toast("Descreva o que foi feito em cada bico marcado.");
  if (!pend.length && !V.itens.length) return toast("Nenhuma bomba para registrar.");
  if (!(TEC.form.ass || {}).tecnico) return toast("Falta a assinatura do técnico.");
  if (!V.lider) return toast("Escolha o líder que acompanhou a visita.");
  if (!(TEC.form.ass || {}).liderVis) return toast("Falta a assinatura do líder.");
  try {
    /* bombas da fila que ainda não estavam no banco entram agora (com a decisão) */
    for (let i = 0; i < pend.length; i++) if (pend[i].virtual) {
      const nid = uuid();
      await api("POST", "/rest/v1/sv_pendencias", {id: nid, filial: S.filial, dia: pend[i].dia, tipo: "reparo", bomba: pend[i].bomba, bico: pend[i].bico, motivos: pend[i].motivos || [], quem: pend[i].quem || ""}, {prefer: "return=minimal"});
      dec[nid] = dec[pend[i].id]; pend[i] = {...pend[i], id: nid, virtual: false};
    }
    const hora = agora();
    const fotos = []; for (const f of PEND.vis) fotos.push(await caminhoFoto(f, "manutencao"));
    const veeder = {};
    for (const c of VEEDER_COMB) {
      veeder[c] = {antes: [], depois: []};
      for (const f of PEND["v" + c + "I"]) veeder[c].antes.push(await caminhoFoto(f, "veeder"));
      for (const f of PEND["v" + c + "F"]) veeder[c].depois.push(await caminhoFoto(f, "veeder"));
    }
    const assinatura = TEC.form.ass.tecnico, assinaturaLider = TEC.form.ass.liderVis, lider = V.lider, obs = (V.obs || "").trim();
    /* bico marcado na grade que também está na fila: conta como arrumado com o texto da grade */
    const doGrade = k => V.itens.find(x => x.bomba === k.bomba && x.bico === k.bico);
    const linhas = pend.map(p => {
      const x = doGrade(p), d = dec[p.id];
      return x ? {bomba: p.bomba, bico: p.bico, estado: "arrumado", servico: x.servico.trim(), pend: p.id}
               : {bomba: p.bomba, bico: p.bico, estado: d.estado, servico: (d.texto || "").trim(), pend: p.id};
    });
    V.itens.filter(x => !pend.some(p => p.bomba === x.bomba && p.bico === x.bico))
      .forEach(x => linhas.push({bomba: x.bomba, bico: x.bico, estado: "arrumado", servico: x.servico.trim(), pend: null}));
    const rows = linhas.map(x => ({id: uuid(), filial: S.filial, dia, hora_br: hora, tecnico: tec, bomba: x.bomba + " · Bico " + x.bico,
      servico: x.estado === "pendente" ? "FICA PENDENTE" + (x.servico ? ": " + x.servico : "") : x.servico, fotos}));
    rows.forEach((r, i) => { if (!r.servico) r.servico = "Está OK"; });
    await api("POST", "/rest/v1/sv_manutencoes", rows, {prefer: "return=minimal"});
    for (const x of linhas) {
      if (!x.pend) continue;
      if (x.estado === "arrumado") await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + x.pend, {resolvida_em: new Date().toISOString(), resolvida_por: tec, resolvida_obs: x.servico}, {prefer: "return=minimal"});
      else await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + x.pend, {ultima_visita: dataBr(dia) + " por " + tec + (x.servico ? ": " + x.servico : "")}, {prefer: "return=minimal"});
    }
    /* bicos mexidos que não estavam na fila: viram arrumados e entram no relatório */
    for (const x of linhas.filter(y => !y.pend)) {
      const aberta = await api("GET", "/rest/v1/sv_pendencias?select=id&filial=eq." + encF(S.filial) + "&tipo=eq.reparo&bomba=eq." + encF(x.bomba) + "&bico=eq." + x.bico + "&resolvida_em=is.null&limit=1") || [];
      if (aberta.length) await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + aberta[0].id, {resolvida_em: new Date().toISOString(), resolvida_por: tec, resolvida_obs: x.servico}, {prefer: "return=minimal"});
    }
    const docId = uuid();
    const doc = linhas.map(({bomba, bico, estado, servico}) => ({bomba, bico, estado, servico}));
    await api("POST", "/rest/v1/sv_afericoes", {id: docId, filial: S.filial, dia, nome: tec, obs: "visita do técnico", bombas: [{tipo: "visita", dia, hora, tecnico: tec, linhas: doc, obs_geral: obs, fotos, veeder, assinatura, lider, assinatura_lider: assinaturaLider}]}, {prefer: "return=minimal"});
    const urls = {};
    for (const p of [...fotos, ...VEEDER_COMB.flatMap(c => [...veeder[c].antes, ...veeder[c].depois])]) urls[p] = await urlFoto(p);
    TEC.visitaRel = {id: docId, dia, hora, tec, linhas: doc, obs, fotos, veeder, assinatura, lider, assinatura_lider: assinaturaLider, urls};
    await fotosLimpaGrupos("pend:");   // visita gravada: fotos do aparelho saem
    await encerraRascunhoTela("visita").catch(() => {});
    TEC.visita = null; TEC.man = null; TEC.pend = null; resetPend(); delete TEC.form.ass.tecnico; delete TEC.form.ass.liderVis;
    render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- aferição: pendentes de 10 dias e bicos marcados ---------- */
async function garantirPendAf(){
  const chave = S.filial + "|" + S.dia;
  if (TEC.pendAf && TEC.pendAf.chave === chave) return;
  TEC.pendAf = {chave, feitos: new Map(), marcas: [], pronto: false};
  const ini = addDias(S.dia, -(PEND_DIAS - 1));
  try {
    const regs = await api("GET", "/rest/v1/sv_afericoes?select=dia,bombas,criado_em&filial=eq." + encF(S.filial) + "&and=(dia.gte." + ini + ",dia.lte." + S.dia + ")&order=criado_em.asc&limit=1000") || [];
    const comRel = new Set();   // rodadas com relatório (fechamento) e não reabertas
    for (const r of regs) for (const e of (r.bombas || [])) { if (e.tipo === "fechamento") comRel.add(e.rodada); if (e.tipo === "reaberta") comRel.delete(e.rodada); }
    for (const r of regs) for (const e of (r.bombas || [])) {
      if (e.tipo || e.excluido || !Array.isArray(e.medidas) || !comRel.has(e.rodada)) continue;
      const k = e.bomba + "|" + e.bico, prev = TEC.pendAf.feitos.get(k);
      if (!prev || r.dia > prev) TEC.pendAf.feitos.set(k, r.dia);
    }
    const marc = await api("GET", "/rest/v1/sv_pendencias?select=*&filial=eq." + encF(S.filial) + "&tipo=eq.aferir&resolvida_em=is.null&order=criado_em.asc&limit=200") || [];
    for (const m of marc) {
      const d = TEC.pendAf.feitos.get(m.bomba + "|" + m.bico);
      if (d && d >= m.dia) await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + m.id, {resolvida_em: new Date().toISOString(), resolvida_por: LS.get(K.nome, ""), resolvida_obs: "aferido em " + dataBr(d)}, {prefer: "return=minimal"});
      else TEC.pendAf.marcas.push(m);
    }
  } catch (e) { toast("Não consegui ler os pendentes de aferição: " + e.message); }
  TEC.pendAf.pronto = true; render();
}
function pendAfHTML(){
  const P = TEC.pendAf;
  if (!P) return "";
  if (!P.pronto) return `<div class="card"><h2>📌 Pendentes de aferição</h2><p class="meta">Carregando…</p></div>`;
  const auto = [], emAndamento = new Set((TEC.rod || []).map(e => e.bomba + "|" + e.bico));
  for (const b of S.bombas) for (const n of bicosDe(b)) { const k = b.nome + "|" + n; if (!P.feitos.has(k) && !emAndamento.has(k)) auto.push({b, n}); }
  const idxB = nome => S.bombas.findIndex(b => b.nome === nome);
  const linhaAuto = x => `<div class="reg" style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid #e2e8f0;padding:6px 0">
      <span><b>${esc(x.b.nome)} · Bico ${pad(x.n)}</b><br><small class="meta">${esc(prodBico(x.b))} · sem aferição nos últimos ${PEND_DIAS} dias</small></span>
      <button class="btn sec" style="margin:0;width:auto;padding:8px 12px" onclick="abreBico(${S.bombas.indexOf(x.b)}, ${x.n})">Aferir</button></div>`;
  const linhaMarca = m => `<div class="reg" style="display:flex;justify-content:space-between;align-items:center;gap:8px;border-top:1px solid #e2e8f0;padding:6px 0">
      <span><b>${esc(m.bomba)} · Bico ${m.bico}</b> <small>· marcada</small><br><small class="meta">${esc(m.motivo || "sem motivo")} · ${dataBr(m.dia)} · ${esc(m.quem)}</small></span>
      <span style="display:flex;gap:6px;flex-wrap:wrap">
        ${idxB(m.bomba) >= 0 ? `<button class="btn sec" style="margin:0;width:auto;padding:8px 12px" onclick="abreBico(${idxB(m.bomba)}, ${m.bico})">Aferir</button>` : ""}
        <button class="btn sec" style="margin:0;width:auto;padding:8px 12px" onclick="cancelaMarca('${m.id}')">Cancelar</button></span></div>`;
  const opts = S.bombas.flatMap((b, i) => bicosDe(b).map(n => `<option value="${i}|${n}">${esc(b.nome)} · Bico ${n}</option>`)).join("");
  const total = auto.length + P.marcas.length;
  return `<div class="card" style="border:2px solid #f59e0b"><h2>📌 Pendentes de aferição (${total})</h2>
    <p class="meta">Bicos sem aferição nos últimos ${PEND_DIAS} dias e bicos marcados à mão (cliente ou dúvida). Aferir o bico tira ele desta lista.</p>
    ${total ? auto.map(linhaAuto).join("") + P.marcas.map(linhaMarca).join("") : '<p class="meta">Nenhum bico pendente. ✅</p>'}
    <details style="margin-top:10px"><summary><b>➕ Marcar bomba para aferir</b></summary>
      <label class="f">Bomba e bico<select id="marcaBico" class="inp">${opts}</select></label>
      <label class="f">Motivo (cliente, dúvida, etc.)<input id="marcaMotivo" class="inp" placeholder="Ex.: cliente reclamou do volume"></label>
      <button class="btn" onclick="marcaAferir()">Marcar para aferir</button></details></div>`;
}
async function marcaAferir(){
  const v = document.getElementById("marcaBico").value.split("|"), b = S.bombas[+v[0]], n = +v[1];
  const motivo = (document.getElementById("marcaMotivo").value || "").trim();
  if (!b) return toast("Escolha a bomba.");
  if (!motivo) return toast("Escreva o motivo (cliente, dúvida...).");
  try {
    await api("POST", "/rest/v1/sv_pendencias", {id: uuid(), filial: S.filial, dia: S.dia, tipo: "aferir", bomba: b.nome, bico: n, motivo, quem: LS.get(K.nome, "")}, {prefer: "return=minimal"});
    toast("Bico marcado para aferir."); TEC.pendAf = null; garantirPendAf();
  } catch (e) { toast("Não consegui marcar: " + e.message); }
}
async function cancelaMarca(id){
  if (!window.confirm("Cancelar esta marcação? Ela sai da lista, mas continua guardada.")) return;
  try {
    await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + id, {resolvida_em: new Date().toISOString(), resolvida_por: LS.get(K.nome, ""), resolvida_obs: "cancelada"}, {prefer: "return=minimal"});
    TEC.pendAf = null; garantirPendAf();
  } catch (e) { toast("Não consegui cancelar: " + e.message); }
}

/* ---------- leitura da bomba já aferida (aferição finalizada) ---------- */
function abreAntAfer(bomba, bico){
  TEC.antDet = {bomba, bico}; S.aba = "antAfer"; render(); window.scrollTo(0, 0);
  if (!TEC.relsOk) garantirRels();
}
function viewAferAnt(){
  const D = TEC.antDet || {}, volta = `<button class="btn sec" onclick="S.aba='afericao';render();window.scrollTo(0,0)">⬅️ Voltar à aferição</button>`;
  let achado = null;
  for (const x of TEC.rels || []) for (const e of (x.f.lista || [])) if (e.bomba === D.bomba && e.bico === D.bico && (!achado || (x.f.dia || "") >= achado.x.f.dia)) achado = {x, e};
  if (!achado) return `<div class="card"><p class="meta">${TEC.relsOk ? "Não encontrei a aferição desta bomba." : "Carregando a aferição…"}</p>${volta}</div>`;
  const {x, e} = achado, f = x.f;
  /* mesmo formato que viewResultado usa (campos gravados no fechamento) */
  const R = {dia: f.dia, nome: f.nome_frentista, nomeLider: f.nome_lider, lista: [e], urls: {}, rodada: f.rodada, ass: f.assinaturas || {}, tanque: f.fotos_tanque || [], veeder: f.veeder || {}, obs: f.obs_geral || "", fotosObs: f.fotos_obs || [], nomes: f.nomes};
  const n = S.bombas.findIndex(b => b.nome === D.bomba);
  return `<div class="card"><h2>📋 ${esc(D.bomba)} · Bico ${D.bico}</h2>
    <p class="meta">Dados guardados da aferição de ${dataBr(f.dia)}. Só para ver; para mudar, aferir de novo.</p>
    ${n >= 0 ? `<button class="btn" onclick="abreBico(${n}, ${D.bico})">🔁 Aferir de novo</button>` : ""} ${volta}</div>
    <div>${folhaHTML(R)}</div>`;
}

/* ---------- bombas fora do normal das aferições antigas entram na fila do técnico ---------- */
let SYNC_EM_CURSO = false;
function iniciaSync(silencioso){
  if (TEC.syncOk) return; TEC.syncOk = true;
  garantirRels().then(() => sincronizaPend(silencioso)).catch(() => {});
}
async function sincronizaPend(silencioso){
  if (SYNC_EM_CURSO || !TEC.rels || !TEC.pend) return;
  SYNC_EM_CURSO = true;
  try {
    const ult = new Map();   // última leitura de cada bico nas aferições com relatório
    for (const x of TEC.rels) for (const e of (x.f.lista || [])) {
      const k = e.bomba + "|" + e.bico, dia = x.f.dia || "", prev = ult.get(k);
      if (!prev || dia >= prev.dia) ult.set(k, {dia, e, quem: x.f.nome_frentista || ""});
    }
    const todas = await api("GET", "/rest/v1/sv_pendencias?select=id,bomba,bico,dia,resolvida_em&filial=eq." + encF(S.filial) + "&tipo=eq.reparo&order=criado_em.desc&limit=1000") || [];
    const abertas = new Map(), baixadas = new Map();
    for (const p of todas) {
      const k = p.bomba + "|" + p.bico;
      if (!p.resolvida_em) abertas.set(k, p);
      else { const d = String(p.resolvida_em).slice(0, 10); if (!baixadas.has(k) || d > baixadas.get(k)) baixadas.set(k, d); }
    }
    let mudou = false;
    for (const [k, u] of ult) {
      const [bomba, bico] = k.split("|");
      if (u.e.reparo) continue;   // bomba para mexer: entra na fila do técnico (filaTecnico) e vira pendência ao salvar
      if (abertas.has(k) && abertas.get(k).dia <= u.dia) {
        await api("PATCH", "/rest/v1/sv_pendencias?id=eq." + abertas.get(k).id, {resolvida_em: new Date().toISOString(), resolvida_por: "sistema", resolvida_obs: "aferida OK em " + dataBr(u.dia)}, {prefer: "return=minimal"});
        mudou = true;
      }
    }
    if (mudou) await carregaPend(silencioso);
  } catch (e) { toast("Não consegui atualizar as bombas para mexer: " + e.message); }
  finally { SYNC_EM_CURSO = false; }
}
