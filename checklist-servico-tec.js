// Checklist de serviço: aferição por rodada (bomba → bico), resultado com destaque, papel filtrante e visitas do técnico.
// Usa as variáveis e funções do checklist-servico.html (S, api, token, AUTH, LS, K, esc, uuid, toast, estado, render, carregaDia, agora, mudaAba).
const TEC = {afs: null, man: null, calMes: null, pump: null, bico: null, rot: 1, form: {}, resultado: null, rodN: 0};
const FRAMES = 36;
const RODADA_KEY = "estoque.sv.rodada";
const DEFAULT_AFERICAO = {
  medidas: [
    {nome: "Rápida - 20 L", valores: [100, 80, 60, 40, 20, 0, -20, -40, -60, -80, -100], min: -40, max: 40},
    {nome: "Lenta - 20 L", valores: [100, 80, 60, 40, 20, 0, -20, -40, -60, -80, -100], min: -40, max: 40}
  ],
  itens: [{nome: "Lacres - cabeça da bomba", tipo: "ok_fora"}, {nome: "Lacre - bloco", tipo: "ok_fora"},
    {nome: "Iluminação (lâmpada da cabeça)", tipo: "ok_fora"}, {nome: "Vazamento - mangueira", tipo: "ok_fora"},
    {nome: "Vazamento - bloco", tipo: "ok_fora"}, {nome: "Necessidade de calibragem", tipo: "marca"}]
};
/* checklist 100% dinâmico: vem da configuração da filial; sem configuração usa o padrão acima */
function normAfericao(x){
  const base = (x && x.medidas && x.medidas.length) ? x.medidas : DEFAULT_AFERICAO.medidas;
  const medidas = base.map(m => {
    const min = m.min != null ? m.min : -40, max = m.max != null ? m.max : 40;
    return Object.assign({}, m, {min, max, aceitos: m.valores.filter(v => v >= min && v <= max)});
  });
  return {medidas, itens: (x && x.itens && x.itens.length) ? x.itens : DEFAULT_AFERICAO.itens};
}
const AF = () => S.afericao || normAfericao(null);
const fmt = v => (v > 0 ? "+" : "") + v;

