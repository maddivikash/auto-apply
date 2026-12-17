/**
 * npx https://lazyapply.online/lazy-apply-0.1.10.tgz: the Lazy Apply runner in one command.
 *
 *   npx https://lazyapply.online/lazy-apply-0.1.10.tgz                 connect this computer (once), offer automatic start, run
 *   npx https://lazyapply.online/lazy-apply-0.1.10.tgz start           run in the foreground (what automatic start uses)
 *   npx https://lazyapply.online/lazy-apply-0.1.10.tgz status          account, automatic start, whether it is running
 *   npx https://lazyapply.online/lazy-apply-0.1.10.tgz autostart on|off
 *   npx https://lazyapply.online/lazy-apply-0.1.10.tgz logout          forget this computer and stop automatic start
 *
 * Settings live in ~/.lazy-apply/config.json. The Chrome profile the runner fills forms in stays in
 * ~/.auto-apply/chrome-profile, shared with runners started from the repository.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, hostname, platform, tmpdir, userInfo } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline/promises";

declare const __VERSION__: string;
const VERSION = typeof __VERSION__ === "string" ? __VERSION__ : "dev";
const DEFAULT_APP = "https://lazyapply.online";
const HOME = join(homedir(), ".lazy-apply");
const CONFIG = join(HOME, "config.json");
const LOG = join(HOME, "runner.log");
const LABEL = "online.lazyapply.runner";

type Config = { appUrl: string; token?: string; account?: string; autostart?: boolean };

// ---- output -------------------------------------------------------------------------
const tty = process.stdout.isTTY;
const paint = (code: string) => (s: string) => (tty ? `\x1b[${code}m${s}\x1b[0m` : s);
const bold = paint("1"), dim = paint("2"), teal = paint("36"), green = paint("32"), red = paint("31"), yellow = paint("33");
const say = (s = "") => console.log(s);
const fail = (s: string): never => { console.error(`${red("✗")} ${s}`); process.exit(1); };

// ---- config -------------------------------------------------------------------------
/**
 * One config file per server: config.json for lazyapply.online, config.<host>.json for anything
 * else (--app-url or LAZY_APPLY_URL, used for local testing). Connecting to a test server must
 * never overwrite the production token that the login item depends on.
 */
const configPath = (appUrl: string) => (appUrl === DEFAULT_APP ? CONFIG : join(HOME, `config.${appUrl.replace(/^https?:\/\//, "").replace(/[^a-z0-9.-]+/gi, "_")}.json`));
function load(): Config {
  const target = (flag("--app-url") || process.env.LAZY_APPLY_URL || "").replace(/\/$/, "");
  const file = target ? configPath(target) : CONFIG;
  try {
    const c = JSON.parse(readFileSync(file, "utf8")) as Config;
    return target && c.appUrl !== target ? { appUrl: target } : c;
  } catch { return { appUrl: target || DEFAULT_APP }; }
}
function save(c: Config) { mkdirSync(HOME, { recursive: true }); writeFileSync(configPath(c.appUrl), JSON.stringify(c, null, 2), { mode: 0o600 }); }
function flag(name: string): string | undefined { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; }

// ---- connect this computer ----------------------------------------------------------
function openBrowser(url: string) {
  if (process.env.LAZY_APPLY_NO_BROWSER) return;
  const [cmd, args] = platform() === "darwin" ? ["open", [url]] : platform() === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { spawn(cmd, args as string[], { stdio: "ignore", detached: true }).unref(); } catch { /* the URL is printed anyway */ }
}

