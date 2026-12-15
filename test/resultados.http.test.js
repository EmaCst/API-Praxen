"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const { Op } = require("sequelize");

process.env.JWT_SECRET = "praxen-results-test-secret-at-least-32-characters";

const accounts = new Map([
  [1, { id: 1, nombre: "Ana", username: "ana", role: "athlete", passwordHash: null }],
  [2, { id: 2, nombre: "Beto", username: "beto", role: "athlete", passwordHash: null }],
  [3, { id: 3, nombre: "Carla", username: "carla", role: "athlete", passwordHash: null }],
  [10, { id: 10, nombre: "Directora", username: "directora", role: "admin", passwordHash: null }],
  [11, { id: 11, nombre: "Director B", username: "director-b", role: "admin", passwordHash: null }],
  [12, { id: 12, nombre: "Principal", username: "principal", role: "superadmin", passwordHash: null }],
  [13, { id: 13, nombre: "Admin sin asociación", username: "admin-sin-asociacion", role: "admin", passwordHash: null }],
]);
for (const user of accounts.values()) { user.tokenVersion = 0; user.mustChangePassword = false; }
const athletes = [
  { id: 1, userId: 1, nombre: "Ana", federacion: "Atletismo", associationId: 1 },
  { id: 2, userId: 2, nombre: "Beto", federacion: "Atletismo", associationId: 1 },
  { id: 3, userId: 3, nombre: "Carla", federacion: "Natación", associationId: 1 },
  { id: 4, userId: 4, nombre: "Diego", federacion: "Natación", associationId: 2 },
];

function record(id, athleteId, startedAt, type, hits, misses) {
  return {
    sessionId: `f26cb524-1c92-4d9b-9866-${String(id).padStart(12, "0")}`,
    athleteId, startedAt: new Date(startedAt),
    endedAt: new Date(Date.parse(startedAt) + 60000),
    mode: "individual",
    exercises: type === "aimlab" ? [{
      exerciseType: "aimlab", metrics: { hits, misses },
    }] : [],
    footExercises: type === "feet_targets" ? [{
      exerciseType: "feet_targets", metrics: { hits, misses },
    }] : [],
    runningExercises: type === "running_direction_change" ? [{
      exerciseType: "running_direction_change",
      metrics: { targetsReached: hits },
    }] : [],
  };
}
const associationMemberships = [
  { userId: 10, associationId: 1, isActive: true },
  { userId: 11, associationId: 2, isActive: true },
  { userId: 1, associationId: 1, isActive: true },
  { userId: 2, associationId: 1, isActive: true },
  { userId: 3, associationId: 1, isActive: true },
  { userId: 4, associationId: 2, isActive: true },
];
const accessAudit = [];
const sessions = [
  record(1, 1, "2026-01-01T12:00:00.000Z", "aimlab", 10, 10),
  record(2, 1, "2026-02-01T12:00:00.000Z", "aimlab", 18, 2),
  record(3, 2, "2026-02-03T12:00:00.000Z", "aimlab", 5, 5),
  record(4, 3, "2026-02-06T12:00:00.000Z", "running_direction_change", 8, 0),
  record(5, 4, "2026-02-07T12:00:00.000Z", "aimlab", 12, 1),
];