/* bicos 11 a 20: ímpares S500, pares S10; 05 e 06 S10; 02, 04, 07, 10, 21 a 24 gasolina comum. Um bico por número. */
/* bicos: pista diesel 11 a 20; diesel S10 05 e 06; gasolina comum 02, 04, 07, 10, 21, 22, 23, 24 */
const PRODUTOS = ["S500", "S10", "Gasolina Comum"];
const GASOLINA = "Gasolina Comum";
const numBomba = b => parseInt(String(b.nome).replace(/\D/g, ""), 10);
const NUMS_PADRAO = [2, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24];
const temFoto = b => NUMS_PADRAO.includes(numBomba(b));
const fotoBomba = b => "bombas/fotos/p" + String(numBomba(b)).padStart(2, "0") + ".webp";
const prodPadrao = n => (n >= 11 && n <= 20) ? (n % 2 ? "S500" : "S10") : ([5, 6].includes(n) ? "S10" : GASOLINA);
const bombaPadrao = n => ({nome: "Bomba " + String(n).padStart(2, "0"), produto: prodPadrao(n), bicos: 1});
function bombasPadrao(){ return NUMS_PADRAO.map(bombaPadrao); }
function normBombas(lista){
  if (!Array.isArray(lista) || !lista.length) return bombasPadrao();
  const out = lista.map(x => {
    if (typeof x === "string") return {nome: x, produto: "", bicos: 1};
    if (NUMS_PADRAO.includes(numBomba(x))) return {nome: x.nome, produto: prodPadrao(numBomba(x)), bicos: 1};
    return {nome: x.nome, produto: x.produto || "", bicos: x.bicos || 2};
  });
  NUMS_PADRAO.forEach(n => { if (!out.some(b => numBomba(b) === n)) out.push(bombaPadrao(n)); });
  return out.sort((a, b) => numBomba(a) - numBomba(b));
}
const prodBico = b => b.produto || "";
const bicosDe = b => temFoto(b) ? [numBomba(b)] : Array.from({length: b.bicos || 2}, (_, i) => i + 1);
const pad = n => String(n).padStart(2, "0");
function agendaPapel(){ return (S.agenda && Array.isArray(S.agenda.papel)) ? S.agenda.papel : []; }
/* itens que aparecem sozinhos no checklist: papel no dia marcado e aferição todo dia */
const dataBr = iso => iso ? iso.split("-").reverse().join("/") : "";
const addDias = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
const diasEntre = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 86400000);
function papelIntervalo(){ const n = parseInt(S.agenda && S.agenda.papel_dias, 10); return n > 0 ? n : 30; }
/* próxima troca = última troca marcada no calendário + intervalo */
function proximaTroca(){ const l = agendaPapel().slice().sort(); return l.length ? addDias(l[l.length - 1], papelIntervalo()) : null; }
function tarefasAtivas(){ return ((S.agenda && S.agenda.tarefas) || []).filter(t => t.ativo !== false); }
function tarefaDoDia(t, iso){
  if (t.tipo === "ciclo") { const n = parseInt(t.a_cada, 10); return n > 0 && !!t.inicio && iso >= t.inicio && diasEntre(t.inicio, iso) % n === 0; }
  return (t.dias || []).includes(iso);
}
const papelFeitoHoje = () => { const u = estado("papel"); return !!(u && u.acao === "feito"); };
/* itens que aparecem sozinhos no checklist do dia: papel filtrante e tarefas programadas */
function autoItens(){
  const out = [], pr = proximaTroca();
  if (pr && (S.dia >= pr || papelFeitoHoje())) out.push({id: "papel", texto: S.dia > pr && !papelFeitoHoje() ? "🔧 Trocar papel filtrante (atrasado desde " + dataBr(pr) + ")" : "🔧 Trocar papel filtrante", auto: true});
  tarefasAtivas().filter(t => tarefaDoDia(t, S.dia)).forEach(t => out.push({id: "tarefa:" + t.id, texto: "📌 " + t.nome, auto: true}));
  out.push({id: "afericao", texto: "📏 Aferição das bombas", auto: true, abre: true});
  return out;
}
/* aviso grande no topo do checklist quando a troca do papel vence */
function lembretePapel(){
  const pr = proximaTroca();
  if (!pr || papelFeitoHoje() || S.dia < pr) return "";
  return `<div class="destaque-alerta"><h2>🔔 ${S.dia > pr ? "Papel filtrante atrasado" : "Hoje é dia de trocar o papel filtrante"}</h2><p>Próxima troca marcada: ${dataBr(pr)}. Marque "Trocar papel filtrante" abaixo quando trocar.</p></div>`;
}
/* quando o admin marca a troca no checklist, o dia entra no calendário (e a próxima troca é recalculada) */
async function papelFeito(feito){
  const lista = agendaPapel().filter(x => x !== S.dia);
  if (feito) lista.push(S.dia);
  S.agenda = Object.assign({}, S.agenda, {papel: lista.sort()});
  await salvaAgenda();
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

/* ---------- dados ---------- */
/* aferições da rodada aberta: cada bico salvo é uma linha em sv_afericoes com o id da rodada dentro de bombas */
const filtroRodada = id => "&bombas=cs." + encodeURIComponent(JSON.stringify([{rodada: id}]));
async function garantirTec(){
  garantirFotos();
  if (TEC.afs === null) { TEC.afs = []; try { TEC.afs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=200") || []; render(); } catch (e) { toast("Não consegui ler as aferições: " + e.message); } }
  TEC.rod = TEC.rod || [];
  if (!LS.get(RODADA_KEY, null) && !TEC.rodChecada) { TEC.rodChecada = true; try { const rid = await rodadaAbertaDoDia(); if (rid) { LS.set(RODADA_KEY, rid); TEC.rodLido = false; } } catch (e) {} }
  if (LS.get(RODADA_KEY, null) && !TEC.rodLido) { TEC.rodLido = true; try { TEC.rod = await carregaRodada(); TEC.rodN = TEC.rod.length; render(); } catch (e) {} }
  if (!LS.get(RODADA_KEY, null)) { TEC.rod = []; TEC.rodN = 0; }
  if (TEC.man === null) { TEC.man = []; try { TEC.man = await api("GET", "/rest/v1/sv_manutencoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=100") || []; render(); } catch (e) { toast("Não consegui ler as visitas: " + e.message); } }
}
/* aferição aberta de hoje (sem fechamento e sem apagar): a nova não substitui esta, ela continua */
async function rodadaAbertaDoDia(){
  const regs = await api("GET", "/rest/v1/sv_afericoes?select=bombas,criado_em&filial=eq." + encodeURIComponent(S.filial) + "&dia=eq." + encodeURIComponent(S.dia) + "&order=criado_em.asc") || [];
  const estado = new Map();
  for (const r of regs) for (const e of (r.bombas || [])) {
    if (!e.rodada) continue;
    if (e.tipo === "fechamento" || e.tipo === "apagada") estado.set(e.rodada, "fim");
    else if (e.tipo === "reaberta") estado.set(e.rodada, "aberta");
    else if (!e.tipo || e.tipo === "veeder") { if (!estado.has(e.rodada)) estado.set(e.rodada, "aberta"); }
  }
  let ultima = null; for (const [id, st] of estado) if (st === "aberta") ultima = id;
  return ultima;
}
/* rodada para gravar um bico: usa a do aparelho; sem ela, retoma a aberta do dia; só cria nova se não houver */
async function rodadaParaSalvar(){
  let rid = LS.get(RODADA_KEY, null);
  if (!rid) { rid = await rodadaAbertaDoDia() || uuid(); LS.set(RODADA_KEY, rid); TEC.rodLido = false; }
  return rid;
}
/* registro mais recente de uma bomba+bico (lista vem do mais novo para o mais antigo) */
function ultimoBico(nome, bico){
  for (const a of (TEC.afs || [])) for (const b of a.bombas) if (!b.tipo && b.bomba === nome && b.bico === bico) return {a, b};
  return null;
}
const reparoAberto = (nome, bico) => { const u = ultimoBico(nome, bico); return !!(u && u.b.reparo); };

/* ---------- aferição: bico → 1ª e 2ª aferição (3ª se precisar) → resultado automático ---------- */
function abreAfericao(){ TEC.pump = null; S.aba = "afericao"; render(); window.scrollTo(0, 0); }
/* bicos aferidos nesta rodada, sem os excluídos (exclusão = registro novo que cancela o anterior) */
async function carregaRodada(){
  const id = LS.get(RODADA_KEY, null); if (!id) return [];
  const regs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + filtroRodada(id) + "&order=criado_em.asc") || [];
  /* rodada já finalizada (em outro aparelho ou sem limpeza aqui): o aparelho solta a rodada, sem botão de finalizar */
  let fim = false; for (const r of regs) for (const e of (r.bombas || [])) {
    if (e.tipo === "fechamento" || e.tipo === "apagada") fim = true; else if (e.tipo === "reaberta") fim = false;
  }
  if (fim) { LS.del(RODADA_KEY); TEC.rodLido = false; return []; }
  const mapa = new Map();
  for (const r of regs) for (const e of r.bombas) { if (e.tipo) continue; const k = e.bomba + "|" + e.bico; if (e.excluido) mapa.delete(k); else mapa.set(k, e); }
  return [...mapa.values()].sort((a, b) => a.bico - b.bico);
}
async function excluiBico(bomba, bico){
  if (!window.confirm("Excluir " + bomba + " desta aferição? Ela sai do relatório. Pode aferir de novo depois.")) return;
  const rid = LS.get(RODADA_KEY, null), nome = LS.get(K.nome, "");
  try {
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "exclusão", bombas: [{bomba, bico, excluido: true, rodada: rid, por: nome, quando: agora()}]}, {prefer: "return=minimal"});
    TEC.rodLido = false; TEC.afs = null; toast("Bico excluído desta aferição."); render();
  } catch (e) { toast("Não foi possível excluir: " + e.message); }
}
/* prints do Veeder-Root da rodada atual (tipo "veeder"; nunca entram como bico) */
async function carregaVeeder(silencioso){
  const id = LS.get(RODADA_KEY, null); TEC.veeder = [];
  if (id) { try {
    const regs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + filtroRodada(id) + "&order=criado_em.asc") || [];
    for (const r of regs) for (const e of r.bombas) if (e.tipo === "veeder") TEC.veeder.push(e);
  } catch (e) { toast("Não consegui ler os prints: " + e.message); } }
  if (!silencioso) render();
}
/* Veeder-Root por tanque: S-10 = tanque 03 (bicos 05 e 06); gasolina = tanques 04, 05, 11 e 12 */
/* pista diesel: S-10 nos tanques 03 (bicos 05 e 06), 06, 07 e 10; S-500 no tanque 08. Pista gasolina: 04, 05, 11 e 12 */
const TANQUES_GAS = ["04", "05", "11", "12"];
const TANQUES_S10 = ["03", "06", "07", "10"];
const SLOTS = [...TANQUES_S10.map(t => ({k: t === "03" ? "s10" : "s10-" + t, comb: "s10", nome: "S-10 · tanque " + t})), {k: "s500-08", comb: "s500", nome: "S-500 · tanque 08"}, ...TANQUES_GAS.map(t => ({k: "gasolina-" + t, comb: "gasolina", nome: "Gasolina · tanque " + t}))];
const VEEDER_COMB = SLOTS.map(s => s.k);
const NOME_COMB = Object.fromEntries([...SLOTS.map(s => [s.k, s.nome]), ["gasolina", "Gasolina (sem tanque informado)"], ["s500", "S-500 (sem tanque informado)"]]);
/* prints antigos, gravados sem tanque */
const LEGADOS = ["gasolina", "s500"];
const combDoProd = p => p === "S10" ? "s10" : p === "S500" ? "s500" : p === GASOLINA ? "gasolina" : "";
/* setor: só entram os tanques dos combustíveis aferidos nesta rodada */
const slotsDaLista = lista => { const cs = new Set((lista || []).map(e => combDoProd(e.produto || ""))); return SLOTS.filter(s => cs.has(s.comb)); };
/* prints que existem no relatório (inclui os antigos, sem tanque) */
const slotsComPrint = v => [...VEEDER_COMB, ...LEGADOS].filter(c => v && v[c] && ((v[c].antes || []).length || (v[c].depois || []).length));
/* prints do Veeder-Root por combustível: etapa antes/depois + comb diesel/gasolina */
function vDe(c, et){ return (TEC.veeder || []).filter(v => v.comb === c && v.etapa === et).flatMap(v => v.fotos || []); }
function cntVeeder(c, et){ return vDe(c, et).length; }
async function enviaVeeder(etapa, comb, input){ const arq = [...input.files]; input.value = ""; return enviaVeederArquivos(etapa, comb, arq); }
async function enviaVeederArquivos(etapa, comb, files){
  if (!files.length) return;
  let rid = LS.get(RODADA_KEY, null); if (!rid) { rid = uuid(); LS.set(RODADA_KEY, rid); }
  const nome = LS.get(K.nome, "");
  try {
    toast("Enviando print…");
    const fotos = []; for (const f of files) fotos.push(await enviaFoto(f, "veeder"));
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "veeder " + comb + " " + etapa, bombas: [{tipo: "veeder", etapa, comb, rodada: rid, fotos, por: nome, quando: agora()}]}, {prefer: "return=minimal"});
    TEC.veederOk = true; await carregaVeeder(false);
    toast("Print salvo: " + NOME_COMB[comb] + " · " + (etapa === "antes" ? "início" : "final") + ".");
  } catch (e) { toast("Não consegui enviar o print: " + e.message); }
}
/* câmera dentro do app: fica aberta; cada foto é guardada e a câmera continua até tocar em Concluir */
function abreCamera(cb){
  const ov = document.createElement("div");
  ov.style.cssText = "position:fixed;inset:0;background:#000;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:10px";
  const btn = "padding:14px 22px;border-radius:12px;border:0;font-weight:800;font-size:16px;";
  ov.innerHTML = `<video playsinline autoplay muted style="max-width:100%;max-height:56vh;background:#000"></video>
    <p id="camMsg" style="color:#fff;margin:0;font-family:Arial;text-align:center;max-width:560px;line-height:1.4">Abrindo a câmera…</p>
    <p id="camCont" style="color:#fbbf24;margin:0;font-family:Arial;font-weight:700">0 foto(s) guardada(s)</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
      <button id="camTirar" disabled style="${btn}background:#fff">⭕ Tirar foto</button>
      <label id="camGalLb" style="${btn}position:relative;overflow:hidden;display:inline-block;background:#fff;color:#111">🖼️ Galeria<input id="camGalIn" type="file" accept="image/*" multiple style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer"></label>
      <button id="camTentar" style="display:none;${btn}background:#f97316;color:#fff">🔄 Tentar de novo</button>
      <button id="camFechar" style="${btn}background:#16a34a;color:#fff">✔ Concluir</button></div>`;
  document.body.appendChild(ov);
  const video = ov.querySelector("video"); let stream = null, n = 0;
  const msg = t => { ov.querySelector("#camMsg").innerHTML = t; };
  const conta = () => { ov.querySelector("#camCont").textContent = n + " foto(s) guardada(s)"; };
  const para = () => { if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; };
  const guarda = f => { n++; conta(); cb(f); };
  ov.querySelector("#camGalIn").onchange = e => { const arq = [...e.target.files]; e.target.value = ""; arq.forEach(guarda); };
  const liga = async () => {
    para(); ov.querySelector("#camTirar").disabled = true; ov.querySelector("#camTentar").style.display = "none";
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { msg("Este navegador não abre a câmera dentro do app. Use 🖼️ Galeria."); ov.querySelector("#camTentar").style.display = ""; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio: false, video: {facingMode: {ideal: "environment"}, width: {ideal: 1920}, height: {ideal: 1440}}});
      video.srcObject = stream; await video.play().catch(() => {});
      msg("Aponte para o print e toque em ⭕ Tirar foto. Pode tirar quantas quiser."); ov.querySelector("#camTirar").disabled = false;
    } catch (e) {
      const nome = e.name || "";
      msg(nome === "NotAllowedError"
        ? "A câmera está bloqueada para este site.<br>Toque no 🔒 ao lado do endereço → Permissões → Câmera → Permitir, e depois toque em 🔄 Tentar de novo.<br>Se o navegador não tiver essa opção, use 🖼️ Galeria."
        : "Não consegui abrir a câmera (" + (nome || e.message || "erro") + "). Toque em 🔄 Tentar de novo, ou use 🖼️ Galeria.");
      ov.querySelector("#camTentar").style.display = "";
    }
  };
  ov.querySelector("#camTirar").onclick = () => {
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) return toast("A câmera ainda está abrindo.");
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    c.getContext("2d").drawImage(video, 0, 0, w, h);
    c.toBlob(b => { c.width = c.height = 1; if (b) { guarda(new File([b], "camera-" + Date.now() + ".jpg", {type: "image/jpeg"})); msg("✅ Foto guardada. Tire outra, use 🖼️ Galeria ou toque em ✔ Concluir."); } }, "image/jpeg", 0.9);
  };
  ov.querySelector("#camTentar").onclick = liga;
  ov.querySelector("#camFechar").onclick = () => { para(); ov.remove(); toast(n ? n + " foto(s) anexada(s)." : "Câmera fechada."); };
  liga();
}
/* fotos do fechamento ficam guardadas até salvar: chave = combustível (d/g) + início/final (I/F) */
const PEND = {obs: [], vis: [], bfotos: [], bvaz: []};   // bfotos/bvaz: fotos da bomba aberta
for (const c of VEEDER_COMB) { PEND[c + "I"] = []; PEND[c + "F"] = []; PEND["v" + c + "I"] = []; PEND["v" + c + "F"] = []; }
const pk = (c, et) => c + (et === "antes" ? "I" : "F");
/* limpa a memória; as fotos guardadas no aparelho voltam (só somem depois de salvar no banco) */
function resetPend(){ for (const k in PEND) if (!BICO_KEYS.includes(k)) PEND[k] = []; restauraPend().catch(() => {}); }
/* miniatura pequena em dataURL (240 px): não some ao rolar a tela, como acontece com foto grande em blob no iPhone/iPad */
/* fotos do relatório: quem não tem URL pronta busca depois de a tela montar (cache por caminho) */
const URL_FOTO = new Map();
async function preencheFotos(){
  for (const el of document.querySelectorAll("img[data-p]")) {
    if (el.getAttribute("src")) continue;
    const p = el.dataset.p;
    if (!URL_FOTO.has(p)) URL_FOTO.set(p, urlFoto(p).catch(() => ""));
    const u = await URL_FOTO.get(p);
    if (u) el.src = u;
  }
}
const MINI = new WeakMap();
function miniatura(f){
  if (!MINI.has(f)) MINI.set(f, new Promise(res => {
    const u = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      const m = 240 / Math.max(im.width, im.height, 1), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(im.width * m)); c.height = Math.max(1, Math.round(im.height * m));
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.8));
    };
    im.onerror = () => { URL.revokeObjectURL(u); res(""); };
    im.src = u;
  }));
  return MINI.get(f);
}
async function pintaPend(k){
  const el = document.getElementById("cnt_" + k); if (el) el.textContent = PEND[k].length ? PEND[k].length + " nova(s) foto(s)" : "nenhuma foto nova";
  const th = document.getElementById("th_" + k); if (!th) return;
  const fotos = PEND[k].slice();
  const srcs = await Promise.all(fotos.map(miniatura));
  if (th.isConnected === false || PEND[k].length !== fotos.length) return;
  th.innerHTML = srcs.map((src, i) => `<div style="position:relative;width:84px;height:84px"><img src="${src}" alt="Foto ${i + 1}" style="width:84px;height:84px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1"><button onclick="pendTira('${k}', ${i})" style="position:absolute;top:-6px;right:-6px;width:26px;height:26px;border-radius:50%;border:0;background:#dc2626;color:#fff;font-weight:800;cursor:pointer">✕</button></div>`).join("");
}
function pendTira(k, i){ const f = PEND[k][i]; PEND[k].splice(i, 1); if (f) fotoTira(f).catch(() => {}); pintaPend(k); }
function pendAdd(k, f){ PEND[k].push(f); fotoGuarda(grupoPend(k), f).catch(() => toast("Não consegui guardar a foto neste aparelho. Não feche a tela.")); pintaPend(k); }
function pendGaleria(k, input){ for (const f of input.files) pendAdd(k, f); input.value = ""; }
function camPend(k){ abreCamera(f => pendAdd(k, f)); }
function camVeeder(et, comb){ abreCamera(f => enviaVeederArquivos(et, comb, [f])); }
function camAnexa(et, comb){ abreCamera(f => anexaVeederArquivos(et, comb, [f])); }
function camGal(onGal, onCam){ return `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end"><button class="btn sec" style="margin:0;width:auto;padding:10px 14px" onclick="${onCam}">📸 Tirar foto</button>${botaoFoto("🖼️ Galeria", onGal, false)}</div>`; }
function linhaPend(k, rot, salvas){
  setTimeout(() => pintaPend(k), 0);
  const paths = Array.isArray(salvas) ? salvas : [];
  const n = paths.length || (typeof salvas === "number" ? salvas : 0);
  if (paths.length) setTimeout(() => pintaSalvas("sv_" + k, paths), 0);
  return `<div style="padding:10px 0;border-top:1px solid #e2e8f0"><b>${rot}</b>
    <div class="meta" style="margin:2px 0 8px">${n ? "✅ " + n + " já salva(s) · " : ""}<span id="cnt_${k}">${PEND[k].length ? PEND[k].length + " nova(s) foto(s)" : "nenhuma foto nova"}</span></div>
    ${paths.length ? `<div id="sv_${k}" style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px"></div>` : ""}
    <div id="th_${k}" style="display:flex;gap:8px;flex-wrap:wrap;margin:0 0 8px"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn sec" style="margin:0;width:auto;padding:10px 14px" onclick="camPend('${k}')">📸 Tirar foto</button>
      ${botaoFoto("🖼️ Galeria", `pendGaleria('${k}', this)`, false)}</div></div>`;
}
/* fotos já salvas: só visualizar (regra do sistema: nada é apagado) */
async function pintaSalvas(id, paths){
  const el = document.getElementById(id); if (!el) return;
  const urls = await Promise.all(paths.map(p => urlFoto(p).catch(() => "")));
  if (!el.isConnected) return;
  el.innerHTML = urls.map((u, i) => `<img src="${u}" alt="Print salvo ${i + 1}" style="width:84px;height:84px;object-fit:cover;border-radius:8px;border:2px solid #16a34a">`).join("");
}
/* anexa print do Veeder-Root a um relatório já visto (vai para o dia e o relatório daquela aferição) */
async function anexaVeeder(etapa, comb, input){ const arq = [...input.files]; input.value = ""; return anexaVeederArquivos(etapa, comb, arq); }
async function anexaVeederArquivos(etapa, comb, files){
  const R = TEC.resultado; if (!R || !R.rodada || !files.length) return;
  try {
    toast("Anexando print…");
    const fotos = []; for (const f of files) fotos.push(await enviaFoto(f, "veeder"));
    const nome = LS.get(K.nome, "");
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: R.dia, nome, obs: "veeder " + comb + " " + etapa, bombas: [{tipo: "veeder", etapa, comb, rodada: R.rodada, fotos, por: nome, quando: agora()}]}, {prefer: "return=minimal"});
    R.veeder = R.veeder || {}; R.veeder[comb] = R.veeder[comb] || {antes: [], depois: []};
    R.veeder[comb][etapa] = [...R.veeder[comb][etapa], ...fotos];
    R.urls = R.urls || {};
    for (const p of fotos) R.urls[p] = await urlFoto(p);
    toast("Print anexado ao relatório deste dia."); render();
  } catch (e) { toast("Não consegui anexar: " + e.message); }
}
function botaoFoto(txt, onch, cam, id){
  // o campo de arquivo cobre o botão (invisível), assim o toque abre o seletor em qualquer navegador
  return `<label class="btn sec" style="margin:0;width:auto;cursor:pointer;padding:10px 14px;position:relative;overflow:hidden;display:inline-block">${txt}<input ${id ? `id="${id}"` : ""} type="file" accept="image/*" ${cam ? 'capture="environment"' : "multiple"} style="position:absolute;left:0;top:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:0" onchange="${onch}"></label>`;
}
function botoesFoto(onch){ return `<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">${botaoFoto("📸 Tirar foto", onch, true)}${botaoFoto("🖼️ Galeria", onch, false)}</div>`; }
function fotoPar(cam, gal, cnt){
  const on = `contaFotos('${cam}', '${gal}', '${cnt}')`;
  return `<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${botaoFoto("📸 Tirar foto", on, true, cam)}${botaoFoto("🖼️ Galeria", on, false, gal)}<span id="${cnt}" class="meta" style="margin:0">nenhuma foto escolhida</span></div>`;
}
function contaFotos(a, b, cnt){ const n = fotosDe(a, b).length; document.getElementById(cnt).textContent = n ? n + " foto(s) escolhida(s)" : "nenhuma foto escolhida"; }
function fotosDe(a, b){ const e = id => document.getElementById(id); return [...(e(a) ? e(a).files : []), ...(e(b) ? e(b).files : [])]; }
function viewAferCarros(){
  garantirTec(); garantirPendAf(); garantirRels();   // relatórios carregados: a fila do técnico pinta os bicos fora do padrão
  const feitos = new Map((TEC.rod || []).map(e => [e.bomba + "|" + e.bico, e]));
  const aberta = LS.get(RODADA_KEY, null);
  const manPend = new Set(filaTecnico().map(p => p.bomba + "|" + p.bico));   // fora do padrão e ainda não arrumado
  const tile = b => {
    const id = bicosDe(b)[0], e = feitos.get(b.nome + "|" + id);
    const ant = !e ? aferidaRecente(b.nome, id) : null;
    const mp = !e && manPend.has(b.nome + "|" + id);
    const st = e ? (e.reparo ? "man" : "ok") : mp ? "man" : (ant ? "ok" : "pend");
    const lbl = e ? (e.reparo ? "⚠️ Manutenção" : "✅ Dentro do padrão") : mp ? "⚠️ Fora do padrão · manutenção pendente" : (ant ? "✅ Aferida em " + dataBr(ant) : "Pendente");
    return `<div class="bomba-tile st-${st}" role="button" tabindex="0" onclick="${!e && ant ? `abreAntAfer('${esc(b.nome)}', ${id})` : `abreBico(${S.bombas.indexOf(b)}, ${id})`}">
      <div class="bt-top"><b>Bico ${pad(numBomba(b))}</b>${e ? `<button class="bt-x" title="Excluir desta aferição" onclick="event.stopPropagation();excluiBico('${esc(b.nome)}', ${id})">✕</button>` : ""}</div>
      <span class="bt-prod">${esc(prodBico(b))}</span><em>${lbl}</em></div>`;
  };
  const grupo = (titulo, lista) => lista.length ? `<h3 class="grp">${titulo}</h3><div class="grade-bombas">${lista.map(tile).join("")}</div>` : "";
  const total = S.bombas.length, n = S.bombas.filter(b => feitos.has(b.nome + "|" + bicosDe(b)[0])).length, pct = total ? Math.round(n / total * 100) : 0;
  const man = (TEC.rod || []).filter(e => e.reparo).length;
  return `${pendAfHTML()}<div class="card"><h2>📏 Aferição das bombas</h2>
    <div class="prog"><i style="width:${pct}%"></i></div>
    <p class="meta"><b>${n} de ${total}</b> bicos aferidos${aberta ? ` · <b>${man}</b> precisam de manutenção` : ""}. Toque no bico para aferir. Rápida e lenta são obrigatórias; a terceira só se precisar.</p>
    ${aberta ? `<button class="btn" onclick="finalizaRodada()">✅ Finalizar aferição e gerar relatório</button>` : ""}
    ${grupo("⛽ Pista diesel", S.bombas.filter(b => b.produto !== GASOLINA))}
    ${grupo("⛽ Pista gasolina", S.bombas.filter(b => b.produto === GASOLINA))}</div>`;
}
/* bico com só 1 aferição feita: avisa qual falta, antes de sair dele (não perde o que já foi medido) */
function avisoUmaAfericao(){
  const f = TEC.form || {}, A = AF(), feitas = Object.keys(f.med || {}).length;
  if (feitas >= 1 && feitas < A.medidas.length && !f.rep) {
    toast("Só foi feita 1 aferição do Bico " + TEC.bico + " (falta a " + A.medidas[feitas].nome.split(" - ")[0] + "). Termine ou cancele este bico antes de passar para outro.");
    return true;
  }
  return false;
}
function abreBico(i, n){
  if (TEC.bico !== undefined && TEC.pump !== null && TEC.pump !== undefined && (i !== TEC.pump || n !== TEC.bico) && avisoUmaAfericao()) return;
  TEC.pump = i; TEC.bico = n; TEC.rot = 1; TEC.form = {itens: {}, med: {}, rep: null, fotos: [], obs: "", ass: {}}; AS.frentista = null; AS.lider = null;
  PEND.bfotos = []; PEND.bvaz = [];
  /* bico já aferido nesta rodada: mostra o que foi gravado (valores, itens, observação) já marcado */
  const b = S.bombas[i], ja = b && (TEC.rod || []).find(e => e.bomba === b.nome && e.bico === n);
  if (ja) TEC.form = prefillDe(ja, AF(), TEC.form);
  S.aba = "bico"; render(); window.scrollTo(0, 0); restauraBico(); restauraRascunhoBico().catch(() => {}); }
function prefillDe(e, A, f){
  const idx = (arr, nome) => arr.findIndex(m => m.nome === nome);
  (e.tentativas || []).forEach(t => {
    const k = idx(A.medidas, t.nome); if (k < 0) return;
    if (t.n === 3) f.rep = {k, v: t.valor}; else f.med[k] = t.valor;
  });
  (e.itens || []).forEach(t => { const j = idx(A.itens, t.nome); if (j >= 0 && t.status) f.itens[j] = t.status; });
  f.obs = e.obs || "";
  return f;
}
function abreBomba(i){ abreBico(i, bicosDe(S.bombas[i])[0]); }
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
/* holograma: arrastar para o lado troca de bico (só se o bico atual não tem nada preenchido) */
let passa = null;
function passaDown(e){ passa = {x: e.clientX}; }
function passaUp(e){ if (!passa) return; const dx = e.clientX - passa.x; passa = null; if (Math.abs(dx) > 40) passaBomba(dx < 0 ? 1 : -1); }
function passaBomba(d){
  const n = S.bombas.length; if (!n) return;
  const f = TEC.form || {};
  if (avisoUmaAfericao()) return;
  if (Object.keys(f.med || {}).length || Object.keys(f.itens || {}).length || PEND.bfotos.length || PEND.bvaz.length) return toast("Salve ou cancele este bico antes de trocar.");
  const i = ((TEC.pump || 0) + d + n) % n; abreBico(i, bicosDe(S.bombas[i])[0]);
}
function quadroBomba(b, extra){
  if (temFoto(b)) return `<div class="holo" onpointerdown="passaDown(event)" onpointerup="passaUp(event)"><img src="${fotoBomba(b)}" alt="Bico ${numBomba(b)}" draggable="false" ${extra || ""}></div>`;
  return `<div class="giro" onpointerdown="giroDown(event)" onpointermove="giroMove(event)" onpointerup="giroUp()" onpointerleave="giroUp()">
      <img id="giroImg" src="bombas/360/f${pad(TEC.rot)}.webp" alt="${esc(b.nome)} em 360°" draggable="false"></div>`;
}
function viewBomba(){ return viewBico(); }
function marcaItem(i, s){ TEC.form.itens[i] = s; rascunhoBico(); render(); }
function escolheMedida(k, v){ TEC.form.med[k] = v; rascunhoBico(); render(); }
function escolheRep(k){ TEC.form.rep = {k}; rascunhoBico(); render(); }
function escolheRepValor(v){ TEC.form.rep = Object.assign({}, TEC.form.rep, {v}); rascunhoBico(); render(); }
function semRep(){ TEC.form.rep = null; rascunhoBico(); render(); }
/* valor que vale: a 3ª aferição (se houver) substitui a 1ª/2ª daquela medida */
const valorFinal = (f, k) => (f.rep && f.rep.k === k && f.rep.v !== undefined) ? f.rep.v : f.med[k];
/* regra da manutenção (usada ao aferir e ao reler registros antigos):
   a 1ª medida fora da faixa só conta se a 2ª (Lenta) estiver dentro e não for -40 nem +40 */
function avaliaMedidas(meds, itens){
  const fora = i => !!meds[i] && meds[i].valor !== undefined && !(meds[i].aceitos || []).includes(meds[i].valor);
  const tolera = meds.length >= 2 && fora(0) && !fora(1) && meds[1].valor !== undefined && Math.abs(meds[1].valor) < 40;
  const motivos = [];
  meds.forEach((m, k) => { if (k === 0 && tolera) return; if (fora(k)) motivos.push(m.nome + ": " + fmt(m.valor) + " (correto: " + m.aceitos.map(fmt).join(", ") + ")"); });
  (itens || []).forEach(t => { if (t.status === "nok") motivos.push(t.nome); });
  return motivos;
}
function avaliaBico(f){
  const A = AF(), faltam = [];
  A.medidas.forEach((m, k) => { if (valorFinal(f, k) === undefined) faltam.push(m.nome); });
  if (f.rep && f.rep.v === undefined) faltam.push("valor da 3ª aferição");
  A.itens.forEach((t, i) => { if (t.tipo !== "marca" && !f.itens[i]) faltam.push(t.nome); });
  const motivos = avaliaMedidas(A.medidas.map((m, k) => ({nome: m.nome, valor: valorFinal(f, k), aceitos: m.aceitos})), A.itens.map((t, i) => ({nome: t.nome, status: f.itens[i]})));
  return {faltam, motivos, reparo: motivos.length > 0};
}
/* registros já salvos: recalcula a manutenção com a mesma regra, sem gravar de novo */
function recalcBico(e){
  if (!Array.isArray(e.medidas) || e.medidas.length < 2) return;
  e.motivos = avaliaMedidas(e.medidas.map(m => ({nome: m.nome, valor: m.valor, aceitos: m.aceitos || []})), e.itens);
  e.reparo = e.motivos.length > 0;
}
function normAfericoes(lista){
  for (const r of lista || []) for (const e of (r.bombas || [])) {
    if (e.tipo === "fechamento") (e.lista || []).forEach(recalcBico);
    else if (!e.tipo) recalcBico(e);
  }
}
function bannerBico(f){
  const s = avaliaBico(f);
  if (s.faltam.length) return `<div class="card"><p class="meta">Falta preencher: ${s.faltam.map(esc).join(", ")}</p></div>`;
  return s.reparo
    ? `<div class="destaque-alerta"><h2>⚠️ PRECISA DE MANUTENÇÃO</h2><div class="motivos">${s.motivos.map(m => "• " + esc(m)).join("<br>")}</div></div>`
    : `<div class="destaque-ok"><h2>✅ NÃO PRECISA DE MANUTENÇÃO</h2><p>Dentro do padrão do posto.</p></div>`;
}
/* marcou vazamento no bico: foto obrigatória */
function vazCard(f, A){
  const vaz = A.itens.some((t, i) => /^vazamento/i.test(t.nome) && f.itens[i] === "nok");
  if (!vaz) return "";
  return `<div class="card" style="border:2px solid #dc2626"><h2>📸 Foto do vazamento (obrigatória)</h2>
    <p class="meta">Você marcou vazamento neste bico. A foto é obrigatória para salvar.</p>
    ${linhaPend("bvaz", "Foto do vazamento", 0)}</div>`;
}
function viewBico(){
  const b = S.bombas[TEC.pump]; if (!b) return viewAferCarros();
  const f = TEC.form, A = AF(), ja = (TEC.rod || []).find(e => e.bomba === b.nome && e.bico === TEC.bico);
  const situa = (m, v) => v === undefined ? "" : (m.aceitos.includes(v) ? `<p class="ok"><b>✅ ${fmt(v)} · dentro do padrão</b></p>` : `<p class="v"><b>⚠️ ${fmt(v)} · ${sentidoMed({valor: v, aceitos: m.aceitos, min: m.min, max: m.max})}</b></p>`);
  const passo = (n, t) => `<h2 class="passo-h"><span class="sec-num">${n}</span>${t}</h2>`;
  const cartoes = A.medidas.map((m, k) => `<div class="card">${passo(k + 1, (k === 0 ? "Primeira aferição" : "Segunda aferição") + " · " + esc(m.nome))}
      <p class="meta">Faixa normal: ${fmt(m.min)} a ${fmt(m.max)}. Fora disso, o bico precisa de manutenção.</p>${situa(m, f.med[k])}
      <div class="botoes-med">${m.valores.map(v => `<button class="${f.med[k] === v ? "on ok" : ""}" onclick="escolheMedida(${k}, ${v})">${fmt(v)}</button>`).join("")}</div></div>`).join("");
  const repK = f.rep ? A.medidas[f.rep.k] : null;
  const rep = `<div class="card">${passo(3, "Terceira aferição (só se precisar)")}
      <div class="seg">${A.medidas.map((m, k) => `<button class="${f.rep && f.rep.k === k ? "on" : ""}" onclick="escolheRep(${k})">Repetir ${esc(m.nome.split(" - ")[0].toLowerCase())}</button>`).join("")}${f.rep ? `<button onclick="semRep()">Não repetir</button>` : ""}</div>
      ${repK ? situa(repK, f.rep.v) : ""}${repK ? `<div class="botoes-med">${repK.valores.map(v => `<button class="${f.rep.v === v ? "on ok" : ""}" onclick="escolheRepValor(${v})">${fmt(v)}</button>`).join("")}</div>` : ""}</div>`;
  const itens = A.itens.map((t, i) => t.tipo === "marca"
    ? `<label class="f item2"><input type="checkbox" ${f.itens[i] === "nok" ? "checked" : ""} onchange="marcaItem(${i}, this.checked ? 'nok' : 'ok')"> <b>${esc(t.nome)}</b> (marque se houver)</label>`
    : `<div class="item2"><div class="nome">${esc(t.nome)}</div><div class="seg"><button class="${f.itens[i] === "ok" ? "on ok" : ""}" onclick="marcaItem(${i}, 'ok')">OK</button><button class="${f.itens[i] === "nok" ? "on nok" : ""}" onclick="marcaItem(${i}, 'nok')">Fora</button></div></div>`).join("");
  return `<div class="card">
    <button class="btn sec" style="margin:0 0 10px;width:auto" onclick="abreAfericao()">◀ Voltar</button>
    ${ja ? `<div class="aviso-rev">Este bico já foi aferido nesta rodada. Os valores gravados estão marcados abaixo. Ao salvar, o novo registro substitui o anterior.</div>
    ${(ja.fotos || []).length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${ja.fotos.map(p => `<img data-p="${p}" alt="" style="width:88px;height:66px;object-fit:cover;border-radius:8px">`).join("")}</div>` : ""}` : ""}
    <div class="bico-topo">${quadroBomba(b, 'class="holo-bico"')}
      <div><h2>Bico ${pad(TEC.bico)}</h2><span class="prod-pill">${esc(prodBico(b))}</span></div></div></div>
    ${cartoes}${rep}${bannerBico(f)}
    <div class="card">${passo(4, "Itens do bico")}${itens}</div>
    ${vazCard(f, A)}
    <div class="card">${passo(5, "Quem aferiu")}<label class="f">Frentista (quem está fazendo)<input id="afNome" class="inp" oninput="rascunhoBico()" value="${esc(LS.get(K.nome, ""))}"></label></div>
    <div class="card">${passo(5, "Observação e fotos (opcionais)")}
      <label class="f">Observação<textarea class="inp" rows="3" oninput="TEC.form.obs = this.value; rascunhoBico()">${esc(f.obs)}</textarea></label>
      ${linhaPend("bfotos", "Fotos deste bico (opcional)", 0)}
      <button class="btn" onclick="salvaBico()">💾 Salvar este bico</button>
      <button class="btn sec" onclick="abreAfericao()">Voltar sem salvar</button></div>`;
}
const LIDER_KEY = "estoque.sv.lider";
/* assinatura com o dedo: o traço vai para um canvas; ao soltar, guarda a imagem em TEC.form.ass */
const AS = {};
function assinaturaBox(k, rotulo){
  const img = (TEC.form.ass || {})[k];
  return `<div><b>${rotulo}</b>${img
    ? `<img class="ass-img" src="${img}" alt="Assinatura do ${rotulo.toLowerCase()}"><button class="btn sec" onclick="limpaAss('${k}')">Refazer assinatura</button>`
    : `<canvas class="asc" width="700" height="220" data-k="${k}" onpointerdown="asDown(event,'${k}')" onpointermove="asMove(event,'${k}')" onpointerup="asUp(event,'${k}')" onpointercancel="asUp(event,'${k}')"></canvas><button class="btn sec" onclick="limpaAssCanvas('${k}')">Limpar</button>`}</div>`;
}
function asPos(ev, c){ const r = c.getBoundingClientRect(); return {x: (ev.clientX - r.left) * c.width / r.width, y: (ev.clientY - r.top) * c.height / r.height}; }
function asDown(ev, k){ const c = ev.currentTarget; try { c.setPointerCapture(ev.pointerId); } catch (e) {} AS[k] = {d: true, p: asPos(ev, c), riscou: false}; ev.preventDefault(); }
function asMove(ev, k){
  const st = AS[k]; if (!st || !st.d) return;
  const c = ev.currentTarget, ctx = c.getContext("2d"), p = asPos(ev, c);
  ctx.strokeStyle = "#111827"; ctx.lineWidth = 4; ctx.lineCap = "round"; ctx.lineJoin = "round";
  ctx.beginPath(); ctx.moveTo(st.p.x, st.p.y); ctx.lineTo(p.x, p.y); ctx.stroke();
  st.p = p; st.riscou = true; ev.preventDefault();
}
function asUp(ev, k){
  const st = AS[k]; if (!st || !st.d) return;
  st.d = false;
  if (st.riscou) { TEC.form.ass = TEC.form.ass || {}; TEC.form.ass[k] = ev.currentTarget.toDataURL("image/png"); atualizaPrevia(); }
}
function limpaAssCanvas(k){
  const c = document.querySelector(`canvas[data-k="${k}"]`);
  if (c) c.getContext("2d").clearRect(0, 0, c.width, c.height);
  if (TEC.form.ass) delete TEC.form.ass[k];
  AS[k] = null;
}
function limpaAss(k){ if (TEC.form.ass) delete TEC.form.ass[k]; render(); }
async function salvaBico(){
  const f = TEC.form, b = S.bombas[TEC.pump], A = AF(), nome = (document.getElementById("afNome").value || "").trim();
  if (!nome) return toast("Digite quem está fazendo.");
  const s = avaliaBico(f);
  if (s.faltam.length) return toast("Falta: " + s.faltam[0]);
  if (A.itens.some((t, i) => /^vazamento/i.test(t.nome) && f.itens[i] === "nok") && !PEND.bvaz.length) return toast("Vazamento marcado: tire a foto do vazamento.");
  LS.set(K.nome, nome);
  const medidas = A.medidas.map((m, k) => { const v = valorFinal(f, k); return {nome: m.nome, valor: v, aceitos: m.aceitos, aceito: m.aceitos.includes(v)}; });
  const tentativas = A.medidas.map((m, k) => ({nome: m.nome, valor: f.med[k], n: 1}))
    .concat(f.rep ? [{nome: A.medidas[f.rep.k].nome, valor: f.rep.v, n: 3}] : []);
  const itens = A.itens.map((t, i) => ({nome: t.nome, tipo: t.tipo, status: f.itens[i] || "ok"}));
  let rodada; try { rodada = await rodadaParaSalvar(); } catch (e) { return toast("Não consegui conferir a aferição aberta: " + e.message); }
  try {
    const fotos = []; for (const x of PEND.bfotos) fotos.push(await caminhoFoto(x, "afericao"));
    for (const x of PEND.bvaz) fotos.push(await caminhoFoto(x, "afericao"));
    const entrada = {bomba: b.nome, bico: TEC.bico, produto: prodBico(b), medidas, tentativas, itens, reparo: s.reparo, motivos: s.motivos, obs: (f.obs || "").trim(), fotos, rodada};
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "", bombas: [entrada]}, {prefer: "return=minimal"});
    await fotosLimpaGrupos("bico:" + bicoChave() + ":");   // gravado no banco: as cópias do aparelho saem
    PEND.bfotos = []; PEND.bvaz = [];
    if (s.reparo) avisaAdmin(b.nome, TEC.bico, s.motivos, nome);
    TEC.afs = null; TEC.rodLido = false; TEC.form = {}; S.aba = "afericao";
    toast(s.reparo ? `⚠️ Bico ${TEC.bico}: precisa de manutenção` : `✅ Bico ${TEC.bico}: OK`); render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- finalizar: todos os bicos aferidos + decisão de chamar o técnico ---------- */
async function finalizaRodada(){
  const id = LS.get(RODADA_KEY, null); if (!id) return toast("Nenhuma aferição em andamento.");
  try {
    const lista = await carregaRodada();
    if (!lista.length) return toast("Nenhum bico aferido nesta rodada.");
    await carregaVeeder(true);
    TEC.fech = {lista, rodada: id}; resetPend();
    TEC.form = {ass: {}, fotos: [], obs: ""}; AS.frentista = null; AS.lider = null;
    S.aba = "fechar"; render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não consegui finalizar: " + e.message); }
}
/* líderes que podem assinar o relatório */
const LIDERES = ["Luís Ricardo", "Kaliel Saraiva", "Ana Raissa", "Célio"];
/* prévia do relatório com o que está na tela agora (assinaturas já feitas, nomes, líder, observação) */
function previaFech(){
  const F = TEC.fech, RB = TEC.reab || null, ass = (TEC.form && TEC.form.ass) || {};
  const val = (id, d) => { const el = document.getElementById(id); return el ? el.value : d; };
  const veeder = {};
  for (const c of [...VEEDER_COMB, ...LEGADOS]) { const a = vDe(c, "antes"), d = vDe(c, "depois"); if (a.length || d.length) veeder[c] = {antes: a, depois: d}; }
  return folhaHTML({lista: F.lista, dia: S.dia, nome: val("fNomeD", LS.get(K.nome, "")), rodada: F.rodada, urls: {}, ass,
    nomes: {diesel: val("fNomeD", RB && RB.nomes ? RB.nomes.diesel || "" : LS.get(K.nome, "")), gasolina: val("fNomeG", RB && RB.nomes ? RB.nomes.gasolina || "" : "")},
    nomeLider: val("fLider", RB ? RB.nome_lider || "" : LS.get(LIDER_KEY, "")), obs: val("fObs", TEC.obsTxt || ""),
    fotosObs: RB ? (RB.fotos_obs || []) : [], tanque: [], veeder});
}
function atualizaPrevia(){ const el = document.getElementById("previaRel"); if (el) { el.innerHTML = previaFech(); preencheFotos(); } }
function viewFechar(){
  if (!TEC.fech) return viewAferCarros();
  const F = TEC.fech, RB = TEC.reab || null, slots = slotsDaLista(F.lista);
  TEC.form = TEC.form || {};
  if (RB && !TEC.form.ass) TEC.form.ass = {...(RB.assinaturas || {})};
  if (RB && TEC.obsTxt === undefined) TEC.obsTxt = RB.obs_geral || "";
  const nomeIni = k => (TEC.fechRasc && TEC.fechRasc.nomes[k]) || (RB && RB.nomes ? (RB.nomes[k] || "") : LS.get(K.nome, ""));
  const liderIni = (TEC.fechRasc && TEC.fechRasc.lider) || (RB ? (RB.nome_lider || "") : LS.get(LIDER_KEY, ""));
  restauraRascunhoTela("fechar").catch(() => {});
  const folha = '<div id="previaRel">' + previaFech() + '</div>';
  return `<div class="card"><h2>Fechamento da aferição</h2>
    <p class="meta">Confira o relatório, assine e anexe os prints do Veeder-Root (início e final de cada combustível).</p>${folha}</div>
  <div class="card"><h2><span class="sec-num">1</span>Quem assina</h2>
    <p class="meta">Dois frentistas: um da pista do diesel e outro da pista da gasolina.</p>
    <div class="ass-row">
      <div><label class="f">Frentista · DIESEL<input id="fNomeD" class="inp" value="${esc(nomeIni("diesel"))}"></label>${assinaturaBox("diesel", "Assinatura do frentista do diesel")}</div>
      <div><label class="f">Frentista · GASOLINA<input id="fNomeG" class="inp" value="${esc(nomeIni("gasolina"))}"></label>${assinaturaBox("gasolina", "Assinatura do frentista da gasolina")}</div>
      <div><label class="f">Líder<select id="fLider" class="inp">${LIDERES.map(n => `<option value="${esc(n)}" ${n === liderIni ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>${assinaturaBox("lider", "Assinatura do líder")}</div>
    </div></div>
  <div class="card"><h2><span class="sec-num">2</span>Print do Veeder-Root</h2>
    <p class="meta">Só aparecem os tanques dos combustíveis aferidos neste dia. Um print de início e um de final para cada tanque.</p>
    ${slots.map(sl => `<div style="border:2px solid #94a3b8;border-radius:12px;padding:4px 12px 2px;margin:12px 0;background:#f8fafc"><h3 style="margin:8px 0 0;font-size:16px">⛽ ${sl.nome}</h3>`
      + linhaPend(pk(sl.k, "antes"), "Início (antes de descarregar)", vDe(sl.k, "antes"))
      + linhaPend(pk(sl.k, "depois"), "Final (terminou de descarregar)", vDe(sl.k, "depois")) + "</div>").join("") || '<p class="meta">Nenhum combustível aferido nesta rodada.</p>'}</div>
  <div class="card"><h2><span class="sec-num">3</span>Observação</h2>
    <p class="meta">Escreva o que aconteceu na aferição. Se não teve nada, deixe em branco. Se tiver algo para fotografar, anexe a foto.</p>
    <textarea id="fObs" class="inp" rows="3" style="width:100%" placeholder="Ex.: bico 06 com vazamento na mangueira; técnico avisado" oninput="TEC.obsTxt=this.value">${esc(TEC.obsTxt || "")}</textarea>
    ${linhaPend("obs", "Fotos da observação", RB ? (RB.fotos_obs || []) : [])}
    ${RB ? '<p class="meta">Fotos já salvas aparecem em verde e não podem ser apagadas; para acrescentar, tire ou anexe novas.</p>' : ""}</div>
  <button class="btn" onclick="salvaFechamento()">💾 Salvar relatório</button>
  <button class="btn sec" onclick="S.aba='afericao';render()">Voltar à aferição</button>`;
}
async function salvaFechamento(){
  const F = TEC.fech; if (!F) return;
  const nomeD = (document.getElementById("fNomeD").value || "").trim(), nomeG = (document.getElementById("fNomeG").value || "").trim(), lider = (document.getElementById("fLider").value || "").trim();
  const nome = nomeD + " (diesel) · " + nomeG + " (gasolina)";
  if (!nomeD || !nomeG) return toast("Digite o nome dos dois frentistas (diesel e gasolina).");
  if (!lider) return toast("Digite o nome do líder.");
  if (!(TEC.form.ass || {}).diesel) return toast("Falta a assinatura do frentista do diesel.");
  if (!(TEC.form.ass || {}).gasolina) return toast("Falta a assinatura do frentista da gasolina.");
  if (!(TEC.form.ass || {}).lider) return toast("Falta a assinatura do líder.");
  const FUEL = slotsDaLista(F.lista).map(sl => sl.k), CARRY = LEGADOS.filter(c => cntVeeder(c));
  const falta = [];
  for (const c of FUEL) {
    if (!cntVeeder(c, "antes") && !PEND[pk(c, "antes")].length) falta.push(NOME_COMB[c].toLowerCase() + " (início)");
    if (!cntVeeder(c, "depois") && !PEND[pk(c, "depois")].length) falta.push(NOME_COMB[c].toLowerCase() + " (final)");
  }
  if (falta.length && !window.confirm("Falta print do Veeder-Root: " + falta.join(", ") + ". Salvar mesmo assim?")) return;
  LS.set(K.nome, nomeD); LS.set(LIDER_KEY, lider);
  try {
    const tanque = [];
    const veeder = {};
    for (const c of [...FUEL, ...CARRY]) {
      veeder[c] = {antes: vDe(c, "antes"), depois: vDe(c, "depois")};
      for (const et of ["antes", "depois"]) for (const f of (PEND[pk(c, et)] || [])) veeder[c][et].push(await caminhoFoto(f, "veeder"));
    }
    const vTodos = [...FUEL, ...CARRY].flatMap(c => [...veeder[c].antes, ...veeder[c].depois]);
    const obsGeral = (document.getElementById("fObs").value || "").trim();
    const fotosObs = [...((TEC.reab || {}).fotos_obs || [])]; for (const f of PEND.obs) fotosObs.push(await caminhoFoto(f, "obs"));
    const ass = {diesel: TEC.form.ass.diesel, gasolina: TEC.form.ass.gasolina, lider: TEC.form.ass.lider};
    const fech = {tipo: "fechamento", rodada: F.rodada, dia: S.dia, nome_frentista: nome, nomes: {diesel: nomeD, gasolina: nomeG}, nome_lider: lider, assinaturas: ass, fotos_tanque: tanque, lista: F.lista, veeder, obs_geral: obsGeral, fotos_obs: fotosObs};
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "fechamento", bombas: [fech]}, {prefer: "return=minimal"});
    await api("POST", "/rest/v1/sv_marcacoes", {id: uuid(), filial: S.filial, dia: S.dia, item_id: "afericao", acao: "feito", nome, hora_br: agora()}, {prefer: "return=minimal"});
    await encerraRascunhoTela("fechar").catch(() => {});   // fechamento gravado: rascunho encerrado
    const urls = {};
    for (const e of F.lista) for (const p of (e.fotos || [])) urls[p] = await urlFoto(p);
    for (const p of tanque) urls[p] = await urlFoto(p);
    for (const p of vTodos) urls[p] = await urlFoto(p);
    for (const p of fotosObs) urls[p] = await urlFoto(p);
    await fotosLimpaGrupos("pend:"); resetPend();   // fechamento gravado: fotos do aparelho saem
    LS.del(RODADA_KEY); TEC.rod = []; TEC.rodN = 0; TEC.rodLido = false; TEC.afs = null; TEC.rels = null; TEC.relsOk = false; TEC.fech = null; TEC.form = {}; TEC.veederOk = false; TEC.veeder = []; TEC.reab = null; resetPend();
    TEC.resultado = {dia: S.dia, nome, nomes: {diesel: nomeD, gasolina: nomeG}, nomeLider: lider, lista: F.lista, urls, rodada: F.rodada, ass, tanque, veeder, obs: obsGeral, fotosObs, salvo: new Date().toISOString()};
    S.aba = "resultado"; render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}
/* relatório geral: todo fechamento salvo fica aqui (registro permanente, sem apagar) */
async function garantirRels(force){
  if (TEC.relsOk && !force) return;
  TEC.relsOk = true; TEC.rels = []; TEC.abertas = [];
  try {
    /* uma leitura só: fechamentos, bicos de aferições em aberto e apagadas (apagar = registro novo, nada some do banco) */
    const regs = await api("GET", "/rest/v1/sv_afericoes?select=id,criado_em,dia,nome,bombas&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.asc&limit=1000") || [];
    const apagadas = new Set(), fech = new Map(), grupos = new Map(), veed = new Map(), visitas = [];
    for (const r of regs) for (const e of (r.bombas || [])) {
      if (e.tipo === "visita") { visitas.push({id: r.id, criado: r.criado_em, v: e}); continue; }
      const rid = e.rodada; if (!rid) continue;
      if (e.tipo === "apagada") { apagadas.add(rid); continue; }
      if (e.tipo === "fechamento") { fech.set(rid, {id: r.id, criado: r.criado_em, f: e}); continue; }
      if (e.tipo === "reaberta") { fech.delete(rid); continue; }
      if (e.tipo === "veeder") { if (!veed.has(rid)) veed.set(rid, []); veed.get(rid).push(e); continue; }
      if (e.tipo) continue;
      if (!grupos.has(rid)) grupos.set(rid, {dia: r.dia, nome: r.nome, mapa: new Map()});
      const k = e.bomba + "|" + e.bico;
      if (e.excluido) grupos.get(rid).mapa.delete(k); else grupos.get(rid).mapa.set(k, e);
    }
    TEC.rels = [...fech.values()].filter(x => !apagadas.has(x.f.rodada)).map(x => ({...x, veed: veed.get(x.f.rodada) || []}));
    TEC.visitas = visitas.sort((a, b) => a.criado < b.criado ? 1 : -1);
    TEC.abertas = [...grupos].filter(([rid]) => !fech.has(rid) && !apagadas.has(rid))
      .map(([rid, g]) => ({rodada: rid, dia: g.dia, nome: g.nome, lista: [...g.mapa.values()].sort((a, b) => a.bico - b.bico)}))
      .filter(a => a.lista.length);
    render();
  } catch (e) { toast("Não consegui ler os relatórios: " + e.message); }
}
async function apagaRodada(rid, aberta){
  const txt = aberta ? "Apagar esta aferição em aberto? Os bicos salvos nela saem da lista." : "Apagar este relatório? Ele some da lista de relatórios.";
  if (!window.confirm(txt + "\n\nTem certeza?")) return;
  const nome = LS.get(K.nome, "");
  try {
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "apagada", bombas: [{tipo: "apagada", rodada: rid, por: nome, quando: agora()}]}, {prefer: "return=minimal"});
    if (LS.get(RODADA_KEY, null) === rid) LS.del(RODADA_KEY);
    TEC.rod = []; TEC.rodN = 0; TEC.rodLido = false; TEC.afs = null; TEC.relsOk = false;
    TEC.veederOk = false; TEC.veeder = [];
    toast("Aferição apagada."); garantirRels(true);
  } catch (e) { toast("Não foi possível apagar: " + e.message); }
}
function continuaRodada(rid){
  LS.set(RODADA_KEY, rid); TEC.rod = []; TEC.rodLido = false; TEC.afs = null; TEC.veederOk = false;
  S.aba = "afericao"; render(); window.scrollTo(0, 0);
  toast("Aferição aberta. Toque em Finalizar para gerar o relatório.");
}
/* data no ícone: dia grande e mês/ano, para achar a aferição pela data */
function badgeData(iso){
  const M = ["JAN","FEV","MAR","ABR","MAI","JUN","JUL","AGO","SET","OUT","NOV","DEZ"];
  const [a, m, d] = String(iso).slice(0, 10).split("-");
  return `<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;width:62px;min-width:62px;height:62px;border-radius:14px;background:#1f2937;color:#fff"><b style="font-size:22px;line-height:1">${d}</b><span style="font-size:11px;font-weight:800;letter-spacing:.5px">${M[+m - 1] || ""} ${a}</span></div>`;
}
/* domingo que começa a semana da data (aferição é feita aos domingos) */
function domingoDa(iso){
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  const t = new Date(Date.UTC(a, m - 1, d)); t.setUTCDate(t.getUTCDate() - t.getUTCDay());
  return t.toISOString().slice(0, 10);
}
function viewRelatorios(){
  garantirRels();
  if (!TEC.relsOk || !TEC.rels) return `<div class="card"><p class="meta">Carregando relatórios…</p></div>`;
  const topo = blocosManutencao();
  const abertas = TEC.abertas || [];
  const blocoAberto = abertas.length ? `<div class="card"><h2>⏳ Aferições em aberto</h2>
    <p class="meta">Bicos já salvos, mas a aferição ainda não foi finalizada. Ela vira relatório ao tocar em Finalizar.</p>
    ${abertas.map(a => `<div class="item" role="button" onclick="continuaRodada('${a.rodada}')" style="display:flex;align-items:center;gap:10px;cursor:pointer">${badgeData(a.dia)}<div class="nome"><b>${dataBr(a.dia)}</b> · Nº ${esc(String(a.rodada).slice(0, 6).toUpperCase())} · ${esc(a.nome || "")}
      <div class="meta">${a.lista.map(e => "Bico " + pad(e.bico) + " (" + esc(e.bomba) + ")" + (e.reparo ? " ⚠️" : "")).join(" · ")}</div></div>
      <button class="t" onclick="event.stopPropagation();continuaRodada('${a.rodada}')">Continuar</button>
      <button class="t" onclick="event.stopPropagation();apagaRodada('${a.rodada}', true)">🗑️ Apagar</button></div>`).join("")}</div>` : "";
  if (!TEC.rels.length) return `${topo}${blocoAberto}<div class="card"><h2>📚 Relatórios gerais</h2><p class="meta">Nenhum relatório finalizado ainda. Ao finalizar uma aferição, ela aparece aqui.</p></div>`;
  const semanas = new Map();
  for (const x of TEC.rels) { const dom = domingoDa(x.f.dia); if (!semanas.has(dom)) semanas.set(dom, []); semanas.get(dom).push(x); }
  const ordem = [...semanas.keys()].sort().reverse();
  const bloco = x => { const f = x.f, ruins = f.lista.filter(e => e.reparo).length;
    return `<div class="item" role="button" onclick="abreRelatorio('${x.id}')" style="display:flex;align-items:center;gap:10px;cursor:pointer">${badgeData(f.dia)}<div class="nome"><b>${dataBr(f.dia)}</b> · Rodada ${esc(String(f.rodada).slice(0, 6).toUpperCase())}
      <div class="meta">${esc(f.nome_frentista)} · líder ${esc(f.nome_lider)} · ${f.lista.length} bicos · ${ruins ? "⚠️ " + ruins + " para manutenção" : "✅ tudo OK"}</div></div>
      <button class="t" onclick="abreRelatorio('${x.id}')">Abrir</button>
      <button class="t" onclick="event.stopPropagation();apagaRodada('${f.rodada}', false)">🗑️</button></div>`; };
  return `${topo}${blocoAberto}<div class="card"><h2>📚 Relatórios gerais</h2>
    <p class="meta">Aferições finalizadas, agrupadas por semana (começa no domingo).</p></div>
    ${ordem.map(dom => { const lista = semanas.get(dom).sort((a, b) => a.f.dia < b.f.dia ? 1 : -1);
      const ruins = lista.reduce((n, x) => n + x.f.lista.filter(e => e.reparo).length, 0);
      const fim = new Date(dom + "T12:00:00Z"); fim.setUTCDate(fim.getUTCDate() + 6);
      return `<div class="card"><h3 class="grp">Semana de ${dataBr(dom)} a ${dataBr(fim.toISOString().slice(0, 10))}</h3>
        <p class="meta">${lista.length} aferição(ões) · ${ruins ? "⚠️ " + ruins + " bico(s) com manutenção" : "✅ nenhum bico com manutenção"}</p>
        ${lista.map(bloco).join("")}</div>`; }).join("")}`;
}
async function abreRelatorio(id){
  const x = (TEC.rels || []).find(r => r.id === id); if (!x) return;
  const f = x.f, urls = {};
  const vDoRel = (c, et) => [...(((f.veeder || {})[c] || {})[et] || []), ...(x.veed || []).filter(v => v.comb === c && v.etapa === et).flatMap(v => v.fotos || [])];
  const veeder = {}, todas = [];
  for (const c of VEEDER_COMB) { veeder[c] = {antes: vDoRel(c, "antes"), depois: vDoRel(c, "depois")}; todas.push(...veeder[c].antes, ...veeder[c].depois); }
  try {
    for (const e of f.lista) for (const p of (e.fotos || [])) urls[p] = await urlFoto(p);
    for (const p of (f.fotos_tanque || [])) urls[p] = await urlFoto(p);
    for (const p of todas) urls[p] = await urlFoto(p);
    for (const p of (f.fotos_obs || [])) urls[p] = await urlFoto(p);
  } catch (e) { toast("Algumas fotos não carregaram: " + e.message); }
  TEC.resultado = {dia: f.dia, nome: f.nome_frentista, nomeLider: f.nome_lider, lista: f.lista, urls, rodada: f.rodada, ass: f.assinaturas, tanque: f.fotos_tanque || [], veeder, obs: f.obs_geral || "", fotosObs: f.fotos_obs || [], nomes: f.nomes, salvo: x.criado};
  S.aba = "resultado"; render(); window.scrollTo(0, 0);
}
/* litros tirados: cada medida (Rápida/Lenta/repetição) é de 20 L, lido do nome da medida */
function litrosDe(e){
  const t = (e.tentativas && e.tentativas.length) ? e.tentativas : (e.medidas || []);
  return t.reduce((n, x) => { const m = /(\d+(?:[.,]\d+)?)\s*L/i.exec(x.nome || ""); return n + (m ? parseFloat(m[1].replace(",", ".")) : 20); }, 0);
}
function resumoLitros(lista){
  const mapa = new Map();
  for (const e of lista) { const p = e.produto || "Outros"; if (!mapa.has(p)) mapa.set(p, {bicos: 0, litros: 0}); const g = mapa.get(p); g.bicos++; g.litros += litrosDe(e); }
  return [...mapa].map(([produto, g]) => ({produto, ...g}));
}
function dataHora(iso){
  const d = iso ? new Date(iso) : null;
  return d && !isNaN(d) ? d.toLocaleString("pt-BR", {day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit"}) : "";
}
/* baixa o relatório como arquivo (funciona no celular); fotos viram parte do arquivo, não ficam como link */
async function embutirFotos(urls){
  const out = {};
  for (const [k, u] of Object.entries(urls || {})) {
    try { const b = await (await fetch(u)).blob(); out[k] = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); }); }
    catch (e) { out[k] = u; }
  }
  return out;
}
/* carrega a biblioteca de PDF só quando o usuário pede (não pesa na abertura) */
function carregaScript(src){
  return new Promise((ok, erro) => { const e = document.createElement("script"); e.src = src; e.onload = ok; e.onerror = () => erro(new Error("sem internet para gerar o PDF")); document.head.appendChild(e); });
}
async function garantePdfLib(){
  if (!window.jspdf) await carregaScript("https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js");
  if (!window.html2canvas) await carregaScript("https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js");
}
/* gera o PDF (A4 deitado) no próprio aparelho e entrega: compartilhar (salvar em Arquivos/Downloads) ou baixar */
/* confere se a imagem não saiu em branco */
function semConteudo(cv){
  const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data;
  for (let i = 0; i < d.length; i += 4 * 97) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) return false;
  return true;
}
/* PDF A4 deitado: a folha é desenhada numa tela visível (sobreposição), vira imagem e é dividida em páginas */
async function baixarRelatorio(kind){
  const R = kind === "visita" ? TEC.visitaRel : kind === "solic" ? TEC.solic : TEC.resultado; if (!R) return;
  const ov = document.createElement("div");
  ov.style.cssText = "position:fixed;inset:0;background:#fff;z-index:99999;overflow:auto;padding:8px";
  ov.innerHTML = '<p style="font-family:Arial;font-weight:700;margin:6px 0">Gerando o PDF… aguarde</p><div id="pdfbox"></div>';
  document.body.appendChild(ov);
  try {
    await garantePdfLib();
    const urls = await embutirFotos(R.urls);
    const ruins = kind === "visita" ? [] : R.lista.filter(e => e.reparo);
    const box = ov.querySelector("#pdfbox");
    box.style.cssText = "width:760px;background:#fff;padding:6px;font-family:Arial,Helvetica,sans-serif;color:#111;font-size:10px";
    box.insertAdjacentHTML("afterbegin", "<style>" + `#pdfbox{font-size:9px}
#pdfbox .folha{padding:2px;border:0;overflow:visible}
#pdfbox .grade{min-width:0!important;width:100%;table-layout:fixed}
#pdfbox .grade th{font-size:7px;padding:2px 1px;line-height:1.05}
#pdfbox .grade td{font-size:8px;padding:1px 2px;line-height:1.1}
#pdfbox .grade td.bico{font-size:9px;white-space:normal}
#pdfbox .pill{font-size:7.5px;padding:1px 3px}
#pdfbox .cab td{padding:3px 5px}
#pdfbox .cab img{height:26px}
#pdfbox .cab .tit{font-size:12px}
#pdfbox .info{padding:3px 5px;font-size:9.5px;gap:4px}
#pdfbox .final{margin-top:5px;padding:5px 8px;font-size:11px}
#pdfbox .final small{font-size:9px}
#pdfbox .rodape{margin-top:5px}
#pdfbox .rodape td{height:30px;font-size:8.5px;padding:2px}
#pdfbox .sigbox{height:26px}
#pdfbox .ass-f{max-height:26px;max-width:130px}
#pdfbox .litros{margin-top:5px}
#pdfbox .litros td,#pdfbox .litros th{font-size:9px;padding:2px 4px}
#pdfbox .tanque{margin-top:5px}
#pdfbox h2{font-size:11px;margin:5px 0 2px}
#pdfbox h3{font-size:10px;margin:4px 0 1px}
#pdfbox p{margin:1px 0}
#pdfbox .reg{margin:2px 0;font-size:9px}
#pdfbox .tgrid{gap:3px;margin-top:2px}
#pdfbox .tgrid img{width:56px!important;height:42px!important;border-radius:2px}` + "</style>");
    box.innerHTML = kind === "visita" ? visitaHTML({...R, urls}) : kind === "solic" ? solicHTML({...R, urls}) : folhaHTML({...R, urls}) + (ruins.length ? `<div style="margin-top:14px"><h2>Bicos para manutenção · fotos</h2>${laudoCorpo({lista: ruins, urls})}</div>` : "");
    await new Promise(r => setTimeout(r, 400));
    const cv = await window.html2canvas(box, {scale: 2, backgroundColor: "#ffffff", useCORS: true, logging: false});
    if (semConteudo(cv)) throw new Error("o PDF saiu em branco, tente de novo");
    const pdf = new window.jspdf.jsPDF({orientation: "portrait", unit: "mm", format: "a4"});
    const W = 194, H = 281, pxMm = cv.width / W, pagPx = Math.floor(H * pxMm);
    for (let y = 0, pg = 0; y < cv.height; y += pagPx, pg++) {
      const h = Math.min(pagPx, cv.height - y);
      const sl = document.createElement("canvas"); sl.width = cv.width; sl.height = h;
      sl.getContext("2d").drawImage(cv, 0, y, cv.width, h, 0, 0, cv.width, h);
      if (pg > 0) pdf.addPage("a4", "portrait");
      pdf.addImage(sl.toDataURL("image/jpeg", 0.92), "JPEG", 8, 8, W, h / pxMm);
    }
    const nome = kind === "visita" ? `manutencao-visita-${S.filial || "filial"}-${R.dia}.pdf` : kind === "solic" ? `solicitacao-manutencao-${S.filial || "filial"}-${R.dia}.pdf` : `afericao-${S.filial || "filial"}-${R.dia}.pdf`;
    const arq = new File([pdf.output("blob")], nome, {type: "application/pdf"});
    ov.remove();
    if (navigator.canShare && navigator.canShare({files: [arq]})) {
      try { await navigator.share({files: [arq], title: nome}); toast("PDF pronto. Guarde o papel impresso ou o arquivo."); return; }
      catch (e) { if (e && e.name === "AbortError") return; }
    }
    const url = URL.createObjectURL(arq);
    const a = document.createElement("a"); a.href = url; a.download = nome;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 8000);
    toast("PDF baixado. Guarde o papel impresso ou o arquivo.");
  } catch (e) { ov.remove(); toast("Não consegui gerar o PDF: " + e.message); }
}
function veederHTML(R){
  const im = p => `<img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt="">`;
  const v = R.veeder || {};
  const blocos = slotsComPrint(v).map(c => {
    const a = (v[c] || {}).antes || [], d = (v[c] || {}).depois || [];
    if (!a.length && !d.length) return "";
    return `<p><b>${NOME_COMB[c]}</b></p>${a.length ? `<p>Início (antes de descarregar):</p><div class="tgrid">${a.map(im).join("")}</div>` : ""}${d.length ? `<p>Final (terminou de descarregar):</p><div class="tgrid">${d.map(im).join("")}</div>` : ""}`;
  }).join("");
  return blocos ? `<div class="tanque"><b>Prints do Veeder-Root</b>${blocos}</div>` : "";
}
/* folha no mesmo formato do RG-PST-0037 (tela e PDF usam este mesmo desenho) */
const FOLHA_CSS = `.folha{font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;overflow-x:auto}
.folha table{border-collapse:collapse;width:100%}
.folha .cab td{border:1px solid #111;padding:6px 8px;vertical-align:middle}
.folha .cab img{height:46px}
.folha .cab .tit{text-align:center;font-size:15px;font-weight:800}
.folha .cab .tit span{display:block;font-size:11px;color:#555;font-weight:normal;margin-top:2px}
.folha .cab .cod{text-align:center;font-size:12px;font-weight:800;white-space:nowrap}
.folha .cab .cod span{display:block;font-size:10px;color:#555;font-weight:normal}
.folha .info{display:flex;justify-content:space-between;gap:10px;border:1px solid #111;border-top:0;padding:6px 8px;font-size:12px;flex-wrap:wrap}
.folha .grade{margin-top:8px;min-width:880px}
.folha .grade th{background:#1f2937;color:#fff;font-size:9px;padding:4px;border:1px solid #374151;text-align:center;line-height:1.15}
.folha .grade td{border:1px solid #cbd5e1;padding:4px;font-size:10px;text-align:center;vertical-align:middle}
.folha .grade tr:nth-child(even) td{background:#f8fafc}
.folha .grade td.bico{text-align:left;font-weight:800;font-size:12px;white-space:nowrap}
.folha .pill{display:inline-block;padding:2px 6px;border-radius:999px;font-weight:800;font-size:10px;white-space:nowrap}
.folha .pill.ok{background:#dcfce7;color:#166534}
.folha .pill.fora{background:#fee2e2;color:#991b1b}
.folha .pill.man{background:#b91c1c;color:#fff}
.folha .pill.bom{background:#15803d;color:#fff}
.folha .ass{width:96px;height:36px;object-fit:contain}
.folha .final{margin-top:10px;border-radius:8px;padding:10px 12px;color:#fff;font-size:15px;font-weight:800}
.folha .final small{display:block;font-weight:normal;font-size:11px;margin-top:3px}
.folha .final.man{background:#b91c1c}.folha .final.bom{background:#15803d}
.folha .rodape{margin-top:10px}
.folha .rodape td{border:1px solid #111;text-align:center;font-size:10px;height:54px;vertical-align:bottom;padding:4px;width:25%}
.folha .rodape td span{display:block;border-top:1px solid #111;margin-top:4px;padding-top:2px}
.folha .sigbox{height:44px;display:flex;align-items:flex-end;justify-content:center}
.folha .ass-f{max-height:44px;max-width:160px;object-fit:contain}
.folha .tanque{margin-top:12px}
.folha .litros{margin-top:10px;max-width:520px;border-collapse:collapse}
.folha .litros th{background:#1f2937;color:#fff;font-size:10px;padding:5px;border:1px solid #374151}
.folha .litros td{border:1px solid #111;font-size:12px;padding:5px;text-align:center}
.folha .litros tr.tot td{background:#f1f5f9}
.folha .tgrid{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.folha .tgrid img{width:200px;height:150px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1}`;
/* observações e fotos: observação geral do fechamento + motivos, observações e fotos de cada bico */
function obsHTML(R){
  const im = p => `<img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt="">`;
  const motivo = e => Array.isArray(e.motivos) ? e.motivos.join(", ") : (e.motivos || "");
  const bicos = R.lista.filter(e => e.obs || motivo(e) || (e.fotos || []).length).map(e =>
    `<div class="reg"><b>Bico ${pad(e.bico)} · ${esc(e.produto || "")}</b>${motivo(e) ? `<div class="meta">Motivo: ${esc(motivo(e))}</div>` : ""}${e.obs ? `<div class="meta">Observação: ${esc(e.obs)}</div>` : ""}${(e.fotos || []).length ? `<div class="tgrid">${(e.fotos || []).map(im).join("")}</div>` : ""}</div>`).join("");
  const fotos = (R.fotosObs || []).length ? `<div class="tgrid">${(R.fotosObs || []).map(im).join("")}</div>` : "";
  return `<div class="tanque"><b>Observações e fotos</b><p><b>Observação geral:</b> ${R.obs ? esc(R.obs) : "nenhuma"}</p>${fotos}${bicos}</div>`;
}
function folhaHTML(R){
  const itens = (R.lista[0] && R.lista[0].itens) || [];
  const perfil = S.perfil || {}, filial = perfil.nome_filial || "";
  const ruins = R.lista.filter(e => e.reparo), ass = R.ass || {};
  const cel = m => m ? `<span class="pill ${m.aceito ? "ok" : "fora"}">${fmt(m.valor)}</span>` : "—";
  const st = t => { if (!t) return "—"; const marcado = t.status === "nok";
    if (t.tipo === "marca") return marcado ? '<span class="pill fora">SIM</span>' : '<span class="pill ok">NÃO</span>';
    return marcado ? '<span class="pill fora">FORA</span>' : '<span class="pill ok">OK</span>'; };
  const rodada = R.rodada ? String(R.rodada).slice(0, 6).toUpperCase() : "";
  const sig = (img, nome, rot) => `<td><div class="sigbox">${img ? `<img class="ass-f" src="${img}" alt="">` : ""}</div><span>${rot}${nome ? "<br><b>" + esc(nome) + "</b>" : ""}</span></td>`;
  const tanque = (R.tanque || []).map(p => `<img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt="">`).join("");
  return `<style>${FOLHA_CSS}</style><div class="folha">
    <table class="cab"><tr>
      <td style="width:18%"><img src="logo-aldo.png" alt="Posto Aldo"></td>
      <td class="tit">CHECK LIST - AFERIÇÃO DE BOMBAS<span>Posto Aldo · ${esc(filial)}</span></td>
      <td class="cod">RG-PST-0037<span>Nº ${esc(rodada)}</span></td></tr></table>
    <div class="info"><span><b>UNIDADE:</b> ${esc(filial)}</span><span><b>CÓDIGO DA FILIAL:</b> ${esc(S.filial || "")}</span><span><b>DATA DA AFERIÇÃO:</b> ${dataBr(R.dia)}</span><span><b>SALVO EM:</b> ${R.salvo ? dataHora(R.salvo) : "—"}</span><span><b>AFERIDO POR:</b> ${esc(R.nome || "")}</span><span><b>LÍDER:</b> ${esc(R.nomeLider || "")}</span><span><b>BICOS AFERIDOS:</b> ${R.lista.length}</span></div>
    <table class="grade"><tr>
      <th>BICO</th><th>PRODUTO</th><th>RÁPIDA<br>20 L</th><th>LENTA<br>20 L</th><th>3ª</th>
      ${itens.map(t => `<th>${esc(t.nome)}</th>`).join("")}<th>SITUAÇÃO</th></tr>
      ${R.lista.map(e => { const reps = (e.tentativas || []).filter(t => t.n === 3);
        return `<tr><td class="bico">Bico ${pad(e.bico)}</td><td>${esc(e.produto || "")}</td>
          <td>${cel(e.medidas[0])}</td><td>${cel(e.medidas[1])}</td>
          <td>${reps.length ? reps.map(r => `${esc(r.nome.split(" - ")[0])} ${fmt(r.valor)}`).join("<br>") : "—"}</td>
          ${itens.map((t, i) => `<td>${st((e.itens || [])[i])}</td>`).join("")}
          <td><span class="pill ${e.reparo ? "man" : "bom"}">${e.reparo ? "MANUTENÇÃO" : "OK"}</span></td></tr>`; }).join("")}
    </table>
    <div class="final ${ruins.length ? "man" : "bom"}">${ruins.length ? "CHAMAR O TÉCNICO" : "NÃO PRECISA CHAMAR O TÉCNICO"}
      <small>${ruins.length ? "Bicos para manutenção: " + ruins.map(e => "Bico " + pad(e.bico)).join(", ") : "Todos os " + R.lista.length + " bicos aferidos estão dentro da faixa normal do posto."}</small></div>
    <table class="litros"><tr><th>COMBUSTÍVEL</th><th>BICOS</th><th>LITROS TIRADOS</th></tr>
      ${resumoLitros(R.lista).map(g => `<tr><td>${esc(g.produto)}</td><td>${g.bicos}</td><td><b>${g.litros.toLocaleString("pt-BR")} L</b></td></tr>`).join("")}
      <tr class="tot"><td><b>TOTAL</b></td><td><b>${R.lista.length}</b></td><td><b>${R.lista.reduce((n, e) => n + litrosDe(e), 0).toLocaleString("pt-BR")} L</b></td></tr></table>
    <table class="rodape"><tr>${sig(ass.diesel || ass.frentista, (R.nomes && R.nomes.diesel) || R.nome, "Frentista · Diesel")}${sig(ass.gasolina, (R.nomes && R.nomes.gasolina) || "", "Frentista · Gasolina")}${sig(ass.lider, R.nomeLider, "Líder")}${sig(null, "", "Supervisor")}</tr></table>
    ${obsHTML(R)}
    ${veederHTML(R)}
    ${tanque ? `<div class="tanque"><b>Prova de devolução ao tanque</b><div class="tgrid">${tanque}</div></div>` : ""}
  </div>`;
}
function laudoCorpo(R){
  return R.lista.map(e => `<div class="reg"><b>Bico ${pad(e.bico)} · ${esc(e.produto || "")}</b> ${e.reparo ? '<span class="tag pen">MANUTENÇÃO</span>' : '<span class="tag ok">OK</span>'}
    ${e.obs ? `<div class="meta">Observação: ${esc(e.obs)}</div>` : ""}
    <div class="fotos">${(e.fotos || []).map(p => `<figure><img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt=""></figure>`).join("")}</div></div>`).join("");
}
function viewResultado(){
  const R = TEC.resultado; if (!R) return viewAferCarros();
  const ruins = R.lista.filter(e => e.reparo);
  const topo = ruins.length
    ? `<div class="destaque-alerta"><h2>⚠️ CHAMAR O TÉCNICO</h2><p>${ruins.length} bico(s) para manutenção: ${ruins.map(e => "Bico " + e.bico).join(", ")}</p></div>`
    : `<div class="destaque-ok"><h2>✅ NÃO PRECISA CHAMAR O TÉCNICO</h2><p>Todos os ${R.lista.length} bicos dentro da faixa normal.</p></div>`;
  return `${topo}<div class="card">${folhaHTML(R)}</div>
    ${ruins.length ? `<div class="card"><h2>Bicos para manutenção · fotos</h2>${laudoCorpo({lista: ruins, urls: R.urls})}</div>` : ""}
    <div class="card"><h2>🧾 Prints do Veeder-Root deste dia</h2>
      <p class="meta">Início e final de cada combustível. Os prints ficam anexados ao relatório e aparecem na impressão.</p>
      ${slotsComPrint(TEC.resultado.veeder || {}).map(c => `<h3 style="margin:12px 0 0;font-size:16px">⛽ ${NOME_COMB[c]}</h3>` + ["antes", "depois"].map(et => { const k = ((((TEC.resultado.veeder || {})[c]) || {})[et] || []).length; return `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #e2e8f0"><b>${et === "antes" ? "Início" : "Final"} · ${k} print(s)</b>${camGal(`anexaVeeder('${et}', '${c}', this)`, `camAnexa('${et}', '${c}')`)}</div>`; }).join("")).join("")}
    </div>
    <p class="meta" style="font-weight:700">📌 Este relatório fica salvo no sistema. Guarde o papel: baixe o PDF e imprima, ou salve o arquivo.</p>
    <button class="btn" onclick="baixarRelatorio()">⬇️ Baixar PDF (para anexar)</button>
    <button class="btn sec" onclick="imprimeLaudo()">🖨️ Imprimir / salvar como PDF</button>
    <button class="btn sec" onclick="S.aba='relatorios';render()">📚 Ver relatórios gerais</button>
    <button class="btn sec" onclick="S.aba='afericao';render()">Nova aferição</button>`;
}
function imprimeLaudo(){
  const R = TEC.resultado; if (!R) return;
  const w = window.open("", "_blank");
  if (!w) return toast("O navegador bloqueou a janela. Permita pop-ups para baixar o PDF.");
  const ruins = R.lista.filter(e => e.reparo);
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Aferição de bombas ${esc(R.dia)}</title>
    <style>@page{size:A4 landscape;margin:8mm}body{margin:0;font-family:Arial,Helvetica,sans-serif}.quebra{page-break-before:always}
    .reg{border:1px solid #e5e7eb;border-radius:8px;padding:8px;margin:8px 0;page-break-inside:avoid}.fotos{display:flex;gap:6px;flex-wrap:wrap}.fotos img{width:180px;height:135px;object-fit:cover;border-radius:4px}
    .tag{padding:2px 6px;border-radius:4px;color:#fff;font-size:10px;font-weight:bold}.tag.pen{background:#b91c1c}.tag.ok{background:#15803d}</style></head><body>
    ${folhaHTML(R)}
    ${ruins.length ? `<div class="quebra"><h2>Bicos para manutenção · fotos</h2>${laudoCorpo({lista: ruins, urls: R.urls})}</div>` : ""}
    </body></html>`);
  w.document.close(); setTimeout(() => w.print(), 700);
}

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
  const pr = proximaTroca(), ult = agendaPapel().slice().sort().pop();
  return `<div class="card"><h2>🔧 Troca do papel filtrante</h2>
    <div class="destaque-rodada"><b>Última troca:</b> ${ult ? dataBr(ult) : "não marcada ainda"}<br><b>Próxima troca:</b> ${pr ? dataBr(pr) : "marque a última troca no calendário"}</div>
    <label class="f">Trocar a cada (dias)<input type="number" min="1" class="inp" value="${papelIntervalo()}" onchange="mudaPapelDias(this.value)"></label>
    ${calendarioHTML()}
    <p class="meta">Toque no dia em que trocou. A próxima troca e o lembrete são calculados sozinhos.</p></div>`;
}
async function mudaPapelDias(v){
  const n = parseInt(v, 10); if (!(n > 0)) return toast("Digite um número de dias maior que zero.");
  S.agenda = Object.assign({}, S.agenda, {papel_dias: n});
  await salvaAgenda(); render();
}