async function connect(c: Config): Promise<Config> {
  const device = `${userInfo().username}@${hostname().replace(/\.local$/, "")}`;
  let start: { secret: string; code: string; url: string; expiresAt: number };
  try {
    const r = await fetch(`${c.appUrl}/api/runner/link`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ device }) });
    if (!r.ok) throw new Error(`${r.status}`);
    start = await r.json();
  } catch (e) { return fail(`Could not reach ${c.appUrl} (${(e as Error).message}). Check your internet connection and try again.`); }

  say(`${bold("Connect this computer to your Lazy Apply account")}`);
  say(`Your browser is opening. Check it shows this code, then press ${bold("Connect this computer")}:`);
  say();
  say(`    ${bold(teal(start.code))}`);
  say();
  say(dim(`If it did not open, go to ${start.url}`));
  openBrowser(start.url);

  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  while (Date.now() < start.expiresAt) {
    if (tty) process.stdout.write(`\r${teal(frames[i++ % frames.length])} Waiting for you to confirm in the browser…`);
    await new Promise((r) => setTimeout(r, 2000));
    try {
      const r = await fetch(`${c.appUrl}/api/runner/link?secret=${start.secret}`);
      const d = (await r.json()) as { status: string; token?: string; account?: string };
      if (d.status === "approved" && d.token) {
        if (tty) process.stdout.write("\r\x1b[2K");
        const next = { ...c, token: d.token, account: d.account };
        save(next);
        say(`${green("✓")} Connected${d.account ? ` as ${bold(d.account)}` : ""}.`);
        return next;
      }
      if (d.status === "expired") break;
    } catch { /* keep waiting through a network blip */ }
  }
  if (tty) process.stdout.write("\r\x1b[2K");
  return fail("The code expired before it was confirmed. Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz again for a new one.");
}

// ---- prerequisites ------------------------------------------------------------------
function chromeInstalled(): boolean {
  const p = platform();
  const candidates = p === "darwin" ? ["/Applications/Google Chrome.app", join(homedir(), "Applications/Google Chrome.app")]
    : p === "win32" ? [process.env["PROGRAMFILES"], process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean).map((d) => join(d!, "Google/Chrome/Application/chrome.exe"))
      : ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/opt/google/chrome/chrome"];
  return candidates.some((c) => existsSync(c));
}

// ---- automatic start ----------------------------------------------------------------
/**
 * The npx a login item should call. Prefer the stable links Homebrew and the Node installer keep
 * (/opt/homebrew/bin, /usr/local/bin) over the versioned folder node runs from, which disappears on
 * the next upgrade. `https://lazyapply.online/lazy-apply-0.1.10.tgz` then keeps the runner itself up to date.
 */
function npxPath() {
  if (platform() === "win32") return join(dirname(process.execPath), "npx.cmd");
  const stable = ["/opt/homebrew/bin/npx", "/usr/local/bin/npx", "/usr/bin/npx"].find((p) => existsSync(p));
  return stable ?? join(dirname(process.execPath), "npx");
}
const RUN_ARGS = ["-y", "https://lazyapply.online/lazy-apply-0.1.10.tgz", "start"];

