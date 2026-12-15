const express=require("express"),athlete=require("../controllers/athlete-data.controller"),legacy=require("../controllers/atleta.controller"),invitations=require("../controllers/athlete-invitations.controller"),memberships=require("../controllers/association-memberships.controller"),training=require("../controllers/training.controller"),announcements=require("../controllers/announcements.controller");
const router=express.Router();
router.get("/me",athlete.me);router.patch("/me",athlete.updateMe);router.get("/me/marcas",athlete.myRecords);
router.get("/me/sesiones",legacy.mySessions);router.get("/me/invitaciones",invitations.listMine);router.patch("/me/invitaciones/:invitationId",invitations.respond);router.delete("/me/asociaciones/:associationId",memberships.leaveOwn);
router.get("/me/entrenamientos",training.mySchedule);router.get("/me/actividad",training.myActivity);
router.get("/me/anuncios",announcements.myList);router.get("/me/anuncios/no-leidos",announcements.myUnreadList);router.get("/me/anuncios/:announcementId",announcements.myDetail);router.post("/me/anuncios/:announcementId/leido",announcements.markRead);
module.exports=router;