function filterSessions(query) {
  const where = query.where || {};
  return sessions.filter(s => {
    if (where.athleteId && s.athleteId !== where.athleteId) return false;
    if (where.sessionId && s.sessionId !== where.sessionId) return false;
    if (where.mode && s.mode !== where.mode) return false;
    if (where.startedAt?.[Op.gte] && s.startedAt < where.startedAt[Op.gte]) return false;
    if (where.startedAt?.[Op.lt] && s.startedAt >= where.startedAt[Op.lt]) return false;
    if (query.include?.[0]?.where) {
      const includeWhere = query.include[0].where;
      const athlete = athletes.find(a => a.id === s.athleteId);
      if (includeWhere.federacion && athlete?.federacion !== includeWhere.federacion) return false;
      const membershipQuery = includeWhere.userId?.[Op.in];
      if (typeof membershipQuery === "string") {
        const ids = membershipQuery.match(/association_id IN \(([^)]+)\)/)?.[1]
          ?.split(",").map(Number) || [];
        if (!associationMemberships.some(item => item.userId === athlete?.userId &&
            item.isActive && ids.includes(item.associationId))) return false;
      }
    }
    return true;
  }).sort((a, b) => b.startedAt - a.startedAt ||
    b.sessionId.localeCompare(a.sessionId));
}
const modelPath = require.resolve("../app/models");
require.cache[modelPath] = {
  id: modelPath, filename: modelPath, loaded: true,
  exports: {
    sequelize: {
      authenticate: async () => {},
      transaction: async (fn) => fn({}),
      literal: value => value,
    },
    associationMemberships: {
      findAll: async ({where = {}}) => associationMemberships.filter(m =>
        (where.userId === undefined || m.userId === where.userId) &&
        (where.associationId === undefined || (typeof where.associationId === "object"
          ? where.associationId[Op.in].includes(m.associationId) : m.associationId === where.associationId)) &&
        (where.isActive === undefined || m.isActive === where.isActive)),
      findOne: async ({where = {}}) => associationMemberships.find(m =>
        (where.userId === undefined || m.userId === where.userId) &&
        (where.associationId === undefined || (typeof where.associationId === "object"
          ? where.associationId[Op.in].includes(m.associationId) : m.associationId === where.associationId)) &&
        (where.isActive === undefined || m.isActive === where.isActive)) || null,
      create: async data => { associationMemberships.push(data); return data; },
    },
    associations: {
      findOne: async () => ({ id: 1, slug: "asociacion-inicial", isActive: true }),
      findAll: async ({where}) => [{id:1},{id:2}].filter(a => where.isActive === true && (!where.id || where.id[Op.in].includes(a.id))),
      findByPk: async id => [{id:1,isActive:true},{id:2,isActive:true}].find(a=>a.id===id)||null,
    },
    adminAudit: { create: async data => { accessAudit.push(data); return data; } },
    usuarios: {
      findByPk: async id => accounts.get(id) || null,
      findOne: async ({where}) => [...accounts.values()].find(u => u.username === where.username) || null,
      create: async (body) => {
        const user = { ...body, id: 20 };
        accounts.set(user.id, user);
        return user;
      },
    },
    atletas: {
      findOne: async ({where}) => athletes.find(a =>
        (where.id === undefined || a.id === where.id) &&
        (where.userId === undefined || a.userId === where.userId) &&
        (where.associationId === undefined || where.associationId[Op.in].includes(a.associationId))) || null,
      findByPk: async id => athletes.find(a=>a.id===id)||null,
      findAll: async ({where, attributes} = {}) => {
        let selected = athletes;
        if (typeof where?.federacion === "string") selected = selected.filter(a => a.federacion === where.federacion);
        else if (where?.federacion?.[Op.not] === null) selected = selected.filter(a => a.federacion !== null);
        if (where?.associationId) selected = selected.filter(a => where.associationId[Op.in].includes(a.associationId));
        if (typeof where?.userId?.[Op.in] === "string") {
          const ids = where.userId[Op.in].match(/association_id IN \(([^)]+)\)/)?.[1]?.split(",").map(Number) || [];
          selected = selected.filter(a => associationMemberships.some(m =>
            m.userId === a.userId && m.isActive && ids.includes(m.associationId)));
        }
        if (attributes?.some(x => Array.isArray(x))) {
          const groups = [...new Set(selected.map(a => a.federacion))];
          return groups.map(federacion => ({
            federacion,
            get: key => key === "totalAtletas"
              ? String(selected.filter(a => a.federacion === federacion).length)
              : undefined,
          }));
        }
        return selected;
      },
      findAndCountAll: async ({where, limit, offset}) => {
        let selected = athletes.filter(a =>
          (!where.federacion || a.federacion === where.federacion) &&
          (!where.id || a.id === where.id) &&
          (!where.associationId || where.associationId[Op.in].includes(a.associationId)));
        if (typeof where.userId?.[Op.in] === "string") {
          const ids = where.userId[Op.in].match(/association_id IN \(([^)]+)\)/)?.[1]?.split(",").map(Number) || [];
          selected = selected.filter(a => associationMemberships.some(m =>
            m.userId === a.userId && m.isActive && ids.includes(m.associationId)));
        }
        return { count: selected.length, rows: selected.slice(offset, offset + limit) };
      },
      create: async body => {
        const athlete = { id: 20, ...body };
        athletes.push(athlete);
        return athlete;
      },
    },
    sesiones: {
      findAll: async query => filterSessions(query)
        .slice(query.offset || 0, (query.offset || 0) + (query.limit || 99999)),
      findOne: async query => filterSessions(query)[0] || null,
      findAndCountAll: async query => {
        const all = filterSessions(query);
        return {
          count: all.length,
          rows: all.slice(query.offset || 0, (query.offset || 0) + query.limit),
        };
      },
    },
  },
};