/* ---- configuração (só admin): faixa normal, tarefas programadas, checklist e bombas ---- */
function viewConfig(){
  if (!isAdmin()) return `<div class="card"><p class="meta">Só o administrador configura esta tela.</p></div>`;
  const A = AF();
  return `<div class="card"><h2>📅 Aferições feitas</h2>
    <p class="meta">Calendário com os dias em que houve aferição. Toque no dia para ver as aferições e excluir ou alterar.</p>
    <button class="btn" onclick="abreCalAfer()">📅 Abrir calendário das aferições</button></div>
  <div class="card"><h2>📏 Faixa normal da aferição</h2>
    <p class="meta">Dentro da faixa o bico está normal; fora dela precisa de manutenção. Ex.: de -40 a +40, os valores +20, 0 e -20 estão normais; +60 e -60 não.</p>
    ${A.medidas.map((m, k) => `<div class="ass-row"><label class="f">${esc(m.nome)} · mínimo<input id="fmin${k}" type="number" step="20" class="inp" value="${m.min}"></label><label class="f">máximo<input id="fmax${k}" type="number" step="20" class="inp" value="${m.max}"></label></div>`).join("")}
    <p class="meta">Itens da aferição (uma linha cada): <b>nome</b> para OK/Fora, ou <b>nome | marca</b> para marcar se houver.</p>
    <textarea id="txtItens" class="inp" rows="8">${esc(A.itens.map(t => t.tipo === "marca" ? `${t.nome} | marca` : t.nome).join("\n"))}</textarea>
    <button class="btn" onclick="salvaAfericaoCfg()">💾 Salvar faixa e itens da aferição</button></div>
  <div class="card"><h2>📌 Tarefas programadas</h2>
    <p class="meta">Aparecem no checklist do dia programado (ex.: troca de algum produto, limpeza, conferência).</p>
    ${tarefasAtivas().map(t => `<div class="item"><div class="nome">${esc(t.nome)}<div class="meta">${t.tipo === "ciclo" ? "A cada " + t.a_cada + " dias, a partir de " + dataBr(t.inicio) : "Dias: " + (t.dias || []).slice().sort().map(dataBr).join(", ")}</div></div><button class="t" onclick="apagaTarefa('${t.id}')">Apagar</button></div>`).join("") || '<p class="meta">Nenhuma tarefa cadastrada.</p>'}
    <h3>Nova tarefa</h3>
    <label class="f">Nome<input id="tNome" class="inp" placeholder="Ex.: Limpeza dos filtros"></label>
    <label class="f">Quando<select id="tTipo" class="inp" onchange="tipoTarefa(this.value)"><option value="datas">Dias específicos</option><option value="ciclo">A cada N dias</option></select></label>
    <div id="tDatas"><label class="f">Dia<input type="date" id="tData" class="inp"></label></div>
    <div id="tCiclo" style="display:none"><label class="f">A cada (dias)<input type="number" id="tN" class="inp" min="1" value="30"></label><label class="f">A partir de<input type="date" id="tIni" class="inp"></label></div>
    <button class="btn sec" onclick="addTarefa()">+ Adicionar tarefa</button>
    <p class="meta">Para dias específicos, adicione um dia de cada vez: o mesmo nome junta os dias.</p></div>
  <div class="card"><h2>⛽ Bombas</h2><p class="meta">Uma por linha: nome; produto; número de bicos.</p>
    <textarea id="txtBombas" class="inp" rows="11">${esc(S.bombas.map(b => `${b.nome}; ${b.produto}; ${b.bicos}`).join("\n"))}</textarea>
    <button class="btn" onclick="salvaBombas()">💾 Salvar bombas</button></div>`;
}
function tipoTarefa(v){
  document.getElementById("tCiclo").style.display = v === "ciclo" ? "block" : "none";
  document.getElementById("tDatas").style.display = v === "ciclo" ? "none" : "block";
}
async function salvaAgendaTarefas(lista){
  S.agenda = Object.assign({}, S.agenda, {tarefas: lista});
  await salvaAgenda(); render();
}
async function addTarefa(){
  const nome = (document.getElementById("tNome").value || "").trim();
  if (!nome) return toast("Digite o nome da tarefa.");
  const tipo = document.getElementById("tTipo").value, lista = (S.agenda.tarefas || []).map(t => Object.assign({}, t, {dias: t.dias ? t.dias.slice() : undefined}));
  if (tipo === "ciclo") {
    const n = parseInt(document.getElementById("tN").value, 10), ini = document.getElementById("tIni").value;
    if (!(n > 0) || !ini) return toast("Informe a quantidade de dias e a data de início.");
    lista.push({id: uid(), nome, tipo: "ciclo", a_cada: n, inicio: ini, ativo: true});
  } else {
    const d = document.getElementById("tData").value;
    if (!d) return toast("Escolha o dia.");
    const t = lista.find(x => x.tipo !== "ciclo" && x.ativo !== false && x.nome === nome);
    if (t) t.dias = Array.from(new Set((t.dias || []).concat(d))).sort();
    else lista.push({id: uid(), nome, tipo: "datas", dias: [d], ativo: true});
  }
  await salvaAgendaTarefas(lista); toast("✅ Tarefa salva.");
}
/* apagar só desativa: o histórico das tarefas continua */
function apagaTarefa(id){
  salvaAgendaTarefas((S.agenda.tarefas || []).map(t => t.id === id ? Object.assign({}, t, {ativo: false}) : t));
}

