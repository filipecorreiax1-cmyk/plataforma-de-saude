"use strict";

const { createHmac } = require("node:crypto");

function normalizeDigits(value) {
  return String(value ?? "").replace(/\\D/g, "");
}

function getIdentitySecret() {
  const secret = process.env.PATIENT_IDENTITY_SECRET;
  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    throw new Error("PATIENT_IDENTITY_SECRET precisa ter ao menos 32 bytes.");
  }
  return secret;
}

function hashPatientIdentifier(kind, value) {
  if (!["CPF", "SUS"].includes(kind)) {
    throw new TypeError("Tipo de identificador inválido.");
  }
  const digits = normalizeDigits(value);
  if (kind === "CPF" && digits.length !== 11) {
    throw new TypeError("CPF deve conter 11 dígitos.");
  }
  if (kind === "SUS" && digits.length !== 15) {
    throw new TypeError("Cartão SUS deve conter 15 dígitos.");
  }
  const digest = createHmac("sha256", getIdentitySecret())
    .update("saude-perto:patient-lookup:v1:")
    .update(kind)
    .update(":")
    .update(digits)
    .digest("hex");
  return digest;
}

function identifierLast4(value) {
  const digits = normalizeDigits(value);
  if (digits.length < 4) throw new TypeError("Identificador incompleto.");
  return digits.slice(-4);
}

module.exports = { normalizeDigits, hashPatientIdentifier, identifierLast4 };
