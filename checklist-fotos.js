/* Fotos da aferição são prova: cada foto fica guardada neste aparelho (IndexedDB)
   desde que é tirada, até o salvamento dar certo. Trocar de bico, voltar ou recarregar
   a página não apaga nada. Só sai do aparelho depois que o registro foi gravado no banco. */
const FOTO_DB = "estoque-afericao-fotos", FOTO_ST = "fotos";
const FOTO_ID = new WeakMap();   // arquivo em memória -> id no aparelho
const FOTO_CAM = new WeakMap();  // arquivo -> caminho no sistema (servico/...)
const FOTO_UP = new WeakMap();   // arquivo -> envio em andamento
const FOTO_MEM = new Map();      // id -> arquivo em memória (a mesma foto da tela, sem cópia)
/* arquivo da tela para este registro; se não existir, cria a partir do aparelho */
function arquivoDe(r){
  if (FOTO_MEM.has(r.id)) return FOTO_MEM.get(r.id);
  const f = new File([r.blob], r.nome, {type: r.blob.type || "image/jpeg"});
  FOTO_ID.set(f, r.id); FOTO_MEM.set(r.id, f); return f;
}
const BICO_KEYS = ["bfotos", "bvaz"];
let FOTO_BD = null, FOTOS_RESTAURADAS = false;