async function salvaAfericaoCfg(){
  const A = AF();
  const medidas = A.medidas.map((m, k) => {
    const mn = parseInt(document.getElementById("fmin" + k).value, 10), mx = parseInt(document.getElementById("fmax" + k).value, 10);
    return {nome: m.nome, valores: m.valores, min: isNaN(mn) ? -40 : mn, max: isNaN(mx) ? 40 : mx};
  });
  if (medidas.some(m => m.min > m.max)) return toast("O mínimo não pode ser maior que o máximo.");
  const itens = document.getElementById("txtItens").value.split("\n").map(s => s.trim()).filter(Boolean).map(l => {
    const p = l.split("|").map(x => x.trim()); return {nome: p[0], tipo: /marca/i.test(p[1] || "") ? "marca" : "ok_fora"};
  });
  if (!itens.length) return toast("Cadastre pelo menos um item.");
  S.afericao = normAfericao({medidas, itens});
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, afericao: {medidas, itens}, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); toast("✅ Configuração salva."); render(); }
  catch (e) { toast("Não foi possível salvar: " + e.message); }
}
async function mudaProdBico(i, prod){
  const b = S.bombas[i]; if (!b) return;
  b.produto = prod;
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, bombas: S.bombas, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); toast("✅ Bico " + numBomba(b) + ": " + prod); render(); }
  catch (e) { toast("Não foi possível salvar: " + e.message); }
}
async function salvaBombas(){
  const lista = document.getElementById("txtBombas").value.split("\n").map(s => s.trim()).filter(Boolean).map(l => {
    const p = l.split(";").map(x => x.trim());
    return {nome: p[0], produto: p[1] || "", bicos: Math.max(1, parseInt(p[2], 10) || 2)};
  }).filter(b => b.nome);
  if (!lista.length) return toast("Cadastre pelo menos uma bomba.");
  lista.forEach(b => { const antes = S.bombas.find(o => o.nome === b.nome); if (antes && antes.pb) b.pb = antes.pb; });
  S.bombas = lista;
  try { await api("POST", "/rest/v1/sv_config?on_conflict=filial", {filial: S.filial, bombas: lista, atualizado_em: new Date().toISOString()}, {prefer: "resolution=merge-duplicates,return=minimal"}); toast("✅ Bombas salvas."); render(); }
  catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- visitas do técnico (vira documento salvo: itens, observação, fotos, prints do Veeder-Root e assinatura) ---------- */
function visitaAtual(){ if (!TEC.visita) TEC.visita = {dia: S.dia, tec: LS.get(K.nome, ""), itens: [], obs: ""}; return TEC.visita; }
function viewTecnico(){
  garantirTec(); restauraRascunhoTela("visita").catch(() => {});
  if (TEC.pend === null) carregaPend();
  garantirPendAf(); iniciaSync(false);
  if (TEC.visitaRel) return relatorioVisita();
  const V = visitaAtual();
  const marcado = (b, n) => V.itens.some(x => x.bomba === b.nome && x.bico === n);
  const grade = S.bombas.map((b, i) => `<div style="margin-top:8px"><b>${esc(b.nome)}</b>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:6px">
      ${bicosDe(b).map(n => `<button class="btn ${marcado(b, n) ? "" : "sec"}" style="margin:0;${marcado(b, n) ? "background:#16a34a;color:#fff" : ""}" onclick="toggleBico(${i}, ${n})">${marcado(b, n) ? "✓ " : ""}Bico ${n}<br><small>${esc(prodBico(b))}</small></button>`).join("")}
      </div></div>`).join("");
  const prints = VEEDER_COMB.map(c => `<h3 style="margin:12px 0 0;font-size:16px">⛽ ${NOME_COMB[c]}</h3>`
    + linhaPend("v" + c + "I", "Início (antes de descarregar)", 0)
    + linhaPend("v" + c + "F", "Final (terminou de descarregar)", 0)).join("");
  return `${pendTecHTML(V)}<div class="card"><h2>🛠️ Registrar visita do técnico</h2>
    <p class="meta">Registre cada bico mexido e o que foi feito, com fotos, prints do Veeder-Root e a assinatura do técnico. Ao salvar, sai o relatório da visita, que fica guardado.</p>
    <label class="f">Data<input type="date" class="inp" value="${V.dia || S.dia}" oninput="TEC.visita.dia=this.value"></label>
    <label class="f">Técnico<input class="inp" placeholder="Nome do técnico" value="${esc(V.tec)}" oninput="TEC.visita.tec=this.value"></label>
    <label class="f">Líder que acompanhou<select class="inp" onchange="TEC.visita.lider=this.value"><option value="">Escolha…</option>${LIDERES.map(n => `<option value="${esc(n)}" ${n === V.lider ? "selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
    <label class="f">Outros bicos mexidos <span class="meta">(os da lista acima não precisam ser marcados aqui)</span></label>
    ${grade}
    ${V.itens.map((it, k) => `<div class="card"><b>${esc(it.bomba)} · Bico ${it.bico}</b>
      <label class="f">O que foi arrumado<textarea class="inp" rows="3" placeholder="Ex.: trocado o bloco, regulado o bico, apertado a mangueira" oninput="TEC.visita.itens[${k}].servico=this.value">${esc(it.servico)}</textarea></label>
      <button class="btn sec" onclick="remVisita(${k})">Remover</button></div>`).join("")}
    <label class="f">Observação geral<textarea class="inp" rows="3" placeholder="Observação da visita (se não teve nada, deixe em branco)" oninput="TEC.visita.obs=this.value">${esc(V.obs || "")}</textarea></label>
    <div class="card"><h2>📷 Fotos do que foi feito</h2>${linhaPend("vis", "Fotos (se tiver)", 0)}</div>
    <div class="card"><h2>🧾 Prints do Veeder-Root</h2><p class="meta">Início e final de cada combustível, se a visita mexeu no tanque.</p>${prints}</div>
    <div class="card"><h2>✍️ Assinaturas</h2><div class="ass-row">${assinaturaBox("tecnico", "Assinatura do técnico")}${assinaturaBox("liderVis", "Assinatura do líder")}</div></div>
    <button class="btn" onclick="salvaManutencao()">💾 Salvar visita e gerar relatório</button></div>
  <div class="card"><h2>Histórico de visitas</h2>
    ${TEC.man === null ? "<p class=\"meta\">Carregando…</p>" : TEC.man.length ? TEC.man.map(m => `<div class="reg"><b>${esc(m.dia)} ${esc(m.hora_br || "")}</b> · ${esc(m.tecnico)} · ${esc(m.bomba)}<div>${esc(m.servico)}</div></div>`).join("") : '<p class="meta">Nenhuma visita registrada.</p>'}</div>`;
}
function toggleBico(i, n){
  const b = S.bombas[i]; if (!b) return;
  const V = visitaAtual(), k = V.itens.findIndex(x => x.bomba === b.nome && x.bico === n);
  if (k >= 0) V.itens.splice(k, 1); else V.itens.push({bomba: b.nome, bico: n, servico: ""});
  render();
}
function remVisita(k){ visitaAtual().itens.splice(k, 1); render(); }
function relatorioVisita(){
  return `<div class="card"><h2>📋 Relatório da visita do técnico</h2>
    <p class="meta">Documento salvo no sistema. Baixe o PDF para anexar e guardar.</p>
    ${visitaHTML(TEC.visitaRel)}
    <button class="btn" onclick="baixarRelatorio('visita')">⬇️ Baixar PDF (para anexar)</button>
    <button class="btn sec" onclick="novaVisita()">➕ Nova visita</button></div>`;
}
function novaVisita(){ TEC.visitaRel = null; TEC.visita = null; render(); }
/* documento da visita: mesmo cabeçalho e layout do relatório da aferição */
function visitaHTML(R){
  const im = p => `<img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt="">`;
  const filial = (S.perfil || {}).nome_filial || "";
  const v = R.veeder || {};
  const blocos = slotsComPrint(v).map(c => {
    const a = (v[c] || {}).antes || [], d = (v[c] || {}).depois || [];
    if (!a.length && !d.length) return "";
    return `<p><b>${NOME_COMB[c]}</b></p>${a.length ? `<p>Início (antes de descarregar):</p><div class="tgrid">${a.map(im).join("")}</div>` : ""}${d.length ? `<p>Final (terminou de descarregar):</p><div class="tgrid">${d.map(im).join("")}</div>` : ""}`;
  }).join("");
  const sig = (img, nome, rot) => `<td><div class="sigbox">${img ? `<img class="ass-f" src="${img}" alt="">` : ""}</div><span>${rot}${nome ? "<br><b>" + esc(nome) + "</b>" : ""}</span></td>`;
  return `<style>${FOLHA_CSS}</style><div class="folha">
    <table class="cab"><tr>
      <td style="width:18%"><img src="logo-aldo.png" alt="Posto Aldo"></td>
      <td class="tit">MANUTENÇÃO DAS BOMBAS<span>Relatório da visita do técnico</span><span>Posto Aldo · ${esc(filial)}</span></td>
      <td class="cod">VISITA TÉCNICA<span>Nº ${esc(String(R.id || "").slice(0, 6).toUpperCase())}</span></td></tr></table>
    <div class="info"><span><b>UNIDADE:</b> ${esc(filial)}</span><span><b>CÓDIGO DA FILIAL:</b> ${esc(S.filial || "")}</span><span><b>DATA DA VISITA:</b> ${dataBr(R.dia)}</span><span><b>HORA:</b> ${esc(R.hora || "")}</span><span><b>TÉCNICO:</b> ${esc(R.tec || "")}</span></div>
    <table class="grade"><tr><th>BOMBA / BICO</th><th>O QUE FOI FEITO</th></tr>${R.linhas.map(l => `<tr><td class="bico">${esc(l.bomba)} · Bico ${pad(l.bico)}</td><td style="text-align:left">${esc(l.servico)}</td></tr>`).join("")}</table>
    <div class="tanque"><b>Observação geral</b><p>${R.obs ? esc(R.obs) : "nenhuma"}</p>${(R.fotos || []).length ? `<div class="tgrid">${R.fotos.map(im).join("")}</div>` : ""}</div>
    ${blocos ? `<div class="tanque"><b>Prints do Veeder-Root</b>${blocos}</div>` : ""}
    <table class="rodape"><tr>${sig(R.assinatura, R.tec, "Técnico")}${sig(R.assinatura_lider, R.lider, "Líder do posto")}</tr></table>
  </div>`;
}

/* ---------- avisos de reparo para a administração (só admin vê; atualiza a cada 30 s sem redesenhar a tela) ---------- */
TEC.avisos = [];
TEC.avisosOn = false;
const isAdmin = () => !!(S.perfil && S.perfil.papel === "admin");
async function avisaAdmin(bomba, bico, motivos, quem){
  const id = uuid();
  try {
    await api("POST", "/rest/v1/sv_avisos", {id, filial: S.filial, dia: S.dia, bomba, bico, motivos, quem}, {prefer: "return=minimal"});
    try { await criaPendReparo(bomba, bico, motivos, quem); } catch (e) { toast("Pendência para o técnico não gravou: " + e.message); }
    toast("🚨 Administração avisada.");
    // manda o celular dos administradores (se não funcionar, o aviso continua na tela)
    fetch(AUTH.url + "/functions/v1/avisa-reparo", {method: "POST", headers: {apikey: AUTH.key, "Content-Type": "application/json", Authorization: "Bearer " + (await token())}, body: JSON.stringify({aviso_id: id})}).catch(() => {});
  }
  catch (e) { toast("Não consegui avisar a administração: " + e.message); }
}
function avisoBanner(){
  if (!isAdmin()) return "";
  const aviso = pushOk() && TEC.push === false ? `<div class="destaque-rodada"><div><b>🔔 Receber avisos no celular</b><div class="meta">Ative neste celular para ser avisado mesmo com o app fechado.</div></div><button class="btn" onclick="ativaPush()">Ativar</button></div>` : "";
  const n = filaTecnico().length;
  const linha = n ? `<button class="btn" style="background:#dc2626;color:#fff;margin:0 0 10px" onclick="S.aba='manut';render();window.scrollTo(0,0)">🔧 ${n} bomba${n > 1 ? "s" : ""} para manutenção · ver lista</button>` : "";
  return aviso + linha;
}
/* tela própria: bombas para manutenção, uma linha cada, para ver em sequência */
function viewManut(){
  if (!isAdmin()) return `<div class="card"><p class="meta">Só o administrador vê esta lista.</p></div>`;
  const lista = filaTecnico();
  return `<div class="card"><h2>🔧 Bombas para manutenção</h2>
    <p class="meta">${lista.length ? lista.length + " pendente(s). Toque na bomba para abrir a área do técnico e registrar o que foi feito." : "Nenhuma bomba pendente."}</p>
    ${lista.map(p => { const ant = aferidaRecente(p.bomba, p.bico); return `<div onclick="S.aba='tecnico';render();window.scrollTo(0,0)" style="display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #e2e8f0;font-size:14px;cursor:pointer">
      <div style="flex:1;min-width:0"><b>${esc(p.bomba)} · Bico ${p.bico}</b>${ant ? ` <span style="color:#166534;font-weight:700">· ✅ aferida em ${dataBr(ant)}</span>` : ""}
      <div class="meta" style="margin:0">${esc((p.motivos || []).join(" · "))}</div>
      <div class="meta" style="margin:0">${dataBr(p.dia)} · ${esc(p.quem)}${p.ultima_visita ? " · última visita: " + esc(p.ultima_visita) : ""}</div></div>
      <span style="font-size:18px">›</span></div>`; }).join("")}
    <button class="btn sec" onclick="S.aba='afericao';render()">⬅️ Voltar</button></div>`;
}
function atualizaAvisos(){ const box = document.getElementById("avisoBox"); if (box) box.innerHTML = avisoBanner(); }
async function carregaAvisos(){
  if (!isAdmin() || !S.filial) return;
  carregaPend(true); iniciaSync(true);
  try { TEC.avisos = await api("GET", "/rest/v1/sv_avisos?select=*&filial=eq." + encodeURIComponent(S.filial) + "&lido_em=is.null&order=criado_em.desc&limit=20") || []; atualizaAvisos(); }
  catch (e) { /* sem internet: tenta de novo no próximo ciclo */ }
}
async function lerAviso(id){
  try { await api("PATCH", "/rest/v1/sv_avisos?id=eq." + id, {lido_em: new Date().toISOString()}, {prefer: "return=minimal"}); TEC.avisos = TEC.avisos.filter(a => a.id !== id); atualizaAvisos(); }
  catch (e) { toast("Não consegui marcar como visto: " + e.message); }
}
function iniciaAvisos(){
  if (TEC.avisosOn) return; TEC.avisosOn = true;
  carregaAvisos(); setInterval(carregaAvisos, 30000); checaPush();
}
/* ---------- avisos no celular (push). A chave pública é pública; a privada fica só no Supabase ---------- */
const VAPID_PUB = "BKEDcJgT2-mV6A_3h6rrKYOmcVROnJUKsVZ8BDVe1xWZcvPYyX36OuZGF6NYAsCeBwerCgNyw8xw0xs1bwHjJ0s";
TEC.push = null; // null = ainda não sei; true = ativo neste celular; false = não ativado
const pushOk = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function b64ToU8(s){ const p = "=".repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function checaPush(){
  if (!isAdmin() || !pushOk()) { TEC.push = false; return; }
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); TEC.push = !!sub; }
  catch (e) { TEC.push = false; }
  atualizaAvisos();
}
async function ativaPush(){
  try {
    if (!pushOk()) return toast("Este navegador não recebe avisos. No celular, instale o app pelo Chrome.");
    if ((await Notification.requestPermission()) !== "granted") return toast("Permita as notificações para receber os avisos.");
    const reg = await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64ToU8(VAPID_PUB)});
    const j = sub.toJSON();
    const ja = await api("GET", "/rest/v1/sv_push?select=id&endpoint=eq." + encodeURIComponent(j.endpoint));
    if (!ja || !ja.length) await api("POST", "/rest/v1/sv_push", {id: uuid(), filial: S.filial, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth_key: j.keys.auth}, {prefer: "return=minimal"});
    TEC.push = true; atualizaAvisos(); toast("🔔 Avisos no celular ativados.");
  } catch (e) { toast("Não consegui ativar: " + e.message); }
}

/* ---------- início: resultado da última aferição, bico por bico ---------- */
const sentidoMed = m => { const ref = m.aceitos.reduce((a, c) => Math.abs(c - m.valor) < Math.abs(a - m.valor) ? c : a, m.aceitos[0]); return m.valor < ref ? "a menos" : "a mais"; };
function ultimaAfericaoHTML(){
  garantirTec();
  const linhas = [];
  for (const a of (TEC.afs || [])) for (const b of a.bombas) if (!b.tipo) linhas.push({...b, dia: a.dia, quem: a.nome});
  if (!linhas.length) return "";
  const rid = linhas[0].rodada, ult = linhas.filter(x => x.rodada === rid);
  const pior = ult.some(x => x.reparo);
  return `<div class="card ${pior ? "destaque-alerta" : "destaque-ok"}"><h2>📏 Última aferição · ${esc(ult[0].dia)}</h2>
    <p class="meta">Feita por ${esc(ult[0].quem)}. ${pior ? "⚠️ Tem bico para reparo: chamar o técnico." : "✅ Todos os bicos dentro do normal."}</p>
    ${ult.map(x => `<div class="item2"><div class="nome"><b>${esc(x.bomba)} · Bico ${x.bico} · ${esc(x.produto || "")}</b> ${x.reparo ? "⚠️ para reparo" : "✅ OK"}</div>
      <div class="meta">${x.medidas.map(m => `${esc(m.nome)}: ${fmt(m.valor)} ${m.aceito ? "✅" : "⚠️ " + sentidoMed(m)}`).join(" · ")}</div>
      ${x.reparo ? `<div class="motivos">${x.motivos.map(m => "• " + esc(m)).join("<br>")}</div>` : ""}</div>`).join("")}
  </div>`;
}

/* ---------- calendário das aferições (só admin, em Configuração) ---------- */
async function abreCalAfer(){
  if (!isAdmin()) return toast("Só o administrador vê o calendário.");
  TEC.reab = null; TEC.calDia = null; TEC.calMes = (S.dia || "").slice(0, 7) || new Date().toISOString().slice(0, 7);
  S.aba = "calAfer"; render(); window.scrollTo(0, 0);
  await garantirRels(true);
}
function calItens(){
  const itens = [];
  for (const x of TEC.rels || []) itens.push({tipo: "fim", id: x.id, rodada: x.f.rodada, dia: x.f.dia, hora: x.criado, nome: x.f.nome_frentista || "", bicos: (x.f.lista || []).length});
  for (const a of TEC.abertas || []) itens.push({tipo: "aberta", rodada: a.rodada, dia: a.dia, hora: "", nome: a.nome || "", bicos: a.lista.length});
  return itens;
}
function viewCalAfericoes(){
  if (!isAdmin()) return `<div class="card"><p class="meta">Só o administrador vê o calendário.</p></div>`;
  const itens = calItens(), mes = TEC.calMes || (S.dia || "").slice(0, 7);
  const [ano, m] = mes.split("-").map(Number), primeiro = new Date(ano, m - 1, 1).getDay(), dias = new Date(ano, m, 0).getDate();
  const cont = d => itens.filter(i => i.dia === d).length;
  const celulas = [...Array(primeiro).fill(""), ...Array.from({length: dias}, (_, i) => i + 1)].map(d => {
    if (!d) return "<div></div>";
    const iso = mes + "-" + String(d).padStart(2, "0"), n = cont(iso), sel = TEC.calDia === iso;
    return `<button class="btn ${sel ? "" : "sec"}" style="margin:0;padding:8px 0;${n ? "background:#16a34a;color:#fff" : ""}" onclick="calDia('${iso}')">${d}${n ? `<br><small>${n} aferição${n > 1 ? "ões" : ""}</small>` : ""}</button>`;
  }).join("");
  const dia = TEC.calDia, lista = dia ? itens.filter(i => i.dia === dia) : [];
  const acoes = i => i.tipo === "fim"
    ? `<button class="btn sec" onclick="abreRelatorio('${i.id}')">📄 Ver relatório</button>
       <button class="btn sec" onclick="alteraRelatorio('${i.rodada}')">✏️ Alterar</button>
       <button class="btn sec" onclick="apagaRodada('${i.rodada}', false)">🗑️ Excluir</button>`
    : `<button class="btn sec" onclick="continuaRodada('${i.rodada}')">▶️ Continuar (em aberto)</button>
       <button class="btn sec" onclick="apagaRodada('${i.rodada}', true)">🗑️ Excluir</button>`;
  return `<div class="card"><h2>📅 Aferições feitas</h2>
    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between">
      <button class="btn sec" style="margin:0;width:auto" onclick="calMes(-1)">◀</button><b>${mes.split("-").reverse().join("/")}</b><button class="btn sec" style="margin:0;width:auto" onclick="calMes(1)">▶</button></div>
    <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;margin-top:10px">
      ${["D","S","T","Q","Q","S","S"].map(x => `<b style="text-align:center">${x}</b>`).join("")}${celulas}</div></div>
  ${dia ? `<div class="card"><h2>Aferições de ${dataBr(dia)}</h2>
    ${lista.length ? lista.map(i => `<div class="item2"><div class="nome"><b>${i.tipo === "fim" ? "Finalizada" : "Em aberto"}</b> · ${i.bicos} bico(s)${i.nome ? " · " + esc(i.nome) : ""}${i.hora ? " · " + esc(dataHora(i.hora)) : ""}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${acoes(i)}</div></div>`).join("") : '<p class="meta">Nenhuma aferição neste dia.</p>'}</div>` : '<p class="meta">Toque em um dia marcado para ver as aferições.</p>'}
  <button class="btn sec" onclick="S.aba='config';render()">⚙️ Voltar à configuração</button>`;
}
function calMes(d){ const [a, m] = (TEC.calMes || S.dia.slice(0, 7)).split("-").map(Number); const x = new Date(a, m - 1 + d, 1); TEC.calMes = x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0"); TEC.calDia = null; render(); }
function calDia(iso){ TEC.calDia = TEC.calDia === iso ? null : iso; render(); }
/* alterar: reabre a aferição finalizada (os mesmos bicos voltam para ajuste); ao finalizar de novo, o relatório novo passa a valer */
async function alteraRelatorio(rid){
  if (!window.confirm("Reabrir esta aferição para alterar? O relatório atual continua guardado; ao finalizar de novo, o novo relatório passa a valer.\n\nTem certeza?")) return;
  const nome = LS.get(K.nome, "");
  try {
    const x = (TEC.rels || []).find(y => y.f.rodada === rid) || null;
    const dia = x ? x.f.dia : S.dia;
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia, nome, obs: "reaberta", bombas: [{tipo: "reaberta", rodada: rid, por: nome, quando: agora()}]}, {prefer: "return=minimal"});
    TEC.relsOk = false; TEC.reab = x ? x.f : null; TEC.form = {...(TEC.form || {}), ass: {...((x && x.f.assinaturas) || {})}}; TEC.obsTxt = undefined;
    continuaRodada(rid); await carregaVeeder(true); render();
  } catch (e) { toast("Não foi possível reabrir: " + e.message); }
}

