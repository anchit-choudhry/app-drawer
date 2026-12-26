const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.join(__dirname, "..", "..", "..");
const readText = (...parts) => fs.readFileSync(path.join(repoRoot, ...parts), "utf8");
const readJson = (...parts) => JSON.parse(readText(...parts));

// Parses "key=value" lines of an .npmrc, ignoring blank lines and comments.
function parseNpmrc(text) {
  return Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && !line.startsWith(";"))
      .map((line) => line.split("=").map((part) => part.trim()))
  );
}

describe("npm configuration", () => {
  test("blocks dependency lifecycle scripts from running during install", () => {
    assert.equal(parseNpmrc(readText(".npmrc"))["ignore-scripts"], "true");
  });

  test("refuses to install on a Node version outside the declared engines range", () => {
    assert.equal(parseNpmrc(readText(".npmrc"))["engine-strict"], "true");
  });

  test("waits at least 7 days before resolving a newly published version", () => {
    const days = Number(parseNpmrc(readText(".npmrc"))["min-release-age"]);
    assert.ok(days >= 7, `min-release-age must be at least 7 days, got ${days}`);
  });

  test("pins the package manager with a sha512 integrity hash", () => {
    const { packageManager } = readJson("package.json");
    assert.match(packageManager, /^npm@\d+\.\d+\.\d+\+sha512\.[0-9a-f]{128}$/);
  });
});

describe("lockfile supply chain", () => {
  const lock = readJson("package-lock.json");
  // Only node_modules/ entries are downloaded. The root entry, the workspace's own source
  // folder, and the workspace symlink (link: true) all live in this repo instead.
  const downloaded = Object.entries(lock.packages).filter(
    ([name, info]) => name.startsWith("node_modules/") && !info.link
  );

  test("resolves every downloaded package from the public npm registry over https", () => {
    const offenders = downloaded
      .filter(([, info]) => !String(info.resolved).startsWith("https://registry.npmjs.org/"))
      .map(([name, info]) => `${name} -> ${info.resolved}`);
    assert.deepEqual(offenders, []);
  });

  test("records an integrity hash for every downloaded package", () => {
    const missing = downloaded.filter(([, info]) => !info.integrity).map(([name]) => name);
    assert.deepEqual(missing, []);
  });

  test("declares no git, file, or url dependency specifiers in either manifest", () => {
    const manifests = [
      readJson("package.json"),
      readJson("packages", "express-static-serve", "package.json"),
    ];
    const groups = ["dependencies", "devDependencies", "optionalDependencies", "overrides"];
    const nonRegistrySpec = /^(git|github:|file:|https?:|\.{1,2}\/)/;
    const offenders = manifests
      .flatMap((manifest) => groups.map((group) => manifest[group] ?? {}))
      .flatMap((group) => Object.entries(group))
      .filter(([, spec]) => typeof spec === "string" && nonRegistrySpec.test(spec))
      .map(([name, spec]) => `${name}@${spec}`);
    assert.deepEqual(offenders, []);
  });
});

describe("package metadata", () => {
  const root = readJson("package.json");
  const workspace = readJson("packages", "express-static-serve", "package.json");
  const lock = readJson("package-lock.json");
  const repositoryPath = "github.com/anchit-choudhry/app-drawer";

  test("both manifests use the license of the LICENSE file and the same author", () => {
    for (const manifest of [root, workspace]) {
      assert.equal(manifest.license, "Apache-2.0");
      assert.equal(manifest.author, "anchit-choudhry");
    }
  });

  test("both manifests describe themselves and point at the repository", () => {
    for (const manifest of [root, workspace]) {
      assert.ok(manifest.description.length > 0);
      assert.ok(manifest.repository.url.includes(repositoryPath));
      assert.ok(manifest.bugs.url.includes(repositoryPath));
      assert.ok(manifest.homepage.includes(repositoryPath));
    }
    assert.equal(workspace.repository.directory, "packages/express-static-serve");
  });

  test("the workspace package cannot be published by accident", () => {
    assert.equal(workspace.private, true);
  });

  test("the root manifest has no main entry or empty keywords", () => {
    assert.equal(root.main, undefined);
    assert.equal(root.keywords, undefined);
  });

  // The Docker image installs only the workspace, so a root dependency never reaches it. The
  // container runs plain node; PM2 is only for running the server on a host.
  test("pm2 is a root dependency and not a dependency of the workspace package", () => {
    const groups = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
    for (const group of groups) {
      assert.equal(workspace[group]?.pm2, undefined, `workspace ${group} must not list pm2`);
    }
    assert.ok(root.dependencies?.pm2, "the root manifest must list pm2 under dependencies");
  });

  test("the root manifest and the workspace package carry the same version", () => {
    assert.equal(workspace.version, root.version);
  });

  test("the lockfile records the same license for the root and the workspace", () => {
    assert.equal(lock.packages[""].license, "Apache-2.0");
    assert.equal(lock.packages["packages/express-static-serve"].license, "Apache-2.0");
  });
});

