import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Check, ChevronDown, Link2, Sparkles } from "lucide-react";
import { requireUserId } from "@/lib/auth";
import { getSettings } from "@/lib/store";
import { rotateApiKeyAction, revokeApiKeyAction } from "../../actions";
import { PageHeader } from "@/components/page-header";
import { ActionButton } from "@/components/action-button";
import { CopyField } from "@/components/copy-field";

export const dynamic = "force-dynamic";

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ assistant?: string }> }) {
  const { assistant } = await searchParams;
  const uid = await requireUserId();
  const s = await getSettings(uid);
  const appUrl = (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
  return (
    <div className="space-y-8">
      <PageHeader title="Connect your AI" description="Bring your job search into the assistant you already use." />
      <section className="overflow-hidden rounded-[20px] border border-[#d0e7df] bg-gradient-to-br from-[#eef8f4] via-[#f6fbf8] to-[#e3f2ed] p-5 sm:p-7">
        <div className="grid gap-6 lg:grid-cols-[1fr_minmax(320px,0.9fr)] lg:items-center lg:gap-10">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#cce7dd] bg-white/75 px-3 py-1.5 text-[11px] font-semibold text-[#28786b]"><Sparkles size={13} /> Your AI, connected</div>
            <h2 className="max-w-md text-[22px] font-semibold leading-tight tracking-tight sm:text-[27px]">A little less applying. A lot more possibility.</h2>
            <p className="mt-3 max-w-md text-[13.5px] leading-6 text-muted">Connect Lazy Apply to your assistant to prepare applications, answer questions, and keep your search moving.</p>
            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-[12px] font-medium text-[#346e61]"><span className="inline-flex items-center gap-1.5"><Check size={14} /> No API key needed</span><span className="inline-flex items-center gap-1.5"><Check size={14} /> Sign in securely</span></div>
          </div>
          <div className="rounded-2xl border border-white/90 bg-white p-4 shadow-[0_8px_30px_-20px_rgba(10,80,65,0.35)] sm:p-5">
            <div className="mb-3 flex items-start gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e8f5ef] text-[#287f70]"><Link2 size={17} /></span><div><h3 className="text-[13px] font-semibold">Your connection URL</h3><p className="mt-0.5 text-[12px] leading-5 text-muted">Copy this into your chosen assistant.</p></div></div>
            <CopyField value={`${appUrl}/mcp`} label="MCP URL" />
            <p className="mt-3 text-[11.5px] leading-5 text-muted">When prompted, sign in to your Lazy Apply account to finish connecting.</p>
          </div>
        </div>
      </section>
      <section aria-labelledby="choose-assistant">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2"><div><p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#328173]">Get started</p><h2 id="choose-assistant" className="text-xl font-semibold tracking-tight">Choose your assistant</h2><p className="mt-1 text-[13px] text-muted">Select one to see its connection steps.</p></div><span className="text-[12px] text-faint">4 setup guides</span></div>
        <div className="grid items-start gap-3 md:grid-cols-2">
          <details id="assistant-claude" open={assistant === "claude"} className="group scroll-mt-6 rounded-2xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#b9d9d0] hover:shadow-[0_6px_22px_-16px_rgba(12,68,56,0.35)] open:border-[#a9d1c5] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fbede7]"><Image src="/connect-icons/claude.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">Claude</span><span className="block text-[12px] text-muted">Web & desktop · Custom connector</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <ol className="list-decimal space-y-2 pl-4"><li>In Claude, open <strong className="text-fg">Settings → Connectors</strong>.</li><li>Choose <strong className="text-fg">Add → Add custom connector</strong>, paste the MCP URL above, and continue.</li><li>Confirm the name and OAuth sign-in method, then add the connector.</li><li>Sign in to Lazy Apply and approve the connection when prompted.</li></ol>
              <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 font-medium text-[#267669]">Claude setup guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
          <details id="assistant-codex" open={assistant === "codex"} className="group scroll-mt-6 rounded-2xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#b9d9d0] hover:shadow-[0_6px_22px_-16px_rgba(12,68,56,0.35)] open:border-[#a9d1c5] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eef0ee]"><Image src="/connect-icons/openai.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">Codex</span><span className="block text-[12px] text-muted">CLI & desktop · Terminal setup</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="space-y-3 border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <p>1. Open a terminal with the Codex CLI installed. Run:</p><CopyField value={`codex mcp add lazy-apply --url ${appUrl}/mcp`} label="Codex add command" />
              <p>2. Sign in with Lazy Apply when your browser opens:</p><CopyField value="codex mcp login lazy-apply" label="Codex login command" />
              <p>3. Restart Codex, then ask it to use Lazy Apply. Run <code className="kbd">codex mcp list</code> to check the connection.</p>
              <a href="https://learn.chatgpt.com/docs/extend/mcp" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#267669]">Codex MCP guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
          <details id="assistant-chatgpt" open={assistant === "chatgpt"} className="group scroll-mt-6 rounded-2xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#b9d9d0] hover:shadow-[0_6px_22px_-16px_rgba(12,68,56,0.35)] open:border-[#a9d1c5] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eef0ee]"><Image src="/connect-icons/openai.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">ChatGPT</span><span className="block text-[12px] text-muted">Web · Custom MCP server</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <ol className="list-decimal space-y-2 pl-4"><li>Open <strong className="text-fg">Plugins</strong> in ChatGPT, select <strong className="text-fg">+ → Add custom MCP server</strong>.</li><li>Name it Lazy Apply, paste the MCP URL under Connection, and choose OAuth authentication.</li><li>Review the prompt, create the plugin, and sign in to Lazy Apply when asked.</li></ol>
              <p className="mt-3 rounded-lg bg-surface-2/60 p-3 text-[12px]">Availability and creation permissions depend on your plan and workspace settings. Your workspace admin may need to add it.</p>
              <a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 font-medium text-[#267669]">ChatGPT setup guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
          <details id="assistant-cursor" open={assistant === "cursor"} className="group scroll-mt-6 rounded-2xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#b9d9d0] hover:shadow-[0_6px_22px_-16px_rgba(12,68,56,0.35)] open:border-[#a9d1c5] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 sm:p-5 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#f0f0ef]"><Image src="/connect-icons/cursor.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">Cursor</span><span className="block text-[12px] text-muted">Editor · MCP configuration</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="space-y-3 border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <p>1. Open <code className="kbd">~/.cursor/mcp.json</code> for all projects, or <code className="kbd">.cursor/mcp.json</code> for one project.</p>
              <p>2. Add this server to your existing <code className="kbd">mcpServers</code> object, or use this if the file is new:</p>
              <CopyField value={JSON.stringify({ mcpServers: { "lazy-apply": { url: `${appUrl}/mcp` } } }, null, 2)} label="Cursor configuration" />
              <p>3. Save the file, then follow Cursor’s sign-in prompt to connect your Lazy Apply account.</p>
              <a href="https://cursor.com/guides/coding-agent-mcp" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-[#267669]">Cursor MCP guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
        </div>
        <p className="mt-4 rounded-xl border border-dashed border-[#cbded7] bg-white/50 px-4 py-3 text-[12.5px] leading-5 text-muted"><strong className="font-semibold text-fg">Using another assistant?</strong> Add the URL above as a custom remote MCP connector, then follow its sign-in prompts.</p>
      </section>
      <section className="panel grid gap-6 p-5 md:grid-cols-[200px_1fr] md:p-6">
        <div><h2 className="text-[15px] font-semibold">REST API key</h2><p className="mt-1 text-[12.5px] leading-relaxed text-muted">For connectors and scripts that want a plain HTTP API instead of MCP. Send it as <code className="kbd">Authorization: Bearer</code>.</p></div>
        <div className="space-y-3">
          {s?.apiKey ? <CopyField value={s.apiKey} label="API key" /> : <p className="text-[13.5px] text-muted">No key yet.</p>}
          <div className="flex flex-wrap gap-2">
            <ActionButton action={rotateApiKeyAction} id="key" pending="Generating" className="btn-ghost">{s?.apiKey ? "Generate a new key" : "Generate key"}</ActionButton>
            {s?.apiKey && <ActionButton action={revokeApiKeyAction} id="revoke" pending="Revoking" className="btn-ghost">Revoke</ActionButton>}
          </div>
          <CopyField value={`${appUrl}/openapi.json`} label="OpenAPI spec URL" />
          <p className="text-[13px] text-muted">Base URL <code className="kbd">{appUrl}/api/v1</code>. Human-readable docs at <Link href="/connect/docs" className="underline underline-offset-2">/connect/docs</Link>.</p>
        </div>
      </section>
      <section className="panel grid gap-6 p-5 md:grid-cols-[200px_1fr] md:p-6">
        <div><h2 className="text-[15px] font-semibold">What the agent can do</h2><p className="mt-1 text-[12.5px] leading-relaxed text-muted">Every action is on your account only, and nothing is submitted without a person deciding.</p></div>
        <ul className="divide-rows text-[13.5px]">
          <li className="flex gap-3 pb-3"><span className="mono text-faint">1</span><span>Prepare an application from a job link: tailored one-page resume, PDF, and the form&apos;s questions answered from your profile.</span></li>
          <li className="flex gap-3 py-3"><span className="mono text-faint">2</span><span>Ask you the questions your profile cannot answer, and save your replies.</span></li>
          <li className="flex gap-3 py-3"><span className="mono text-faint">3</span><span>Fill and submit the form in its own browser using the answers and the PDF, then mark it submitted here. Or hand off to your desktop runner.</span></li>
          <li className="flex gap-3 pt-3"><span className="mono text-faint">4</span><span>Read and update your profile and standing answers. It cannot see your key or runner token, and it cannot read other accounts.</span></li>
        </ul>
      </section>
    </div>
  );
}
