/**
 * Fetch the published better-sqlite3 prebuild for the pinned Electron version.
 * CI runs this before Visual Studio is installed on Windows; electron-rebuild -f
 * would force node-gyp and fail without MSVC. prebuild-install uses GitHub
 * release assets (see better-sqlite3 v12.6.2 electron-v* tarballs).
 *
 * On Windows, coverage tests may still hold a handle on better_sqlite3.node;
 * retry unlink + prebuild-install when prebuild-install reports EBUSY.
 */
const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");

const desktopDir = path.resolve(__dirname, "..");
const repoRoot = path.resolve(desktopDir, "..", "..");

const WIN32_MAX_ATTEMPTS = 12;
const WIN32_RETRY_MS = 5000;

function sleep(ms) {
  execSync(`node -e "setTimeout(()=>{}, ${ms})"`, { stdio: "ignore" });
}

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

function tryUnlinkBuiltNode(betterSqlite3Dir) {
  const nodePath = path.join(betterSqlite3Dir, "build", "Release", "better_sqlite3.node");
  if (!fs.existsSync(nodePath)) return;
  const attempts = process.platform === "win32" ? 8 : 1;
  for (let i = 0; i < attempts; i++) {
    try {
      fs.unlinkSync(nodePath);
      return;
    } catch (err) {
      if (i === attempts - 1) throw err;
      if (err && (err.code === "EBUSY" || err.code === "EPERM")) {
        sleep(2000);
        continue;
      }
      throw err;
    }
  }
}

function runPrebuildInstall(betterSqlite3Dir, prebuildBin, electronVersion) {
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

/** macOS/linux runners have toolchain; Windows CI runs this step before MSVC. */
function runElectronRebuildFallback() {
  console.log("prebuild-install unavailable; falling back to electron-rebuild...");
  execSync("pnpm exec electron-rebuild -f -w better-sqlite3", {
    cwd: desktopDir,
    stdio: "inherit",
  });
}

function isNoPrebuildError(err) {
  const message = err && err.message ? String(err.message) : String(err);
  return message.includes("No prebuilt binaries found");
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

  const maxAttempts = process.platform === "win32" ? WIN32_MAX_ATTEMPTS : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      tryUnlinkBuiltNode(betterSqlite3Dir);
      runPrebuildInstall(betterSqlite3Dir, prebuildBin, electronVersion);
      return;
    } catch (err) {
      const message = err && err.message ? String(err.message) : String(err);
      const busy = message.includes("EBUSY") || message.includes("resource busy");
      if (process.platform !== "win32" && isNoPrebuildError(err)) {
        runElectronRebuildFallback();
        return;
      }
      if (attempt >= maxAttempts || (process.platform !== "win32" && !busy)) {
        throw err;
      }
      console.warn(
        `prebuild-install attempt ${attempt}/${maxAttempts} failed (${message}), retrying in ${WIN32_RETRY_MS}ms...`
      );
      sleep(WIN32_RETRY_MS);
    }
  }
}

main();