function plistPath() { return join(homedir(), "Library/LaunchAgents", `${LABEL}.plist`); }
function unitPath() { return join(homedir(), ".config/systemd/user/lazy-apply.service"); }
function startupPath() { return join(process.env.APPDATA || "", "Microsoft/Windows/Start Menu/Programs/Startup/lazy-apply.cmd"); }
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function launchAgentPlist(npx: string, path: string, log: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key>
  <array>${[npx, ...RUN_ARGS].map((a) => `<string>${xml(a)}</string>`).join("")}</array>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>${xml(path)}</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict>
</plist>
`;
}

function enableAutostart(): string {
  const p = platform();
  const path = `${dirname(npxPath())}:/opt/homebrew/bin:/usr/local/bin:${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`;
  mkdirSync(HOME, { recursive: true });
  if (p === "darwin") {
    mkdirSync(dirname(plistPath()), { recursive: true });
    writeFileSync(plistPath(), launchAgentPlist(npxPath(), path, LOG));
    const uid = process.getuid?.() ?? 501;
    const launchctl = (...args: string[]) => execFileSync("launchctl", args, { stdio: ["ignore", "ignore", "pipe"] });
    try { launchctl("bootout", `gui/${uid}/${LABEL}`); } catch { /* not loaded yet */ }
    // launchd often answers "Input/output error" to a bootstrap that follows a bootout within a second;
    // a short pause and a retry is the documented workaround, and a loaded service only needs a kickstart.
    let lastError = "";
    for (let attempt = 0; attempt < 4; attempt++) {
      try { launchctl("bootstrap", `gui/${uid}`, plistPath()); return "macOS login item"; }
      catch (e) {
        lastError = String((e as { stderr?: Buffer }).stderr ?? (e as Error).message).trim();
        if (/already (bootstrapped|loaded)|service already loaded/i.test(lastError)) { try { launchctl("kickstart", "-k", `gui/${uid}/${LABEL}`); } catch { /* fine */ } return "macOS login item"; }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 700 * (attempt + 1));
      }
    }
    try { launchctl("print", `gui/${uid}/${LABEL}`); return "macOS login item"; } catch { /* really not loaded */ }
    return fail(`macOS refused to install the login item (${lastError || "launchctl bootstrap failed"}). Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz start to use it in this terminal, or try npx https://lazyapply.online/lazy-apply-0.1.10.tgz autostart on again in a minute.`);
  }
  if (p === "linux") {
    mkdirSync(dirname(unitPath()), { recursive: true });
    writeFileSync(unitPath(), `[Unit]
Description=Lazy Apply runner
After=graphical-session.target network-online.target

[Service]
ExecStart=${npxPath()} ${RUN_ARGS.join(" ")}
Environment=PATH=${path}
${process.env.DISPLAY ? `Environment=DISPLAY=${process.env.DISPLAY}\n` : ""}${process.env.WAYLAND_DISPLAY ? `Environment=WAYLAND_DISPLAY=${process.env.WAYLAND_DISPLAY}\n` : ""}Restart=on-failure
RestartSec=30
StandardOutput=append:${LOG}
StandardError=append:${LOG}

[Install]
WantedBy=default.target
`);
    execFileSync("systemctl", ["--user", "daemon-reload"], { stdio: "ignore" });
    execFileSync("systemctl", ["--user", "enable", "--now", "lazy-apply.service"], { stdio: "ignore" });
    return "systemd user service";
  }
  if (p === "win32") {
    writeFileSync(startupPath(), `@echo off\r\nstart "Lazy Apply" /min "${npxPath()}" ${RUN_ARGS.join(" ")}\r\n`);
    spawn("cmd", ["/c", startupPath()], { detached: true, stdio: "ignore" }).unref();
    return "Windows startup item";
  }
  return fail(`Automatic start is not supported on ${p}. Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz start yourself instead.`);
}

function disableAutostart() {
  const p = platform();
  if (p === "darwin") {
    try { execFileSync("launchctl", ["bootout", `gui/${process.getuid?.() ?? 501}/${LABEL}`], { stdio: "ignore" }); } catch { /* not loaded */ }
    rmSync(plistPath(), { force: true });
  } else if (p === "linux") {
    try { execFileSync("systemctl", ["--user", "disable", "--now", "lazy-apply.service"], { stdio: "ignore" }); } catch { /* not installed */ }
    rmSync(unitPath(), { force: true });
  } else if (p === "win32") rmSync(startupPath(), { force: true });
}

/** After the token changes, the background runner must restart to pick up the new account. */
function restartBackground() {
  const p = platform();
  try {
    if (p === "darwin") execFileSync("launchctl", ["kickstart", "-k", `gui/${process.getuid?.() ?? 501}/${LABEL}`], { stdio: "ignore" });
    else if (p === "linux") execFileSync("systemctl", ["--user", "restart", "lazy-apply.service"], { stdio: "ignore" });
    else return false;
    return true;
  } catch { return false; }
}

const autostartInstalled = () => existsSync(platform() === "darwin" ? plistPath() : platform() === "linux" ? unitPath() : startupPath());

// ---- running ------------------------------------------------------------------------
/** The runner's own lock file holds the pid of the instance that is running. */
function runningPid(appUrl: string): number | null {
  const lock = join(tmpdir(), `auto-apply-runner-${process.env.RUNNER_PROFILE || "chrome-profile"}-${appUrl.replace(/[^a-z0-9]+/gi, "_")}.lock`);
  try { const pid = Number(readFileSync(lock, "utf8")); process.kill(pid, 0); return pid; } catch { return null; }
}

