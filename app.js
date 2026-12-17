const API = "https://api.tvmaze.com";
const STORAGE_KEY = "visto-pwa-series-v1";
const BACKUP_DATE_KEY = "visto-pwa-last-backup-v1";
let series = loadSeries();
let currentTab = "home";
let activeFilter = "Viendo";
let searchTimer = null;
let searchResults = [];
let selectedSeriesId = null;

function loadSeries() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]"); }
  catch { return []; }
}
function save() { localStorage.setItem(STORAGE_KEY, JSON.stringify(series)); }
function esc(value="") {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}
function plain(html="") {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return (doc.body.textContent || "").replace(/\s+/g, " ").trim();
}
function toast(message) {
  const el = document.getElementById("toast");
  el.textContent = message; el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 2300);
}
function key(ep) { return `${ep.season}-${ep.number}`; }
function aired(ep) {
  if (ep.airstamp) {
    const d = new Date(ep.airstamp);
    return !Number.isNaN(d.getTime()) && d <= new Date();
  }
  if (!ep.airdate) return false;
  const today = new Date(); today.setHours(0,0,0,0);
  const d = new Date(`${ep.airdate}T00:00:00`);
  return d <= today;
}
function releaseText(ep) {
  if (!ep.airdate && !ep.airstamp) return "Fecha no informada";
  const d = ep.airstamp ? new Date(ep.airstamp) : new Date(`${ep.airdate}T12:00:00`);
  const opts = ep.airstamp ? { dateStyle:"medium", timeStyle:"short" } : { dateStyle:"medium" };
  const formatted = new Intl.DateTimeFormat("es-AR", opts).format(d);
  if (ep.airdate && !ep.airstamp && ep.airdate === new Date().toISOString().slice(0,10)) return "Estrena hoy · horario no informado";
  return aired(ep) ? `Disponible desde ${formatted}` : `Se estrena ${formatted}`;
}
function isReleasedEpisode(s, ep) {
  return aired(ep) || (s.status === "Ended" && !ep.airdate && !ep.airstamp);
}
function availableUnwatchedEpisodes(s) {
  return (s.episodes || []).filter(ep => isReleasedEpisode(s, ep) && !s.watched?.includes(key(ep)));
}
function statusOf(s) {
  const total = s.episodes?.length || 0;
  const watched = (s.episodes || []).filter(e => s.watched?.includes(key(e))).length;
  if (total && watched >= total) return "Finalizadas";
  return watched ? "Viendo" : "Pendientes";
}
function poster(url, title, cls="poster") {
  return url ? `<img class="${cls}" src="${esc(url)}" alt="Portada de ${esc(title)}" loading="lazy">`
    : `<div class="${cls} placeholder">▣</div>`;
}
function row(s) {
  const total = s.episodes?.length || 0;
  const watched = (s.episodes || []).filter(e => s.watched?.includes(key(e))).length;
  const pct = total ? Math.round(watched / total * 100) : 0;
  return `<article class="card"><div class="series-row" data-open="${s.localId}">
    ${poster(s.image, s.name)}
    <div class="row-main"><h3>${esc(s.name)}</h3>
      <div class="meta">${esc(s.platform || "Plataforma no informada")}</div>
      <div class="meta">${watched} de ${total} episodios vistos</div>
      <div class="progress"><i style="width:${pct}%"></i></div>
    </div><span class="chevron">›</span></div></article>`;
}
function empty(message) { return `<div class="empty">${esc(message)}</div>`; }
function announcements(upcoming) {
  const items = [];
  series.forEach(s => (s.episodes || []).forEach(ep => {
    const isAired = aired(ep), isWatched = s.watched?.includes(key(ep));
    const isReleased = isReleasedEpisode(s, ep);
    if (upcoming ? (!isAired && (ep.airdate || ep.airstamp)) : (isReleased && !isWatched)) {
      items.push({ s, ep });
    }
  }));
  items.sort((a,b) => {
    const da = new Date(a.ep.airstamp || `${a.ep.airdate || "2999-12-31"}T12:00:00`);
    const db = new Date(b.ep.airstamp || `${b.ep.airdate || "2999-12-31"}T12:00:00`);
    return upcoming ? da-db : db-da;
  });
  return items;
}
function announcementCard(x) {
  return `<article class="card" data-open="${x.s.localId}">
    <h3>${esc(x.s.name)}</h3>
    <div class="meta" style="margin-top:5px">T${x.ep.season} E${x.ep.number} · ${esc(x.ep.name || `Episodio ${x.ep.number}`)}</div>
    <div class="meta" style="margin-top:7px">${esc(x.s.platform || "Plataforma no informada")} · ${esc(releaseText(x.ep))}</div>
  </article>`;
}

