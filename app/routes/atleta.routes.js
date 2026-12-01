const express=require("express"),athlete=require("../controllers/athlete-data.controller"),legacy=require("../controllers/atleta.controller"),invitations=require("../controllers/athlete-invitations.controller"),memberships=require("../controllers/association-memberships.controller");
const router=express.Router();
router.get("/me",athlete.me);router.patch("/me",athlete.updateMe);router.get("/me/marcas",athlete.myRecords);
router.get("/me/sesiones",legacy.mySessions);router.get("/me/invitaciones",invitations.listMine);router.patch("/me/invitaciones/:invitationId",invitations.respond);router.delete("/me/asociaciones/:associationId",memberships.leaveOwn);
module.exports=router;