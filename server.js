const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();

const PORT = process.env.PORT || 3000;
const ADMIN_PIN = process.env.ADMIN_PIN || "1234";
const INSPECTOR_PIN = process.env.INSPECTOR_PIN || "2222";
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

app.use(express.json({ limit: "8mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, "public")));

function nowIso() {
  return new Date().toISOString();
}

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function defaultDb() {
  return {
    meta: {
      app: "SEM Digital MVP",
      version: "1.0.0",
      createdAt: nowIso(),
      updatedAt: nowIso()
    },
    configuracion: {
      localidad: "Mi Ciudad",
      moneda: "$",
      toleranciaMinutos: 10,
      horarioTexto: "Lunes a viernes de 08:00 a 13:00 y de 16:00 a 20:00. Sábados de 08:00 a 13:00.",
      tiempoMaximoMinutos: 120
    },
    zonas: [
      {
        id: "zona_centro",
        nombre: "Zona Centro",
        descripcion: "Área central de estacionamiento medido",
        activa: true,
        tarifaPorHora: 800,
        tiempoMaximoMinutos: 120
      },
      {
        id: "zona_hospital",
        nombre: "Zona Hospital",
        descripcion: "Zona cercana a instituciones de salud",
        activa: true,
        tarifaPorHora: 600,
        tiempoMaximoMinutos: 180
      }
    ],
    usuarios: [],
    vehiculos: [],
    estacionamientos: [],
    infracciones: [],
    movimientosSaldo: [],
    inspectores: [
      {
        id: "inspector_demo",
        nombre: "Inspector Demo",
        activo: true,
        creadoEn: nowIso()
      }
    ]
  };
}

function readDb() {
  ensureDataDir();

  if (!fs.existsSync(DB_FILE)) {
    const db = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
    return db;
  }

  try {
    const raw = fs.readFileSync(DB_FILE, "utf8");
    return JSON.parse(raw);
  } catch (err) {
    const backup = DB_FILE.replace(".json", `.corrupt-${Date.now()}.json`);
    fs.copyFileSync(DB_FILE, backup);
    const db = defaultDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
    return db;
  }
}

function writeDb(db) {
  ensureDataDir();
  db.meta.updatedAt = nowIso();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

function id(prefix) {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizePatent(value) {
  return String(value || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

function normalizePhone(value) {
  return String(value || "")
    .replace(/[^\d+]/g, "")
    .trim();
}

function money(n) {
  return Math.round(Number(n || 0) * 100) / 100;
}

function getSaldo(db, usuarioId) {
  return money(
    db.movimientosSaldo
      .filter((m) => m.usuarioId === usuarioId)
      .reduce((acc, m) => acc + Number(m.importe || 0), 0)
  );
}

function getActiveParkingForPatent(db, patente) {
  const p = normalizePatent(patente);
  const active = db.estacionamientos
    .filter((e) => e.patente === p && e.estado === "ACTIVO")
    .sort((a, b) => new Date(b.creadoEn) - new Date(a.creadoEn))[0];

  if (!active) return null;

  const vencimiento = new Date(active.finIso).getTime();
  if (Date.now() > vencimiento) {
    active.estado = "VENCIDO";
    active.vencidoEn = nowIso();
    writeDb(db);
    return active;
  }

  return active;
}

function requirePin(req, res, pin, label) {
  const given = req.headers["x-pin"] || req.body.pin || req.query.pin;
  if (String(given || "") !== String(pin)) {
    res.status(401).json({ ok: false, error: `PIN ${label} inválido` });
    return false;
  }
  return true;
}

function publicDb(db) {
  return {
    configuracion: db.configuracion,
    zonas: db.zonas.filter((z) => z.activa),
    meta: db.meta
  };
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, app: "SEM Digital MVP", time: nowIso() });
});

app.get("/api/public", (req, res) => {
  const db = readDb();
  res.json({ ok: true, data: publicDb(db) });
});

app.post("/api/usuarios", (req, res) => {
  const db = readDb();
  const nombre = String(req.body.nombre || "").trim();
  const telefono = normalizePhone(req.body.telefono);
  const patente = normalizePatent(req.body.patente);

  if (!nombre) return res.status(400).json({ ok: false, error: "Ingrese nombre" });
  if (!telefono) return res.status(400).json({ ok: false, error: "Ingrese teléfono" });
  if (!patente) return res.status(400).json({ ok: false, error: "Ingrese patente" });

  let usuario = db.usuarios.find((u) => u.telefono === telefono);

  if (!usuario) {
    usuario = {
      id: id("usr"),
      nombre,
      telefono,
      creadoEn: nowIso(),
      activo: true
    };
    db.usuarios.push(usuario);
    db.movimientosSaldo.push({
      id: id("mov"),
      usuarioId: usuario.id,
      tipo: "BONIFICACION_INICIAL",
      importe: 3000,
      detalle: "Saldo inicial de prueba",
      creadoEn: nowIso()
    });
  } else {
    usuario.nombre = nombre || usuario.nombre;
  }

  let vehiculo = db.vehiculos.find((v) => v.usuarioId === usuario.id && v.patente === patente);

  if (!vehiculo) {
    vehiculo = {
      id: id("veh"),
      usuarioId: usuario.id,
      patente,
      alias: req.body.alias || "",
      creadoEn: nowIso(),
      activo: true
    };
    db.vehiculos.push(vehiculo);
  }

  writeDb(db);

  res.json({
    ok: true,
    usuario,
    vehiculos: db.vehiculos.filter((v) => v.usuarioId === usuario.id),
    saldo: getSaldo(db, usuario.id)
  });
});

app.get("/api/usuarios/:telefono", (req, res) => {
  const db = readDb();
  const telefono = normalizePhone(req.params.telefono);
  const usuario = db.usuarios.find((u) => u.telefono === telefono);

  if (!usuario) return res.status(404).json({ ok: false, error: "Usuario no encontrado" });

  const vehiculos = db.vehiculos.filter((v) => v.usuarioId === usuario.id && v.activo);
  const estacionamientos = db.estacionamientos
    .filter((e) => e.usuarioId === usuario.id)
    .sort((a, b) => new Date(b.creadoEn) - new Date(a.creadoEn))
    .slice(0, 20);

  res.json({
    ok: true,
    usuario,
    vehiculos,
    saldo: getSaldo(db, usuario.id),
    estacionamientos
  });
});

app.post("/api/estacionamientos/iniciar", (req, res) => {
  const db = readDb();

  const usuarioId = String(req.body.usuarioId || "");
  const patente = normalizePatent(req.body.patente);
  const zonaId = String(req.body.zonaId || "");
  const minutos = Number(req.body.minutos || 0);

  const usuario = db.usuarios.find((u) => u.id === usuarioId);
  const zona = db.zonas.find((z) => z.id === zonaId && z.activa);

  if (!usuario) return res.status(400).json({ ok: false, error: "Usuario inválido" });
  if (!patente) return res.status(400).json({ ok: false, error: "Patente inválida" });
  if (!zona) return res.status(400).json({ ok: false, error: "Zona inválida" });
  if (!minutos || minutos < 15) return res.status(400).json({ ok: false, error: "Tiempo mínimo: 15 minutos" });

  const maxMin = Number(zona.tiempoMaximoMinutos || db.configuracion.tiempoMaximoMinutos || 120);
  if (minutos > maxMin) {
    return res.status(400).json({ ok: false, error: `Máximo permitido para esta zona: ${maxMin} minutos` });
  }

  const active = getActiveParkingForPatent(db, patente);
  if (active && active.estado === "ACTIVO") {
    return res.status(409).json({ ok: false, error: "La patente ya tiene estacionamiento activo", estacionamiento: active });
  }

  const costo = money((Number(zona.tarifaPorHora || 0) / 60) * minutos);
  const saldo = getSaldo(db, usuario.id);

  if (saldo < costo) {
    return res.status(402).json({ ok: false, error: `Saldo insuficiente. Saldo: ${db.configuracion.moneda}${saldo}`, saldo, costo });
  }

  const inicio = new Date();
  const fin = new Date(inicio.getTime() + minutos * 60 * 1000);

  const estacionamiento = {
    id: id("est"),
    usuarioId: usuario.id,
    patente,
    zonaId: zona.id,
    zonaNombre: zona.nombre,
    minutos,
    costo,
    inicioIso: inicio.toISOString(),
    finIso: fin.toISOString(),
    estado: "ACTIVO",
    lat: req.body.lat || null,
    lng: req.body.lng || null,
    creadoEn: nowIso()
  };

  db.estacionamientos.push(estacionamiento);
  db.movimientosSaldo.push({
    id: id("mov"),
    usuarioId: usuario.id,
    tipo: "ESTACIONAMIENTO",
    importe: -costo,
    detalle: `${patente} - ${zona.nombre} - ${minutos} min`,
    estacionamientoId: estacionamiento.id,
    creadoEn: nowIso()
  });

  writeDb(db);

  res.json({
    ok: true,
    estacionamiento,
    saldo: getSaldo(db, usuario.id)
  });
});

app.post("/api/estacionamientos/:id/finalizar", (req, res) => {
  const db = readDb();
  const estacionamiento = db.estacionamientos.find((e) => e.id === req.params.id);

  if (!estacionamiento) return res.status(404).json({ ok: false, error: "Estacionamiento no encontrado" });
  if (!["ACTIVO", "VENCIDO"].includes(estacionamiento.estado)) {
    return res.status(400).json({ ok: false, error: "El estacionamiento no se puede finalizar" });
  }

  estacionamiento.estado = "FINALIZADO";
  estacionamiento.finalizadoEn = nowIso();
  writeDb(db);

  res.json({ ok: true, estacionamiento });
});

app.get("/api/inspector/patente/:patente", (req, res) => {
  if (!requirePin(req, res, INSPECTOR_PIN, "inspector")) return;

  const db = readDb();
  const patente = normalizePatent(req.params.patente);
  const tolerancia = Number(db.configuracion.toleranciaMinutos || 0);

  const latest = db.estacionamientos
    .filter((e) => e.patente === patente)
    .sort((a, b) => new Date(b.creadoEn) - new Date(a.creadoEn))[0];

  let estado = "SIN_ESTACIONAMIENTO";
  let detalle = null;

  if (latest) {
    const finMs = new Date(latest.finIso).getTime();
    const diffMin = Math.floor((Date.now() - finMs) / 60000);

    if (latest.estado === "ACTIVO" && Date.now() <= finMs) {
      estado = "ACTIVO";
    } else if (diffMin <= tolerancia) {
      estado = "EN_TOLERANCIA";
    } else {
      latest.estado = "VENCIDO";
      latest.vencidoEn = latest.vencidoEn || nowIso();
      estado = "VENCIDO";
      writeDb(db);
    }

    detalle = {
      ...latest,
      minutosDesdeVencimiento: Math.max(0, diffMin)
    };
  }

  const infracciones = db.infracciones
    .filter((i) => i.patente === patente)
    .sort((a, b) => new Date(b.creadoEn) - new Date(a.creadoEn))
    .slice(0, 5);

  res.json({ ok: true, patente, estado, detalle, infracciones });
});

app.post("/api/inspector/infracciones", (req, res) => {
  if (!requirePin(req, res, INSPECTOR_PIN, "inspector")) return;

  const db = readDb();
  const patente = normalizePatent(req.body.patente);
  if (!patente) return res.status(400).json({ ok: false, error: "Patente inválida" });

  const infraccion = {
    id: id("inf"),
    patente,
    motivo: req.body.motivo || "Sin estacionamiento activo",
    zonaId: req.body.zonaId || "",
    zonaNombre: req.body.zonaNombre || "",
    calle: req.body.calle || "",
    altura: req.body.altura || "",
    fotoBase64: req.body.fotoBase64 || "",
    lat: req.body.lat || null,
    lng: req.body.lng || null,
    inspectorId: req.body.inspectorId || "inspector_demo",
    estado: "PENDIENTE",
    importe: money(req.body.importe || 0),
    creadoEn: nowIso()
  };

  db.infracciones.push(infraccion);
  writeDb(db);

  res.json({ ok: true, infraccion });
});

app.get("/api/admin/resumen", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;

  const db = readDb();
  const hoy = new Date().toISOString().slice(0, 10);

  const estacionamientosHoy = db.estacionamientos.filter((e) => String(e.creadoEn || "").slice(0, 10) === hoy);
  const infraccionesHoy = db.infracciones.filter((i) => String(i.creadoEn || "").slice(0, 10) === hoy);

  res.json({
    ok: true,
    resumen: {
      usuarios: db.usuarios.length,
      vehiculos: db.vehiculos.length,
      zonas: db.zonas.length,
      estacionamientosActivos: db.estacionamientos.filter((e) => e.estado === "ACTIVO").length,
      estacionamientosHoy: estacionamientosHoy.length,
      recaudacionHoy: money(estacionamientosHoy.reduce((acc, e) => acc + Number(e.costo || 0), 0)),
      infraccionesHoy: infraccionesHoy.length,
      infraccionesPendientes: db.infracciones.filter((i) => i.estado === "PENDIENTE").length
    },
    configuracion: db.configuracion,
    zonas: db.zonas,
    ultimosEstacionamientos: db.estacionamientos.slice(-20).reverse(),
    ultimasInfracciones: db.infracciones.slice(-20).reverse()
  });
});

app.post("/api/admin/configuracion", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;

  const db = readDb();
  db.configuracion = {
    ...db.configuracion,
    localidad: req.body.localidad || db.configuracion.localidad,
    moneda: req.body.moneda || db.configuracion.moneda,
    toleranciaMinutos: Number(req.body.toleranciaMinutos ?? db.configuracion.toleranciaMinutos),
    horarioTexto: req.body.horarioTexto || db.configuracion.horarioTexto,
    tiempoMaximoMinutos: Number(req.body.tiempoMaximoMinutos ?? db.configuracion.tiempoMaximoMinutos)
  };

  writeDb(db);
  res.json({ ok: true, configuracion: db.configuracion });
});

app.post("/api/admin/zonas", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;

  const db = readDb();
  const zona = {
    id: id("zona"),
    nombre: String(req.body.nombre || "").trim(),
    descripcion: String(req.body.descripcion || "").trim(),
    activa: req.body.activa !== false,
    tarifaPorHora: money(req.body.tarifaPorHora || 0),
    tiempoMaximoMinutos: Number(req.body.tiempoMaximoMinutos || db.configuracion.tiempoMaximoMinutos || 120)
  };

  if (!zona.nombre) return res.status(400).json({ ok: false, error: "Ingrese nombre de zona" });
  if (!zona.tarifaPorHora) return res.status(400).json({ ok: false, error: "Ingrese tarifa por hora" });

  db.zonas.push(zona);
  writeDb(db);

  res.json({ ok: true, zona });
});

app.put("/api/admin/zonas/:id", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;

  const db = readDb();
  const zona = db.zonas.find((z) => z.id === req.params.id);
  if (!zona) return res.status(404).json({ ok: false, error: "Zona no encontrada" });

  zona.nombre = req.body.nombre ?? zona.nombre;
  zona.descripcion = req.body.descripcion ?? zona.descripcion;
  zona.activa = req.body.activa ?? zona.activa;
  zona.tarifaPorHora = req.body.tarifaPorHora !== undefined ? money(req.body.tarifaPorHora) : zona.tarifaPorHora;
  zona.tiempoMaximoMinutos = req.body.tiempoMaximoMinutos !== undefined ? Number(req.body.tiempoMaximoMinutos) : zona.tiempoMaximoMinutos;

  writeDb(db);
  res.json({ ok: true, zona });
});

