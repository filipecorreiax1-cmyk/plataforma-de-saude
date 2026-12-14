const test=require("node:test");
const assert=require("node:assert/strict");
const {calculateAvailableQuantity,reservationExpiresAt,reservationExpiresAtForBatch,isPharmacyLocationEligible,isPharmacyRuleValid,missingRequiredDocuments,isCitizenRequestCancellable,isCitizenRequestTransitionAllowed,citizenRequestMatchesReservation,canCompletePickupChange}=require("../src/pharmacy-domain");

test("saldo disponível desconta reservas sem alterar saldo físico",()=>{
 assert.equal(calculateAvailableQuantity(20,7,"AVAILABLE",new Date("2027-01-01"),new Date("2026-12-01")),13);
});
test("saldo disponível nunca fica negativo",()=>{
 assert.equal(calculateAvailableQuantity(5,9,"AVAILABLE",new Date("2027-01-01"),new Date("2026-12-01")),0);
});
test("lote bloqueado ou vencido não possui saldo disponível",()=>{
 const now=new Date("2026-12-01");
 assert.equal(calculateAvailableQuantity(20,0,"BLOCKED",new Date("2027-01-01"),now),0);
 assert.equal(calculateAvailableQuantity(20,0,"AVAILABLE",new Date("2026-11-30"),now),0);
});
test("prazo de reserva usa horas configuradas e rejeita valores fora da faixa",()=>{
 const now=new Date("2026-12-01T10:00:00.000Z");
 assert.equal(reservationExpiresAt(now,48).toISOString(),"2026-12-03T10:00:00.000Z");
 assert.throws(()=>reservationExpiresAt(now,0),RangeError);
 assert.throws(()=>reservationExpiresAt(now,169),RangeError);
});
test("reserva só é aceita com todos os documentos obrigatórios conferidos",()=>{
 assert.deepEqual(missingRequiredDocuments(["Receita","Laudo","Exame"],["Receita","Exame"]),["Laudo"]);
 assert.deepEqual(missingRequiredDocuments(["Receita"],["Receita"]),[]);
});

test("cidadão só pode cancelar pedido ainda não analisado ou aguardando documentos",()=>{
 assert.equal(isCitizenRequestCancellable("REQUESTED"),true);
 assert.equal(isCitizenRequestCancellable("WAITING_DOCUMENTS"),true);
 assert.equal(isCitizenRequestCancellable("IN_REVIEW"),false);
 assert.equal(isCitizenRequestCancellable("APPROVED"),false);
});

test("fila farmacêutica só permite transições de análise previstas",()=>{
 assert.equal(isCitizenRequestTransitionAllowed("REQUESTED","IN_REVIEW"),true);
 assert.equal(isCitizenRequestTransitionAllowed("IN_REVIEW","WAITING_DOCUMENTS"),true);
 assert.equal(isCitizenRequestTransitionAllowed("WAITING_DOCUMENTS","IN_REVIEW"),true);
 assert.equal(isCitizenRequestTransitionAllowed("APPROVED","REJECTED"),false);
 assert.equal(isCitizenRequestTransitionAllowed("CANCELLED","IN_REVIEW"),false);
});
test("pedido só vira reserva se estiver em análise e os dados coincidirem",()=>{
 const request={status:"IN_REVIEW",pharmacyLocationId:"loc",patientRecordId:"patient",medicationId:"med",program:"MUNICIPAL_BASIC",requestedQuantity:10};
 assert.equal(citizenRequestMatchesReservation(request,{pharmacyLocationId:"loc",patientRecordId:"patient",medicationId:"med",program:"MUNICIPAL_BASIC",quantity:8}),true);
 assert.equal(citizenRequestMatchesReservation(request,{pharmacyLocationId:"loc",patientRecordId:"patient",medicationId:"other",program:"MUNICIPAL_BASIC",quantity:8}),false);
 assert.equal(citizenRequestMatchesReservation({...request,status:"WAITING_DOCUMENTS"},{pharmacyLocationId:"loc",patientRecordId:"patient",medicationId:"med",program:"MUNICIPAL_BASIC",quantity:8}),false);
 assert.equal(citizenRequestMatchesReservation(request,{pharmacyLocationId:"loc",patientRecordId:"patient",medicationId:"med",program:"MUNICIPAL_BASIC",quantity:11}),false);
});