const { app } = require("../server");
let server, base;
test.before(async () => {
  accounts.get(10).passwordHash = await bcrypt.hash("adminSecret123", 4);
  server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port;
});
test.after(() => new Promise(resolve => server.close(resolve)));

function athleteToken(userId = 1) {
  return jwt.sign({ athleteId: userId, tv: 0 }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "api-praxen",
    audience: "praxen-app", expiresIn: "1h",
  });
}
function adminToken(userId = 10) {
  return jwt.sign({ tv: 0 }, process.env.JWT_SECRET, {
    subject: String(userId), issuer: "api-praxen",
    audience: "praxen-dashboard", expiresIn: "1h",
  });
}
async function get(path, token = athleteToken()) {
  const response = await fetch(base + path, {
    headers: token ? { Authorization: "Bearer " + token } : {},
  });
  return { status: response.status, data: await response.json() };
}

test("usuarios sin autenticar y atletas no acceden a resultados administrativos", async () => {
  assert.equal((await get("/api/admin/resultados/resumen", null)).status, 401);
  assert.equal((await get("/api/admin/resultados/resumen")).status, 403);
  assert.equal((await get("/api/admin/atletas")).status, 403);
  assert.equal((await get("/api/admin/federaciones")).status, 403);
  assert.equal((await get("/api/resultados/me/resumen", adminToken())).status, 403);
  assert.equal((await get("/api/sesiones", adminToken())).status, 403);
  // A forged role claim cannot elevate the database's actual role.
  const forged = jwt.sign({ role: "admin", athleteId: 1, tv: 0 }, process.env.JWT_SECRET, {
    subject: "1", issuer: "api-praxen", audience: "praxen-app", expiresIn: "1h",
  });
  assert.equal((await get("/api/admin/resultados/resumen", forged)).status, 403);
});

test("cada atleta obtiene únicamente última sesión, promedio y progreso propios", async () => {
  const result = await get("/api/resultados/me/ultima");
  assert.equal(result.status, 200);
  assert.equal(result.data.latest.athleteId, 1);
  assert.equal(result.data.latest.sessionId, sessions[1].sessionId);
  const stats = await get("/api/resultados/me/resumen");
  assert.equal(stats.status, 200);
  assert.equal(stats.data.summary.totalSessions, 2);
  assert.equal(stats.data.summary.exercises[0].metrics.hits.average, 14);
  const graph = await get("/api/resultados/me/evolucion?exerciseType=aimlab&metric=accuracyPercent");
  assert.equal(graph.status, 200);
  assert.deepEqual(graph.data.evolution.series[0].points.map(p => p.value), [50, 90]);
  assert.equal((await get("/api/resultados/me/ultima", athleteToken(3))).data.latest.athleteId, 3);
  assert.equal((await get("/api/resultados/me/resumen?athleteId=2")).data.summary.totalSessions, 2);
});

test("administrador consulta global, federación y atleta particular con mismo formato", async () => {
  const global = await get("/api/admin/resultados/resumen", adminToken());
  assert.equal(global.status, 200);
  assert.equal(global.data.scope.type, "global");
  assert.equal(global.data.summary.totalSessions, 4);
  assert.equal(global.data.summary.athleteCount, 3);
  const federation = await get(
    "/api/admin/resultados/resumen?federacion=Atletismo", adminToken());
  assert.equal(federation.status, 200);
  assert.equal(federation.data.scope.type, "federation");
  assert.equal(federation.data.summary.athleteCount, 2);
  assert.equal(federation.data.summary.totalSessions, 3);
  const athlete = await get(
    "/api/admin/resultados/resumen?athleteId=1", adminToken());
  assert.equal(athlete.status, 200);
  assert.equal(athlete.data.scope.type, "athlete");
  assert.equal(athlete.data.summary.totalSessions, 2);
  assert.equal(athlete.data.summary.exercises[0].metrics.hits.average, 14);
  const latest = await get("/api/admin/resultados/ultima?athleteId=2", adminToken());
  assert.equal(latest.status, 200);
  assert.equal(latest.data.latest.athleteId, 2);
  const graph = await get(
    "/api/admin/resultados/evolucion?federacion=Atletismo&exerciseType=aimlab&metric=hits&period=month",
    adminToken());
  assert.equal(graph.status, 200);
  assert.equal(graph.data.evolution.aggregationBasis, "equal_weight_per_athlete_per_period");
  assert.equal(graph.data.evolution.series[0].points[1].athletes, 2);
});

