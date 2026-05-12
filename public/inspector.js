let ultimaConsulta = null;
let geo = { lat: null, lng: null };

const $ = (id) => document.getElementById(id);

function showMsg(text, type = "notice") {
  $("msg").innerHTML = `<div class="${type}">${text}</div>`;
}

function normalPatent(v) {
  return String(v || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

async function api(url, opts = {}) {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      "x-pin": $("pin").value,
      ...(opts.headers || {})
    },
    ...opts
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.ok === false) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

function badgeForEstado(estado) {
  if (estado === "ACTIVO") return "ok";
  if (estado === "EN_TOLERANCIA") return "warn";
  return "danger";
}

async function consultar() {
  const patente = normalPatent($("patente").value);
  if (!patente) return showMsg("Ingrese una patente.", "error");

  try {
    const data = await api(`/api/inspector/patente/${patente}`);
    ultimaConsulta = data;

    $("resultadoCard").classList.remove("hidden");
    $("infraccionCard").classList.toggle("hidden", data.estado === "ACTIVO");

    const e = data.detalle;
    $("resultado").innerHTML = `
      <p><strong>Patente:</strong> ${data.patente}</p>
      <p><span class="badge ${badgeForEstado(data.estado)}">${data.estado}</span></p>
      ${e ? `
        <p><strong>Zona:</strong> ${e.zonaNombre || "-"}</p>
        <p><strong>Inicio:</strong> ${new Date(e.inicioIso).toLocaleString("es-AR")}</p>
        <p><strong>Vence:</strong> ${new Date(e.finIso).toLocaleString("es-AR")}</p>
        <p><strong>Minutos desde vencimiento:</strong> ${e.minutosDesdeVencimiento || 0}</p>
      ` : `<p>No hay estacionamiento registrado para esta patente.</p>`}
      ${data.infracciones?.length ? `<h3>Últimas infracciones</h3><ul>${data.infracciones.map(i => `<li>${new Date(i.creadoEn).toLocaleString("es-AR")} · ${i.motivo} · ${i.estado}</li>`).join("")}</ul>` : ""}
    `;

    showMsg("Consulta realizada.", "success");
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve("");
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function generarInfraccion() {
  if (!ultimaConsulta?.patente) return showMsg("Primero consultá una patente.", "error");

  try {
    const fotoBase64 = await fileToBase64($("foto").files[0]);

    const body = {
      patente: ultimaConsulta.patente,
      motivo: $("motivo").value,
      importe: Number($("importe").value || 0),
      calle: $("calle").value,
      altura: $("altura").value,
      zonaId: ultimaConsulta.detalle?.zonaId || "",
      zonaNombre: ultimaConsulta.detalle?.zonaNombre || "",
      fotoBase64,
      ...geo
    };

    await api("/api/inspector/infracciones", {
      method: "POST",
      body: JSON.stringify(body)
    });

    showMsg("Infracción generada correctamente.", "success");
    await consultar();
  } catch (err) {
    showMsg(err.message, "error");
  }
}

function tomarUbicacion() {
  if (!navigator.geolocation) return showMsg("Este navegador no soporta GPS.", "error");

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      geo.lat = pos.coords.latitude;
      geo.lng = pos.coords.longitude;
      showMsg("GPS tomado correctamente.", "success");
    },
    () => showMsg("No se pudo tomar GPS.", "error"),
    { enableHighAccuracy: true, timeout: 8000 }
  );
}
