let resumenData = null;

const $ = (id) => document.getElementById(id);

function showMsg(text, type = "notice") {
  $("msg").innerHTML = `<div class="${type}">${text}</div>`;
}

function pinHeaders() {
  return {
    "Content-Type": "application/json",
    "x-pin": $("pin").value
  };
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: { ...pinHeaders(), ...(opts.headers || {}) },
    ...opts
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function money(n, moneda = "$") {
  return `${moneda}${Number(n || 0).toLocaleString("es-AR")}`;
}

async function cargarResumen() {
  try {
    const data = await api("/api/admin/resumen");
    resumenData = data;
    $("dashboard").classList.remove("hidden");
    $("exportLink").href = `/api/admin/export?pin=${encodeURIComponent($("pin").value)}`;
    render(data);
    showMsg("Panel cargado correctamente.", "success");
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function render(data) {
  const r = data.resumen;
  const c = data.configuracion;
  const moneda = c.moneda || "$";

  $("stats").innerHTML = `
    <div class="stat"><strong>${r.usuarios}</strong><span>Usuarios</span></div>
    <div class="stat"><strong>${r.vehiculos}</strong><span>Vehículos</span></div>
    <div class="stat"><strong>${r.estacionamientosActivos}</strong><span>Activos</span></div>
    <div class="stat"><strong>${r.estacionamientosHoy}</strong><span>Estacionamientos hoy</span></div>
    <div class="stat"><strong>${money(r.recaudacionHoy, moneda)}</strong><span>Recaudación hoy</span></div>
    <div class="stat"><strong>${r.infraccionesPendientes}</strong><span>Infracciones pendientes</span></div>
  `;

  $("localidad").value = c.localidad || "";
  $("moneda").value = c.moneda || "$";
  $("toleranciaMinutos").value = c.toleranciaMinutos || 0;
  $("tiempoMaximoMinutos").value = c.tiempoMaximoMinutos || 120;
  $("horarioTexto").value = c.horarioTexto || "";

  $("zonas").innerHTML = data.zonas.map((z) => `
    <tr>
      <td><strong>${z.nombre}</strong><br><small>${z.descripcion || ""}</small></td>
      <td>${money(z.tarifaPorHora, moneda)}/hora</td>
      <td>${z.tiempoMaximoMinutos} min</td>
      <td><span class="badge ${z.activa ? "ok" : "danger"}">${z.activa ? "Sí" : "No"}</span></td>
    </tr>
  `).join("");

  $("estacionamientos").innerHTML = data.ultimosEstacionamientos.map((e) => `
    <tr>
      <td>${new Date(e.creadoEn).toLocaleString("es-AR")}</td>
      <td>${e.patente}</td>
      <td>${e.zonaNombre}</td>
      <td>${money(e.costo, moneda)}</td>
      <td>${e.estado}</td>
    </tr>
  `).join("");

  $("infracciones").innerHTML = data.ultimasInfracciones.map((i) => `
    <tr>
      <td>${new Date(i.creadoEn).toLocaleString("es-AR")}</td>
      <td>${i.patente}</td>
      <td>${i.motivo}</td>
      <td>${i.estado}</td>
      <td>${[i.calle, i.altura].filter(Boolean).join(" ") || "-"}</td>
    </tr>
  `).join("");
}

async function guardarConfig() {
  try {
    await api("/api/admin/configuracion", {
      method: "POST",
      body: JSON.stringify({
        localidad: $("localidad").value,
        moneda: $("moneda").value,
        toleranciaMinutos: Number($("toleranciaMinutos").value),
        horarioTexto: $("horarioTexto").value,
        tiempoMaximoMinutos: Number($("tiempoMaximoMinutos").value)
      })
    });

    showMsg("Configuración guardada.", "success");
    await cargarResumen();
  } catch (err) {
    showMsg(err.message, "error");
  }
}

async function crearZona() {
  try {
    await api("/api/admin/zonas", {
      method: "POST",
      body: JSON.stringify({
        nombre: $("zonaNombre").value,
        descripcion: $("zonaDesc").value,
        tarifaPorHora: Number($("zonaTarifa").value),
        tiempoMaximoMinutos: Number($("zonaMax").value || 120)
      })
    });

    $("zonaNombre").value = "";
    $("zonaDesc").value = "";
    $("zonaTarifa").value = "";
    showMsg("Zona creada.", "success");
    await cargarResumen();
  } catch (err) {
    showMsg(err.message, "error");
  }
}

async function cargarSaldo() {
  try {
    const data = await api("/api/admin/saldo", {
      method: "POST",
      body: JSON.stringify({
        telefono: $("saldoTelefono").value,
        importe: Number($("saldoImporte").value),
        detalle: "Carga manual desde panel admin"
      })
    });

    showMsg(`Saldo cargado. Nuevo saldo: ${money(data.saldo, resumenData?.configuracion?.moneda || "$")}`, "success");
    $("saldoImporte").value = "";
    await cargarResumen();
  } catch (err) {
    showMsg(err.message, "error");
  }
}