function fotoBD(){
  if (!FOTO_BD) FOTO_BD = new Promise((res, rej) => {
    const r = indexedDB.open(FOTO_DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(FOTO_ST, {keyPath: "id"});
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return FOTO_BD;
}
/* uma transação; devolve o resultado do pedido principal (ex.: getAll) */
async function fotoTx(modo, fn){
  const db = await fotoBD();
  return new Promise((res, rej) => {
    const t = db.transaction(FOTO_ST, modo), pedido = fn(t.objectStore(FOTO_ST));
    t.oncomplete = () => res(pedido ? pedido.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error("gravação interrompida"));
  });
}
/* grupo: "pend:<chave>" (fechamento e visita) ou "bico:<bomba>|<bico>:<bfotos|bvaz>" */
async function fotoGuarda(grupo, file){
  const id = uuid(); FOTO_ID.set(file, id); FOTO_MEM.set(id, file);
  const rec = {id, grupo, blob: file, nome: file.name || "foto.jpg", t: Date.now(), path: null};
  await fotoTx("readwrite", st => st.put(rec));
  sobeFoto(rec, file);   // já vai para o sistema; se não der (sem internet), fica na fila
  return id;
}
/* sobe a foto para o sistema (pasta rascunho) e guarda o caminho no aparelho */
function sobeFoto(rec, file){
  if (FOTO_UP.has(file)) return FOTO_UP.get(file);
  const p = enviaFoto(file, "rascunho").then(async path => {
    FOTO_CAM.set(file, path); rec.path = path;
    await fotoTx("readwrite", st => st.put(rec));
    return vinculaFotoRec(rec);
  });
  FOTO_UP.set(file, p);
  p.catch(() => FOTO_UP.delete(file));   // falhou: fica na fila e tenta de novo
  return p;
}
/* registro no sistema ligando a foto à bomba (tipo "foto"; relatórios e a fila ignoram) */
async function vinculaFotoRec(rec){
  if (rec.vinc) return rec.path;
  const m = String(rec.grupo || "").match(/^bico:(.+)\|(\d+):(bfotos|bvaz)$/);
  const rid = LS.get(RODADA_KEY, null);
  await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome: LS.get(K.nome, "") || "", obs: "foto", bombas: [{tipo: "foto", rodada: rid, grupo: rec.grupo, bomba: m ? m[1] : null, bico: m ? +m[2] : null, campo: m ? m[3] : null, path: rec.path, quando: agora()}]}, {prefer: "return=minimal"});
  rec.vinc = true; await fotoTx("readwrite", st => st.put(rec));
  return rec.path;
}
/* caminho da foto no sistema, pronto para o registro (sobe agora se ainda não subiu) */
async function caminhoFoto(file, pasta){
  if (FOTO_CAM.has(file)) return FOTO_CAM.get(file);
  if (FOTO_UP.has(file)) { try { return await FOTO_UP.get(file); } catch (e) { /* tenta de novo abaixo */ } }
  const path = await enviaFoto(file, pasta);
  FOTO_CAM.set(file, path);
  return path;
}
/* fotos que ainda não subiram (sem internet na hora): tenta de novo */
async function sobeFilaPendente(){
  const linhas = (await fotoTx("readonly", st => st.getAll())) || [];
  for (const r of linhas) {
    if (!r.path) sobeFoto(r, arquivoDe(r)).catch(() => {});
    else if (!r.vinc) vinculaFotoRec(r).catch(() => {});
  }
}
async function fotoTira(file){
  const id = FOTO_ID.get(file);
  if (id) await fotoTx("readwrite", st => st.delete(id));
}
async function fotosDoGrupo(grupo){
  const linhas = (await fotoTx("readonly", st => st.getAll())) || [];
  return linhas.filter(r => r.grupo === grupo).sort((a, b) => a.t - b.t).map(r => {
    const f = arquivoDe(r);
    if (r.path) FOTO_CAM.set(f, r.path);
    if (!r.path) FOTO_UP.set(f, sobeFoto(r, f));
    return f;
  });
}
/* só depois de salvar no banco: apaga as cópias deste aparelho do grupo */
async function fotosLimpaGrupos(prefixo){
  const linhas = (await fotoTx("readonly", st => st.getAll())) || [];
  const ids = linhas.filter(r => r.grupo.startsWith(prefixo)).map(r => r.id);
  if (ids.length) await fotoTx("readwrite", st => { ids.forEach(id => st.delete(id)); return null; });
}
const grupoPend = k => BICO_KEYS.includes(k) ? "bico:" + bicoChave() + ":" + k : "pend:" + k;
function bicoChave(){ const b = S.bombas[TEC.pump]; return b ? b.nome + "|" + TEC.bico : ""; }

/* devolve à memória as fotos guardadas que ainda não estão lá (sem duplicar) */
async function restauraPend(){
  for (const k of Object.keys(PEND)) {
    if (BICO_KEYS.includes(k)) continue;
    const guardadas = await fotosDoGrupo("pend:" + k);
    const naMemoria = new Set(PEND[k].map(f => FOTO_ID.get(f)));
    PEND[k] = [...guardadas.filter(f => !naMemoria.has(FOTO_ID.get(f))), ...PEND[k]];
    if (typeof pintaPend === "function") pintaPend(k);
  }
}
/* fotos da bomba aberta: recarrega do aparelho e mostra */
async function restauraBico(){
  const chave = bicoChave(); if (!chave) return;
  for (const k of BICO_KEYS) {
    const guardadas = await fotosDoGrupo("bico:" + chave + ":" + k);
    if (bicoChave() !== chave) return;   // mudou de bico enquanto lia
    const naMemoria = new Set(PEND[k].map(f => FOTO_ID.get(f)));
    PEND[k] = [...guardadas.filter(f => !naMemoria.has(FOTO_ID.get(f))), ...PEND[k]];
  }
  render();
}
/* quando a internet volta, sobe as fotos que ficaram na fila */
window.addEventListener("online", () => sobeFilaPendente().catch(() => {}));
/* chamada na primeira tela do checklist: garante que as fotos guardadas voltam */
function garantirFotos(){
  if (FOTOS_RESTAURADAS) return; FOTOS_RESTAURADAS = true;
  restauraPend().catch(e => toast("Não consegui recuperar as fotos guardadas: " + e.message));
  sobeFilaPendente().catch(() => {});
  iniciaRascunhoTelas();
}

/* ---------- rascunho da bomba no sistema (tipo "rascunho"; o leitor ignora, só volta se a bomba for reaberta) ---------- */
let RASC_T = null;
function rascunhoBico(){
  if (TEC.pump === null || TEC.pump === undefined) return;
  const snap = {bomba: S.bombas[TEC.pump] && S.bombas[TEC.pump].nome, bico: TEC.bico, med: {...(TEC.form.med || {})}, rep: TEC.form.rep ? {...TEC.form.rep} : null, itens: {...(TEC.form.itens || {})}, obs: TEC.form.obs || "", nome: (document.getElementById("afNome") || {}).value || ""};
  clearTimeout(RASC_T); RASC_T = setTimeout(() => enviaRascunhoBico(snap), 1200);
}
async function enviaRascunhoBico(snap){
  try {
    const rid = await rodadaParaSalvar();
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome: snap.nome || LS.get(K.nome, ""), obs: "rascunho", bombas: [{tipo: "rascunho", rodada: rid, bomba: snap.bomba, bico: snap.bico, med: snap.med, rep: snap.rep, itens: snap.itens, obs: snap.obs, quando: agora()}]}, {prefer: "return=minimal"});
  } catch (e) { RASC_T = setTimeout(() => enviaRascunhoBico(snap), 15000); }   // sem internet: tenta de novo
}
/* ao abrir uma bomba ainda não salva: volta o último rascunho dela (se o formulário estiver vazio) */
async function restauraRascunhoBico(){
  const chave = bicoChave(), rid = LS.get(RODADA_KEY, null); if (!chave || !rid) return;
  const regs = await api("GET", "/rest/v1/sv_afericoes?select=criado_em,bombas&filial=eq." + encodeURIComponent(S.filial) + filtroRodada(rid) + "&order=criado_em.desc&limit=300") || [];
  let ult = null;
  for (const r of regs) { for (const e of (r.bombas || [])) if (e.tipo === "rascunho" && e.bomba + "|" + e.bico === chave) { ult = e; break; } if (ult) break; }
  if (!ult || bicoChave() !== chave) return;
  if ((TEC.rod || []).some(e => e.bomba + "|" + e.bico === chave)) return;   // já tem registro salvo: vale o salvo
  const f = TEC.form;
  if (Object.keys(f.med || {}).length || Object.keys(f.itens || {}).length || f.rep) return;   // já está mexendo
  f.med = ult.med || {}; f.rep = ult.rep || null; f.itens = ult.itens || {}; f.obs = ult.obs || "";
  render();
}