// Returns the 1-based line numbers of every `${{ }}` expression inside a workflow `run:` script,
// whether the script is inline or a multi-line block. Event fields and step outputs can carry
// attacker-controlled text (an issue body, or a model's reply to it), so they must reach the
// shell through `env:` instead.
function findRunScriptExpressions(workflowText) {
  const lines = workflowText.split("\n");
  const found = [];
  lines.forEach((line, index) => {
    const keyAt = line.search(/\brun:/);
    if (keyAt === -1 || !/^\s*(-\s+)?run:/.test(line)) {
      return;
    }
    const inline = line.slice(keyAt + "run:".length);
    if (inline.includes("${{")) {
      found.push(index + 1);
    }
    for (let next = index + 1; next < lines.length; next += 1) {
      const body = lines[next];
      const indent = body.length - body.trimStart().length;
      if (body.trim() !== "" && indent <= keyAt) {
        break;
      }
      if (body.includes("${{") && !body.trimStart().startsWith("#")) {
        found.push(next + 1);
      }
    }
  });
  return found;
}

// The lines of every `run:` script in a workflow, inline or block, with comments left out.
function runScriptLines(workflowText) {
  const lines = workflowText.split("\n");
  const found = [];
  lines.forEach((line, index) => {
    const keyAt = line.search(/\brun:/);
    if (keyAt === -1 || !/^\s*(-\s+)?run:/.test(line)) {
      return;
    }
    found.push(line.slice(keyAt + "run:".length));
    for (let next = index + 1; next < lines.length; next += 1) {
      const body = lines[next];
      const indent = body.length - body.trimStart().length;
      if (body.trim() !== "" && indent <= keyAt) {
        break;
      }
      if (!body.trimStart().startsWith("#")) {
        found.push(body);
      }
    }
  });
  return found;
}

// A registry image reference is [host/]owner/name:tag. The optional digest is what pins it. The
// lookbehind keeps a match from starting inside a path, so a volume mount such as
// "$RUNNER_TEMP/dist:/app/dist:ro" is not read as the image app/dist:ro.
const REGISTRY_IMAGE =
  /(?<![\w./:$-])[a-z0-9.-]+(?:\/[a-z0-9._-]+)+:[A-Za-z0-9][\w.-]*(@sha256:[0-9a-f]{64})?/g;
function unpinnedImages(scriptLines) {
  return scriptLines
    .flatMap((line) => [...line.matchAll(REGISTRY_IMAGE)])
    .filter((match) => match[1] === undefined)
    .map((match) => match[0]);
}

