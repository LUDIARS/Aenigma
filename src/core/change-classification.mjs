// One place that decides "what kind of change is this", so the merge-risk score
// and the runtime-verification judgement reason about the same profile instead of
// each re-deriving it from raw paths.
//
// Ported from Revisor src/change-classification.mjs. The rules are kept identical so
// a score computed by the GitHub Action and one computed by Revisor agree on the same
// change; when they move, they move here and Revisor follows.

// C, C++ and Objective-C sources and headers. Revisor's Praesidium keeps a richer
// per-language table; classification only needs "is this native source".
const NATIVE_SOURCE = /\.(?:c|cc|cpp|cxx|c\+\+|h|hh|hpp|hxx|h\+\+|m|mm|ixx|cppm|mpp|inl|ipp|tpp)$/i;

export function isNativeSource(path) {
  return typeof path === "string" && NATIVE_SOURCE.test(path);
}

const DOC_FILE = /\.(md|markdown|mdx|txt|adoc|rst)$/i;

// C/C++ build definitions decide what is compiled and which sources are downloaded
// at configure time, so they are build code (`infra`). `CMakeLists.txt` ends in
// `.txt`, which DOC_FILE would take for prose.
const BUILD_DEFINITION =
  /^(?!(?:.*\/)?node_modules\/)(?:.*\/)?(?:CMakeLists\.txt|[^/]+\.cmake(?:\.in)?|meson\.build|meson_options\.txt|meson\.options|[^/]+\.(?:vcxproj|vcproj|sln|props|targets|gn|gni|bzl|mk|make)|BUILD(?:\.bazel)?|MODULE\.bazel|WORKSPACE(?:\.bazel)?|xmake\.lua|GNUmakefile|Makefile)$/i;
// Directory and extension are tested apart: one expression spanning both
// backtracks quadratically over a long path of repeated directory names.
const NODE_MODULES = /(?:^|\/)node_modules\//i;
const BUILD_TREE = /(?:^|\/)(?:build|out|dist)\//i;
const BUILD_SCRIPT = /[^/]\.(?:sh|bat|cmd|ps1|py|rc)$/i;
const BUILD_TREE_SCRIPT = { test: (path) => BUILD_SCRIPT.test(path) && BUILD_TREE.test(path) && !NODE_MODULES.test(path) };
// Dependency manifests whose `.txt` name would make DOC_FILE take them for prose.
const MANIFEST_TEXT =
  /(?:^|\/)(?:(?:(?:test|tests|dev|doc|docs|build|ci|lint)[-_])?(?:requirements|constraints)[^/]*\.txt|requirements\/[^/]+\.txt|conanfile\.txt)$/i;
// A dependency archive kept in the repository changes shipped code like a manifest bump.
const VENDOR_DIRECTORY = /(?:^|\/)(?:(?:third|3rd)[_-]?party|vendor|external|extern|deps)\//i;
const ARCHIVE = /\.(?:zip|tar|gz|tgz|xz|bz2|7z)$/i;
const VENDORED_ARCHIVE = { test: (path) => ARCHIVE.test(path) && VENDOR_DIRECTORY.test(path) };

function isDocumentationFile(path) {
  return DOC_FILE.test(path) && !BUILD_DEFINITION.test(path) && !MANIFEST_TEXT.test(path);
}

// Declarative settings text. Deliberately narrower than the `config` change kind:
// it names data formats and well-known dotfiles only, never a code extension.
const CONFIG_FILE =
  /(?:^|\/)(?:\.env\.(?:example|sample|template)|\.editorconfig|\.gitignore|\.gitattributes|\.gitmodules|\.npmrc|\.nvmrc|\.dockerignore|\.eslintignore|\.prettierignore)$|\.(?:ya?ml|json|jsonl|jsonc|json5|toml|ini|cfg|conf|properties)$/i;

// Manifests match CONFIG_FILE by extension but pull third-party code into the build.
const DEPENDENCY_MANIFEST =
  /(?:^|\/)(?:package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.ya?ml|Cargo\.(?:toml|lock)|poetry\.lock|pyproject\.toml|Gemfile(?:\.lock)?|composer\.(?:json|lock)|go\.(?:mod|sum)|vcpkg\.json|vcpkg-configuration\.json|conan\.lock)$/i;
const isDependencyManifest = (path) => DEPENDENCY_MANIFEST.test(path) || MANIFEST_TEXT.test(path);