function backupStatusText() {
  const raw = localStorage.getItem(BACKUP_DATE_KEY);
  if (!raw) return "Todavía no hiciste una copia desde VISTO.";
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return "Todavía no hiciste una copia desde VISTO.";
  return `Última copia exportada: ${new Intl.DateTimeFormat("es-AR", { dateStyle:"medium", timeStyle:"short" }).format(date)}.`;
}
function exportBackup() {
  try {
    const payload = {
      app: "VISTO",
      formatVersion: 1,
      exportedAt: new Date().toISOString(),
      series
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type:"application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const date = new Date().toISOString().slice(0,10);
    a.href = url;
    a.download = `visto-backup-${date}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    localStorage.setItem(BACKUP_DATE_KEY, new Date().toISOString());
    const status = document.getElementById("backupStatus");
    if (status) status.textContent = backupStatusText();
    toast("Copia de seguridad descargada.");
  } catch (error) {
    console.error(error);
    toast("No pudimos crear la copia. Revisá el espacio disponible.");
  }
}
function validBackup(data) {
  return data && data.app === "VISTO" && data.formatVersion === 1 &&
    Array.isArray(data.series) &&
    data.series.every(s => s && typeof s.name === "string" &&
      Array.isArray(s.episodes) && Array.isArray(s.watched));
}
async function importBackup(file) {
  if (!file) return;
  try {
    const textData = await file.text();
    const data = JSON.parse(textData);
    if (!validBackup(data)) {
      toast("Ese archivo no parece ser una copia válida de VISTO.");
      return;
    }
    const date = data.exportedAt ? new Date(data.exportedAt) : null;
    const when = date && !Number.isNaN(date.getTime())
      ? new Intl.DateTimeFormat("es-AR", { dateStyle:"medium", timeStyle:"short" }).format(date)
      : "fecha desconocida";
    const ok = confirm(`La copia contiene ${data.series.length} series y fue creada el ${when}.\\n\\nImportarla reemplazará tu lista actual de VISTO. Antes, asegurate de haber exportado una copia de tu lista actual. ¿Querés continuar?`);
    if (!ok) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data.series));
    series = data.series;
    render();
    toast("Copia restaurada correctamente.");
  } catch (error) {
    console.error(error);
    toast("No pudimos leer ese archivo.");
  }
}
function checkMonthlyBackupReminder() {
  const raw = localStorage.getItem(BACKUP_DATE_KEY);
  const reference = raw ? new Date(raw) : null;
  const elapsed = !reference || Number.isNaN(reference.getTime()) ||
    (Date.now() - reference.getTime() >= 30 * 24 * 60 * 60 * 1000);
  if (series.length && elapsed) {
    setTimeout(() => {
      if (currentTab !== "profile") toast("Recordatorio: hace un tiempo que no guardás una copia de VISTO. Encontrala en Mi perfil.");
    }, 1800);
  }
}
function parseCSV(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ""; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ""; }
    else if (c !== '\r') field += c;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  if (!rows.length) return [];
  const headers = rows.shift().map(h => h.replace(/^\uFEFF/, "").trim().toLowerCase());
  return rows.filter(r => r.some(v => v.trim())).map(r => Object.fromEntries(headers.map((h,i)=>[h,(r[i] || "").trim()])));
}
function normalizeTitle(value="") {
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function netflixEpisodeParts(title="") {
  const match = String(title).match(/^(.*?):\s*Season\s*(\d+)\s*:\s*(.+)$/i);
  if (!match) return null;
  return { showName: match[1].trim(), season: Number(match[2]), episodeName: match[3].trim() };
}
async function importNetflixCSV(file) {
  if (!file) return;
  toast("Leyendo historial de Netflix…");
  try {
    const rows = parseCSV(await file.text());
    if (!rows.length || !rows.some(r => "title" in r)) {
      toast("No parece ser el CSV de actividad de Netflix."); return;
    }

    const grouped = new Map();
    rows.forEach(row => {
      const parts = netflixEpisodeParts(row.title || "");
      if (!parts || !parts.showName || !parts.episodeName) return;
      const id = normalizeTitle(parts.showName);
      if (!grouped.has(id)) grouped.set(id, { name: parts.showName, entries: [] });
      grouped.get(id).entries.push(parts);
    });
    if (!grouped.size) {
      toast("No encontramos episodios con formato de serie en ese CSV."); return;
    }

    // Work on a separate copy. Cancelling the confirmation must leave VISTO untouched.
    const stagedSeries = series.map(s => ({
      ...s,
      episodes: Array.isArray(s.episodes) ? [...s.episodes] : [],
      watched: Array.isArray(s.watched) ? [...s.watched] : []
    }));

    let matchedSeries = 0, matchedEpisodes = 0, unmatchedSeries = 0, unmatchedEpisodes = 0;

    for (const group of grouped.values()) {
      try {
        const searchRes = await fetch(`${API}/search/shows?q=${encodeURIComponent(group.name)}`);
        if (!searchRes.ok) throw new Error("search");
        const results = await searchRes.json();
        const exact = results.find(x => normalizeTitle(x.show.name) === normalizeTitle(group.name));
        if (!exact) {
          unmatchedSeries++;
          unmatchedEpisodes += group.entries.length;
          continue;
        }

        const detailRes = await fetch(`${API}/shows/${exact.show.id}?embed=episodes`);
        if (!detailRes.ok) throw new Error("detail");
        const d = await detailRes.json();
        const episodes = (d._embedded?.episodes || [])
          .filter(e => e.season > 0 && e.number != null)
          .map(e => ({
            season: e.season, number: e.number,
            name: e.name || `Episodio ${e.number}`,
            airdate: e.airdate, airtime: e.airtime, airstamp: e.airstamp
          }));

        if (!episodes.length) {
          unmatchedSeries++;
          unmatchedEpisodes += group.entries.length;
          continue;
        }

        let local = stagedSeries.find(s => s.tvMazeID === d.id);
        if (!local) {
          local = {
            localId: (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`),
            tvMazeID: d.id, name: d.name,
            image: d.image?.original || d.image?.medium || "",
            platform: d.webChannel?.name || d.network?.name || "Plataforma no informada",
            synopsis: plain(d.summary || "Sin sinopsis disponible."),
            status: d.status, episodes, watched: []
          };
          stagedSeries.push(local);
        } else {
          local.name = d.name;
          local.image = d.image?.original || d.image?.medium || local.image;
          local.platform = d.webChannel?.name || d.network?.name || local.platform;
          local.synopsis = plain(d.summary || local.synopsis);
          local.status = d.status;
          // Refresh episode metadata while preserving all existing watched keys.
          local.episodes = episodes;
          local.watched = Array.isArray(local.watched) ? local.watched : [];
        }

        let groupMatches = 0;
        group.entries.forEach(entry => {
          const candidates = episodes.filter(ep => ep.season === entry.season);
          let ep = candidates.find(item => normalizeTitle(item.name) === normalizeTitle(entry.episodeName));
          const numeric = entry.episodeName.match(/^(?:episode|ep\.?|episodio)\s*(\d+)$/i);
          if (!ep && numeric) ep = candidates.find(item => item.number === Number(numeric[1]));
          if (ep) {
            const episodeKey = key(ep);
            if (!local.watched.includes(episodeKey)) local.watched.push(episodeKey);
            groupMatches++;
          } else {
            unmatchedEpisodes++;
          }
        });

        if (groupMatches) {
          matchedSeries++;
          matchedEpisodes += groupMatches;
        } else {
          unmatchedSeries++;
        }
      } catch (error) {
        console.warn("No se pudo importar la serie", group.name, error);
        unmatchedSeries++;
        unmatchedEpisodes += group.entries.length;
      }
    }

    if (!matchedEpisodes) {
      toast("No encontramos coincidencias exactas. No se modificó tu progreso.");
      return;
    }

    const ok = confirm(
      `Encontramos ${matchedEpisodes} episodios coincidentes en ${matchedSeries} series.\n\n` +
      `No se pudieron reconocer ${unmatchedEpisodes} episodios de ${unmatchedSeries} series.\n\n` +
      `Netflix registra reproducciones y no confirma que hayas terminado cada episodio.\n\n` +
      `¿Querés agregar los episodios coincidentes a tu progreso?`
    );
    if (!ok) {
      toast("Importación cancelada. Tu lista sigue igual.");
      return;
    }

    series = stagedSeries;
    save();
    render();
    toast(`Importados ${matchedEpisodes} episodios de Netflix.`);
  } catch (error) {
    console.error(error);
    toast("No pudimos leer el CSV. Revisá que sea el historial de Netflix.");
  }
}