// Actions from one repository, such as the codeql-action steps, are released together and some
// refuse to run at different versions. `workflows` is a list of { file, text }. Returns each
// "owner/repo" that is pinned to more than one commit, so [] means all is well.
function splitActionPins(workflows) {
  // One match per pinned `uses:`. match[1] is the action, such as "github/codeql-action/init",
  // and match[2] is its commit SHA. Local "./" references carry no SHA, so they never match.
  const pins = workflows.flatMap(({ text }) => [
    ...text.matchAll(/^\s*(?:-\s*)?uses:\s*["']?([^"'\s#@]+)@([0-9a-f]{40})/gm),
  ]);
  const shasByRepo = new Map();
  for (const [, action, sha] of pins) {
    const repo = action.split("/", 2).join("/");
    shasByRepo.set(repo, (shasByRepo.get(repo) ?? new Set()).add(sha));
  }
  return [...shasByRepo].filter(([, shas]) => shas.size > 1).map(([repo]) => repo);
}

describe("GitHub workflows", () => {
  const workflowDir = path.join(repoRoot, ".github", "workflows");
  const workflows = fs
    .readdirSync(workflowDir)
    .filter((file) => /\.ya?ml$/.test(file))
    .map((file) => ({ file, text: fs.readFileSync(path.join(workflowDir, file), "utf8") }));

  test("every workflow declares a top-level permissions block", () => {
    const missing = workflows
      .filter(({ text }) => !/^permissions:/m.test(text))
      .map(({ file }) => file);
    assert.deepEqual(missing, []);
  });

  test("every third-party action and reusable workflow is pinned to a commit SHA", () => {
    const unpinned = workflows.flatMap(({ file, text }) =>
      [...text.matchAll(/^\s*(?:-\s*)?uses:\s*["']?([^"'\s#]+)/gm)]
        .map((match) => match[1])
        .filter((ref) => !ref.startsWith("./"))
        .filter((ref) => !/@[0-9a-f]{40}$/.test(ref))
        .map((ref) => `${file}: ${ref}`)
    );
    assert.deepEqual(unpinned, []);
  });

  test("every checkout step leaves the token out of .git/config", () => {
    const offenders = workflows
      .filter(({ text }) => {
        const checkouts = text.match(/uses:\s*actions\/checkout@/g) ?? [];
        const hardened = text.match(/persist-credentials:\s*false/g) ?? [];
        return checkouts.length !== hardened.length;
      })
      .map(({ file }) => file);
    assert.deepEqual(offenders, []);
  });

  test("no run script expands a workflow expression, which would allow script injection", () => {
    const offenders = workflows.flatMap(({ file, text }) =>
      findRunScriptExpressions(text).map((line) => `${file}:${line}`)
    );
    assert.deepEqual(offenders, []);
  });

  test("the run script injection check flags an expression inside a script", () => {
    const vulnerable = [
      "steps:",
      "  - name: Comment",
      "    run: |",
      "      gh issue comment 1 --body '${{ steps.inference.outputs.response }}'",
      "    env:",
      "      RESPONSE: ${{ steps.inference.outputs.response }}",
    ].join("\n");
    assert.deepEqual(findRunScriptExpressions(vulnerable), [4]);
    assert.deepEqual(findRunScriptExpressions('    run: echo "${{ github.sha }}"'), [1]);
    const safe = '    run: gh issue comment 1 --body "$RESPONSE"';
    assert.deepEqual(findRunScriptExpressions(safe), []);
  });

  // A job without a timeout runs for six hours when a step hangs. A job that calls a reusable
  // workflow has no runner of its own, so it has neither line.
  test("every job that runs on a runner has a timeout", () => {
    const mismatched = workflows
      .map(({ file, text }) => ({
        file,
        runners: (text.match(/^\s+runs-on:/gm) ?? []).length,
        timeouts: (text.match(/^\s+timeout-minutes:/gm) ?? []).length,
      }))
      .filter(({ runners, timeouts }) => runners !== timeouts)
      .map(
        ({ file, runners, timeouts }) => `${file}: ${runners} runs-on, ${timeouts} timeout-minutes`
      );
    assert.deepEqual(mismatched, []);
  });

  test("every registry image a run script uses is pinned by digest", () => {
    const offenders = workflows.flatMap(({ file, text }) =>
      unpinnedImages(runScriptLines(text)).map((image) => `${file}: ${image}`)
    );
    assert.deepEqual(offenders, []);
  });

  test("the image check flags a floating tag and accepts a digest", () => {
    const digest = `@sha256:${"a".repeat(64)}`;
    assert.deepEqual(unpinnedImages(["docker run aquasec/trivy:0.76.1 image x"]), [
      "aquasec/trivy:0.76.1",
    ]);
    assert.deepEqual(unpinnedImages([`docker run aquasec/trivy:0.76.1${digest} image x`]), []);
    assert.deepEqual(unpinnedImages(["docker run ghcr.io/owner/tool:latest"]), [
      "ghcr.io/owner/tool:latest",
    ]);
  });

  test("the image check ignores volume mounts, URLs, and the image the workflow builds", () => {
    const lines = [
      '--volume "$RUNNER_TEMP/dist:/app/packages/express-static-serve/dist:ro" app-drawer:ci',
      "--volume /var/run/docker.sock:/var/run/docker.sock",
      '--volume "$RUNNER_TEMP/dist:/app/dist:ro"',
      "curl --silent --fail http://127.0.0.1:3000/",
      "docker build --tag app-drawer:ci .",
      "docker inspect --format '{{.State.Health.Status}}' app",
    ];
    assert.deepEqual(unpinnedImages(lines), []);
  });

  // CodeQL stops with an error when `init` and `analyze` run different versions, and the SHA pin
  // check above passes either way.
  test("every action from one repository is pinned to the same commit SHA", () => {
    assert.deepEqual(splitActionPins(workflows), []);
  });

  test("the split pin check flags two commits of one action and accepts one", () => {
    const step = (action, sha) => `      - uses: ${action}@${sha.repeat(40)} # v1`;
    const files = (first, second) => [
      { file: "a.yml", text: step("github/codeql-action/init", first) },
      { file: "b.yml", text: step("github/codeql-action/upload-sarif", second) },
    ];
    assert.deepEqual(splitActionPins(files("a", "b")), ["github/codeql-action"]);
    assert.deepEqual(splitActionPins(files("a", "a")), []);
  });

  // actions/first-interaction renamed its inputs to underscores in v2. An unknown input is only
  // a warning, and the action then stops because a required message is missing.
  test("the greeting workflow passes the input names the action declares", () => {
    const greetings = workflows.find(({ file }) => file === "greetings.yml");
    assert.ok(greetings, "greetings.yml must exist");
    for (const input of ["repo_token", "issue_message", "pr_message"]) {
      assert.match(greetings.text, new RegExp(`^ +${input}:`, "m"));
    }
    assert.doesNotMatch(greetings.text, /^ +(repo|issue|pr)-(token|message):/m);
  });

  test("Dependabot keeps both npm packages and GitHub Actions up to date", () => {
    const dependabot = fs.readFileSync(path.join(repoRoot, ".github", "dependabot.yml"), "utf8");
    assert.match(dependabot, /package-ecosystem:\s*["']npm["']/);
    assert.match(dependabot, /package-ecosystem:\s*["']github-actions["']/);
  });

  test("a CI workflow installs from the lockfile and runs the tests with the coverage gate", () => {
    const ci = workflows.find(({ file }) => file === "ci.yml");
    assert.ok(ci, "ci.yml must exist");
    assert.match(ci.text, /npm ci/);
    assert.match(ci.text, /test:coverage/);
    assert.match(ci.text, /audit:signatures/);
  });

  test("the issue summary job runs only for the owner, members, and collaborators", () => {
    // It sends the issue text to a model while holding `issues: write`, so an outside reporter
    // must not be able to steer it.
    const summary = workflows.find(({ file }) => file === "summary.yml");
    assert.ok(summary, "summary.yml must exist");
    const guard = /^ {4}if:([\s\S]*?)(?=^ {4}[a-z-]+:)/m.exec(summary.text)?.[1];
    assert.ok(guard, "the summary job needs a job-level `if:` on the author");
    assert.match(guard, /github\.event\.issue\.author_association/);
    for (const role of ["OWNER", "MEMBER", "COLLABORATOR"]) {
      assert.match(guard, new RegExp(`\\b${role}\\b`));
    }
    for (const role of ["NONE", "CONTRIBUTOR", "FIRST_TIMER", "FIRST_TIME_CONTRIBUTOR"]) {
      assert.doesNotMatch(guard, new RegExp(`\\b${role}\\b`));
    }
  });

  test("CI cancels superseded pull request runs but never a run on main", () => {
    const ci = workflows.find(({ file }) => file === "ci.yml");
    assert.match(ci.text, /^concurrency:/m);
    // A run id in the group keeps every run on main in its own group, so none is replaced.
    assert.match(ci.text, /group:.*github\.run_id/);
    assert.match(ci.text, /cancel-in-progress:.*github\.event_name == 'pull_request'/);
    assert.doesNotMatch(ci.text, /cancel-in-progress:\s*true\b/);
  });
});
