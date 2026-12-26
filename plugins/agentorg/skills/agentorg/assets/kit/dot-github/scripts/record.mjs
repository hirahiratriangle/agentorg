// 部隊の様子を 1 こま録画する（すべての活動が終わったときに movie.yml が呼ぶ）。
// 可視化ツール（プラグイン agentorg の dashboard/src/）から npm run build:recorder で作ったもの。直接直さない。
import { createHash } from "node:crypto";
import { existsSync, statSync, readdirSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { gzipSync } from "node:zlib";
const TAG = /^\s*【([^】：:]+)】/;
const STANCE = /^\s*【([^】]+)】\s*(賛成|反対|意見なし)(?=$|[\s。．.、,，：:！!（(「]|です|とします|に改め)/;
function speakerOf(text, agents) {
  const m = TAG.exec(text || "");
  return m && agents.includes(m[1].trim()) ? m[1].trim() : null;
}
function stanceOf(text) {
  const m = STANCE.exec(text || "");
  return m ? { name: m[1].trim(), stance: m[2] } : null;
}
const CRITERIA = /^[+-](?:\s*[-*]\s+[ABDR]\d+(?!\d)|[ \t　]+\S|#+.*受け入れ条件)/;
function parseJsonl(text) {
  const out = [];
  for (const line of (text || "").split("\n")) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch {
    }
  }
  return out;
}
const MODELS = ["haiku", "sonnet", "opus"];
const COUNTS = ["runs", "minutes", "tools", "writes", "points"];
function usageRows(texts, asOfMs) {
  return texts.flatMap((t) => parseJsonl(t)).filter((r) => MODELS.includes(r.model) && Date.parse(r.time) <= asOfMs).map((r) => ({ ...r, goal: Number(r.goal) || 0, ...Object.fromEntries(COUNTS.map((k) => [k, Number(r[k]) || 0])) }));
}
const RAW_VERSION = 1;
const timeOf = (c) => Date.parse(c.commit?.committer?.date);
async function sizeOf(commit, same) {
  const parents = commit?.parents || [];
  if (parents.length > 1) return await same(parents[0].sha, commit.sha) ? 0 : null;
  const files = commit?.files;
  if (!files?.length || files.length >= 100) return null;
  if (files.some((f) => !f.patch)) return null;
  if (files.some((f) => f.filename.startsWith("docs/requirements/") && f.patch.split("\n").some((l) => CRITERIA.test(l)))) return null;
  return files.reduce((a, f) => a + (f.changes || 0), 0);
}
function sameBy(get, base) {
  const seen = /* @__PURE__ */ new Map();
  const read = (sha) => {
    if (!seen.has(sha)) {
      seen.set(sha, (async () => {
        const [diff, tree] = await Promise.all([
          get(`/compare/${base}...${sha}`, { optional: true }),
          get(`/git/trees/${sha}?recursive=1`, { optional: true })
        ]);
        if (!diff?.files || diff.files.length >= 300 || !tree?.tree?.length || tree.truncated) return null;
        return {
          changed: diff.files.flatMap((f) => [f.filename, f.previous_filename].filter(Boolean)),
          blobs: new Map(tree.tree.map((x) => [x.path, `${x.mode} ${x.sha}`]))
        };
      })());
    }
    return seen.get(sha);
  };
  return async (a, b) => {
    const [x, y] = await Promise.all([read(a), read(b)]);
    return Boolean(x && y) && [...x.changed, ...y.changed].every((f) => x.blobs.get(f) === y.blobs.get(f));
  };
}
async function carryOf(get, pr, said, commits, agents) {
  const list2 = commits.filter((c) => !Number.isNaN(timeOf(c))).sort((a, b) => timeOf(a) - timeOf(b));
  if (list2.length < 2) return {};
  const proposer = speakerOf(pr.title, agents);
  const last = {};
  for (const s of said) {
    const m = s.login === pr.user?.login ? stanceOf(s.body) : null;
    const t = Date.parse(s.at);
    if (m && m.name !== proposer && agents.includes(m.name) && !(last[m.name] > t)) last[m.name] = t;
  }
  const old = Object.values(last).filter((t) => t <= timeOf(list2[list2.length - 1]));
  if (!old.length) return {};
  const from = Math.min(...old);
  const same = sameBy(get, pr.base?.ref || "develop");
  const out = {};
  await Promise.all(
    list2.map(async (c, i) => {
      if (timeOf(c) < from) return;
      const detail = await get(`/commits/${c.sha}`, { optional: true });
      out[c.sha] = { size: await sizeOf(detail, same), same: i > 0 && await same(list2[i - 1].sha, c.sha) };
    })
  );
  return out;
}
const ITERATION = /^\s*【youken】\s*反復/;
const ESTIMATE = /^\s*【youken】\s*見立て[：:]/;
async function list(get, path, pages = 5) {
  const out = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let p = 1; p <= pages; p++) {
    const rows = await get(`${path}${sep}per_page=100&page=${p}`);
    out.push(...rows);
    if (rows.length < 100) break;
  }
  return out;
}
async function agentFilesOf(get) {
  const files = await get("/contents/.claude/agents", { optional: true }) || [];
  const names = files.filter((f) => f.name.endsWith(".md")).map((f) => f.name.slice(0, -3)).sort();
  const texts = await Promise.all(names.map((n) => get(`/contents/.claude/agents/${n}.md`, { raw: true, optional: true })));
  return names.map((name, i) => ({ name, text: texts[i] || "" }));
}
async function recordTexts(get, dir, n) {
  const files = await get(`/contents/${dir}?ref=records`, { optional: true });
  if (!Array.isArray(files)) return [];
  const picked = files.filter((f) => f.name.endsWith(".jsonl")).sort((a, b) => b.name.localeCompare(a.name)).slice(0, n);
  return (await Promise.all(picked.map((f) => get(`/contents/${f.path}?ref=records`, { raw: true, optional: true })))).filter(Boolean);
}
async function fetchRaw(get, days, now = /* @__PURE__ */ new Date()) {
  const fetchedAt = now.toISOString();
  const since = new Date(Date.parse(fetchedAt) - days * 864e5).toISOString();
  const [constitution, kit, agentFiles, enabled, runs, wakes, guard, usage, issues, comments, reviewComments, developPRs] = await Promise.all([
    get("/contents/CONSTITUTION.md", { raw: true, optional: true }),
    // 一式を入れたときの値（agentorg の install.py が残す）
    get("/contents/.claude/agentorg.json", { raw: true, optional: true }),
    agentFilesOf(get),
    get("/actions/variables/AGENTS_ENABLED", { optional: true }),
    get("/actions/workflows/agents.yml/runs?per_page=60", { optional: true }),
    recordTexts(get, "wakes", Math.max(2, days + 1)),
    recordTexts(get, "guard", 10),
    // 制作ごとに見るので、期間によらずに読む（1 ファイルが 1 日分）
    recordTexts(get, "usage", 60),
    list(get, `/issues?state=all&sort=updated&direction=desc&since=${since}`),
    list(get, `/issues/comments?sort=created&direction=desc&since=${since}`),
    list(get, `/pulls/comments?sort=created&direction=desc&since=${since}`, 2),
    list(get, "/pulls?state=open&base=develop", 1)
  ]);
  const prs = {};
  await Promise.all(
    developPRs.map(async (pr) => {
      const [cs, rs, commits, files] = await Promise.all([
        list(get, `/issues/${pr.number}/comments`, 3),
        list(get, `/pulls/${pr.number}/reviews`, 2),
        list(get, `/pulls/${pr.number}/commits`, 3),
        // だれが見るか（3体か全員か）に使う
        list(get, `/pulls/${pr.number}/files`, 1)
      ]);
      const said = [
        ...cs.map((c) => ({ at: c.created_at, login: c.user?.login, body: c.body })),
        ...rs.map((r) => ({ at: r.submitted_at, login: r.user?.login, body: r.body }))
      ];
      const carry = await carryOf(get, pr, said, commits, agentFiles.map((a) => a.name));
      prs[pr.number] = { comments: cs, reviews: rs, commits, files, carry };
    })
  );
  const goals = [...new Set(usageRows(usage, Infinity).map((r) => r.goal))].filter(Boolean).sort((a, b) => b - a).slice(0, 10);
  const iterations = goals.length ? (await list(get, "/issues?state=all&sort=created&direction=asc", 10)).filter((i) => !i.pull_request && ITERATION.test(i.title)).map(({ number, title, body, created_at, closed_at }) => ({ number, title, body, created_at, closed_at })) : [];
  const estimates = Object.fromEntries(
    await Promise.all(
      goals.map(async (n) => {
        const cs = await get(`/issues/${n}/comments?per_page=100`, { optional: true }) || [];
        return [n, cs.filter((c) => ESTIMATE.test(c.body || "")).map((c) => ({ at: c.created_at, body: c.body }))];
      })
    )
  );
  return {
    version: RAW_VERSION,
    fetchedAt,
    since,
    constitution,
    kit,
    agentFiles,
    enabled,
    runs,
    wakes,
    guard,
    usage,
    issues,
    comments,
    reviewComments,
    developPRs,
    prs,
    iterations,
    estimates
  };
}
function localRecords(records, path, raw) {
  const rel = decodeURIComponent(path.replace(/^\/contents\//, "").replace(/\?ref=records$/, ""));
  const full = join(records, rel);
  if (!existsSync(full)) return null;
  if (statSync(full).isDirectory()) {
    return readdirSync(full).map((name) => ({ name, path: `${rel}/${name}`, type: statSync(join(full, name)).isDirectory() ? "dir" : "file" }));
  }
  return raw ? readFileSync(full, "utf8") : JSON.parse(readFileSync(full, "utf8"));
}
function makeGet(repo, token, records = null) {
  return async (path, { raw = false, optional = false } = {}) => {
    if (records && /^\/contents\/.*\?ref=records$/.test(path)) {
      const found = localRecords(records, path, raw);
      if (found === null && !optional) throw new Error(`${path}：ない`);
      return found;
    }
    const r = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      headers: {
        Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "agentorg-recorder",
        ...token ? { Authorization: `Bearer ${token}` } : {}
      }
    });
    if (!r.ok) {
      if (optional) return null;
      throw new Error(`${path}：${r.status}`);
    }
    return raw ? r.text() : r.json();
  };
}
const SNAPSHOTS = "snapshots";
function digestBody(raw) {
  const { fetchedAt, since, ...rest } = raw;
  return JSON.stringify(rest);
}
function jstDay(iso) {
  return new Date(Date.parse(iso) + 9 * 36e5).toISOString().slice(0, 10);
}
function snapshotPath(iso, digest) {
  const stamp = iso.replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
  return `${SNAPSHOTS}/${jstDay(iso)}/${stamp}-${digest.slice(0, 12)}.json.gz`;
}
function parseSnapshotName(name) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z-([0-9a-f]{12})\.json\.gz$/.exec(name);
  if (!m) return { at: null };
  return { at: `${m[1]}T${m[2]}:${m[3]}:${m[4]}Z`, digest: m[5] };
}
const DAYS = 14;
function lastDigest(records) {
  let days = [];
  try {
    days = readdirSync(join(records, SNAPSHOTS)).sort();
  } catch {
    return null;
  }
  for (const day of days.reverse()) {
    const names = readdirSync(join(records, SNAPSHOTS, day)).map((n) => parseSnapshotName(n)).filter((p) => p.at).sort((a, b) => a.at.localeCompare(b.at));
    if (names.length) return names[names.length - 1].digest;
  }
  return null;
}
function save(records, raw) {
  const digest = createHash("sha256").update(digestBody(raw)).digest("hex");
  if (lastDigest(records) === digest.slice(0, 12)) return { status: "same" };
  const path = snapshotPath(raw.fetchedAt, digest);
  mkdirSync(dirname(join(records, path)), { recursive: true });
  writeFileSync(join(records, path), gzipSync(JSON.stringify(raw)));
  return { status: "recorded", path };
}
async function main(argv = process.argv.slice(2), env = process.env) {
  const i = argv.indexOf("--records");
  const records = i >= 0 ? argv[i + 1] : null;
  const repo = env.GITHUB_REPOSITORY;
  if (!records || !repo) throw new Error("--records と GITHUB_REPOSITORY が要る");
  const raw = await fetchRaw(makeGet(repo, env.GH_TOKEN, records), DAYS);
  const result = save(records, raw);
  console.log(result.status === "recorded" ? `録画した：${result.path}` : "前と同じ姿なので録画しない");
  return result;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.log(`::warning::録画できなかった：${e.message}`);
  });
}
export {
  DAYS,
  lastDigest,
  main,
  makeGet,
  save
};