test("saldo disponível desconta reservas e quantidade segregada em quarentena",()=>{
 const now=new Date("2026-12-01");
 assert.equal(calculateAvailableQuantity(20,5,"AVAILABLE",new Date("2027-01-01"),now,6),9);
 assert.equal(calculateAvailableQuantity(10,5,"AVAILABLE",new Date("2027-01-01"),now,8),0);
});
test("quarentena não torna lote bloqueado disponível",()=>{
 const now=new Date("2026-12-01");
 assert.equal(calculateAvailableQuantity(20,0,"QUARANTINE",new Date("2027-01-01"),now,5),0);
});

test("dispensação exige farmácia ativa, habilitada, vigente e do município do cidadão",()=>{
 const now=new Date("2026-12-14T12:00:00.000Z");
 const location={municipality:"Capelinha",active:true,habilitationStatus:"ACTIVE",habilitatedFrom:new Date("2026-01-01T00:00:00.000Z"),habilitatedUntil:new Date("2027-01-01T00:00:00.000Z"),healthUnitId:"unit-1",healthUnit:{active:true}};
 assert.equal(isPharmacyLocationEligible(location,"Capelinha",now),true);
 assert.equal(isPharmacyLocationEligible(location,"Outro município",now),false);
 assert.equal(isPharmacyLocationEligible({...location,active:false},"Capelinha",now),false);
 assert.equal(isPharmacyLocationEligible({...location,habilitationStatus:"PENDING"},"Capelinha",now),false);
 assert.equal(isPharmacyLocationEligible({...location,habilitatedUntil:new Date("2026-12-14T11:59:59.000Z")},"Capelinha",now),false);
 assert.equal(isPharmacyLocationEligible({...location,healthUnit:{active:false}},"Capelinha",now),false);
 assert.equal(isPharmacyLocationEligible({...location,healthUnitId:null,healthUnit:null},"Capelinha",now),true);
});

test("regra local sem início ou fim definidos permanece vigente",()=>{
 const now=new Date("2026-12-14T12:00:00.000Z");
 assert.equal(isPharmacyRuleValid({enabled:true,validFrom:null,validUntil:null},now),true);
 assert.equal(isPharmacyRuleValid({enabled:true,validFrom:new Date("2026-12-14T12:00:00.000Z"),validUntil:null},now),true);
});
test("transferência rejeita regra local desabilitada, futura ou expirada",()=>{
 const now=new Date("2026-12-14T12:00:00.000Z");
 assert.equal(isPharmacyRuleValid({enabled:false,validFrom:null,validUntil:null},now),false);
 assert.equal(isPharmacyRuleValid({enabled:true,validFrom:new Date("2026-12-14T12:00:01.000Z"),validUntil:null},now),false);
 assert.equal(isPharmacyRuleValid({enabled:true,validFrom:null,validUntil:new Date("2026-12-14T11:59:59.000Z")},now),false);
});

test("mudança de retirada só conclui com a quantidade reservada integralmente aceita",()=>{
 const base={reservedQuantity:12,acceptedQuantity:12,quarantineQuantity:0,returnQuantity:0,missingQuantity:0};
 assert.equal(canCompletePickupChange(base),true);
 assert.equal(canCompletePickupChange({...base,acceptedQuantity:11,missingQuantity:1}),false);
 assert.equal(canCompletePickupChange({...base,quarantineQuantity:1}),false);
 assert.equal(canCompletePickupChange({...base,returnQuantity:1}),false);
 assert.equal(canCompletePickupChange({...base,reservedQuantity:0}),false);
});

test("prazo da reserva de retirada nunca ultrapassa a validade do lote",()=>{
 const now=new Date("2026-12-14T12:00:00.000Z");
 const batchExpiry=new Date("2026-12-14T14:00:00.000Z");
 assert.equal(reservationExpiresAtForBatch(now,24,batchExpiry).toISOString(),batchExpiry.toISOString());
 assert.equal(reservationExpiresAtForBatch(now,1,new Date("2026-12-20T12:00:00.000Z")).toISOString(),"2026-12-14T13:00:00.000Z");
 assert.throws(()=>reservationExpiresAtForBatch(now,24,now),/Lote vencido/);
});
