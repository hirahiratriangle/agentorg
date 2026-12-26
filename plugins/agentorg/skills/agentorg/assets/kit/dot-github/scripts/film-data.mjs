// 動画のもとになる録画のデータを作る（movie.yml が、部隊の活動が完全に終わったときに呼ぶ）。
// 可視化ツール（プラグイン agentorg の dashboard/src/）から npm run build:recorder で作ったもの。直接直さない。
import { existsSync, statSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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
const ms = (s) => s ? Date.parse(s) : NaN;
function momentsOf(raw) {
  const ts = /* @__PURE__ */ new Set();
  const add = (s) => {
    const x = ms(s);
    if (!Number.isNaN(x)) ts.add(x);
  };
  for (const i of raw.issues) {
    add(i.created_at);
    add(i.closed_at);
    add(i.pull_request?.merged_at);
  }
  for (const c of [...raw.comments, ...raw.reviewComments]) add(c.created_at);
  for (const d of Object.values(raw.prs || {})) for (const r of d.reviews || []) add(r.submitted_at);
  const since = ms(raw.since);
  return [...ts].filter((x) => Number.isNaN(since) || x >= since).sort((a, b) => a - b);
}
const DAY = 864e5;
function filmMoments(raw, since) {
  const from = Date.parse(since);
  return momentsOf(raw).filter((t) => t >= from);
}
async function main(argv = process.argv.slice(2), env = process.env) {
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : null;
  };
  const number = Number(arg("--issue"));
  const out = arg("--out");
  const repo = env.GITHUB_REPOSITORY;
  if (!number || !out || !repo) throw new Error("--issue と --out と GITHUB_REPOSITORY が要る");
  const get = makeGet(repo, env.GH_TOKEN);
  const issue = await get(`/issues/${number}`);
  const days = Math.ceil((Date.now() - Date.parse(issue.created_at)) / DAY) + 1;
  const raw = await fetchRaw(get, days);
  const moments = filmMoments(raw, issue.created_at);
  if (!moments.length) throw new Error("こまがない");
  const film = { raw, moments, issue: { number, title: issue.title } };
  writeFileSync(out, `window.__AGENTORG_FILM__ = ${JSON.stringify(film)};
`);
  console.log(`こま：${moments.length}（${new Date(moments[0]).toISOString()} から ${new Date(moments[moments.length - 1]).toISOString()} まで）`);
  return film;
}
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((e) => {
    console.error(`動画のもとを作れなかった：${e.message}`);
    process.exit(1);
  });
}
export {
  filmMoments,
  main
};
