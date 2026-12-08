// Automatická odpověď pod komentáře „DÁREK“ na Facebooku stránky Dárky Snadno.
// Projde nedávné příspěvky/reely, najde komentáře se slovem DÁREK (nebo 🎁), pod kterými
// ještě stránka neodpověděla, a odpoví veřejně pod ně. Instagram řeší ManyChat, tady není.
//
// Proměnné prostředí:
//   META_TOKEN   uživatelský token s pages_manage_engagement (nebo rovnou token stránky)
//   FB_PAGE_ID   id stránky (výchozí 1452632431259166)
//   DRY_RUN=1    jen vypíše, co by udělal, nic neodešle
// Lokálně: node odpovez.mjs --env cesta/.env.local [--dry]
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const envPath = args.includes("--env") ? args[args.indexOf("--env") + 1] : null;
const fileEnv = envPath
  ? Object.fromEntries(
      readFileSync(envPath, "utf8")
        .split(/\r?\n/)
        .filter((l) => /^[A-Z_]+=/.test(l))
        .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "").trim()]),
    )
  : {};
const env = (k) => (process.env[k] || fileEnv[k] || "").trim();

const TEXT = "Děkujeme za zájem. Odkaz na kvíz je www.darkysnadno.cz 🎁";
const PAGE = env("FB_PAGE_ID") || "1452632431259166";
const DRY = env("DRY_RUN") === "1" || args.includes("--dry");
const API = "https://graph.facebook.com/v23.0";
const MAX_AGE_DAYS = 21; // starší komentáře nechává být
const MAX_POSTS = 40; // kolik posledních příspěvků projít
const MAX_REPLIES = 40; // pojistka na jeden běh

const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
// darek, dárek, DÁREK, dareček, dárky…; i samotné 🎁
// i s jedním překlepem („Darwk“, „Daek“, „Dárel“); „Deka“ už ne
const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
const wantsGift = (msg) => {
  const t = norm(msg);
  if (/\bdar(ek|ecek|ky|ecky|eky)\b/.test(t) || /\u{1F381}/u.test(msg || "")) return true;
  return t.split(/[^a-z]+/).some((w) => w.length >= 4 && w.startsWith("d") && lev(w, "darek") <= 1);
};

async function call(method, path, params, token) {
  const body = new URLSearchParams({ ...params, access_token: token });
  const url = method === "GET" ? `${API}/${path}?${body}` : `${API}/${path}`;
  const res = await fetch(url, {
    method,
    body: method === "GET" ? undefined : body,
    signal: AbortSignal.timeout(20_000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) {
    // Hlášku zkrátíme a vyčistíme, ať se do logu nikdy nedostane token.
    const msg = String(j.error?.message || `HTTP ${res.status}`).replace(/access_token=[^&\s]+/g, "access_token=…");
    const err = new Error(msg.slice(0, 220));
    err.code = j.error?.code;
    throw err;
  }
  return j;
}
const get = (path, params, token) => call("GET", path, params, token);

async function* paged(path, params, token, limitPages = 10) {
  let after;
  for (let i = 0; i < limitPages; i++) {
    const page = await get(path, { ...params, ...(after ? { after } : {}) }, token);
    for (const item of page.data ?? []) yield item;
    after = page.paging?.cursors?.after;
    if (!page.paging?.next || !after) break;
  }
}

async function pageToken(userToken) {
  try {
    const acc = await get("me/accounts", { fields: "id,access_token", limit: "100" }, userToken);
    const mine = (acc.data ?? []).find((a) => a.id === PAGE);
    if (mine?.access_token) return mine.access_token;
  } catch {
    /* token je nejspíš už token stránky */
  }
  return userToken;
}

async function main() {
  const userToken = env("META_TOKEN");
  if (!userToken) throw new Error("Chybí META_TOKEN");
  const token = await pageToken(userToken);
  const since = Date.now() - MAX_AGE_DAYS * 86_400_000;

  let checked = 0;
  let replied = 0;
  let failed = 0;
  const todo = [];

  let n = 0;
  for await (const post of paged(`${PAGE}/published_posts`, { fields: "id,created_time", limit: "25" }, token, 2)) {
    if (++n > MAX_POSTS) break;
    const comments = paged(
      `${post.id}/comments`,
      { fields: "id,message,created_time,from{id},comments.limit(50){from{id}}", filter: "toplevel", limit: "100" },
      token,
    );
    for await (const c of comments) {
      checked++;
      if (c.from?.id === PAGE) continue;
      if (Date.parse(c.created_time) < since) continue;
      if (!wantsGift(c.message)) continue;
      const answered = (c.comments?.data ?? []).some((r) => r.from?.id === PAGE);
      if (answered) continue;
      todo.push({ id: c.id, post: post.id, msg: String(c.message || "").slice(0, 30) });
    }
  }

  for (const c of todo.slice(0, MAX_REPLIES)) {
    if (DRY) {
      console.log(`[nanečisto] odpověděl bych na ${c.id} („${c.msg}“)`);
      continue;
    }
    try {
      await call("POST", `${c.id}/comments`, { message: TEXT }, token);
      replied++;
      console.log(`odpověď odeslána: ${c.id}`);
      await new Promise((r) => setTimeout(r, 1500));
    } catch (e) {
      failed++;
      console.error(`nepovedlo se u ${c.id}: ${e.message}`);
      if (e.code === 200 || e.code === 10 || e.code === 190) break; // chybí oprávnění / token — nemá smysl zkoušet dál
    }
  }

  console.log(
    `hotovo: prošlo ${checked} komentářů, k vyřízení ${todo.length}, odesláno ${replied}, chyb ${failed}${DRY ? " (nanečisto)" : ""}`,
  );
  if (failed) process.exitCode = 1;
}

// LOOP_MINUTES=N: běží N minut a kontroluje každých 5 minut (GitHub plánované běhy
// spouští nepravidelně, klidně jednou za několik hodin — takhle se mezery překlenou).
const loopMinutes = Number(env("LOOP_MINUTES") || 0);
const runOnce = () =>
  main().catch((e) => {
    console.error("chyba:", e.message);
    process.exitCode = 1;
  });

if (loopMinutes > 0) {
  const end = Date.now() + loopMinutes * 60_000;
  while (true) {
    console.log(`— kontrola ${new Date().toISOString()}`);
    await runOnce();
    if (Date.now() + 5 * 60_000 > end) break;
    await new Promise((r) => setTimeout(r, 5 * 60_000));
  }
} else {
  await runOnce();
}
