"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const modelPath=require.resolve("../app/models");
const audit=[];
let membership=null,recordRows=[],createdRecord=null,recordQueries=0;
const athlete={id:99,userId:7,nombre:"Atleta de prueba",birthDate:null,category:null,specialty:null,federacion:null,createdAt:"2026-01-01T00:00:00.000Z",
 async update(changes){Object.assign(this,changes);return this;}};
const db={
 sequelize:{transaction:async fn=>fn({LOCK:{UPDATE:"UPDATE"}})},
 atletas:{
  findOne:async({where})=>where.id===athlete.id&&where.userId===7?athlete:null,
  findByPk:async id=>Number(id)===athlete.id?athlete:null
 },
 associationMemberships:{
  findOne:async()=>membership,
  findAll:async()=>[{associationId:1,isActive:true}]
 },
 associations:{findAll:async()=>[{id:1,isActive:true}]},
 swimmingRecords:{
  create:async data=>{createdRecord={id:41,...data,createdAt:"2026-12-01T00:00:00.000Z",updatedAt:"2026-12-01T00:00:00.000Z"};return createdRecord;},
  min:async()=>createdRecord?.timeMs??null,
  count:async()=>recordRows.length,
  findAll:async()=>{recordQueries+=1;return recordRows;},
  findByPk:async()=>null
 },
 adminAudit:{create:async data=>{audit.push(data);return data;}}
};
require.cache[modelPath]={id:modelPath,filename:modelPath,loaded:true,exports:db};
const controller=require("../app/controllers/athlete-data.controller");
function response(){return{statusCode:200,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};}
const athleteAuth={userId:7,athleteId:99,role:"athlete"};
const adminAuth={userId:500,role:"admin",associationIds:[1],activeAssociationId:1};
test.beforeEach(()=>{membership=null;recordRows=[];createdRecord=null;recordQueries=0;audit.length=0;Object.assign(athlete,{birthDate:null,category:null,specialty:null,federacion:null});});
test("el atleta puede completar sus campos opcionales sin modificar su identidad",async()=>{
 const res=response();await controller.updateMe({auth:athleteAuth,body:{birthDate:null,category:"Juvenil",specialty:"Velocidad"}},res);
 assert.equal(res.statusCode,200);assert.equal(res.body.atleta.category,"Juvenil");assert.equal(res.body.atleta.age,null);assert.equal(res.body.atleta.id,99);
});
test("el perfil propio rechaza cambios de rol o identificadores",async()=>{
 const res=response();await controller.updateMe({auth:athleteAuth,body:{role:"admin",userId:500}},res);
 assert.equal(res.statusCode,400);assert.equal(athlete.userId,7);
});
test("el administrador no puede leer un perfil sin membresía en su asociación",async()=>{
 const res=response();await controller.adminProfile({auth:adminAuth,params:{athleteId:"99"},query:{}},res);
 assert.equal(res.statusCode,404);
});
test("el atleta no puede consultar marcas de una asociación ajena",async()=>{
 const res=response();await controller.myRecords({auth:athleteAuth,query:{associationId:"2"}},res);
 assert.equal(res.statusCode,404);assert.equal(recordQueries,0);assert.ok(audit.some(x=>x.action==="association_access_denied"));
});
test("el administrador no puede crear una marca fuera de su asociación activa",async()=>{
 const res=response();await controller.createRecord({auth:adminAuth,params:{athleteId:"99"},body:{associationId:2,style:"Libre",distanceM:100,timeMs:65000,recordedAt:"2026-11-30",recordType:"training"}},res);
 assert.equal(res.statusCode,403);assert.equal(createdRecord,null);
});
test("el autor de una marca procede del token y no se expone en la respuesta",async()=>{
 membership={userId:7,associationId:1,isActive:true};
 const res=response();await controller.createRecord({auth:adminAuth,params:{athleteId:"99"},body:{associationId:1,style:"Libre",distanceM:100,timeMs:65000,recordedAt:"2026-11-30",recordType:"competition"}},res);
 assert.equal(res.statusCode,201);assert.equal(createdRecord.authorUserId,500);assert.equal(res.body.marca.personalBest,true);
 assert.equal(Object.hasOwn(res.body.marca,"authorUserId"),false);
});
test("el cliente no puede suplantar al autor al registrar una marca",async()=>{
 membership={userId:7,associationId:1,isActive:true};
 const res=response();await controller.createRecord({auth:adminAuth,params:{athleteId:"99"},body:{associationId:1,authorUserId:8,style:"Libre",distanceM:100,timeMs:65000,recordedAt:"2026-11-30",recordType:"competition"}},res);
 assert.equal(res.statusCode,400);assert.equal(createdRecord,null);
});
