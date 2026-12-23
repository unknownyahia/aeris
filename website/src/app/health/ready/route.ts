import { database } from "@/server/database";
import { answers } from "@/server/neighbours";
import { needSetting, setting } from "@/server/settings";

// The program can do its work: every setting is there, sessions can be read, and the backend and the sign-in service
// answer. It says up or down and never why, because anybody can ask.
export const dynamic = "force-dynamic";
const never = { "Cache-Control": "no-store" };

async function ready(): Promise<boolean> {
  for (const name of [
    "APP_ORIGIN",
    "BACKEND_BASE_URL",
    "OIDC_ISSUER",
    "OIDC_CLIENT_ID",
    "SESSION_ENCRYPTION_KEY",
  ])
    needSetting(name);
  const signIn = setting("OIDC_SERVER_ADDRESS") ?? needSetting("OIDC_ISSUER");
  const neighbours = [`${signIn.replace(/\/$/, "")}/.well-known/openid-configuration`];
  const backend = setting("BACKEND_HEALTH_ADDRESS");
  if (backend) neighbours.push(`${backend}/ready`);
  const [, ...good] = await Promise.all([
    database().query("SELECT FROM web.session LIMIT 0"),
    ...neighbours.map((address) => answers(address)),
  ]);
  return good.every(Boolean);
}

export async function GET() {
  const up = await ready().catch(() => false);
  return new Response(up ? "up" : "down", { status: up ? 200 : 503, headers: never });
}