async function run(c: Config) {
  if (!c.token) fail("This computer is not connected yet. Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz first.");
  process.env.APP_URL = c.appUrl;
  process.env.RUNNER_TOKEN = c.token;
  process.env.RUNNER_PROFILE ||= "chrome-profile";
  process.env.RUNNER_CLIENT = `lazy-apply-cli/${VERSION} ${platform()}`;
  say(`${teal("●")} Lazy Apply runner ${dim(`v${VERSION}`)}${c.account ? ` for ${bold(c.account)}` : ""}. ${process.env.RUNNER_VISIBLE === "1" ? "Visible Chrome mode." : "Background filling enabled."} ${dim("Ctrl+C to stop.")}`);
  // @ts-expect-error: built next to this file by the package build
  await import("./runner.js");
}

async function ask(question: string, yes = true): Promise<boolean> {
  // Never change login items for a script or CI run: only a person at a terminal can say yes.
  if (!process.stdin.isTTY) return false;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await rl.question(`${question} ${dim(yes ? "[Y/n]" : "[y/N]")} `)).trim().toLowerCase();
    return a ? a.startsWith("y") : yes;
  } catch { say(); return false; } // Ctrl+D or closed stdin: no change, never a crash
  finally { rl.close(); }
}

/** `npx https://lazyapply.online/lazy-apply-0.1.10.tgz` reuses whatever version npx cached; say so when the registry has a newer one. */
async function newerVersionNotice() {
  try {
    const r = await fetch("https://registry.npmjs.org/lazy-apply/latest", { signal: AbortSignal.timeout(2000) });
    const { version } = (await r.json()) as { version?: string };
    if (version && version !== VERSION && version.localeCompare(VERSION, undefined, { numeric: true }) > 0)
      say(`${yellow("!")} Version ${version} is out (you are on ${VERSION}). Run ${bold("npx https://lazyapply.online/lazy-apply-0.1.10.tgz")} to use it.`);
  } catch { /* offline or registry slow: not worth a word */ }
}