// CI pipelines and compose files are YAML but decide what runs with which credentials.
const EXECUTABLE_CONFIG =
  /(?:^|\/)(?:\.github\/workflows|\.circleci|\.gitlab)\/|(?:^|\/)(?:\.gitlab-ci|docker-compose[^/]*|azure-pipelines[^/]*|cloudbuild)\.ya?ml$|(?:^|\/)CMake(?:User)?Presets\.json$/i;

// Declarative files under `spec/` and `.anatomia/` document the product.
const SPEC_DIRECTORY = /(?:^|\/)(?:spec|\.anatomia)\//i;
const DECLARATION_EXTENSION = /\.(?:json|jsonl|jsonc|json5|ya?ml|toml)$/i;
const SPEC_DECLARATION_FILE = { test: (path) => SPEC_DIRECTORY.test(path) && DECLARATION_EXTENSION.test(path) };

// Evaluated in order: the first match wins. A lock file is generated before it is
// config, a workflow is infrastructure before it is config, and a test file is a
// test before its extension makes it code.
const KIND_RULES = [
  { kind: "infra", pattern: BUILD_DEFINITION },
  { kind: "infra", pattern: BUILD_TREE_SCRIPT },
  {
    kind: "generated",
    // `report/` is anchored at the root: `report` is an ordinary word and a deep
    // match would swallow hand-written sources such as `src/report/generator.ts`.
    pattern:
      /(?:^|\/)(?:dist|build|out|coverage|node_modules)\/|^report\/|(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock)$|\.min\.(?:js|css)$/i,
  },
  {
    kind: "test",
    pattern:
      /(?:^|\/)(?:test|tests|__tests__|__mocks__)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:py|go|rb)$/i,
  },
  { kind: "config", pattern: MANIFEST_TEXT },
  { kind: "docs", pattern: DOC_FILE },
  { kind: "docs", pattern: SPEC_DECLARATION_FILE },
  {
    kind: "infra",
    pattern:
      /(?:^|\/)(?:\.github\/workflows|migrations?|deploy|infra|terraform|charts?)\/|(?:^|\/)(?:Dockerfile|docker-compose[^/]*\.ya?ml|Makefile)$|\.(?:tf|tfvars|sql|ps1|sh|bat|cmd)$/i,
  },
  { kind: "config", pattern: VENDORED_ARCHIVE },
  {
    kind: "asset",
    pattern:
      /\.(?:png|jpe?g|gif|webp|avif|svg|ico|mp3|wav|ogg|mp4|webm|ttf|otf|woff2?|glb|gltf|fbx|psd|blend|zip|tar|gz|7z)$/i,
  },
  {
    kind: "config",
    pattern:
      /(?:^|\/)\.[^/]+$|(?:^|\/)(?:package\.json|tsconfig[^/]*\.json|jsconfig\.json)$|\.(?:json|jsonl|ya?ml|toml|ini|cfg|properties|lock)$/i,
  },
];

// Surfaces a registered unit test cannot stand in for: a human has to run the
// product to know the change works.
const RUNTIME_SURFACE_RULES = [
  {
    surface: "migration",
    pattern: /(?:^|\/)migrations?\/|\.sql$|(?:^|\/)schema\.(?:prisma|sql|graphql)$/i,
  },
  {
    surface: "entrypoint",
    pattern:
      /(?:^|\/)(?:server|main|app|cli|index|bootstrap|worker-entry)\.[cm]?[jt]sx?$|(?:^|\/)bin\//i,
  },
  {
    // Native process entries and the platform manifests that grant entitlements.
    // Test runners are not the product's entry.
    surface: "entrypoint",
    pattern:
      /^(?!(?:.*\/)?(?:test|tests|__tests__|__mocks__|unittests?|testing)\/)(?:.*\/)?(?:(?:(?!(?:[^/]*_)?(?:test|unittest|gtest|gmock|benchmark|catch|doctest)_main\.)[^/]*_)?main\.(?:c|cc|cpp|cxx|c\+\+|m|mm)|(?:server|app|cli|bootstrap)\.(?:c|cc|cpp|cxx|c\+\+|m|mm)|(?=[^/]*(?:WinMain|DllMain))[^/]*\.(?:c|cc|cpp|cxx)|[^/]+\.(?:entitlements|manifest)|Info\.plist(?:\.in)?)$/i,
    exclude: /(?:^|\/)[^/]+Tests\//,
  },
  {
    surface: "ui",
    pattern:
      /(?:^|\/)ui-[^/]+\.[cm]?[jt]sx?$|(?:^|\/)(?:ui|views?|pages?|components?|screens?)\/|\.(?:html|css|scss|vue|svelte)$/i,
  },
  {
    surface: "infra",
    pattern:
      /(?:^|\/)(?:\.github\/workflows|deploy|infra|terraform|charts?)\/|(?:^|\/)(?:Dockerfile|docker-compose[^/]*\.ya?ml)$|\.(?:tf|ps1|sh)$/i,
  },
];