test("listas y filtros requieren admin y son coherentes por federación", async () => {
  const list = await get("/api/admin/resultados/sesiones?federacion=Nataci%C3%B3n", adminToken());
  assert.equal(list.status, 200);
  assert.equal(list.data.total, 1);
  const athlete = await get("/api/admin/atletas?federacion=Atletismo", adminToken());
  assert.equal(athlete.status, 200);
  assert.equal(athlete.data.total, 2);
  const federations = await get("/api/admin/federaciones", adminToken());
  assert.equal(federations.status, 200);
  assert.equal(federations.data.federaciones.length, 2);
  const comparison = await get("/api/admin/resultados/federaciones/resumen", adminToken());
  assert.equal(comparison.status, 200);
  assert.equal(comparison.data.federaciones.length, 2);
  assert.equal(comparison.data.federaciones[0].summary.aggregationBasis, "equal_weight_per_athlete");
  const one = await get("/api/admin/resultados/sesiones/" + sessions[0].sessionId, adminToken());
  assert.equal(one.status, 200);
  assert.equal(one.data.session.athleteId, 1);
});

test("la API no expone sesiones de otras federaciones ni permite audiencia incorrecta", async () => {
  const restricted = await get(
    "/api/admin/resultados/sesiones/" + sessions[0].sessionId +
    "?federacion=Nataci%C3%B3n", adminToken());
  assert.equal(restricted.status, 404);
  const wrongAudience = jwt.sign({ role: "admin", athleteId: 1, tv: 0 }, process.env.JWT_SECRET, {
    subject: "1", issuer: "api-praxen", audience: "praxen-dashboard", expiresIn: "1h",
  });
  assert.equal((await get("/api/admin/resultados/resumen", wrongAudience)).status, 401);
});

test("los filtros de fecha y ejercicio mantienen totales y paginación coherentes", async () => {
  const date = await get(
    "/api/admin/resultados/resumen?federacion=Atletismo&from=2026-02-01&to=2026-02-01",
    adminToken());
  assert.equal(date.status, 200);
  assert.equal(date.data.summary.totalSessions, 1);
  const listing = await get(
    "/api/admin/resultados/sesiones?exerciseType=aimlab&limit=1&offset=1", adminToken());
  assert.equal(listing.status, 200);
  assert.equal(listing.data.total, 3);
  assert.equal(listing.data.sesiones.length, 1);
  const unrelated = await get(
    "/api/admin/resultados/resumen?exerciseType=feet_targets", adminToken());
  assert.equal(unrelated.status, 200);
  assert.equal(unrelated.data.summary.totalSessions, 0);
  assert.deepEqual(unrelated.data.summary.exercises, []);
});

test("filtros inválidos y consultas fuera de federación no revelan información", async () => {
  for (const query of [
    "?from=2026-02-31", "?from=2026-05-01&to=2026-04-30",
    "?exerciseType=unknown", "?metric=bad%20metric!", "?limit=100000",
  ]) {
    assert.equal((await get("/api/resultados/me/resumen" + query)).status, 400);
  }
  assert.equal((await get(
    "/api/admin/resultados/resumen?athleteId=3&federacion=Atletismo",
    adminToken())).status, 404);
  assert.equal((await get(
    "/api/admin/resultados/sesiones/not-a-uuid",
    adminToken())).status, 400);
});

test("token administrativo deja de servir al revocar su rol en PostgreSQL", async () => {
  const user = accounts.get(10), before = user.role;
  user.role = "athlete";
  try {
    assert.equal((await get("/api/admin/resultados/resumen", adminToken())).status, 401);
  } finally { user.role = before; }
});


