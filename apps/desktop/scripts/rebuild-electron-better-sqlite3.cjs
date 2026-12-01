/**
 * Fetch the published better-sqlite3 prebuild for the pinned Electron version.
 * CI runs this before Visual Studio is installed on Windows; electron-rebuild -f
 * would force node-gyp and fail without MSVC. prebuild-install uses GitHub
 * release assets (see better-sqlite3 v12.6.2 electron-v* tarballs).
 */
const path = require("path");
const { execSync } = require("child_process");

const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "..", "..");

function getElectronVersion() {
  const electronPkg = require.resolve("electron/package.json", { paths: [desktopDir, repoRoot] });
  return require(electronPkg).version;
}

function getBetterSqlite3Dir() {
  const resolvePaths = [
    repoRoot,
    desktopDir,
    path.join(repoRoot, "packages", "core"),
    path.join(repoRoot, "packages", "ui"),
  ];
  return path.dirname(require.resolve("better-sqlite3/package.json", { paths: resolvePaths }));
}

function main() {
  const electronVersion = getElectronVersion();
  const betterSqlite3Dir = getBetterSqlite3Dir();
  const prebuildInstall = require.resolve("prebuild-install/package.json", {
    paths: [betterSqlite3Dir],
  });
  const prebuildBin = path.join(path.dirname(prebuildInstall), "bin.js");

  console.log(
    "Fetching better-sqlite3 prebuild for Electron",
    electronVersion,
    "(" + process.platform + "-" + process.arch + ") in:",
    betterSqlite3Dir
  );

  execSync(`node "${prebuildBin}"`, {
    cwd: betterSqlite3Dir,
    stdio: "inherit",
    env: {
      ...process.env,
      npm_config_runtime: "electron",
      npm_config_target: electronVersion,
      npm_config_disturl: "https://electronjs.org/headers",
      npm_config_arch: process.env.npm_config_arch || process.arch,
    },
  });
}

main();
