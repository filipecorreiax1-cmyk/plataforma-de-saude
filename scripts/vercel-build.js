const { spawnSync } = require("node:child_process");

const schema = "backend/prisma/schema.prisma";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function runPrisma(args) {
  const result = spawnSync("npx", ["prisma", ...args, "--schema=" + schema], {
    stdio: "inherit"
  });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

async function main() {
  // Preview builds must never migrate a database implicitly. Test migrations are
  // applied explicitly to the isolated Neon branch assigned to that preview.
  if (process.env.VERCEL_ENV === "production") {
    let migrated = false;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (runPrisma(["migrate", "deploy"]) === 0) {
        migrated = true;
        break;
      }
      if (attempt === 4) process.exit(1);
      console.log("Migração bloqueada temporariamente; nova tentativa em instantes...");
      await wait(5000 * (attempt + 1));
    }
    if (!migrated) process.exit(1);
  }

  if (runPrisma(["generate"]) !== 0) process.exit(1);
}

main().catch((error) => {
  console.error("Falha na preparação do Prisma:", error);
  process.exit(1);
});