/* ---------- visita do técnico e fechamento: rascunho no sistema (tipo "rascunho_tela"; o leitor ignora) ---------- */
const RT_ULT = {}, RT_RESTAURADO = {};
let RT_TIMER = null;
function snapTela(){
  if (S.aba === "tecnico" && TEC.visita) {
    const V = TEC.visita;
    return {k: "visita", v: {tec: V.tec, dia: V.dia, itens: V.itens, obs: V.obs, dec: V.dec, tecnico: (TEC.form && TEC.form.ass && TEC.form.ass.tecnico) || null}};
  }
  if (S.aba === "fechar" && TEC.fech) {
    const g = id => { const e = document.getElementById(id); return e ? e.value : undefined; };
    return {k: "fechar", v: {rodada: TEC.fech.rodada, ass: (TEC.form && TEC.form.ass) || {}, nomeD: g("fNomeD"), nomeG: g("fNomeG"), lider: g("fLider"), obs: TEC.obsTxt || ""}};
  }
  return null;
}
async function gravaRascunhoTela(k, v){
  await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome: LS.get(K.nome, "") || "", obs: "rascunho:" + k, bombas: [{tipo: "rascunho_tela", tela: k, v, quando: agora()}]}, {prefer: "return=minimal"});
}
/* a cada 3 s: se a visita ou o fechamento mudou, grava a versão nova no sistema */
async function salvaRascunhoTela(){
  const s = snapTela(); if (!s) return;
  const txt = JSON.stringify(s.v);
  if (RT_ULT[s.k] === txt) return;
  RT_ULT[s.k] = txt;
  try { await gravaRascunhoTela(s.k, s.v); } catch (e) { RT_ULT[s.k] = null; }
}
/* depois de salvar com sucesso: marca o rascunho como encerrado (versão vazia) */
async function encerraRascunhoTela(k){
  RT_ULT[k] = null;
  await gravaRascunhoTela(k, null);
}
/* ao abrir a tela: volta a última versão (só se a tela estiver vazia) */
async function restauraRascunhoTela(k){
  if (RT_RESTAURADO[k]) return; RT_RESTAURADO[k] = true;
  const regs = await api("GET", "/rest/v1/sv_afericoes?select=criado_em,bombas&filial=eq." + encodeURIComponent(S.filial) + "&obs=eq.rascunho:" + k + "&order=criado_em.desc&limit=1") || [];
  const v = regs[0] && (regs[0].bombas || [])[0] && regs[0].bombas[0].v;
  if (!v) return;
  if (k === "visita") {
    if (v.dia !== S.dia) return;
    const V = visitaAtual();
    if (V.itens.length || V.obs || Object.keys(V.dec || {}).length) return;
    V.tec = v.tec || V.tec; V.itens = v.itens || []; V.obs = v.obs || ""; V.dec = v.dec || {};
    TEC.form = TEC.form || {}; TEC.form.ass = {...(TEC.form.ass || {}), ...(v.tecnico ? {tecnico: v.tecnico} : {})};
  } else if (k === "fechar") {
    if (!TEC.fech || v.rodada !== TEC.fech.rodada) return;
    if (TEC.obsTxt || Object.keys((TEC.form && TEC.form.ass) || {}).length) return;
    TEC.form = TEC.form || {}; TEC.form.ass = {...(v.ass || {})}; TEC.obsTxt = v.obs || "";
    TEC.fechRasc = {nomes: {diesel: v.nomeD, gasolina: v.nomeG}, lider: v.lider};
  }
  render();
}
function iniciaRascunhoTelas(){ if (!RT_TIMER) RT_TIMER = setInterval(() => salvaRascunhoTela(), 3000); }
