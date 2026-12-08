"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPatientIdentifier, identifierLast4, normalizeDigits } = require("../src/patient-identity");

test("normaliza identificadores removendo caracteres não numéricos", () => {
  assert.equal(normalizeDigits("123.456.789-00"), "12345678900");
});

test("gera hash HMAC determinístico e separado por tipo", () => {
  process.env.PATIENT_IDENTITY_SECRET = "teste-seguro-com-mais-de-32-bytes-123";
  const cpf = hashPatientIdentifier("CPF", "12345678900");
  assert.equal(cpf, hashPatientIdentifier("CPF", "123.456.789-00"));
  assert.notEqual(cpf, hashPatientIdentifier("SUS", "123456789012345"));
});

test("rejeita segredo ausente ou fraco", () => {
  delete process.env.PATIENT_IDENTITY_SECRET;
  assert.throws(() => hashPatientIdentifier("CPF", "12345678900"), /PATIENT_IDENTITY_SECRET/);
  process.env.PATIENT_IDENTITY_SECRET = "curto";
  assert.throws(() => hashPatientIdentifier("CPF", "12345678900"), /PATIENT_IDENTITY_SECRET/);
});

test("valida comprimento antes de gerar hash", () => {
  process.env.PATIENT_IDENTITY_SECRET = "teste-seguro-com-mais-de-32-bytes-123";
  assert.throws(() => hashPatientIdentifier("CPF", "123"), /11 dígitos/);
  assert.throws(() => hashPatientIdentifier("SUS", "123"), /15 dígitos/);
});

test("guarda apenas os quatro últimos dígitos para exibição", () => {
  assert.equal(identifierLast4("123.456.789-00"), "8900");
  assert.throws(() => identifierLast4("12"), /incompleto/);
});
