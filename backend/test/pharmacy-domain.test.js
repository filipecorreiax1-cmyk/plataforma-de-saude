const test=require("node:test");
const assert=require("node:assert/strict");
const {calculateAvailableQuantity,reservationExpiresAt,missingRequiredDocuments,isCitizenRequestCancellable}=require("../src/pharmacy-domain");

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