const SPEC_FILE = /(?:^|\/)spec\//i;

export const CHANGE_KINDS = ["code", "docs", "test", "config", "infra", "asset", "generated"];

export function classifyPath(path) {
  for (const rule of KIND_RULES) {
    // A tracked C/C++ source under build/, out/ or dist/ is a library's source tree, not output.
    if (rule.kind === "generated" && isNativeSource(path) && !NODE_MODULES.test(path)) continue;
    if (rule.pattern.test(path)) return rule.kind;
  }
  return "code";
}

function runtimeSurfacesOf(path) {
  return [...new Set(RUNTIME_SURFACE_RULES
    .filter((rule) => rule.pattern.test(path) && !rule.exclude?.test(path))
    .map((rule) => rule.surface))];
}

// `+++`/`---` file headers are not content. Git always writes the path after a
// space, so a removed Markdown rule (`----`) still counts as a changed line.
const DIFF_FILE_HEADER = /^(?:\+\+\+|---) /;

export function diffLineStats(unifiedDiff) {
  let added = 0;
  let removed = 0;
  if (typeof unifiedDiff !== "string") return { added, removed, changedLines: 0 };
  for (const line of unifiedDiff.split(/\r?\n/)) {
    if (DIFF_FILE_HEADER.test(line)) continue;
    if (line.startsWith("+")) added += 1;
    else if (line.startsWith("-")) removed += 1;
  }
  return { added, removed, changedLines: added + removed };
}

export function isDocsOnlyChange(changedPaths) {
  return changedPaths.length > 0 && changedPaths.every((path) =>
    isDocumentationFile(path) || classifyPath(path) === "docs");
}

export function isDocsOrConfigOnlyChange(changedPaths) {
  return changedPaths.length > 0
    && changedPaths.every((path) =>
      !isDependencyManifest(path)
      && !EXECUTABLE_CONFIG.test(path)
      && (isDocumentationFile(path) || CONFIG_FILE.test(path)));
}

// A submodule pointer (gitlink) cannot be told apart by its path, so callers pass
// the paths git reported with mode 160000.
export function isDependencyOnlyChange(changedPaths, gitlinkPaths = []) {
  const gitlinks = new Set(gitlinkPaths);
  return changedPaths.length > 0
    && changedPaths.every((path) => isDependencyManifest(path) || gitlinks.has(path));
}

/**
 * Profile of one change: kinds, runtime surfaces and size.
 * `changedLines` may be given directly when the caller has counts but no diff text
 * (the GitHub API reports additions/deletions per file without a full patch).
 */
export function classifyChange({
  changedPaths = [],
  unifiedDiff = "",
  gitlinkPaths = [],
  lineStats = null,
} = {}) {
  const gitlinks = new Set(gitlinkPaths);
  const files = changedPaths.map((path) => {
    const kind = gitlinks.has(path) ? "config" : classifyPath(path);
    return {
      path,
      kind,
      // Generated output is not a product surface a human must exercise.
      runtimeSurfaces: kind === "generated" || gitlinks.has(path) ? [] : runtimeSurfacesOf(path),
    };
  });
  const counts = {};
  for (const file of files) counts[file.kind] = (counts[file.kind] ?? 0) + 1;
  const kinds = CHANGE_KINDS.filter((kind) => counts[kind] > 0);
  const stats = lineStats ?? diffLineStats(unifiedDiff);
  const docsOnly = isDocsOnlyChange(changedPaths);
  return {
    files,
    kinds,
    counts,
    changedFiles: files.length,
    added: stats.added,
    removed: stats.removed,
    changedLines: stats.changedLines ?? stats.added + stats.removed,
    docsOnly,
    docsOrConfigOnly: isDocsOrConfigOnlyChange(changedPaths),
    dependencyOnly: isDependencyOnlyChange(changedPaths, gitlinkPaths),
    codeDomainRequired: (counts.code ?? 0) > 0,
    touchesSpec: changedPaths.some((path) => SPEC_FILE.test(path)),
    nativeSources: changedPaths.some((path) => isNativeSource(path)),
    touchesTests: (counts.test ?? 0) > 0,
    // A docs-only change carries no runtime surface even under a `ui/` folder.
    runtimeSurfaces: docsOnly ? [] : [...new Set(files.flatMap((file) => file.runtimeSurfaces))],
  };
}
