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
  if (TEC.afs === null) { TEC.afs = []; try { TEC.afs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=200") || []; render(); } catch (e) { toast("Não consegui ler as aferições: " + e.message); } }
  const rid = LS.get(RODADA_KEY, null);
  if (rid && !TEC.rodLido) { TEC.rodLido = true; try { TEC.rodN = ((await api("GET", "/rest/v1/sv_afericoes?select=id,bombas&filial=eq." + encodeURIComponent(S.filial) + filtroRodada(rid))) || []).reduce((n, r) => n + r.bombas.length, 0); render(); } catch (e) {} }
  if (TEC.man === null) { TEC.man = []; try { TEC.man = await api("GET", "/rest/v1/sv_manutencoes?select=*&filial=eq." + encodeURIComponent(S.filial) + "&order=criado_em.desc&limit=100") || []; render(); } catch (e) { toast("Não consegui ler as visitas: " + e.message); } }
}
/* registro mais recente de uma bomba+bico (lista vem do mais novo para o mais antigo) */
function ultimoBico(nome, bico){
  for (const a of (TEC.afs || [])) for (const b of a.bombas) if (b.bomba === nome && b.bico === bico) return {a, b};
  return null;
}
const reparoAberto = (nome, bico) => { const u = ultimoBico(nome, bico); return !!(u && u.b.reparo); };

/* ---------- aferição: bico → 1ª e 2ª aferição (3ª se precisar) → resultado automático ---------- */
function abreAfericao(){ TEC.pump = null; S.aba = "afericao"; render(); window.scrollTo(0, 0); }
function viewAferCarros(){
  garantirTec();
  const aberta = LS.get(RODADA_KEY, null);
  const tile = b => { const id = bicosDe(b)[0], ab = reparoAberto(b.nome, id);
    return `<button class="bomba-btn ${ab ? "alerta" : ""}" onclick="abreBico(${S.bombas.indexOf(b)}, ${id})"><b>Bico ${pad(numBomba(b))}</b><span>${esc(prodBico(b))}</span>${ab ? "<em>⚠️ reparo</em>" : ""}</button>`; };
  const grupo = (titulo, lista) => lista.length ? `<h3 class="grp">${titulo}</h3><div class="grade-bombas">${lista.map(tile).join("")}</div>` : "";
  return `${aberta ? `<div class="card destaque-rodada"><b>Aferição em andamento</b> · ${TEC.rodN} bico(s) salvo(s)<button class="btn" onclick="finalizaRodada()">✅ Finalizar aferição</button></div>` : ""}
  <div class="card"><h2>📏 Aferição dos bicos</h2><p class="meta">Toque no bico. Rápida e lenta são obrigatórias; a 3ª só se precisar. O sistema diz na hora se precisa de manutenção.</p>
    ${grupo("⛽ Pista diesel", S.bombas.filter(b => b.produto !== GASOLINA))}
    ${grupo("⛽ Pista gasolina", S.bombas.filter(b => b.produto === GASOLINA))}</div>`;
}
function abreBico(i, n){ TEC.pump = i; TEC.bico = n; TEC.rot = 1; TEC.form = {itens: {}, med: {}, rep: null, fotos: [], obs: "", ass: {}}; S.aba = "bico"; render(); window.scrollTo(0, 0); }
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
  if (Object.keys(f.med || {}).length || Object.keys(f.itens || {}).length || (f.fotos || []).length) return toast("Salve ou cancele este bico antes de trocar.");
  const i = ((TEC.pump || 0) + d + n) % n; abreBico(i, bicosDe(S.bombas[i])[0]);
}
function quadroBomba(b, extra){
  if (temFoto(b)) return `<div class="holo" onpointerdown="passaDown(event)" onpointerup="passaUp(event)"><img src="${fotoBomba(b)}" alt="Bico ${numBomba(b)}" draggable="false" ${extra || ""}></div>`;
  return `<div class="giro" onpointerdown="giroDown(event)" onpointermove="giroMove(event)" onpointerup="giroUp()" onpointerleave="giroUp()">
      <img id="giroImg" src="bombas/360/f${pad(TEC.rot)}.webp" alt="${esc(b.nome)} em 360°" draggable="false"></div>`;
}
function viewBomba(){ return viewBico(); }
function marcaItem(i, s){ TEC.form.itens[i] = s; render(); }
function escolheMedida(k, v){ TEC.form.med[k] = v; render(); }
function escolheRep(k){ TEC.form.rep = {k}; render(); }
function escolheRepValor(v){ TEC.form.rep = Object.assign({}, TEC.form.rep, {v}); render(); }
function semRep(){ TEC.form.rep = null; render(); }
/* valor que vale: a 3ª aferição (se houver) substitui a 1ª/2ª daquela medida */
const valorFinal = (f, k) => (f.rep && f.rep.k === k && f.rep.v !== undefined) ? f.rep.v : f.med[k];
function avaliaBico(f){
  const A = AF(), faltam = [], motivos = [];
  A.medidas.forEach((m, k) => {
    const v = valorFinal(f, k);
    if (v === undefined) faltam.push(m.nome);
    else if (!m.aceitos.includes(v)) motivos.push(`${m.nome}: ${fmt(v)} (correto: ${m.aceitos.map(fmt).join(", ")})`);
  });
  if (f.rep && f.rep.v === undefined) faltam.push("valor da 3ª aferição");
  A.itens.forEach((t, i) => {
    if (t.tipo !== "marca" && !f.itens[i]) faltam.push(t.nome);
    else if (f.itens[i] === "nok") motivos.push(t.nome);
  });
  return {faltam, motivos, reparo: motivos.length > 0};
}
function bannerBico(f){
  const s = avaliaBico(f);
  if (s.faltam.length) return `<div class="card"><p class="meta">Falta preencher: ${s.faltam.map(esc).join(", ")}</p></div>`;
  return s.reparo
    ? `<div class="destaque-alerta"><h2>⚠️ PRECISA DE MANUTENÇÃO</h2><div class="motivos">${s.motivos.map(m => "• " + esc(m)).join("<br>")}</div></div>`
    : `<div class="destaque-ok"><h2>✅ NÃO PRECISA DE MANUTENÇÃO</h2><p>Dentro do padrão do posto.</p></div>`;
}
function viewBico(){
  const b = S.bombas[TEC.pump]; if (!b) return viewAferCarros();
  const f = TEC.form, A = AF();
  const situa = (m, v) => v === undefined ? "" : (m.aceitos.includes(v) ? `<p class="ok"><b>✅ ${fmt(v)} · dentro do padrão</b></p>` : `<p class="v"><b>⚠️ ${fmt(v)} · ${sentidoMed({valor: v, aceitos: m.aceitos})}</b></p>`);
  const cartoes = A.medidas.map((m, k) => `<div class="card"><h2>${esc(m.nome)} · ${k === 0 ? "1ª aferição" : "2ª aferição"}</h2>
      <p class="meta">Faixa normal: ${fmt(m.min)} a ${fmt(m.max)}. Fora disso, o bico precisa de manutenção.</p>${situa(m, f.med[k])}
      <div class="botoes-med">${m.valores.map(v => `<button class="${f.med[k] === v ? "on ok" : ""}" onclick="escolheMedida(${k}, ${v})">${fmt(v)}</button>`).join("")}</div></div>`).join("");
  const repK = f.rep ? A.medidas[f.rep.k] : null;
  const rep = `<div class="card"><h2>3ª aferição (só se precisar)</h2>
      <div class="seg">${A.medidas.map((m, k) => `<button class="${f.rep && f.rep.k === k ? "on" : ""}" onclick="escolheRep(${k})">Repetir ${esc(m.nome.split(" - ")[0].toLowerCase())}</button>`).join("")}${f.rep ? `<button onclick="semRep()">Não repetir</button>` : ""}</div>
      ${repK ? situa(repK, f.rep.v) : ""}${repK ? `<div class="botoes-med">${repK.valores.map(v => `<button class="${f.rep.v === v ? "on ok" : ""}" onclick="escolheRepValor(${v})">${fmt(v)}</button>`).join("")}</div>` : ""}</div>`;
  const itens = A.itens.map((t, i) => t.tipo === "marca"
    ? `<label class="f item2"><input type="checkbox" ${f.itens[i] === "nok" ? "checked" : ""} onchange="marcaItem(${i}, this.checked ? 'nok' : 'ok')"> <b>${esc(t.nome)}</b> (marque se houver)</label>`
    : `<div class="item2"><div class="nome">${esc(t.nome)}</div><div class="seg"><button class="${f.itens[i] === "ok" ? "on ok" : ""}" onclick="marcaItem(${i}, 'ok')">OK</button><button class="${f.itens[i] === "nok" ? "on nok" : ""}" onclick="marcaItem(${i}, 'nok')">Fora</button></div></div>`).join("");
  const prods = [...new Set([...PRODUTOS, prodBico(b)])];
  return `<div class="card"><h2>Bico ${pad(TEC.bico)} · ${esc(prodBico(b))}</h2>
    ${quadroBomba(b, 'class="holo-bico"')}
    <div class="prod-fixo"><span>Produto deste bico</span><b>${esc(prodBico(b))}</b></div>
    <label class="f">Quem está fazendo<input id="afNome" class="inp" value="${esc(LS.get(K.nome, ""))}"></label><label class="f">Líder<input id="afLider" class="inp" value="${esc(LS.get(LIDER_KEY, ""))}"></label></div>
    ${cartoes}${rep}${bannerBico(f)}<div class="card">${itens}</div>
    <div class="card"><h2>Assinaturas deste bico</h2><p class="meta">Frentista e líder assinam cada bico antes de salvar.</p><div class="ass-row">${assinaturaBox("frentista", "Frentista")}${assinaturaBox("lider", "Líder")}</div></div>
    <div class="card"><label class="f">Observação<textarea class="inp" rows="3" oninput="TEC.form.obs = this.value">${esc(f.obs)}</textarea></label>
      <label class="f">Fotos (só são obrigatórias se houver item para manutenção)<input type="file" accept="image/*" multiple class="inp" onchange="TEC.form.fotos = [...this.files]"></label>
      <button class="btn" onclick="salvaBico()">💾 Salvar este bico</button>
      <button class="btn sec" onclick="abreAfericao()">Cancelar</button></div>`;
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
  if (st.riscou) { TEC.form.ass = TEC.form.ass || {}; TEC.form.ass[k] = ev.currentTarget.toDataURL("image/png"); }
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
  const lider = (document.getElementById("afLider").value || "").trim();
  if (!lider) return toast("Digite o nome do líder.");
  if (!(f.ass || {}).frentista) return toast("Falta a assinatura do frentista.");
  if (!(f.ass || {}).lider) return toast("Falta a assinatura do líder.");
  LS.set(LIDER_KEY, lider);
  const s = avaliaBico(f);
  if (s.faltam.length) return toast("Falta: " + s.faltam[0]);
  if (s.reparo && !(f.fotos || []).length) return toast("Precisa de manutenção: tire pelo menos uma foto.");
  LS.set(K.nome, nome);
  const medidas = A.medidas.map((m, k) => { const v = valorFinal(f, k); return {nome: m.nome, valor: v, aceitos: m.aceitos, aceito: m.aceitos.includes(v)}; });
  const tentativas = A.medidas.map((m, k) => ({nome: m.nome, valor: f.med[k], n: 1}))
    .concat(f.rep ? [{nome: A.medidas[f.rep.k].nome, valor: f.rep.v, n: 3}] : []);
  const itens = A.itens.map((t, i) => ({nome: t.nome, tipo: t.tipo, status: f.itens[i] || "ok"}));
  const rodada = LS.get(RODADA_KEY, null) || uuid(); LS.set(RODADA_KEY, rodada);
  try {
    const fotos = []; for (const x of (f.fotos || [])) fotos.push(await enviaFoto(x, "afericao"));
    const entrada = {bomba: b.nome, bico: TEC.bico, produto: prodBico(b), medidas, tentativas, itens, reparo: s.reparo, motivos: s.motivos, obs: (f.obs || "").trim(), fotos, rodada, assinaturas: {frentista: f.ass.frentista, lider: f.ass.lider, nome_frentista: nome, nome_lider: lider}};
    await api("POST", "/rest/v1/sv_afericoes", {id: uuid(), filial: S.filial, dia: S.dia, nome, obs: "", bombas: [entrada]}, {prefer: "return=minimal"});
    if (s.reparo) avisaAdmin(b.nome, TEC.bico, s.motivos, nome);
    TEC.afs = null; TEC.rodN++; TEC.form = {}; S.aba = "afericao";
    toast(s.reparo ? `⚠️ Bico ${TEC.bico}: precisa de manutenção` : `✅ Bico ${TEC.bico}: OK`); render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}

/* ---------- finalizar: todos os bicos aferidos + decisão de chamar o técnico ---------- */
async function finalizaRodada(){
  const id = LS.get(RODADA_KEY, null); if (!id) return toast("Nenhuma aferição em andamento.");
  try {
    const regs = await api("GET", "/rest/v1/sv_afericoes?select=*&filial=eq." + encodeURIComponent(S.filial) + filtroRodada(id) + "&order=criado_em.asc") || [];
    const lista = regs.flatMap(r => r.bombas);
    if (!lista.length) return toast("Nenhum bico foi salvo nesta aferição.");
    const urls = {};
    for (const e of lista) for (const p of e.fotos) urls[p] = await urlFoto(p);
    const nome = LS.get(K.nome, "");
    await api("POST", "/rest/v1/sv_marcacoes", {id: uuid(), filial: S.filial, dia: S.dia, item_id: "afericao", acao: "feito", nome, hora_br: agora()}, {prefer: "return=minimal"});
    LS.del(RODADA_KEY); TEC.rodN = 0; TEC.afs = null;
    TEC.resultado = {dia: S.dia, nome, lista, urls}; S.aba = "resultado"; render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não consegui finalizar: " + e.message); }
}
function linhaBico(e){
  return `<b>Bico ${e.bico}</b> ${esc(e.produto)} · ${e.medidas.map(m => `${esc(m.nome)} ${fmt(m.valor)}`).join(" · ")}
    ${e.motivos.length ? `<div class="motivos">${e.motivos.map(m => `• ${esc(m)}`).join("<br>")}</div>` : ""}`;
}
/* tabela com todos os bicos: rápida, lenta, 3ª (se houve) e situação */
/* relatório no formato da folha RG-PST-0037: um bico por linha, cada item com OK/FORA, e assinatura de frentista e líder */
function tabelaResumo(R){
  const itens = (R.lista[0] && R.lista[0].itens) || [];
  const cel = m => m ? `<span class="${m.aceito ? "rel-ok" : "rel-fora"}">${fmt(m.valor)}<br>${m.aceito ? "OK" : "FORA"}</span>` : "—";
  const st = t => t && t.status === "nok" ? `<span class="rel-fora">${t.tipo === "marca" ? "SIM" : "FORA"}</span>` : `<span class="rel-ok">${t && t.tipo === "marca" ? "NÃO" : "OK"}</span>`;
  const ass = x => x ? `<img class="rel-ass" src="${x}" alt="">` : "—";
  return `<div class="tbl-rel"><table class="tbl rel">
    <tr><td><b>Bico</b></td><td><b>Rápida 20 L</b></td><td><b>Lenta 20 L</b></td><td><b>3ª</b></td>
      ${itens.map(t => `<td><b>${esc(t.nome)}</b></td>`).join("")}
      <td><b>Situação</b></td><td><b>Frentista</b></td><td><b>Líder</b></td></tr>
    ${R.lista.map(e => { const reps = (e.tentativas || []).filter(t => t.n === 3); const A = e.assinaturas || {};
      return `<tr><td class="esq"><b>Bico ${e.bico}</b><br><span class="meta">${esc(e.produto || "")}</span></td>
        <td>${cel(e.medidas[0])}</td><td>${cel(e.medidas[1])}</td>
        <td>${reps.length ? reps.map(r => `${esc(r.nome.split(" - ")[0])} ${fmt(r.valor)}`).join("<br>") : "—"}</td>
        ${itens.map((t, i) => `<td>${st((e.itens || [])[i])}</td>`).join("")}
        <td>${e.reparo ? '<span class="tag pen">MANUTENÇÃO</span>' : '<span class="tag ok">OK</span>'}</td>
        <td>${ass(A.frentista)}<br><span class="meta">${esc(A.nome_frentista || "")}</span></td>
        <td>${ass(A.lider)}<br><span class="meta">${esc(A.nome_lider || "")}</span></td></tr>`; }).join("")}</table></div>`;
}
function viewResultado(){
  const R = TEC.resultado; if (!R) return viewAferCarros();
  const ruins = R.lista.filter(e => e.reparo);
  const topo = ruins.length
    ? `<div class="destaque-alerta"><h2>⚠️ CHAMAR O TÉCNICO</h2><p>${ruins.length} bico(s) para manutenção: ${ruins.map(e => "Bico " + e.bico).join(", ")}</p></div>`
    : `<div class="destaque-ok"><h2>✅ NÃO PRECISA CHAMAR O TÉCNICO</h2><p>Todos os ${R.lista.length} bicos dentro do padrão.</p></div>`;
  return `${topo}<div class="card"><h2>Relatório · ${R.lista.length} bico(s) aferidos</h2>${tabelaResumo(R)}</div>
    <div class="card"><h2>Detalhe e fotos</h2>${laudoCorpo(R)}</div>
    <button class="btn" onclick="imprimeLaudo()">🖨️ Baixar laudo em PDF</button>
    <button class="btn sec" onclick="abreAfericao()">Voltar aos bicos</button>`;
}
function laudoCorpo(R){
  return R.lista.map(e => `<div class="reg">${linhaBico(e)} ${e.reparo ? '<span class="tag pen">MANUTENÇÃO</span>' : '<span class="tag ok">OK</span>'}
    <table class="tbl">${e.medidas.map(m => `<tr><td>${esc(m.nome)}</td><td class="${m.aceito ? "" : "v"}">${fmt(m.valor)} ${m.aceito ? "OK" : "FORA"}</td></tr>`).join("")}
      ${(e.tentativas || []).filter(t => t.n === 3).map(t => `<tr><td>3ª aferição · ${esc(t.nome)}</td><td>${fmt(t.valor)}</td></tr>`).join("")}
      ${e.itens.map(x => `<tr><td>${esc(x.nome)}</td><td class="${x.status === "nok" ? "v" : ""}">${x.tipo === "marca" ? (x.status === "nok" ? "SIM" : "NÃO") : (x.status === "nok" ? "FORA" : "OK")}</td></tr>`).join("")}</table>
    ${e.obs ? `<p>${esc(e.obs)}</p>` : ""}
    <div class="fotos">${e.fotos.map(p => `<figure><img src="${R.urls[p] || ""}" alt=""></figure>`).join("")}</div></div>`).join("")
    + `<p class="meta">${esc(R.dia)} · responsável: ${esc(R.nome)}</p>`;
}
function imprimeLaudo(){
  const R = TEC.resultado; if (!R) return;
  const ruins = R.lista.filter(e => e.reparo);
  const w = window.open("", "_blank");
  if (!w) return toast("O navegador bloqueou a janela. Permita pop-ups para baixar o PDF.");
  const logo = new URL("logo-aldo.png", location.href).href;
  const emitido = new Date().toLocaleString("pt-BR");
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Laudo de aferição ${esc(R.dia)}</title>
    <style>
      @page{size:A4 landscape;margin:8mm}
      body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;font-size:12px;margin:0}
      .cab{display:flex;align-items:center;justify-content:space-between;border-bottom:4px solid #dc2626;padding-bottom:10px}
      .cab img{height:70px}
      .cab h1{margin:0;font-size:20px;color:#111;text-align:right}
      .cab p{margin:2px 0;color:#555;text-align:right}
      .info{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
      .info div{background:#f3f4f6;border-radius:6px;padding:7px}
      .info b{display:block;font-size:9px;color:#6b7280;text-transform:uppercase}
      .dec{border-radius:8px;padding:12px;margin:10px 0;font-size:17px;font-weight:bold;color:#fff;background:${ruins.length ? "#b91c1c" : "#15803d"}}
      .dec small{display:block;font-size:12px;font-weight:normal;margin-top:4px}
      h2{font-size:14px;margin:14px 0 4px;color:#111}
      table{width:100%;border-collapse:collapse;margin:6px 0}
      table.rel td{padding:3px;font-size:9px;text-align:center} table.rel td.esq{text-align:left} .rel-ass{width:95px;height:36px;object-fit:contain}
      .rel-ok{color:#15803d;font-weight:800} .rel-fora{color:#b91c1c;font-weight:900}
      th{background:#111827;color:#fff;text-align:left;padding:6px;font-size:11px}
      td{border-bottom:1px solid #e5e7eb;padding:5px;vertical-align:top}
      .ok{color:#15803d;font-weight:bold} .v{color:#b91c1c;font-weight:bold}
      .tag{padding:2px 6px;border-radius:4px;color:#fff;font-size:10px;font-weight:bold}
      .tag.pen{background:#b91c1c} .tag.ok{background:#15803d}
      .reg{page-break-inside:avoid;border:1px solid #e5e7eb;border-radius:8px;padding:10px;margin:10px 0}
      .motivos{color:#b91c1c;font-size:11px;margin-top:4px}
      .fotos{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
      .fotos img{width:170px;height:125px;object-fit:cover;border-radius:4px;border:1px solid #d1d5db}
      .assin{margin-top:40px;display:flex;justify-content:space-between;gap:40px}
      .assin div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center;font-size:11px}
      .rod{margin-top:18px;border-top:1px solid #d1d5db;padding-top:6px;font-size:9px;color:#6b7280;display:flex;justify-content:space-between}
    </style></head><body>
    <div class="cab"><img src="${logo}" alt="Posto Aldo"><div><h1>Laudo de aferição das bombas</h1><p>Posto Aldo · Porto Franco</p><p>Data da aferição: ${esc(R.dia)}</p></div></div>
    <div class="info"><div><b>Responsável</b>${esc(R.nome)}</div><div><b>Bicos aferidos</b>${R.lista.length}</div><div><b>Para manutenção</b>${ruins.length}</div><div><b>Emitido em</b>${esc(emitido)}</div></div>
    <div class="dec">${ruins.length ? "CHAMAR O TÉCNICO" : "NÃO PRECISA CHAMAR O TÉCNICO"}<small>${ruins.length ? "Bicos para manutenção: " + ruins.map(e => "Bico " + pad(e.bico)).join(", ") : "Todos os bicos aferidos estão dentro do padrão do posto."}</small></div>
    <h2>Resumo por bico</h2>${tabelaResumo(R)}
    <h2>Detalhe por bico</h2>${laudoCorpo(R)}
    <div class="assin"><div>${esc(R.nome)}<br>Responsável pela aferição</div><div>Técnico / Gerência</div></div>
    <div class="rod"><span>Posto Aldo · Porto Franco</span><span>Desenvolvido por Luís Ricardo Menezes · Aldo Porto Franco</span></div>
    </body></html>`);
  w.document.close(); setTimeout(() => w.print(), 700);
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
  return `<div class="card"><h2>📏 Faixa normal da aferição</h2>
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

/* ---------- visitas do técnico ---------- */
function visitaAtual(){ if (!TEC.visita) TEC.visita = {dia: S.dia, tec: LS.get(K.nome, ""), itens: []}; return TEC.visita; }
function viewTecnico(){
  garantirTec();
  if (TEC.visitaRel) return relatorioVisita();
  const V = visitaAtual();
  const opts = S.bombas.flatMap((b, i) => bicosDe(b).map(n => `<option value="${i}|${n}">${esc(b.nome)} · Bico ${n} (${esc(prodBico(b))})</option>`)).join("");
  return `<div class="card"><h2>🛠️ Registrar visita do técnico</h2>
    <p class="meta">Adicione cada bico que foi mexido e descreva o que foi feito. Ao salvar, sai o relatório da visita.</p>
    <label class="f">Data<input type="date" class="inp" value="${V.dia || S.dia}" oninput="TEC.visita.dia=this.value"></label>
    <label class="f">Técnico<input class="inp" placeholder="Nome do técnico" value="${esc(V.tec)}" oninput="TEC.visita.tec=this.value"></label>
    <label class="f">Bico mexido<select id="mBomba" class="inp">${opts}</select></label>
    <button class="btn sec" onclick="addVisita()">➕ Adicionar bico</button>
    ${V.itens.map((it, k) => `<div class="card"><b>${esc(it.bomba)} · Bico ${it.bico}</b>
      <textarea class="inp" rows="3" placeholder="O que foi feito / trocado / mexido" oninput="TEC.visita.itens[${k}].servico=this.value">${esc(it.servico)}</textarea>
      <button class="btn sec" onclick="remVisita(${k})">Remover</button></div>`).join("")}
    <label class="f">Fotos (opcional)<input type="file" accept="image/*" multiple id="mFotos" class="inp"></label>
    <button class="btn" onclick="salvaManutencao()">💾 Salvar visita e gerar relatório</button></div>
  <div class="card"><h2>Histórico de visitas</h2>
    ${TEC.man === null ? "<p class=\"meta\">Carregando…</p>" : TEC.man.length ? TEC.man.map(m => `<div class="reg"><b>${esc(m.dia)} ${esc(m.hora_br || "")}</b> · ${esc(m.tecnico)} · ${esc(m.bomba)}<div>${esc(m.servico)}</div></div>`).join("") : '<p class="meta">Nenhuma visita registrada.</p>'}</div>`;
}
function addVisita(){
  const v = document.getElementById("mBomba").value.split("|"), b = S.bombas[parseInt(v[0], 10)], n = parseInt(v[1], 10);
  if (!b) return;
  const V = visitaAtual();
  if (V.itens.some(x => x.bomba === b.nome && x.bico === n)) return toast("Este bico já está na visita.");
  V.itens.push({bomba: b.nome, bico: n, servico: ""}); render();
}
function remVisita(k){ visitaAtual().itens.splice(k, 1); render(); }
async function salvaManutencao(){
  const V = visitaAtual(), tec = (V.tec || "").trim(), dia = V.dia || S.dia;
  if (!tec) return toast("Digite o nome do técnico.");
  if (!V.itens.length) return toast("Adicione pelo menos um bico mexido.");
  if (V.itens.some(x => !(x.servico || "").trim())) return toast("Descreva o que foi feito em cada bico.");
  const fs = [...(document.getElementById("mFotos") ? document.getElementById("mFotos").files : [])];
  try {
    const paths = []; for (const f of fs) paths.push(await enviaFoto(f, "manutencao"));
    const hora = agora();
    const rows = V.itens.map(x => ({id: uuid(), filial: S.filial, dia, hora_br: hora, tecnico: tec, bomba: x.bomba + " · Bico " + x.bico, servico: x.servico.trim(), fotos: paths}));
    await api("POST", "/rest/v1/sv_manutencoes", rows, {prefer: "return=minimal"});
    const urls = {}; for (const p of paths) urls[p] = await urlFoto(p);
    TEC.visitaRel = {dia, hora, tec, linhas: rows, urls};
    TEC.visita = null; TEC.man = null;
    render(); window.scrollTo(0, 0);
  } catch (e) { toast("Não foi possível salvar: " + e.message); }
}
function relatorioVisita(){
  const R = TEC.visitaRel, fotos = Object.values(R.urls);
  return `<div class="card"><h2>📋 Relatório da visita do técnico</h2>
    <p><b>Data:</b> ${dataBr(R.dia)} · <b>Hora:</b> ${esc(R.hora)} · <b>Técnico:</b> ${esc(R.tec)}</p>
    <div class="tbl-rel"><table class="tbl rel"><tr><td><b>Bomba / bico</b></td><td><b>O que foi feito</b></td></tr>
      ${R.linhas.map(l => `<tr><td class="esq"><b>${esc(l.bomba)}</b></td><td class="esq">${esc(l.servico)}</td></tr>`).join("")}</table></div>
    ${fotos.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${fotos.map(u => `<img src="${u}" alt="" style="width:150px;height:110px;object-fit:cover;border-radius:8px">`).join("")}</div>` : ""}
    <button class="btn" onclick="imprimeVisita()">🖨️ Imprimir / baixar PDF</button>
    <button class="btn sec" onclick="novaVisita()">➕ Nova visita</button></div>`;
}
function novaVisita(){ TEC.visitaRel = null; TEC.visita = null; render(); }
function imprimeVisita(){
  const R = TEC.visitaRel; if (!R) return;
  const w = window.open("", "_blank");
  if (!w) return toast("O navegador bloqueou a janela. Permita pop-ups para baixar o PDF.");
  const logo = new URL("logo-aldo.png", location.href).href;
  w.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório da visita ${esc(R.dia)}</title>
    <style>@page{size:A4;margin:14mm}body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;font-size:12px}
    .cab{display:flex;align-items:center;justify-content:space-between;border-bottom:4px solid #dc2626;padding-bottom:10px}.cab img{height:70px}
    .cab h1{margin:0;font-size:20px;text-align:right}.cab p{margin:2px 0;color:#555;text-align:right}
    .info{margin:12px 0;background:#f3f4f6;border-radius:6px;padding:8px}
    table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border-bottom:1px solid #e5e7eb;padding:6px;text-align:left;vertical-align:top}th{background:#111827;color:#fff}
    .fotos{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}.fotos img{width:170px;height:125px;object-fit:cover;border-radius:4px}
    .assin{margin-top:40px;display:flex;gap:40px}.assin div{flex:1;border-top:1px solid #111;padding-top:4px;text-align:center}</style></head><body>
    <div class="cab"><img src="${logo}" alt="Posto Aldo"><div><h1>Relatório da visita do técnico</h1><p>Posto Aldo · Porto Franco</p></div></div>
    <div class="info"><b>Data:</b> ${dataBr(R.dia)} · <b>Hora:</b> ${esc(R.hora)} · <b>Técnico:</b> ${esc(R.tec)}</div>
    <table><tr><th>Bomba / bico</th><th>O que foi feito</th></tr>${R.linhas.map(l => `<tr><td><b>${esc(l.bomba)}</b></td><td>${esc(l.servico)}</td></tr>`).join("")}</table>
    ${Object.values(R.urls).length ? `<div class="fotos">${Object.values(R.urls).map(u => `<img src="${u}" alt="">`).join("")}</div>` : ""}
    <div class="assin"><div>${esc(R.tec)}<br>Técnico</div><div>Responsável do posto</div></div>
    </body></html>`);
  w.document.close(); setTimeout(() => w.print(), 700);
}

/* ---------- avisos de reparo para a administração (só admin vê; atualiza a cada 30 s sem redesenhar a tela) ---------- */
TEC.avisos = [];
TEC.avisosOn = false;
const isAdmin = () => !!(S.perfil && S.perfil.papel === "admin");
async function avisaAdmin(bomba, bico, motivos, quem){
  const id = uuid();
  try {
    await api("POST", "/rest/v1/sv_avisos", {id, filial: S.filial, dia: S.dia, bomba, bico, motivos, quem}, {prefer: "return=minimal"});
    toast("🚨 Administração avisada.");
    // manda o celular dos administradores (se não funcionar, o aviso continua na tela)
    fetch(AUTH.url + "/functions/v1/avisa-reparo", {method: "POST", headers: {apikey: AUTH.key, "Content-Type": "application/json", Authorization: "Bearer " + (await token())}, body: JSON.stringify({aviso_id: id})}).catch(() => {});
  }
  catch (e) { toast("Não consegui avisar a administração: " + e.message); }
}
function avisoBanner(){
  if (!isAdmin()) return "";
  const aviso = pushOk() && TEC.push === false ? `<div class="destaque-rodada"><div><b>🔔 Receber avisos no celular</b><div class="meta">Ative neste celular para ser avisado mesmo com o app fechado.</div></div><button class="btn" onclick="ativaPush()">Ativar</button></div>` : "";
  return aviso + TEC.avisos.map(a => `<div class="destaque-alerta"><h2>🚨 ${esc(a.bomba)} · Bico ${a.bico} fora do normal</h2>
    <p>${(a.motivos || []).map(m => "• " + esc(m)).join("<br>")}</p><p class="meta">${esc(a.dia)} · feito por ${esc(a.quem)}</p>
    <button class="btn sec" onclick="lerAviso('${a.id}')">✅ Visto</button></div>`).join("");
}
function atualizaAvisos(){ const box = document.getElementById("avisoBox"); if (box) box.innerHTML = avisoBanner(); }
async function carregaAvisos(){
  if (!isAdmin() || !S.filial) return;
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
  for (const a of (TEC.afs || [])) for (const b of a.bombas) linhas.push({...b, dia: a.dia, quem: a.nome});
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

