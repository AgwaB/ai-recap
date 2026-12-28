// git-stats.mjs on temporary repositories: what it counts and what it promises to leave out.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { commit, git, hasGit, initRepo, lines, node, sandbox } from "./helpers.mjs";

const ME = "me@example.test", OTHER = "other@example.test";
const mine = (date, msg = "mine") => ({ email: ME, date, msg });
let sb, n = 0;
before(() => { sb = sandbox(); });
after(() => sb?.cleanup());

// Each test gets its own root folder, so the scan sees only its repositories.
const root = () => { const d = path.join(sb.base, `root-${++n}`); fs.mkdirSync(d); return d; };
const stats = (rootDir, ...extra) => {
  const out = path.join(sb.base, `git-${n}.json`);
  const r = node(sb, "git-stats.mjs", ["--root", rootDir, "--year", "2025", "--out", out, ...extra]);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(fs.readFileSync(out, "utf8"));
};

describe("git-stats.mjs", { skip: !hasGit && "git is not installed" }, () => {
  test("counts only the owner's commits of the year, and leaves out lock files and generated files", () => {
    const r = root(), repo = path.join(r, "work", "app");
    initRepo(sb, repo, ME);
    // the year before (history is written oldest first, as git itself assumes when it stops reading at --since)
    commit(sb, repo, { "old.js": lines(100) }, mine("2024-06-01T12:00:00Z"));
    // 10 + 5 real lines. Everything else in this commit is generated or a lock file.
    commit(sb, repo, {
      "a.txt": lines(10), "src/b.js": lines(5),
      "package-lock.json": lines(500), "yarn.lock": lines(500), "pnpm-lock.yaml": lines(500), "Cargo.lock": lines(500), "poetry.lock": lines(500),
      "x.min.js": lines(500), "logo.svg": lines(500), "data.csv": lines(500), "data.json": lines(500), "page.html": lines(500), "t.snap": lines(500),
      "dist/out.js": lines(500), "vendor/lib.js": lines(500), "node_modules/m/index.js": lines(500), "blob.bin": Buffer.from([0, 1, 2, 0, 3, 0]),
    }, mine("2025-02-01T12:00:00Z"));
    // +2 -2
    commit(sb, repo, { "a.txt": lines(10).replace("line 0", "first").replace("line 1", "second") }, mine("2025-03-01T12:00:00Z"));
    // somebody else: not counted
    commit(sb, repo, { "c.js": lines(100) }, { email: OTHER, date: "2025-04-01T12:00:00Z" });
    // a feature branch and its merge: the commit counts, the merge commit does not
    git(sb, repo, ["checkout", "-q", "-b", "feature"]);
    commit(sb, repo, { "e.txt": lines(3) }, mine("2025-05-01T12:00:00Z"));
    git(sb, repo, ["checkout", "-q", "main"]);
    git(sb, repo, ["merge", "-q", "--no-ff", "-m", "merge", "feature"], mine("2025-05-02T12:00:00Z"));
    const res = stats(r);
    assert.deepEqual(res, { repos: 1, commits: 3, added: 20, deleted: 2 });
  });

  test("writes four numbers only: no repository name, path or address", () => {
    const r = root(), repo = path.join(r, "secret-repo-name");
    initRepo(sb, repo, ME);
    git(sb, repo, ["remote", "add", "origin", "https://example.test/secret-owner/secret-repo-name.git"]);
    commit(sb, repo, { "a.txt": lines(4) }, mine("2025-02-01T12:00:00Z"));
    stats(r);
    const text = fs.readFileSync(path.join(sb.base, `git-${n}.json`), "utf8");
    assert.deepEqual(Object.keys(JSON.parse(text)), ["repos", "commits", "added", "deleted"]);
    assert.ok(!/secret|example|root-/.test(text));
  });

  test("a worktree shares one history: its commits are counted once", () => {
    const r = root(), repo = path.join(r, "main-repo"), wt = path.join(r, "work-tree-checkout");
    initRepo(sb, repo, ME);
    commit(sb, repo, { "a.txt": lines(10) }, mine("2025-02-01T12:00:00Z"));
    git(sb, repo, ["worktree", "add", "-q", "-b", "side", wt]);
    commit(sb, wt, { "w.txt": lines(7) }, mine("2025-02-02T12:00:00Z"));
    assert.deepEqual(stats(r), { repos: 1, commits: 2, added: 17, deleted: 0 });
  });

  test("a clone holding the same commits does not count them again", () => {
    const r = root(), repo = path.join(r, "a", "app"), copy = path.join(r, "b", "a-much-longer-folder-name-for-the-clone");
    initRepo(sb, repo, ME);
    commit(sb, repo, { "a.txt": lines(10) }, mine("2025-02-01T12:00:00Z"));
    commit(sb, repo, { "b.txt": lines(6) }, mine("2025-02-02T12:00:00Z"));
    fs.mkdirSync(path.dirname(copy), { recursive: true });
    git(sb, path.dirname(copy), ["clone", "-q", repo, copy]);
    git(sb, copy, ["config", "user.email", ME]);
    // one more commit that exists only in the clone: it is counted, once
    commit(sb, copy, { "c.txt": lines(2) }, mine("2025-02-03T12:00:00Z"));
    const res = stats(r);
    assert.equal(res.commits, 3);
    assert.equal(res.added, 18);
    assert.equal(res.repos, 1); // the clone's origin is the original, so both are one repository
  });

  test("--email replaces the address found in the repository's own settings", () => {
    const r = root(), repo = path.join(r, "app");
    initRepo(sb, repo, ME);
    commit(sb, repo, { "a.txt": lines(10) }, mine("2025-02-01T12:00:00Z"));
    commit(sb, repo, { "c.js": lines(4) }, { email: OTHER, date: "2025-04-01T12:00:00Z" });
    assert.deepEqual(stats(r, "--email", OTHER), { repos: 1, commits: 1, added: 4, deleted: 0 });
  });

  test("does not look inside node_modules, and with no address and no commits counts nothing", () => {
    const r = root(), hidden = path.join(r, "node_modules", "dep");
    initRepo(sb, hidden, ME);
    commit(sb, hidden, { "a.txt": lines(10) }, mine("2025-02-01T12:00:00Z"));
    assert.deepEqual(stats(r), { repos: 0, commits: 0, added: 0, deleted: 0 });
    const nameless = path.join(r, "nameless");
    initRepo(sb, nameless, ""); // no user.email anywhere, home has no global one
    commit(sb, nameless, { "a.txt": lines(10) }, mine("2025-02-01T12:00:00Z"));
    assert.deepEqual(stats(r), { repos: 0, commits: 0, added: 0, deleted: 0 });
  });
});
