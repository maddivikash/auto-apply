export const esc = (s: string) => s.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");

export function mailLayout({title, category, status, preheader, body, action, url, tip, footer}: {
  title:string; category:string; status:string; preheader:string; body:string;
  action?:string; url?:string; tip?:string; footer?:string;
}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>@media only screen and (max-width:480px){.inner{padding:24px 22px!important}h1{font-size:26px!important}.shell{padding:14px 9px!important}}</style></head>
<body style="margin:0;background:#f4f2ed;color:#142728;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f2ed"><tr><td align="center" class="shell" style="padding:30px 14px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;text-align:left;background:white;border-radius:18px;border:1px solid #e2e1db">
<tr><td class="inner" bgcolor="#102b2b" style="padding:26px 36px;border-radius:17px 17px 0 0;color:#fff">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="font-size:20px;letter-spacing:-.7px;font-weight:bold;color:#fff"><span style="display:inline-block;padding:7px 8px;border-radius:9px;background:#9ce7d6;color:#103332;font:bold 15px Arial">LA</span>&nbsp; Lazy Apply</td><td align="right" style="font:13px Arial;color:#bee8df">${esc(category)}</td></tr></table></td></tr>
<tr><td class="inner" style="padding:34px 36px 32px;overflow-wrap:anywhere">
<div style="color:#086e66;font:bold 12px Arial;letter-spacing:1.4px;text-transform:uppercase">${esc(status)}</div>
<h1 style="margin:12px 0 22px;font:bold 32px/1.14 Arial;letter-spacing:-1px;color:#102b2b">${esc(title)}</h1>
${body}
${action && url ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px"><tr><td bgcolor="#08766e" style="border-radius:9px;mso-padding-alt:15px 22px"><a href="${esc(url)}" style="display:inline-block;padding:15px 22px;font:bold 16px Arial;color:white;text-decoration:none">${esc(action)} &nbsp; →</a></td></tr></table>` : ""}
${tip ? `<div style="margin-top:24px;background:#eff7f4;padding:16px 18px;border-radius:10px;color:#365953;font:14px/1.55 Arial">${esc(tip)}</div>` : ""}
</td></tr></table>
<p style="font:12px/1.7 Arial;color:#596665;margin:18px 0 0">${footer || `Lazy Apply &nbsp; · &nbsp; <a style="color:#365451" href="https://lazyapply.online/dashboard">Dashboard</a>`}</p>
</td></tr></table></body></html>`;
}
