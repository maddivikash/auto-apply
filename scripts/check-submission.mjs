// In a clean checkout run npm run seed:test and npm run dev:test -- --hostname 127.0.0.1 --port 3187.
// Then node --import tsx scripts/check-submission.mjs with and without --missing.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { TEST_PROFILE as profile } from "./test-profile.mts";
import { profileAsTailored, resumeHtml } from "../src/lib/resume/render.ts";
import { saveApplication, saveFile, getApplication } from "../src/lib/store.ts";
if (process.env.TURSO_DATABASE_URL || process.env.BLOB_READ_WRITE_TOKEN)
  throw Error("Local storage only");
const b = await chromium.launch(),
  p = await b.newPage(),
  base = "http://127.0.0.1:3187",
  url = "http://127.0.0.1:3190/";
let count = 0,
  runner,
  valid = false;
const missing = process.argv.includes("--missing");
const server = createServer(async (req, res) => {
  res.setHeader("Content-Type", "text/html");
  if (req.method === "POST") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const data = Buffer.concat(chunks);
    valid = data.includes(profile.email) && data.includes(pdf);
    console.log(
      "receipt",
      ++count,
      data.includes(profile.email),
      data.includes(pdf),
    );
    return res.end("Thank you for applying");
  }
  res.end(
    '<form method=post enctype="multipart/form-data"><label for=email>Email</label><input id=email type=email name=email required><label for=resume>Resume</label><input type=file name=resume id=resume required onchange="document.querySelector(\'span\').innerText=this.files[0].name"><span></span>' +
      (missing
        ? "<label for=custom>Project reference number *</label><input id=custom name=custom required>"
        : "") +
      "<button>Submit application</button></form>",
  );
});
server.listen(3190, "127.0.0.1");
const resume = profileAsTailored(profile);
await p.setContent(resumeHtml(resume, profile));
const pdf = await p.pdf();
try {
  const resumePdfUrl = await saveFile(
    "users/test-user/mock.pdf",
    pdf,
    "application/pdf",
  );
  await saveApplication({
    id: "mock",
    userId: "test-user",
    url,
    createdAt: new Date().toISOString(),
    status: "ready",
    resume,
    resumePdfUrl,
    questions: [],
    job: {
      title: "Developer",
      company: "Test",
      board: "lever",
      applyUrl: url,
      location: "India",
      descriptionPreview: "Test",
    },
  });
  await p.goto(base + "/a/mock");
  console.log((await p.locator("body").innerText()).slice(0, 300));
  await p
    .getByText("Fill and submit", { exact: true })
    .click({ timeout: 10000 });
  await p.waitForTimeout(1500);
  console.log((await getApplication("test-user", "mock")).status);
  runner = spawn(process.execPath, ["--import", "tsx", "scripts/runner.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      APP_URL: base,
      RUNNER_FIXTURE_URL: url,
      RUNNER_TOKEN: "test-runner-token-000000000000",
      RUNNER_POLL_MS: "1000",
    },
  });
  for (let i = 0; i < 45; i++) {
    await p.waitForTimeout(1000);
    const a = await getApplication("test-user", "mock");
    if (["submitted", "failed", "filled"].includes(a.status)) {
      console.log(a.status, a.error, a.runnerNotes);
      break;
    }
  }
  const final = await getApplication("test-user", "mock");
  if (
    missing
      ? count !== 0 ||
        final.status !== "filled" ||
        !final.questions.some((q) => q.needsHuman)
      : count !== 1 || !valid || final.status !== "submitted"
  )
    throw Error("Unexpected application outcome");
} finally {
  runner?.kill();
  await b.close();
  server.close();
}
