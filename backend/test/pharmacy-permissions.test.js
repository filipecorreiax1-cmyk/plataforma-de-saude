const test=require("node:test");
const assert=require("node:assert/strict");
const {isPharmacyPermissionValid}=require("../src/pharmacy-permissions");

const now=new Date("2026-12-10T15:00:00.000Z");
const user={id:"staff-1",role:"PHARMACIST",twoFactorOn:true,twoFactorSecret:"secret"};
const location={id:"pharmacy-1",active:true,habilitationStatus:"ACTIVE",habilitatedFrom:new Date("2026-01-01"),habilitatedUntil:null,healthUnitId:"unit-1",healthUnit:{active:true}};
const permission={permission:"DISPENSE",revokedAt:null,validFrom:new Date("2026-01-01"),validUntil:null};

test("autoriza somente quando vínculo, habilitação, permissão vigente e MFA estão válidos",()=>{
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),true);
});
test("nega profissional sem MFA comprovado na sessão",()=>{
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:false,now}),false);
});
test("nega conta sem 2FA ativo ou segredo configurado",()=>{
 assert.equal(isPharmacyPermissionValid({user:{...user,twoFactorOn:false},location,linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user:{...user,twoFactorSecret:null},location,linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
});
test("nega acesso a farmácia suspensa, não habilitada ou fora da validade",()=>{
 assert.equal(isPharmacyPermissionValid({user,location:{...location,active:false},linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location:{...location,habilitationStatus:"PENDING"},linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location:{...location,habilitatedUntil:new Date("2026-12-10T14:59:59.000Z")},linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location:{...location,habilitatedFrom:new Date("2026-12-11T00:00:00.000Z")},linkedToUnit:true,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
});
test("nega profissional sem vínculo à unidade vinculada à farmácia",()=>{
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:false,permission,permissions:["DISPENSE"],mfaVerified:true,now}),false);
});
test("nega permissão ausente, revogada, futura ou expirada",()=>{
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission:null,permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission:{...permission,revokedAt:now},permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission:{...permission,validFrom:new Date("2026-12-11T00:00:00.000Z")},permissions:["DISPENSE"],mfaVerified:true,now}),false);
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission:{...permission,validUntil:now},permissions:["DISPENSE"],mfaVerified:true,now}),false);
});
test("nega permissão de outra operação",()=>{
 assert.equal(isPharmacyPermissionValid({user,location,linkedToUnit:true,permission,permissions:["STOCK_RECEIVE"],mfaVerified:true,now}),false);
});
test("administrador só passa na política com MFA comprovado",()=>{
 const admin={id:"admin-1",role:"ADMIN"};
 assert.equal(isPharmacyPermissionValid({user:admin,mfaVerified:true}),true);
 assert.equal(isPharmacyPermissionValid({user:admin,mfaVerified:false}),false);
});
