"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {ROLES,PERMISSIONS,permissionsFor}=require("../app/security/roles");
const migration=fs.readFileSync(path.join(__dirname,"../app/db/migrations/016-training-calendar-announcements.sql"),"utf8");
const adminRoutes=fs.readFileSync(path.join(__dirname,"../app/routes/admin.routes.js"),"utf8");
const athleteRoutes=fs.readFileSync(path.join(__dirname,"../app/routes/atleta.routes.js"),"utf8");
test("administradores de asociación pueden gestionar grupos, calendario y anuncios",()=>{
 const p=permissionsFor(ROLES.ADMIN);
 for(const permission of [PERMISSIONS.GROUPS_MANAGE,PERMISSIONS.TRAINING_READ,PERMISSIONS.TRAINING_MANAGE,PERMISSIONS.ANNOUNCEMENTS_READ,PERMISSIONS.ANNOUNCEMENTS_MANAGE])assert.ok(p.includes(permission),permission);
});
test("deportistas solo reciben permisos de lectura de calendario y anuncios",()=>{
 const p=permissionsFor(ROLES.ATHLETE);
 assert.ok(p.includes(PERMISSIONS.TRAINING_READ));
 assert.ok(p.includes(PERMISSIONS.ANNOUNCEMENTS_READ));
 assert.ok(!p.includes(PERMISSIONS.TRAINING_MANAGE));
 assert.ok(!p.includes(PERMISSIONS.ANNOUNCEMENTS_MANAGE));
});
test("solo superadmin tiene permiso de administración global, validado también en el controlador",()=>{
 assert.ok(permissionsFor(ROLES.SUPERADMIN).includes(PERMISSIONS.ANNOUNCEMENTS_MANAGE));
 const controller=fs.readFileSync(path.join(__dirname,"../app/controllers/announcements.controller.js"),"utf8");
 assert.match(controller,/scope===\"global\"\)\{if\(req\.auth\.role!==ROLES\.SUPERADMIN\)/);
});
test("la migración crea calendario, asistencia, anuncios y lecturas con integridad",()=>{
 for(const token of ["CREATE TABLE IF NOT EXISTS training_events","CREATE TABLE IF NOT EXISTS training_attendance","CREATE TABLE IF NOT EXISTS announcements","CREATE TABLE IF NOT EXISTS announcement_reads","training_attendance_membership_guard","UNIQUE(event_id, athlete_id)","PRIMARY KEY (announcement_id, user_id)","groups_id_association_unique_idx"])assert.ok(migration.includes(token),token);
});
test("las rutas exponen administración de entrenamientos y feed personal de anuncios",()=>{
 for(const token of ["/entrenamientos",":eventId/asistencias","/anuncios/:announcementId"])assert.ok(adminRoutes.includes(token),token);
 for(const token of ["/me/entrenamientos","/me/actividad","/me/anuncios/no-leidos","/me/anuncios/:announcementId"])assert.ok(athleteRoutes.includes(token),token);
});

test("los controladores, rutas y servidor de fase 2 tienen sintaxis JavaScript válida",()=>{
 const vm=require("node:vm");
 for(const relative of ["../app/controllers/training.controller.js","../app/controllers/announcements.controller.js","../app/routes/admin.routes.js","../app/routes/atleta.routes.js","../server.js"]){
  const source=fs.readFileSync(path.join(__dirname,relative),"utf8");
  assert.doesNotThrow(()=>new vm.Script(source,{filename:relative}),relative);
 }
});