// ---- commands -----------------------------------------------------------------------
async function main() {
  if (process.argv.includes("--visible")) process.env.RUNNER_VISIBLE = "1";
  const cmd = process.argv.slice(2).find((a) => !a.startsWith("--") && a !== flag("--app-url")) || "setup";
  const [major] = process.versions.node.split(".").map(Number);
  if (major < 18) fail(`Node.js 18 or newer is needed (you have ${process.versions.node}). Install it from https://nodejs.org and try again.`);

  if (cmd === "help" || process.argv.includes("--help") || process.argv.includes("-h")) {
    say(`${bold("lazy-apply")} ${dim(`v${VERSION}`)}: fills your approved Lazy Apply applications on this computer.\n`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz                  set up (once) and start`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz status           what it is doing`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz autostart on     start automatically when you log in`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz autostart off    stop starting automatically`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz start            run in the background from this terminal (add --visible to watch Chrome)`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz switch           connect this computer to a different Lazy Apply account`);
    say(`  npx https://lazyapply.online/lazy-apply-0.1.10.tgz logout           disconnect this computer`);
    return;
  }
  if (cmd === "version" || process.argv.includes("--version")) return say(VERSION);

  let c = load();

  if (cmd === "start") return run(c);

  if (cmd === "status") {
    const pid = runningPid(c.appUrl);
    say(`${bold("Lazy Apply runner")} ${dim(`v${VERSION}`)}`);
    say(`  Account          ${c.token ? (c.account || "connected") : yellow("not connected (run npx https://lazyapply.online/lazy-apply-0.1.10.tgz)")}`);
    say(`  Server           ${c.appUrl}`);
    say(`  Automatic start  ${c.appUrl !== DEFAULT_APP ? dim(`not for this server (only ${DEFAULT_APP})`) : autostartInstalled() ? green("on") : "off"}`);
    say(`  Running          ${pid ? green(`yes (pid ${pid})`) : "no"}`);
    say(`  Log              ${LOG}`);
    return;
  }

  // The login item always runs `https://lazyapply.online/lazy-apply-0.1.10.tgz start`, which reads the lazyapply.online config: automatic
  // start belongs to that server alone, and a test server must never add or remove it.
  const defaultServer = c.appUrl === DEFAULT_APP;
  if (cmd === "autostart") {
    if (!defaultServer) fail(`Automatic start is only for ${DEFAULT_APP}. Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz --app-url ${c.appUrl} start instead.`);
    const on = (process.argv[process.argv.indexOf("autostart") + 1] || "on") !== "off";
    if (on) { if (!c.token) c = await connect(c); const how = enableAutostart(); save({ ...c, autostart: true }); say(`${green("✓")} Automatic start is on (${how}). It runs in the background whenever you log in.`); }
    else { disableAutostart(); save({ ...c, autostart: false }); say(`${green("✓")} Automatic start is off.`); }
    return;
  }

  if (cmd === "switch" || cmd === "login" || cmd === "connect") {
    if (c.account) say(`Currently connected as ${bold(c.account)}. Sign in to the account you want in the browser tab that opens.`);
    c = await connect({ appUrl: c.appUrl, autostart: c.autostart });
    save(c);
    const restarted = defaultServer && c.autostart && autostartInstalled() && restartBackground();
    say(`${green("✓")} This computer now fills applications for ${bold(c.account || "the new account")}.${restarted ? " The background runner restarted with it." : ""}`);
    return;
  }

  if (cmd === "logout") {
    if (defaultServer) disableAutostart();
    save({ appUrl: c.appUrl, autostart: false });
    say(`${green("✓")} This computer is disconnected from ${c.appUrl}${defaultServer ? " and will not start automatically" : ""}. Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz to connect again.`);
    return;
  }

  if (cmd !== "setup") fail(`Unknown command "${cmd}". Try npx https://lazyapply.online/lazy-apply-0.1.10.tgz help.`);

  // Setup: connect, check Chrome, offer automatic start, then run.
  say(`${bold(teal("Lazy Apply"))} ${dim(`runner v${VERSION}`)}`);
  await newerVersionNotice();
  say();
  if (!c.token) { c = await connect(c); say(); }
  else {
    say(`${green("✓")} Connected${c.account ? ` as ${bold(c.account)}` : ""}. ${dim("Not you? Run npx https://lazyapply.online/lazy-apply-0.1.10.tgz switch.")}`);
    // Someone who signed in to a different account in the browser lands here with the old token; let them switch now.
    if (c.account && !(await ask(`Keep using ${c.account}?`))) {
      c = await connect({ appUrl: c.appUrl, autostart: c.autostart });
      save(c);
      if (defaultServer && c.autostart && autostartInstalled()) restartBackground();
      say();
    }
  }

  if (!chromeInstalled()) {
    say(`${yellow("!")} Google Chrome was not found. The runner fills forms in Chrome, so install it from ${bold("https://www.google.com/chrome/")} and run ${bold("npx https://lazyapply.online/lazy-apply-0.1.10.tgz")} again.`);
    process.exit(1);
  }
  say(`${green("✓")} Google Chrome found.`);

  // On Linux a background service can only open Chrome inside a desktop session.
  const canAutostart = platform() !== "linux" || !!process.env.DISPLAY || !!process.env.WAYLAND_DISPLAY;
  if (c.autostart === undefined && canAutostart && defaultServer) {
    const yes = await ask(`Start automatically in the background whenever you log in? It also keeps itself up to date.`);
    if (yes) {
      const how = enableAutostart();
      save({ ...c, autostart: true });
      say(`${green("✓")} Done (${how}). The runner is now running in the background.`);
      say(dim(`  Applications fill in the background without switching windows.`));
      say(dim(`  Check on it any time with npx https://lazyapply.online/lazy-apply-0.1.10.tgz status. Logs: ${LOG}`));
      return;
    }
    save({ ...c, autostart: false });
    say(dim(`  No problem. Turn it on later with npx https://lazyapply.online/lazy-apply-0.1.10.tgz autostart on.`));
  } else if (c.autostart && autostartInstalled()) {
    const pid = runningPid(c.appUrl);
    if (pid) { say(`${green("✓")} Already running in the background (pid ${pid}). Nothing else to do.`); return; }
    enableAutostart();
    say(`${green("✓")} Started it in the background again.`);
    return;
  }
  say();
  await run(c);
}

main().catch((e) => fail((e as Error).message));
