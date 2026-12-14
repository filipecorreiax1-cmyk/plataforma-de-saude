function calculateAvailableQuantity(quantityOnHand,reservedQuantity,status,expiresAt,now=new Date(),quarantinedQuantity=0){
 const physical=Number.isInteger(quantityOnHand)?quantityOnHand:0;
 const reserved=Number.isInteger(reservedQuantity)?reservedQuantity:0;
 const quarantined=Number.isInteger(quarantinedQuantity)?quarantinedQuantity:0;
 const expiry=expiresAt instanceof Date?expiresAt:new Date(expiresAt);
 if(status!=="AVAILABLE"||!Number.isFinite(expiry.getTime())||expiry<=now)return 0;
 return Math.max(0,physical-Math.max(0,reserved)-Math.max(0,quarantined));
}
function reservationExpiresAt(now,hours){
 if(!Number.isInteger(hours)||hours<1||hours>168)throw new RangeError("Prazo de reserva deve estar entre 1 e 168 horas.");
 return new Date(now.getTime()+hours*60*60*1000);
}
function reservationExpiresAtForBatch(now,hours,batchExpiresAt){
 const policyExpiry=reservationExpiresAt(now,hours);
 const batchExpiry=batchExpiresAt instanceof Date?batchExpiresAt:new Date(batchExpiresAt);
 if(!Number.isFinite(batchExpiry.getTime())||batchExpiry<=now)throw new RangeError("Lote vencido não pode receber uma reserva.");
 return policyExpiry<batchExpiry?policyExpiry:batchExpiry;
}
function isPharmacyLocationEligible(location,municipality,now=new Date()){
 if(!location||!municipality||location.municipality!==municipality||location.active!==true||location.habilitationStatus!=="ACTIVE")return false;
 const from=location.habilitatedFrom==null?null:new Date(location.habilitatedFrom);
 const until=location.habilitatedUntil==null?null:new Date(location.habilitatedUntil);
 if(from&&(!Number.isFinite(from.getTime())||from>now))return false;
 if(until&&(!Number.isFinite(until.getTime())||until<=now))return false;
 if(location.healthUnitId&&location.healthUnit?.active!==true)return false;
 return true;
}
function isPharmacyRuleValid(rule,now=new Date()){
 if(!rule||rule.enabled!==true)return false;
 const from=rule.validFrom==null?null:new Date(rule.validFrom);
 const until=rule.validUntil==null?null:new Date(rule.validUntil);
 if(from&&(!Number.isFinite(from.getTime())||from>now))return false;
 if(until&&(!Number.isFinite(until.getTime())||until<=now))return false;
 return true;
}
function missingRequiredDocuments(required=[],confirmed=[]){
 const accepted=new Set(confirmed);
 return required.filter(item=>!accepted.has(item));
}
function isCitizenRequestCancellable(status){return status==="REQUESTED"||status==="WAITING_DOCUMENTS";}
function isCitizenRequestTransitionAllowed(current,next){const allowed={REQUESTED:["IN_REVIEW","WAITING_DOCUMENTS","REJECTED"],IN_REVIEW:["WAITING_DOCUMENTS","REJECTED"],WAITING_DOCUMENTS:["IN_REVIEW","REJECTED"]};return Boolean(allowed[current]?.includes(next));}
function canCompletePickupChange({reservedQuantity,acceptedQuantity,quarantineQuantity=0,returnQuantity=0,missingQuantity=0}){
 return Number.isInteger(reservedQuantity)&&reservedQuantity>0&&acceptedQuantity===reservedQuantity&&quarantineQuantity===0&&returnQuantity===0&&missingQuantity===0;
}
function citizenRequestMatchesReservation(request,data){return Boolean(request&&request.status==="IN_REVIEW"&&request.pharmacyLocationId===data.pharmacyLocationId&&request.patientRecordId===data.patientRecordId&&request.medicationId===data.medicationId&&request.program===data.program&&Number.isInteger(data.quantity)&&data.quantity>0&&data.quantity<=request.requestedQuantity);}
module.exports={calculateAvailableQuantity,reservationExpiresAt,reservationExpiresAtForBatch,isPharmacyLocationEligible,isPharmacyRuleValid,missingRequiredDocuments,isCitizenRequestCancellable,isCitizenRequestTransitionAllowed,citizenRequestMatchesReservation,canCompletePickupChange};