app.post("/api/admin/saldo", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;

  const db = readDb();
  const telefono = normalizePhone(req.body.telefono);
  const importe = money(req.body.importe || 0);

  const usuario = db.usuarios.find((u) => u.telefono === telefono);
  if (!usuario) return res.status(404).json({ ok: false, error: "Usuario no encontrado" });
  if (!importe) return res.status(400).json({ ok: false, error: "Ingrese importe" });

  const mov = {
    id: id("mov"),
    usuarioId: usuario.id,
    tipo: importe > 0 ? "CARGA_SALDO" : "AJUSTE_SALDO",
    importe,
    detalle: req.body.detalle || "Carga manual admin",
    creadoEn: nowIso()
  };

  db.movimientosSaldo.push(mov);
  writeDb(db);

  res.json({ ok: true, usuario, movimiento: mov, saldo: getSaldo(db, usuario.id) });
});

app.get("/api/admin/export", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;
  const db = readDb();
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Content-Disposition", `attachment; filename=sem-export-${Date.now()}.json`);
  res.send(JSON.stringify(db, null, 2));
});

app.post("/api/admin/reset-demo", (req, res) => {
  if (!requirePin(req, res, ADMIN_PIN, "admin")) return;
  const db = defaultDb();
  writeDb(db);
  res.json({ ok: true, message: "Base demo reiniciada" });
});

app.get("/inspector", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "inspector.html"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`SEM Digital MVP iniciado en puerto ${PORT}`);
  console.log(`DATA_DIR: ${DATA_DIR}`);
});