/* ---------- manutenção: pedido ao técnico (PDF) e visitas já feitas ---------- */
/* bombas da fila com o que foi visto na aferição: motivo, observação, vazamento e fotos */
function itensManutencao(){
  const ult = leiturasAtuais();
  return filaTecnico().map(p => {
    const u = ult.get(p.bomba + "|" + p.bico), e = u ? u.e : {};
    const vaz = (e.itens || []).some(t => /^vazamento/i.test(t.nome) && t.status === "nok");
    /* fotos: só as da observação da aferição em que a bomba foi marcada (não as fotos do bico) */
    return {bomba: p.bomba, bico: p.bico, produto: e.produto || "", desde: p.dia || (u && u.dia) || "", quem: (u && u.quem) || p.quem || "",
      motivos: (p.motivos && p.motivos.length) ? p.motivos : (e.motivos || []), obs: e.obs || (u && u.obsGeral) || "", fotos: (u && u.fotosObs) || [],
      vazamento: vaz, ultima_visita: p.ultima_visita || "", pendente: !!p.ultima_visita};
  });
}
function blocosManutencao(){
  const lista = itensManutencao();
  const solic = `<div class="card" style="border:2px solid #dc2626"><h2>🔧 Manutenção das bombas</h2>
    <p class="meta">${lista.length ? lista.length + " bomba(s) para o técnico arrumar. O PDF traz o motivo, a observação, se tem vazamento e as fotos." : "Nenhuma bomba para manutenção."}</p>
    ${lista.length ? `<button class="btn" onclick="baixarSolicitacao()">⬇️ Baixar PDF da solicitação</button>` : ""}</div>`;
  const feitas = (TEC.visitas || []).length ? `<div class="card"><h2>🧾 Manutenções já feitas</h2>
    ${TEC.visitas.map(x => `<div class="item" style="display:flex;align-items:center;gap:10px"><div class="nome"><b>${dataBr(x.v.dia)} ${esc(x.v.hora || "")}</b> · ${esc(x.v.tecnico || "")}
      <div class="meta">${(x.v.linhas || []).length} bico(s) · líder ${esc(x.v.lider || "—")}</div></div>
      <button class="t" onclick="baixaVisitaPdf('${x.id}')">⬇️ PDF</button></div>`).join("")}</div>` : "";
  return solic + feitas;
}
async function baixarSolicitacao(){
  const lista = itensManutencao(); if (!lista.length) return toast("Nenhuma bomba para manutenção.");
  const urls = {};
  try { for (const l of lista) for (const p of l.fotos) urls[p] = await urlFoto(p); } catch (e) { toast("Algumas fotos não carregaram: " + e.message); }
  TEC.solic = {dia: S.dia, lista, urls};
  baixarRelatorio("solic");
}
/* PDF de uma visita já salva (mesmo documento que sai ao finalizar) */
async function baixaVisitaPdf(id){
  const x = (TEC.visitas || []).find(v => v.id === id); if (!x) return;
  const e = x.v, urls = {}, ve = e.veeder || {};
  const todas = [...(e.fotos || []), ...VEEDER_COMB.flatMap(c => [...((ve[c] || {}).antes || []), ...((ve[c] || {}).depois || [])])];
  try { for (const p of todas) urls[p] = await urlFoto(p); } catch (err) { toast("Algumas fotos não carregaram: " + err.message); }
  TEC.visitaRel = {id, dia: e.dia, hora: e.hora, tec: e.tecnico, linhas: e.linhas || [], obs: e.obs_geral || "", fotos: e.fotos || [], veeder: ve, assinatura: e.assinatura, lider: e.lider, assinatura_lider: e.assinatura_lider, urls};
  baixarRelatorio("visita");
}
/* documento da solicitação: bombas, motivo, observação, vazamento e fotos */
function solicHTML(R){
  const im = p => `<img data-p="${p}" src="${(R.urls || {})[p] || ""}" alt="">`;
  const filial = (S.perfil || {}).nome_filial || "";
  const linhas = R.lista.map(l => `<tr><td class="bico">${esc(l.bomba)} · Bico ${pad(l.bico)}<div>${esc(l.produto)}</div><div>${dataBr(l.desde)} ${esc(l.quem)}</div></td>
    <td style="text-align:left">${esc((l.motivos || []).join(" · "))}</td>
    <td>${l.vazamento ? '<span class="pill fora">SIM</span>' : '<span class="pill ok">NÃO</span>'}</td>
    <td style="text-align:left">${esc(l.obs || "—")}</td>
    <td style="text-align:left">${l.pendente ? "Ficou pendente: " + esc(l.ultima_visita) : "Aguardando visita"}</td></tr>`).join("");
  const fotos = R.lista.filter(l => (l.fotos || []).length).map(l => `<p><b>${esc(l.bomba)} · Bico ${pad(l.bico)}</b></p><div class="tgrid">${l.fotos.map(im).join("")}</div>`).join("");
  return `<style>${FOLHA_CSS}</style><div class="folha">
    <table class="cab"><tr><td style="width:18%"><img src="logo-aldo.png" alt="Posto Aldo"></td>
      <td class="tit">SOLICITAÇÃO DE MANUTENÇÃO DAS BOMBAS<span>Posto Aldo · ${esc(filial)}</span></td>
      <td class="cod">PEDIDO AO TÉCNICO<span>${R.lista.length} bomba(s)</span></td></tr></table>
    <div class="info"><span><b>UNIDADE:</b> ${esc(filial)}</span><span><b>CÓDIGO DA FILIAL:</b> ${esc(S.filial || "")}</span><span><b>EMITIDO EM:</b> ${esc(dataHora(new Date().toISOString()))}</span></div>
    <table class="grade"><tr><th>BOMBA / BICO</th><th>MOTIVO</th><th>VAZAMENTO</th><th>OBSERVAÇÃO</th><th>SITUAÇÃO</th></tr>${linhas || '<tr><td colspan="5">Nenhuma bomba para manutenção.</td></tr>'}</table>
    ${fotos ? `<div class="tanque"><b>Fotos das observações</b>${fotos}</div>` : ""}
  </div>`;
}
