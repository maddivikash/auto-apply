import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, ChevronDown, Link2, ShieldCheck } from "lucide-react";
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
    <div className="max-w-[980px] space-y-7">
      <PageHeader title="Connect an assistant" description="Use Lazy Apply in your favorite AI assistant. Choose a guide and sign in to get started." />
      <section aria-labelledby="server-url-title" className="rounded-2xl border border-[#dce8e2] bg-white p-5 shadow-[0_3px_12px_rgba(18,24,38,0.035)] sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e8f5ef] text-[#287f70]"><Link2 size={18} /></span>
            <div><h2 id="server-url-title" className="text-[15px] font-semibold">Your connection URL</h2><p className="mt-1 text-[13px] leading-5 text-muted">Copy this URL, then follow the setup guide for your assistant.</p></div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf7f1] px-2.5 py-1.5 text-[11px] font-medium text-[#337765]"><ShieldCheck size={13} /> Sign in with Lazy Apply</span>
        </div>
        <div className="mt-5"><CopyField value={`${appUrl}/mcp`} label="MCP URL" /></div>
      </section>
      <section aria-labelledby="choose-assistant">
        <div className="mb-4 flex items-end justify-between gap-4"><div><h2 id="choose-assistant" className="text-lg font-semibold tracking-tight">Choose your assistant</h2><p className="mt-1 text-[13px] text-muted">Select an assistant for step-by-step instructions.</p></div></div>
        <div className="grid items-start gap-3 md:grid-cols-2">
          <details id="assistant-claude" open={assistant === "claude"} className="group scroll-mt-6 overflow-hidden rounded-xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#a9cfc3] hover:shadow-sm open:border-[#a9cfc3] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#fbede7]"><Image src="/connect-icons/claude.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">Claude</span><span className="block text-[12px] text-muted">Web & desktop · Custom connector</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <ol className="list-decimal space-y-2 pl-4"><li>In Claude, open <strong className="text-fg">Settings → Connectors</strong>.</li><li>Choose <strong className="text-fg">Add → Add custom connector</strong>, paste the MCP URL above, and continue.</li><li>Confirm the name and OAuth sign-in method, then add the connector.</li><li>Sign in to Lazy Apply and approve the connection when prompted.</li></ol>
              <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 font-medium text-[#267669]">Claude setup guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
          <details id="assistant-codex" open={assistant === "codex"} className="group scroll-mt-6 overflow-hidden rounded-xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#a9cfc3] hover:shadow-sm open:border-[#a9cfc3] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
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
          <details id="assistant-chatgpt" open={assistant === "chatgpt"} className="group scroll-mt-6 overflow-hidden rounded-xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#a9cfc3] hover:shadow-sm open:border-[#a9cfc3] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#eef0ee]"><Image src="/connect-icons/openai.svg" alt="" width={25} height={25} /></span>
              <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold">ChatGPT</span><span className="block text-[12px] text-muted">Web · Custom MCP server</span></span><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f5f7f5] text-muted transition-colors group-hover:bg-[#eaf5f0] group-open:bg-[#eaf5f0] group-open:text-[#267669]"><ChevronDown size={16} className="transition-transform group-open:rotate-180" /></span>
            </summary>
            <div className="border-t border-line px-5 pb-5 pt-4 text-[13px] leading-6 text-muted">
              <ol className="list-decimal space-y-2 pl-4"><li>Open <strong className="text-fg">Plugins</strong> in ChatGPT, select <strong className="text-fg">+ → Add custom MCP server</strong>.</li><li>Name it Lazy Apply, paste the MCP URL under Connection, and choose OAuth authentication.</li><li>Review the prompt, create the plugin, and sign in to Lazy Apply when asked.</li></ol>
              <p className="mt-3 rounded-lg bg-surface-2/60 p-3 text-[12px]">Availability and creation permissions depend on your plan and workspace settings. Your workspace admin may need to add it.</p>
              <a href="https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt" target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 font-medium text-[#267669]">ChatGPT setup guide <ArrowUpRight size={14} /></a>
            </div>
          </details>
          <details id="assistant-cursor" open={assistant === "cursor"} className="group scroll-mt-6 overflow-hidden rounded-xl border border-line bg-white transition-[border-color,box-shadow] hover:border-[#a9cfc3] hover:shadow-sm open:border-[#a9cfc3] open:shadow-sm">
            <summary className="flex cursor-pointer list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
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
        <p className="mt-4 text-[12.5px] leading-5 text-muted">Using another MCP client? Add the connection URL as a custom remote connector and follow its sign-in prompts.</p>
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
