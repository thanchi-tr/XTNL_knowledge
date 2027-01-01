/**
 * The login's page, whole: its own HTML, styles and one small script, with none of the app's code or data in it. It works
 * with scripts off; with them on, the button shows the password and a second tap sends nothing twice.
 */
import { randomBytes } from "node:crypto";
import { PASSWORD_MAX, PASSWORD_MIN } from "./login-words";

/** CREATE: no password is set yet. ENTER: one is. DOWN: the server can't say. `next` is a path nextPathOf made. */
export type LoginPage = { kind: "CREATE" | "ENTER" | "DOWN"; next: string; error?: string };

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const LOGIN_WORDS_HINT = `At least ${PASSWORD_MIN} characters. A few words together work well.`;
export const LOGIN_WORDS = {
  CREATE: { title: "Choose a password", note: "It keeps everything here yours. You'll need it once on each browser you use.", button: "Set password" },
  ENTER: { title: "Welcome back", note: "", button: "Sign in" },
  DOWN: { title: "Can't reach your data", note: "The server didn't answer. Nothing is lost. Try again in a minute.", button: "Try again" },
  HINT: LOGIN_WORDS_HINT,
} as const;

const STYLE = `
*{box-sizing:border-box;margin:0}
html{background:#080b14;color:#f4f6fb;color-scheme:dark;-webkit-text-size-adjust:100%}
body{min-height:100vh;min-height:100dvh;font:400 16px/24px Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
body:before{content:"";position:fixed;inset:0 0 auto;height:340px;pointer-events:none;background:radial-gradient(64% 62% at 50% 0,rgba(255,176,64,.13),rgba(255,176,64,.05) 48%,transparent)}
main{position:relative;min-height:100vh;min-height:100dvh;max-width:440px;margin:0 auto;display:flex;flex-direction:column;justify-content:center;gap:32px;padding:calc(32px + env(safe-area-inset-top)) max(24px,env(safe-area-inset-right)) calc(24px + env(safe-area-inset-bottom)) max(24px,env(safe-area-inset-left))}
.b{display:flex;align-items:center;gap:12px;color:#a7b0c4;font-size:14px;line-height:20px}
.b img{width:36px;height:36px;display:block;border-radius:50%}
h1{font-weight:300;font-size:36px;line-height:44px;letter-spacing:-.02em}
h1+p{margin-top:12px;color:#c3cad9}
form{display:flex;flex-direction:column;gap:16px}
label{display:block;font-weight:500;font-size:14px;line-height:20px;color:#c3cad9;margin-bottom:8px}
.f{position:relative}
input[type=password],input[type=text]{width:100%;height:56px;border:0;border-radius:28px;padding:0 24px;background:#1d2230;color:#f4f6fb;font:inherit;outline:2px solid transparent;outline-offset:2px}
.f.s input{padding-right:84px}
input:focus-visible{outline-color:#f4f6fb}
.v{position:absolute;right:6px;top:6px;height:44px;min-width:64px;border:0;border-radius:22px;background:none;color:#c3cad9;font:inherit;font-weight:500;font-size:14px;cursor:pointer}
.v:focus-visible,.go:focus-visible{outline:2px solid #f4f6fb;outline-offset:2px}
.go{height:60px;border:0;border-radius:30px;background:#f4f6fb;color:#0b0f1a;font:inherit;font-weight:600;font-size:17px;cursor:pointer;margin-top:8px}
.go[disabled]{opacity:.6;cursor:default}
.h{font-size:14px;line-height:20px;color:#98a2b8}
#err:empty{display:none}
.e{color:#ffb4a8;font-size:15px;line-height:22px}
details{font-size:14px;line-height:20px;color:#98a2b8}
summary{cursor:pointer;min-height:44px;display:flex;align-items:center;list-style:none}
summary::-webkit-details-marker{display:none}
code{font-family:ui-monospace,Consolas,monospace;font-size:13px;color:#c3cad9;overflow-wrap:anywhere}
`;

const SCRIPT = `(function(){
var b=document.querySelector(".v"),i=document.querySelectorAll("input[type=password]");
if(b){b.hidden=false;b.parentNode.className="f s";b.onclick=function(){var s=i[0].type==="password";for(var k=0;k<i.length;k++)i[k].type=s?"text":"password";b.textContent=s?"Hide":"Show";b.setAttribute("aria-pressed",s);i[0].focus()}}
var f=document.querySelector("form"),g=document.querySelector(".go");
function no(k,w){e.textContent=w;e.className="e";i[k].focus();return false}
var e=document.getElementById("err"),c=document.querySelector("[name=first]");
if(f)f.onsubmit=function(){if(g.disabled)return false;if(c&&i.length>1){if(Array.from(i[0].value).length<${PASSWORD_MIN})return no(0,${JSON.stringify(LOGIN_WORDS_HINT)});if(i[0].value!==i[1].value)return no(1,"The two don't match. Type them again.")}for(var k=0;k<i.length;k++)i[k].type="password";g.disabled=true;g.textContent="One moment"};
addEventListener("pageshow",function(e){if(e.persisted)location.reload()});
})()`;

export function loginHtml(page: LoginPage, nonce: string): string {
  const w = LOGIN_WORDS[page.kind];
  const create = page.kind === "CREATE";
  const field = (id: string, label: string, auto: string, show: boolean, focus: boolean) =>
    `<div><label for="${id}">${label}</label><div class="f"><input id="${id}" name="${id}" type="password" required maxlength="${PASSWORD_MAX}" autocomplete="${auto}" autocapitalize="none" spellcheck="false"${focus ? " autofocus" : ""} aria-describedby="err">${show ? '<button class="v" type="button" aria-pressed="false" hidden>Show</button>' : ""}</div></div>`;
  // One line under the fields: the rule, or what went wrong in its place.
  const line = `<p class="${page.error ? "e" : "h"}" id="err" role="alert">${esc(page.error ?? (create ? LOGIN_WORDS.HINT : ""))}</p>`;
  const body =
    page.kind === "DOWN"
      ? `<form method="get" action="/login"><input type="hidden" name="next" value="${esc(page.next)}"><button class="go">${w.button}</button></form>`
      : `<form method="post" action="/login">
<input type="hidden" name="next" value="${esc(page.next)}">${create ? '<input type="hidden" name="first" value="1">' : ""}
<input type="text" name="username" value="XTNL" autocomplete="username" hidden>
${field("password", "Password", create ? "new-password" : "current-password", true, true)}
${create ? field("again", "Type it again", "new-password", false, false) : ""}${line}
<button class="go">${w.button}</button></form>`;
  const forgot = page.kind === "ENTER" ? `<details><summary>Forgot your password?</summary><p>Reset it from your computer. In the app's folder, run:</p><p><code>npx tsx scripts/login-reset.ts</code></p></details>` : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#080b14"><title>${w.title} | XTNL</title><link rel="icon" href="/icon.svg"><link rel="manifest" href="/manifest.webmanifest"><style nonce="${nonce}">${STYLE}</style></head><body><main><p class="b"><img src="/icon.svg" alt="" width="36" height="36">XTNL</p><div><h1>${w.title}</h1>${w.note ? `<p>${w.note}</p>` : ""}</div>${body}${forgot}</main><script nonce="${nonce}">${SCRIPT}</script></body></html>`;
}

export function loginPage(page: LoginPage, status: number): Response {
  const nonce = randomBytes(16).toString("base64");
  return new Response(loginHtml(page, nonce), {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": `default-src 'none'; img-src 'self'; manifest-src 'self'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'`,
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
