"use strict";
const db = require("../models");
const { QueryTypes } = require("sequelize");
const { ROLES } = require("../security/roles");
const { resolveAssociationIds, assertAssociationAccess } = require("../security/association-access");
const bad = (status, message) => Object.assign(new Error(message), { status });
const id = v => { const n=Number(v); return Number.isSafeInteger(n)&&n>0?n:null; };
const iso = v => typeof v==="string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(v) && !Number.isNaN(Date.parse(v));
function send(res,e){ if(e.status)return res.status(e.status).json({message:e.message}); if(e.parent?.code==="23505")return res.status(409).json({message:"Ya existe el registro solicitado."}); console.error("Error calendario/asistencia:",e); return res.status(500).json({message:"No se pudo completar la operación."}); }
async function eventFor(req, raw, transaction) {
  const eventId=id(raw); if(!eventId)throw bad(400,"eventId inválido.");
  const rows=await db.sequelize.query("SELECT * FROM training_events WHERE id=:id",{replacements:{id:eventId},type:QueryTypes.SELECT,transaction});
  const event=rows[0]; if(!event)throw bad(404,"Entrenamiento no encontrado.");
  await assertAssociationAccess(req,event.association_id,{hideExistence:true});
  return event;
}
async function associationForGroup(req, groupId, transaction) {
  const rows=await db.sequelize.query("SELECT g.id,g.association_id,a.is_active,a.slug FROM groups g JOIN associations a ON a.id=g.association_id WHERE g.id=:id",{replacements:{id:groupId},type:QueryTypes.SELECT,transaction});
  const group=rows[0]; if(!group || !group.is_active || group.slug==="asociacion-inicial")throw bad(404,"Grupo no encontrado.");
  await assertAssociationAccess(req,group.association_id,{hideExistence:true});
  return group;
}
function eventInput(b, partial=false) {
  if(!b||typeof b!=="object"||Array.isArray(b))throw bad(400,"El cuerpo debe ser JSON.");
  const allowed=partial?["title","description","startsAt","endsAt","status"]:["groupId","title","description","startsAt","endsAt","status"];
  if(Object.keys(b).some(k=>!allowed.includes(k)))throw bad(400,"Hay campos no permitidos.");
  const out={};
  if(!partial||b.title!==undefined){if(typeof b.title!=="string"||b.title.trim().length<2||b.title.trim().length>160)throw bad(400,"title debe tener 2-160 caracteres.");out.title=b.title.trim();}
  if(!partial){out.description=null;out.endsAt=null;}
  if(b.description!==undefined){if(b.description!==null&&(typeof b.description!=="string"||b.description.length>1000))throw bad(400,"description supera 1000 caracteres.");out.description=b.description?.trim()||null;}
  if(!partial||b.startsAt!==undefined){if(!iso(b.startsAt))throw bad(400,"startsAt debe ser una fecha ISO válida con zona horaria.");out.startsAt=new Date(b.startsAt).toISOString();}
  if(b.endsAt!==undefined){if(b.endsAt!==null&&!iso(b.endsAt))throw bad(400,"endsAt debe ser ISO o null.");out.endsAt=b.endsAt?new Date(b.endsAt).toISOString():null;}
  if(b.status!==undefined){if(!["scheduled","cancelled"].includes(b.status))throw bad(400,"status inválido.");out.status=b.status;}
  if(out.endsAt&&out.startsAt&&Date.parse(out.endsAt)<=Date.parse(out.startsAt))throw bad(400,"endsAt debe ser posterior a startsAt.");
  return out;
}
exports.list = async(req,res)=>{try{
  const limit=req.query.limit===undefined?50:Number(req.query.limit),offset=req.query.offset===undefined?0:Number(req.query.offset);
  if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(offset)||offset<0)throw bad(400,"Paginación inválida.");
  const requested=id(req.query.associationId), groupId=req.query.groupId===undefined?null:id(req.query.groupId);
  if(req.query.groupId!==undefined&&!groupId)throw bad(400,"groupId inválido.");
  let associationIds=await resolveAssociationIds(req,requested||undefined);
  if(associationIds===null){const rows=await db.sequelize.query("SELECT id FROM associations WHERE is_active=TRUE AND slug<>'asociacion-inicial'",{type:QueryTypes.SELECT});associationIds=rows.map(x=>x.id);}
  if(groupId){await associationForGroup(req,groupId); }
  const replacements={ids:associationIds,limit,offset};
  const clauses=[];
  if(groupId){clauses.push("e.group_id=:groupId");replacements.groupId=groupId;}
  if(req.query.from!==undefined){if(!iso(req.query.from))throw bad(400,"from debe ser fecha ISO con zona horaria.");clauses.push("e.starts_at>=:fromDate");replacements.fromDate=new Date(req.query.from).toISOString();}
  if(req.query.to!==undefined){if(!iso(req.query.to))throw bad(400,"to debe ser fecha ISO con zona horaria.");clauses.push("e.starts_at<=:toDate");replacements.toDate=new Date(req.query.to).toISOString();}
  const extraWhere=clauses.length?" AND "+clauses.join(" AND "):"";
  const rows=await db.sequelize.query("SELECT e.id,e.association_id AS \"associationId\",e.group_id AS \"groupId\",g.nombre AS \"groupName\",e.title,e.description,e.starts_at AS \"startsAt\",e.ends_at AS \"endsAt\",e.status,e.created_by_user_id AS \"createdByUserId\",e.updated_by_user_id AS \"updatedByUserId\",e.created_at AS \"createdAt\" FROM training_events e JOIN groups g ON g.id=e.group_id WHERE e.association_id IN (:ids)"+extraWhere+" ORDER BY e.starts_at DESC,e.id DESC LIMIT :limit OFFSET :offset",{replacements,type:QueryTypes.SELECT});
  const countRows=await db.sequelize.query("SELECT COUNT(*)::int AS total FROM training_events e WHERE e.association_id IN (:ids)"+extraWhere,{replacements,type:QueryTypes.SELECT});
  return res.json({total:countRows[0].total,limit,offset,entrenamientos:rows});
}catch(e){return send(res,e);}};
exports.create=async(req,res)=>{try{
  const groupId=id(req.body?.groupId);if(!groupId)throw bad(400,"groupId es obligatorio.");
  const data=eventInput(req.body);
  const result=await db.sequelize.transaction(async t=>{
    const group=await associationForGroup(req,groupId,t);
    const rows=await db.sequelize.query("INSERT INTO training_events(association_id,group_id,title,description,starts_at,ends_at,status,created_by_user_id,updated_by_user_id) VALUES(:associationId,:groupId,:title,:description,:startsAt,:endsAt,'scheduled',:actor,:actor) RETURNING id,association_id AS \"associationId\",group_id AS \"groupId\",title,description,starts_at AS \"startsAt\",ends_at AS \"endsAt\",status",{replacements:{...data,associationId:group.association_id,groupId,actor:req.auth.userId},type:QueryTypes.SELECT,transaction:t});
    const event=rows[0];
    await db.sequelize.query("INSERT INTO training_attendance(event_id,athlete_id,status) SELECT :eventId,a.id,'pending' FROM user_groups ug JOIN athletes a ON a.user_id=ug.user_id JOIN association_memberships am ON am.user_id=ug.user_id AND am.association_id=:associationId AND am.is_active=TRUE WHERE ug.group_id=:groupId ON CONFLICT(event_id,athlete_id) DO NOTHING",{replacements:{eventId:event.id,associationId:group.association_id,groupId},transaction:t});
    await db.adminAudit.create({actorUserId:req.auth.userId,targetUserId:req.auth.userId,action:"training_event_created",details:{eventId:event.id,groupId,associationId:group.association_id}},{transaction:t});
    return event;
  });
  return res.status(201).json({entrenamiento:result});
}catch(e){return send(res,e);}};
exports.update=async(req,res)=>{try{
  const data=eventInput(req.body,true);if(!Object.keys(data).length)throw bad(400,"No hay campos para actualizar.");
  const result=await db.sequelize.transaction(async t=>{
    const event=await eventFor(req,req.params.eventId,t);
    const fields={title:"title",description:"description",startsAt:"starts_at",endsAt:"ends_at",status:"status"};
    const sets=[],replacements={id:event.id,actor:req.auth.userId};
    for(const [key,value] of Object.entries(data)){sets.push(fields[key]+"=:"+key);replacements[key]=value;}
    sets.push("updated_by_user_id=:actor","updated_at=NOW()");
    const rows=await db.sequelize.query("UPDATE training_events SET "+sets.join(",")+" WHERE id=:id RETURNING id,title,description,starts_at AS \"startsAt\",ends_at AS \"endsAt\",status",{replacements,type:QueryTypes.SELECT,transaction:t});
    await db.adminAudit.create({actorUserId:req.auth.userId,targetUserId:req.auth.userId,action:"training_event_updated",details:{eventId:event.id,fields:Object.keys(data)}},{transaction:t});
    return rows[0];
  });
  return res.json({entrenamiento:result});
}catch(e){return send(res,e);}};
exports.cancel=async(req,res)=>{try{
  const result=await db.sequelize.transaction(async t=>{
    const event=await eventFor(req,req.params.eventId,t);
    const rows=await db.sequelize.query("UPDATE training_events SET status='cancelled',updated_by_user_id=:actor,updated_at=NOW() WHERE id=:id RETURNING id,status",{replacements:{id:event.id,actor:req.auth.userId},type:QueryTypes.SELECT,transaction:t});
    await db.adminAudit.create({actorUserId:req.auth.userId,targetUserId:req.auth.userId,action:"training_event_cancelled",details:{eventId:event.id}},{transaction:t});
    return rows[0];
  });
  return res.json({entrenamiento:result});
}catch(e){return send(res,e);}};
exports.attendance=async(req,res)=>{try{
  const event=await eventFor(req,req.params.eventId);
  const rows=await db.sequelize.query("SELECT ta.athlete_id AS \"athleteId\",a.nombre AS \"athleteName\",u.username,ta.status,ta.note,ta.marked_by_user_id AS \"markedByUserId\",ta.marked_at AS \"markedAt\" FROM training_attendance ta JOIN athletes a ON a.id=ta.athlete_id LEFT JOIN users u ON u.id=a.user_id WHERE ta.event_id=:id ORDER BY a.nombre",{replacements:{id:event.id},type:QueryTypes.SELECT});
  const summaryRows=await db.sequelize.query("SELECT COUNT(*)::int AS total,COUNT(*) FILTER(WHERE status='present')::int AS present,COUNT(*) FILTER(WHERE status='absent')::int AS absent,COUNT(*) FILTER(WHERE status='justified')::int AS justified,COUNT(*) FILTER(WHERE status='pending')::int AS pending FROM training_attendance WHERE event_id=:id",{replacements:{id:event.id},type:QueryTypes.SELECT});
  const summary=summaryRows[0],marked=summary.total-summary.pending;
  summary.completionPercent=summary.total?Math.round(marked*10000/summary.total)/100:0;
  summary.attendancePercent=marked?Math.round(summary.present*10000/marked)/100:0;
  return res.json({eventId:event.id,associationId:event.association_id,total:rows.length,summary,asistencias:rows});
}catch(e){return send(res,e);}};
exports.setAttendance=async(req,res)=>{try{
  if(!Array.isArray(req.body?.attendance)||req.body.attendance.length<1||req.body.attendance.length>300)throw bad(400,"attendance debe contener entre 1 y 300 registros.");
  const seen=new Set();
  for(const item of req.body.attendance){const athleteId=id(item?.athleteId);if(!athleteId||seen.has(athleteId)||!["present","absent","justified","pending"].includes(item.status))throw bad(400,"Cada asistencia requiere athleteId único y estado válido.");if(item.note!==undefined&&item.note!==null&&(typeof item.note!=="string"||item.note.length>500))throw bad(400,"note supera 500 caracteres.");seen.add(athleteId);}
  const updated=await db.sequelize.transaction(async t=>{
    const event=await eventFor(req,req.params.eventId,t);
    if(event.status==="cancelled")throw bad(409,"No se puede pasar asistencia a un entrenamiento cancelado.");
    for(const item of req.body.attendance){
      const rows=await db.sequelize.query("UPDATE training_attendance SET status=:status,note=:note,marked_by_user_id=:actor,marked_at=CASE WHEN :status='pending' THEN NULL ELSE NOW() END,updated_at=NOW() WHERE event_id=:eventId AND athlete_id=:athleteId RETURNING athlete_id",{replacements:{status:item.status,note:item.note??null,actor:req.auth.userId,eventId:event.id,athleteId:item.athleteId},type:QueryTypes.SELECT,transaction:t});
      if(!rows.length)throw bad(404,"Uno de los deportistas no pertenece a la lista de este entrenamiento.");
    }
    await db.adminAudit.create({actorUserId:req.auth.userId,targetUserId:req.auth.userId,action:"training_attendance_updated",details:{eventId:event.id,athleteIds:[...seen],count:seen.size}},{transaction:t});
    return seen.size;
  });
  return res.json({message:"Asistencias actualizadas.",updated});
}catch(e){return send(res,e);}};
exports.mySchedule=async(req,res)=>{try{
  const rows=await db.sequelize.query("SELECT e.id,e.title,e.description,e.starts_at AS \"startsAt\",e.ends_at AS \"endsAt\",e.status,g.nombre AS \"groupName\",ta.status AS \"attendanceStatus\",ta.marked_at AS \"markedAt\" FROM training_attendance ta JOIN training_events e ON e.id=ta.event_id JOIN groups g ON g.id=e.group_id JOIN athletes a ON a.id=ta.athlete_id WHERE a.user_id=:userId AND e.status='scheduled' AND e.starts_at>=NOW()-INTERVAL '90 days' ORDER BY e.starts_at ASC LIMIT 200",{replacements:{userId:req.auth.userId},type:QueryTypes.SELECT});
  return res.json({total:rows.length,entrenamientos:rows});
}catch(e){return send(res,e);}};
exports.myActivity=async(req,res)=>{try{
  const rows=await db.sequelize.query("SELECT e.id,e.title,e.starts_at AS \"startsAt\",e.status AS \"eventStatus\",g.nombre AS \"groupName\",ta.status AS \"attendanceStatus\",ta.marked_at AS \"markedAt\" FROM training_attendance ta JOIN training_events e ON e.id=ta.event_id JOIN groups g ON g.id=e.group_id JOIN athletes a ON a.id=ta.athlete_id WHERE a.user_id=:userId ORDER BY e.starts_at DESC LIMIT 100",{replacements:{userId:req.auth.userId},type:QueryTypes.SELECT});
  return res.json({total:rows.length,actividad:rows});
}catch(e){return send(res,e);}};
