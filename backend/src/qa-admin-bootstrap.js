const express = require("express");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");
const speakeasy = require("speakeasy");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");

const BRANCH = "feature/modulo-farmaceutico-arquitetura";

function isQaPreview(env = process.env) {
  return env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === BRANCH;
}

function tokenMatches(received, expected) {
  if (typeof received !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createQaAdminBootstrapRouter({ prisma, cpfOk }) {
  const router = express.Router();
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 3,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Muitas tentativas. Aguarde 15 minutos." }
  });

  router.post("/", limiter, async (req, res) => {
    if (!isQaPreview()) return res.sendStatus(404);

    const expectedToken = process.env.QA_ADMIN_BOOTSTRAP_TOKEN;
    if (!expectedToken || !tokenMatches(req.get("x-qa-bootstrap-token"), expectedToken)) {
      return res.status(401).json({ error: "Token de configuração inválido." });
    }

    const parsed = z.object({
      name: z.string().trim().min(3).max(100),
      email: z.string().trim().email().max(160),
      cpf: z.string().transform(value => value.replace(/\\D/g, "")).refine(cpfOk, "CPF inválido."),
      phone: z.string().trim().min(10).max(20),
      password: z.string().min(14).max(72)
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || "Confira os dados informados." });
    }

    const data = parsed.data;
    const email = data.email.toLowerCase();
    const mfa = speakeasy.generateSecret({ length: 20, name: "Saúde Perto QA (" + email + ")" });

    try {
      const admin = await prisma.$transaction(async tx => {
        const adminCount = await tx.user.count({ where: { role: "ADMIN" } });
        if (adminCount > 0) throw Object.assign(new Error("O administrador de QA já foi criado. O provisionamento é de uso único."), { status: 409 });

        const duplicate = await tx.user.findFirst({
          where: { OR: [{ email }, { cpf: data.cpf }] },
          select: { id: true }
        });
        if (duplicate) throw Object.assign(new Error("E-mail ou CPF já cadastrado neste ambiente de testes."), { status: 409 });

        const created = await tx.user.create({
          data: {
            name: data.name,
            email,
            cpf: data.cpf,
            phone: data.phone,
            passwordHash: await bcrypt.hash(data.password, 12),
            role: "ADMIN",
            twoFactorSecret: mfa.base32,
            twoFactorOn: true
          },
          select: { id: true, name: true, email: true, role: true }
        });

        await tx.auditEvent.create({
          data: {
            actorId: created.id,
            action: "QA_ADMIN_BOOTSTRAPPED",
            entity: "User",
            entityId: created.id
          }
        });
        return created;
      }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 15000 });

      console.info(JSON.stringify({
        level: "info",
        event: "qa_admin_bootstrapped",
        userId: admin.id,
        at: new Date().toISOString()
      }));

      return res.status(201).json({
        message: "Administrador de QA criado. Configure o aplicativo autenticador antes de entrar.",
        administrator: admin,
        twoFactor: { manualKey: mfa.base32, otpauthUrl: mfa.otpauth_url }
      });
    } catch (error) {
      if (error.status) return res.status(error.status).json({ error: error.message });
      if (error.code === "P2002" || error.code === "P2034") {
        return res.status(409).json({ error: "O provisionamento já foi concluído ou houve uma tentativa simultânea. Atualize a página e confira o acesso." });
      }
      console.error(JSON.stringify({
        level: "error",
        event: "qa_admin_bootstrap_failed",
        code: error.code || "UNKNOWN",
        message: error.message,
        at: new Date().toISOString()
      }));
      return res.status(500).json({ error: "Não foi possível criar o administrador de QA. Nenhum dado de produção foi alterado." });
    }
  });

  return router;
}

module.exports = { createQaAdminBootstrapRouter, isQaPreview, tokenMatches };
