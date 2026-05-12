let publicData = null;
let currentUser = null;
let currentActive = null;
let currentGeo = { lat: null, lng: null };
let timerHandle = null;

const $ = (id) => document.getElementById(id);

function formatMoney(n) {
  const moneda = publicData?.configuracion?.moneda || "$";
  return `${moneda}${Number(n || 0).toLocaleString("es-AR")}`;
}

function showMsg(text, type = "notice") {
  $("msg").innerHTML = `<div class="${type}">${text}</div>`;
}

function normalPatent(v) {
  return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

async function init() {
  publicData = (await api("/api/public")).data;
  renderZonas();

  const telefono = localStorage.getItem("sem_telefono");
  if (telefono) {
    $("telefono").value = telefono;
    try { await cargarUsuario(); } catch {}
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }
}

function renderZonas() {
  const select = $("zona");
  if (!select) return;

  select.innerHTML = publicData.zonas.map((z) => (
    `<option value="${z.id}" data-tarifa="${z.tarifaPorHora}" data-max="${z.tiempoMaximoMinutos}">
      ${z.nombre} - ${formatMoney(z.tarifaPorHora)}/hora
    </option>`
  )).join("");

  select.onchange = updateCostoPreview;
  $("minutos").onchange = updateCostoPreview;
  updateCostoPreview();
}

function renderVehiculos(vehiculos) {
  $("vehiculo").innerHTML = vehiculos.map((v) => (
    `<option value="${v.patente}">${v.patente}${v.alias ? " - " + v.alias : ""}</option>`
  )).join("");
}

function updateCostoPreview() {
  const zona = publicData?.zonas?.find((z) => z.id === $("zona")?.value);
  const minutos = Number($("minutos")?.value || 0);
  const costo = zona ? (Number(zona.tarifaPorHora) / 60) * minutos : 0;
  if ($("costoPreview")) {
    $("costoPreview").textContent = `Costo estimado: ${formatMoney(costo)}. Máximo zona: ${zona?.tiempoMaximoMinutos || "-"} minutos.`;
  }
}

async function registrar() {
  try {
    const body = {
      nombre: $("nombre").value,
      telefono: $("telefono").value,
      patente: normalPatent($("patente").value)
    };

    const data = await api("/api/usuarios", {
      method: "POST",
      body: JSON.stringify(body)
    });

    currentUser = data;
    localStorage.setItem("sem_telefono", body.telefono);
    showMsg("Usuario registrado/recuperado correctamente.", "success");
    renderUsuario(data);
  } catch (err) {
    showMsg(err.message, "error");
  }
}

async function cargarUsuario() {
  const telefono = $("telefono").value || localStorage.getItem("sem_telefono");
  if (!telefono) return showMsg("Ingrese el teléfono para recuperar el usuario.", "error");

  try {
    const data = await api(`/api/usuarios/${encodeURIComponent(telefono)}`);
    currentUser = data;
    localStorage.setItem("sem_telefono", telefono);
    showMsg("Usuario recuperado correctamente.", "success");
    renderUsuario(data);
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function renderUsuario(data) {
  $("panelUsuario").classList.remove("hidden");
  $("historialCard").classList.remove("hidden");
  $("usuarioTitulo").textContent = `Hola ${data.usuario.nombre}`;
  $("saldo").textContent = formatMoney(data.saldo);
  renderVehiculos(data.vehiculos);
  renderHistorial(data.estacionamientos || []);

  const active = (data.estacionamientos || []).find((e) => e.estado === "ACTIVO" && new Date(e.finIso).getTime() > Date.now());
  if (active) showActive(active);
  else hideActive();
}

function renderHistorial(rows) {
  $("historial").innerHTML = rows.map((e) => `
    <tr>
      <td>${new Date(e.creadoEn).toLocaleString("es-AR")}</td>
      <td>${e.patente}</td>
      <td>${e.zonaNombre}</td>
      <td>${e.minutos} min</td>
      <td>${formatMoney(e.costo)}</td>
      <td><span class="badge">${e.estado}</span></td>
    </tr>
  `).join("");
}

async function iniciarEstacionamiento() {
  if (!currentUser?.usuario) return showMsg("Primero registrá o recuperá el usuario.", "error");

  try {
    const body = {
      usuarioId: currentUser.usuario.id,
      patente: $("vehiculo").value,
      zonaId: $("zona").value,
      minutos: Number($("minutos").value),
      ...currentGeo
    };

    const data = await api("/api/estacionamientos/iniciar", {
      method: "POST",
      body: JSON.stringify(body)
    });

    showMsg("Estacionamiento iniciado correctamente.", "success");
    showActive(data.estacionamiento);
    await cargarUsuario();
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function showActive(e) {
  currentActive = e;
  $("activoCard").classList.remove("hidden");
  $("activoDetalle").textContent = `${e.patente} · ${e.zonaNombre} · vence ${new Date(e.finIso).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}`;

  clearInterval(timerHandle);
  timerHandle = setInterval(updateTimer, 1000);
  updateTimer();
}

function hideActive() {
  currentActive = null;
  $("activoCard").classList.add("hidden");
  clearInterval(timerHandle);
}

function updateTimer() {
  if (!currentActive) return;

  const diff = new Date(currentActive.finIso).getTime() - Date.now();

  if (diff <= 0) {
    $("timer").textContent = "VENCIDO";
    $("timer").style.color = "var(--danger)";
    return;
  }

  const min = Math.floor(diff / 60000);
  const sec = Math.floor((diff % 60000) / 1000);
  $("timer").textContent = `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
  $("timer").style.color = min <= 10 ? "var(--warning)" : "var(--text)";
}

async function finalizarActual() {
  if (!currentActive) return;

  try {
    await api(`/api/estacionamientos/${currentActive.id}/finalizar`, { method: "POST" });
    showMsg("Estacionamiento finalizado.", "success");
    hideActive();
    await cargarUsuario();
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function usarUbicacion() {
  if (!navigator.geolocation) {
    showMsg("Este navegador no soporta GPS.", "error");
    return;
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      currentGeo.lat = pos.coords.latitude;
      currentGeo.lng = pos.coords.longitude;
      showMsg("Ubicación tomada correctamente.", "success");
    },
    () => showMsg("No se pudo obtener la ubicación.", "error"),
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

init().catch((err) => showMsg(err.message, "error"));
