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
    return path;
  });
  FOTO_UP.set(file, p);
  p.catch(() => FOTO_UP.delete(file));   // falhou: fica na fila e tenta de novo
  return p;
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
  for (const r of linhas) if (!r.path) {
    const f = arquivoDe(r);
    sobeFoto(r, f).catch(() => {});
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
}