test("el admin queda aislado a sus asociaciones incluso manipulando filtros e IDs", async () => {
  const adminA = await get("/api/admin/resultados/resumen", adminToken(10));
  assert.equal(adminA.status, 200);
  assert.equal(adminA.data.summary.totalSessions, 4);
  assert.equal(adminA.data.summary.athleteCount, 3);

  const otherAthlete = await get("/api/admin/resultados/resumen?athleteId=4", adminToken(10));
  assert.equal(otherAthlete.status, 404);
  const otherAssociation = await get("/api/admin/resultados/resumen?associationId=2", adminToken(10));
  assert.equal(otherAssociation.status, 403);
  const ownDirectory = await get("/api/admin/atletas", adminToken(10));
  assert.equal(ownDirectory.data.total, 3);

  const adminB = await get("/api/admin/resultados/resumen", adminToken(11));
  assert.equal(adminB.status, 200);
  assert.equal(adminB.data.summary.totalSessions, 1);
  assert.equal(adminB.data.summary.athleteCount, 1);
  const bDirectory = await get("/api/admin/atletas", adminToken(11));
  assert.equal(bDirectory.data.total, 1);
  assert.equal(bDirectory.data.atletas[0].id, 4);

  const global = await get("/api/admin/resultados/resumen", adminToken(12));
  assert.equal(global.status, 200);
  assert.equal(global.data.summary.totalSessions, 5);
  const selected = await get("/api/admin/resultados/resumen?associationId=2", adminToken(12));
  assert.equal(selected.status, 200);
  assert.equal(selected.data.summary.totalSessions, 1);
  assert.ok(accessAudit.some(event => event.action === "association_access_denied"));

  const membership = associationMemberships.find(m => m.userId === 10);
  membership.isActive = false;
  try {
    assert.equal((await get("/api/admin/resultados/resumen", adminToken(10))).status, 403);
  } finally { membership.isActive = true; }
});


test("un deportista con membresías activas en A y B comparte un único historial", async () => {
  const membershipB = { userId: 1, associationId: 2, isActive: true };
  associationMemberships.push(membershipB);
  try {
    const adminA = await get("/api/admin/resultados/resumen?athleteId=1", adminToken(10));
    const adminB = await get("/api/admin/resultados/resumen?athleteId=1", adminToken(11));
    assert.equal(adminA.status, 200);
    assert.equal(adminB.status, 200);
    assert.equal(adminA.data.summary.totalSessions, 2);
    assert.equal(adminB.data.summary.totalSessions, 2);
    assert.equal(adminA.data.summary.athleteCount, 1);
    assert.equal(adminB.data.summary.athleteCount, 1);
  } finally {
    const index = associationMemberships.indexOf(membershipB);
    if (index >= 0) associationMemberships.splice(index, 1);
  }
});


test("admin sin membresías privadas conserva acceso al directorio, no a estadísticas", async () => {
  const associations = await get("/api/admin/asociaciones", adminToken(13));
  assert.equal(associations.status, 200);
  assert.equal(associations.data.asociaciones.length, 2);
  const directory = await get("/api/admin/directorio/deportistas", adminToken(13));
  assert.equal(directory.status, 200);
  assert.ok(directory.data.total >= 1);
  const privateStats = await get("/api/admin/resultados/resumen", adminToken(13));
  assert.equal(privateStats.status, 403);
});

test("login distingue público app frente a panel administrativo", async () => {
  const response = await fetch(base + "/api/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({username: "directora", password: "adminSecret123"}),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.equal(data.user.role, "admin");
  assert.equal(data.atleta, null);
  assert.ok(data.user.permissions.includes("results:all:read"));
  const me = await get("/api/auth/me", data.token);
  assert.equal(me.status, 200);
  assert.equal(me.data.user.role, "admin");
  assert.equal((await get("/api/resultados/me/ultima", data.token)).status, 403);
});

test("registro público nunca permite que el cliente se asigne permisos admin", async () => {
  const response = await fetch(base + "/api/auth/register", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      nombre:"Nuevo atleta", username:"nuevoatleta",
      federacion:"Atletismo", password:"safe-password123",
      role:"admin", permissions:["results:all:read"],
    }),
  });
  assert.equal(response.status, 201);
  const data = await response.json();
  assert.equal(data.user.role, "athlete");
  assert.deepEqual(data.user.permissions, ["results:own:read", "results:own:write", "training:read", "announcements:read"]);
  assert.equal(accounts.get(20).role, "athlete");
  assert.equal(associationMemberships.some(m => m.userId === 20), false);
  assert.equal(athletes.find(a => a.userId === 20).associationId, null);
});