function render() {
  const view = document.getElementById("view");
  document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b.dataset.tab === currentTab));
  if (currentTab === "home") {
    const watching = series.filter(s => availableUnwatchedEpisodes(s).length > 0);
    const available = announcements(false), next = announcements(true);
    view.innerHTML = `<section><h1>Hola 👋</h1><p class="sub">¿Qué vas a ver hoy?</p></section>
      <section class="section"><h2>Continuar viendo</h2>${watching.length ? watching.map(row).join("") : empty("Todavía no empezaste ninguna serie.")}</section>
      <section class="section"><h2>Disponibles para ver</h2>${available.length ? available.slice(0,5).map(announcementCard).join("") : empty("Cuando se estrene un episodio de tus series, aparecerá acá.")}</section>
      <section class="section"><h2>Próximos estrenos</h2>${next.length ? next.slice(0,5).map(announcementCard).join("") : empty("Todavía no hay próximos estrenos con fecha informada.")}</section>`;
  } else if (currentTab === "list") {
    const filtered = series.filter(s => statusOf(s) === activeFilter);
    view.innerHTML = `<h1>Mi lista</h1><p class="sub">Todas tus series en un solo lugar.</p>
      <div class="pill-row">${["Viendo","Pendientes","Finalizadas"].map(f=>`<button class="pill ${f===activeFilter?"active":""}" data-filter="${f}">${f}</button>`).join("")}</div>
      ${filtered.length ? filtered.map(row).join("") : empty("No tenés series en esta categoría.")}`;
  } else if (currentTab === "calendar") {
    const next = announcements(true);
    view.innerHTML = `<h1>Calendario</h1><p class="sub">Fechas y horarios informados por TVmaze, en tu hora local.</p>
      ${next.length ? next.map(announcementCard).join("") : empty("Todavía no hay próximos episodios con fecha confirmada en tus series.")}`;
  } else if (currentTab === "explore") {
    view.innerHTML = `<h1>Explorar</h1><div class="searchbox"><span>⌕</span><input id="searchInput" type="search" placeholder="Buscar series..." autocomplete="off" value="${esc(document.getElementById("searchInput")?.value || "")}"></div>
      <p class="sub">Buscá series reales para agregarlas a tu lista.</p><div id="searchResults">${searchResults.length ? renderSearchResults() : empty("Escribí el nombre de una serie para buscarla.")}</div>
      <p class="small-note">Los datos de series, plataformas y episodios provienen de TVmaze. Las fechas reflejan los datos de emisión que informa el servicio.</p>`;
    document.getElementById("searchInput").addEventListener("input", e => {
      clearTimeout(searchTimer);
      const q = e.target.value.trim();
      searchTimer = setTimeout(() => search(q), 400);
    });
  } else {
    const watched = series.reduce((n,s)=>n+(s.episodes||[]).filter(e=>s.watched?.includes(key(e))).length,0);
    view.innerHTML = `<h1>Mi perfil</h1><p class="sub">Tu actividad en VISTO.</p>
      <div class="stat-grid"><div class="stat"><strong>${series.length}</strong><span>Series</span></div><div class="stat"><strong>${watched}</strong><span>Episodios vistos</span></div></div>
      <section class="section"><h2>Tu actividad</h2><div class="card">Viendo <strong style="float:right">${series.filter(s=>statusOf(s)==="Viendo").length}</strong></div><div class="card">Finalizadas <strong style="float:right">${series.filter(s=>statusOf(s)==="Finalizadas").length}</strong></div></section>
      <section class="section backup-section">
        <h2>Copias de seguridad</h2>
        <div class="backup-card">
          <div class="backup-heading"><span class="backup-icon">↧</span><div><strong>Protegé tu progreso</strong><div class="meta">Guardá tus series y episodios vistos en un archivo.</div></div></div>
          <div class="backup-status" id="backupStatus">${backupStatusText()}</div>
          <button class="primary-btn full" id="exportBackup">Exportar copia de seguridad</button>
          <button class="pill full backup-import" id="importBackup">Importar una copia anterior</button>
          <input id="backupFile" type="file" accept=".json,application/json" hidden>
        </div>
        <p class="small-note">Te recordaremos revisar tu copia aproximadamente una vez al mes cuando abras VISTO. El recordatorio no se ejecuta si la aplicación está cerrada.</p>
      </section>
      <section class="section backup-section">
        <h2>Importar historial de Netflix</h2>
        <div class="backup-card">
          <div class="backup-heading"><span class="backup-icon">⇧</span><div><strong>Traé tus series vistas</strong><div class="meta">Seleccioná el CSV de actividad de visualización descargado desde Netflix.</div></div></div>
          <button class="primary-btn full" id="importNetflixCSV">Seleccionar archivo CSV</button>
          <input id="netflixCsvFile" type="file" accept=".csv,text/csv,application/vnd.ms-excel" hidden>
          <p class="small-note" style="margin:12px 0 0">VISTO intenta reconocer series, temporadas y episodios por coincidencia exacta con TVmaze. Netflix registra reproducciones, no confirma que hayas terminado cada episodio. Revisá el resultado antes de importar. El archivo se procesa en tu dispositivo; no necesitamos tu contraseña.</p>
        </div>
      </section>
      <p class="small-note">VISTO guarda tu lista y progreso en este dispositivo. Fuente de datos: TVmaze.</p>`;
  }
}
function renderSearchResults() {
  if (!searchResults.length) return empty("No encontramos resultados. Probá con otro nombre.");
  return searchResults.map(show => {
    const exists = series.some(s => s.tvMazeID === show.id);
    const image = show.image?.medium || "";
    return `<div class="result-row">${poster(image,show.name)}
      <div class="row-main"><h3>${esc(show.name)}</h3><div class="meta">${esc(show.webChannel?.name || show.network?.name || "Plataforma no informada")}</div><div class="meta">${esc(show.premiered || "")} · ${esc(show.status || "")}</div></div>
      <button class="add-btn" data-add="${show.id}" ${exists?"disabled":""}>${exists?"✓":"+"}</button></div>`;
  }).join("");
}
async function search(q) {
  const target = document.getElementById("searchResults");
  if (!q) { searchResults=[]; if(target) target.innerHTML=empty("Escribí el nombre de una serie para buscarla."); return; }
  if(target) target.innerHTML = `<div class="empty">Buscando…</div>`;
  try {
    const res = await fetch(`${API}/search/shows?q=${encodeURIComponent(q)}`);
    if (!res.ok) throw new Error("search");
    searchResults = (await res.json()).map(x=>x.show);
    const el = document.getElementById("searchResults");
    if (el) el.innerHTML = renderSearchResults();
  } catch {
    const el = document.getElementById("searchResults");
    if (el) el.innerHTML = empty("No pudimos conectar con TVmaze. Revisá tu conexión e intentá de nuevo.");
  }
}
async function addShow(id) {
  toast("Cargando serie…");
  try {
    const res = await fetch(`${API}/shows/${id}?embed=episodes`);
    if (!res.ok) throw new Error("show");
    const d = await res.json();
    const eps = (d._embedded?.episodes || []).filter(e => e.season > 0 && e.number != null).map(e=>({
      season:e.season, number:e.number, name:e.name || `Episodio ${e.number}`,
      airdate:e.airdate, airtime:e.airtime, airstamp:e.airstamp
    }));
    if (!eps.length) throw new Error("episodes");
    const s = {
      localId: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
      tvMazeID:d.id, name:d.name, image:d.image?.original || d.image?.medium || "",
      platform:d.webChannel?.name || d.network?.name || "Plataforma no informada",
      synopsis:plain(d.summary || "Sin sinopsis disponible."),
      status:d.status, episodes:eps, watched:[]
    };
    if (!series.some(x=>x.tvMazeID===id)) { series.push(s); save(); }
    render(); toast("Serie agregada a Mi lista");
  } catch { toast("No pudimos cargar esta serie. Probá de nuevo."); }
}
function openDetail(id) {
  const s = series.find(x=>x.localId===id); if(!s) return;
  selectedSeriesId=id;
  const dialog=document.getElementById("detailDialog");
  const content=document.getElementById("detailContent");
  const seasons=[...new Set((s.episodes||[]).map(e=>e.season))].sort((a,b)=>a-b);
  let selectedSeason=seasons[0] || 1;
  const draw=()=>{
    const eps=s.episodes.filter(e=>e.season===selectedSeason).sort((a,b)=>a.number-b.number);
    const eligible=s.status==="Ended" ? s.episodes : s.episodes.filter(aired);
    const all=eligible.length>0 && eligible.every(e=>s.watched.includes(key(e)));
    const watchedCount=s.episodes.filter(e=>s.watched.includes(key(e))).length;
    content.innerHTML=`<div class="detail-wrap">
      <div class="close-row"><span class="brand" style="font-size:18px">VISTO</span><button class="close-btn" id="closeDetail">×</button></div>
      <div class="detail-hero">${poster(s.image,s.name)}<div><h1>${esc(s.name)}</h1><div class="meta">${esc(s.platform)}</div><div class="meta">${esc(s.status || "")}</div><div class="meta">${watchedCount} / ${s.episodes.length} episodios vistos</div></div></div>
      <div class="progress"><i style="width:${Math.round(watchedCount/Math.max(s.episodes.length,1)*100)}%"></i></div>
      <p class="detail-description">${esc(s.synopsis)}</p>
      <button class="primary-btn full" id="toggleAll">${all?"Desmarcar episodios vistos":s.status==="Ended"?"Marcar serie completa como vista":"Marcar episodios estrenados como vistos"}</button>
      <div class="section"><h2>Episodios</h2><select class="select" id="seasonSelect">${seasons.map(n=>`<option value="${n}" ${n===selectedSeason?"selected":""}>Temporada ${n}</option>`).join("")}</select>
      <button class="pill" id="toggleSeason">Marcar / desmarcar temporada</button>
      ${eps.map(ep=>{
        const done=s.watched.includes(key(ep)), can=aired(ep)||s.status==="Ended";
        return `<div class="episode ${!can&&!done?"locked":""}"><button class="check ${done?"done":""}" data-episode="${key(ep)}" ${!can&&!done?"disabled":""}>${done?"●":"○"}</button><div class="episode-main"><div class="episode-title">S${ep.season} E${ep.number} · ${esc(ep.name)}</div><div class="episode-meta">${done?"Visto":releaseText(ep)}</div></div></div>`;
      }).join("")}</div>
      <button class="pill" id="refreshOne">↻ Actualizar episodios</button>
      <button class="pill" id="removeShow" style="float:right;color:#b33">Quitar de mi lista</button>
    </div>`;
    content.querySelector("#closeDetail").onclick=()=>dialog.close();
    content.querySelector("#seasonSelect").onchange=e=>{selectedSeason=Number(e.target.value);draw();};
    content.querySelector("#toggleAll").onclick=()=>{
      const ids=eligible.map(key); s.watched=all?s.watched.filter(k=>!ids.includes(k)):[...new Set([...s.watched,...ids])]; save(); draw(); render();
    };
    content.querySelector("#toggleSeason").onclick=()=>{
      const elig=eps.filter(e=>aired(e)||s.status==="Ended");
      const allSeason=elig.length>0&&elig.every(e=>s.watched.includes(key(e)));
      const keys=elig.map(key);
      s.watched=allSeason?s.watched.filter(k=>!keys.includes(k)):[...new Set([...s.watched,...keys])]; save(); draw(); render();
    };
    content.querySelectorAll("[data-episode]").forEach(btn=>btn.onclick=()=>{
      const k=btn.dataset.episode;
      s.watched=s.watched.includes(k)?s.watched.filter(x=>x!==k):[...s.watched,k];
      save(); draw(); render();
    });
    content.querySelector("#refreshOne").onclick=()=>refreshSeries(s);
    content.querySelector("#removeShow").onclick=()=>{
      if(confirm(`¿Quitar ${s.name} de Mi lista?`)){series=series.filter(x=>x.localId!==id);save();dialog.close();render();}
    };
  };
  draw(); dialog.showModal();
}
async function refreshSeries(s) {
  toast("Actualizando episodios…");
  try {
    const res=await fetch(`${API}/shows/${s.tvMazeID}?embed=episodes`);
    if(!res.ok) throw new Error();
    const d=await res.json();
    const fresh=(d._embedded?.episodes||[]).filter(e=>e.season>0&&e.number!=null).map(e=>({
      season:e.season,number:e.number,name:e.name||`Episodio ${e.number}`,
      airdate:e.airdate,airtime:e.airtime,airstamp:e.airstamp
    }));
    s.name=d.name; s.image=d.image?.original||d.image?.medium||s.image;
    s.platform=d.webChannel?.name||d.network?.name||s.platform;
    s.synopsis=plain(d.summary||s.synopsis); s.status=d.status; s.episodes=fresh;
    save(); openDetail(s.localId); toast("Datos actualizados");
  } catch { toast("No se pudieron actualizar los datos."); }
}
document.querySelectorAll(".tab").forEach(b=>b.addEventListener("click",()=>{
  currentTab=b.dataset.tab; render();
}));
document.getElementById("view").addEventListener("click",e=>{
  const filter=e.target.closest("[data-filter]");
  if(filter){activeFilter=filter.dataset.filter;render();return;}
  const add=e.target.closest("[data-add]");
  if(add){addShow(Number(add.dataset.add));return;}
  const open=e.target.closest("[data-open]");
  if(open) openDetail(open.dataset.open);
  if(e.target.closest("#exportBackup")) exportBackup();
  if(e.target.closest("#importBackup")) document.getElementById("backupFile")?.click();
  if(e.target.closest("#importNetflixCSV")) document.getElementById("netflixCsvFile")?.click();
});
document.getElementById("view").addEventListener("change", e => {
  if(e.target.id === "backupFile" && e.target.files?.[0]) {
    importBackup(e.target.files[0]);
    e.target.value = "";
  }
  if(e.target.id === "netflixCsvFile" && e.target.files?.[0]) {
    importNetflixCSV(e.target.files[0]);
    e.target.value = "";
  }
});
document.getElementById("refreshAll").addEventListener("click",async()=>{
  if(!series.length){toast("Todavía no tenés series agregadas.");return;}
  for(const s of series){try{
    const r=await fetch(`${API}/shows/${s.tvMazeID}?embed=episodes`); if(!r.ok)continue;
    const d=await r.json();
    s.status=d.status;s.platform=d.webChannel?.name||d.network?.name||s.platform;
    s.episodes=(d._embedded?.episodes||[]).filter(e=>e.season>0&&e.number!=null).map(e=>({season:e.season,number:e.number,name:e.name||`Episodio ${e.number}`,airdate:e.airdate,airstamp:e.airstamp}));
  }catch{}}
  save();render();toast("Tus series están actualizadas.");
});
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load",()=>navigator.serviceWorker.register("./sw.js").catch(()=>{}));
}
render();
checkMonthlyBackupReminder();
