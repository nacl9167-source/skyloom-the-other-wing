import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { marked } from 'marked'
import { loops } from './loop-plan.mjs'
import { filmPlayer } from './film-player.mjs'

// This function is embedded in the local page. It has no network or persistent storage.
function activate() {
  const all = selector => Array.from(document.querySelectorAll(selector))
  const fields = all('input[type=url]')
  const status = document.getElementById('status')
  const blocks = all('#fields pre')
  const templates = blocks.map(pre => pre.querySelector('code').textContent.trim())
  const descriptions = new Map(fields.map(f => [f.id, f.dataset.name]))
  const tabs = all('nav button')
  function show(active) {
    for (const b of tabs) b.setAttribute('aria-pressed', String(b === active))
    for (const panel of all('section[data-tab]')) panel.hidden = panel.id !== active.dataset.view
  }
  for (const b of tabs) b.onclick = () => show(b)
  function valid({ id, value }) {
    try {
      const url = new URL(value.trim())
      const host = url.hostname.toLowerCase().replace(/^www\./, '')
      if (url.protocol !== 'https:' || url.username || url.password || /\s/.test(value.trim())) return false
      if (
        !host.includes('.') ||
        /(?:\.invalid|\.local|\.test|\.localhost|\.example|^127\..*|^0\.0\.0\.0)$/.test(host)
      )
        return false
      if (id === 'REPO_URL')
        return (
          ['github.com', 'gitlab.com', 'bitbucket.org'].includes(host) &&
          url.pathname.split('/').filter(Boolean).length >= 2
        )
      if (id === 'VIDEO_URL')
        return (
          (host === 'youtu.be' && url.pathname.length > 1) ||
          (['youtube.com', 'm.youtube.com'].includes(host) &&
            (url.searchParams.has('v') || /^\/(?:shorts|live|embed)\/.+/.test(url.pathname)))
        )
      return id !== 'STORY_URL' || url.pathname.length > 1
    } catch {
      return false
    }
  }
  function manualCopy(code, button) {
    const range = document.createRange()
    range.selectNodeContents(code)
    const sel = window.getSelection()
    sel.removeAllRanges()
    sel.addRange(range)
    button.textContent = '已选中，请手动复制'
  }
  const buttons = blocks.map((pre, i) => {
    const heading = pre.previousElementSibling
    const button = document.createElement('button')
    button.className = 'copy'
    button.setAttribute('aria-label', '复制 ' + heading.textContent)
    button.onclick = async () => {
      if (button.disabled) return
      const code = pre.querySelector('code')
      const value = code.textContent
      try {
        await navigator.clipboard.writeText(value)
        if (code.textContent === value) button.textContent = '已复制'
      } catch {
        manualCopy(code, button)
      }
    }
    const entry = document.createElement('article')
    heading.before(entry)
    entry.append(heading, pre)
    heading.append(button)
    entry.dataset.entry = String(i + 1)
    return button
  })
  function render() {
    const values = {}
    for (const el of fields) {
      const ok = valid(el)
      el.setAttribute('aria-invalid', String(!ok && !!el.value.trim()))
      if (ok) values[el.id] = el.value.trim()
    }
    const count = Object.keys(values).length
    status.textContent =
      count === fields.length ? '4 / 4　格式通过，请无痕复核' : count + ' / 4　已填有效格式'
    status.className = count === fields.length ? 'ready' : ''
    for (const [i, pre] of blocks.entries()) {
      const missing = []
      pre.querySelector('code').textContent = templates[i].replace(/\{\{([A-Z_]+)}}/g, (mark, key) => {
        if (values[key]) return values[key]
        missing.push(descriptions.get(key))
        return mark
      })
      buttons[i].disabled = missing.length > 0
      buttons[i].textContent = missing.length ? '待填' + missing.join('、') : '复制'
    }
  }
  for (const input of fields) input.addEventListener('input', render)
  document.getElementById('clear').onclick = () => {
    for (const f of fields) f.value = ''
    render()
    fields[0].focus()
  }
  render()
}

export function submissionPage(root) {
  const md = name => readFileSync(join(root, 'docs', name + '.md'), 'utf8').replaceAll('\r', '')
  const fields = md('DEVPOST_SUBMISSION').split('<!-- start fields -->')[1].split('<!-- end fields -->')[0]
  const story = md('AI_SHOWCASE')
  assert.ok(md('DEVPOST_SUBMISSION').includes(story.slice(story.indexOf('**The first pilot')).trim()))
  const convert = source =>
    marked
      .parse(source)
      .replace(/href="(?!https?:|#)/g, 'href="docs/')
      .replace(/<a href=/g, '<a target="_blank" rel="noopener noreferrer" href=')
  const snippets = convert(fields)
  assert.equal(snippets.match(/<pre>/g)?.length, 19)
  const cover = readFileSync(join(root, 'deliverables', 'SKYLOOM_Cover.png')).toString('base64')
  const highlights = loops
    .map(
      ({ file, title, alt, still }) =>
        `<figure><a href="Gallery/${file}" target="_blank" rel="noopener"><picture><source media="(prefers-reduced-motion: reduce)" srcset="Gallery/${still}"><img src="Gallery/${file}" alt="${alt}" loading="lazy" decoding="async"></picture></a><figcaption><b lang="en">${title}</b><a href="Gallery/${file}" download>下载 GIF</a></figcaption></figure>`
    )
    .join('\n')
  const page = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: 'self' file:; media-src 'self' file:; base-uri 'none'; form-action 'none'">
<title>SKYLOOM · The Other Wing | 参赛交接</title>
<link rel="icon" href="data:,">
<style>
*{box-sizing:border-box}html{color-scheme:dark;scroll-padding-top:20px}
body{--sky:#94dff9;--sun:#ffdc94;--line:#304d6a;background:radial-gradient(ellipse 84% 740px at 18% 0,#164872,transparent),#07172c;color:#eef7ff;font:16px/1.65 "Segoe UI","Microsoft YaHei",sans-serif;margin:0}
main{max-width:1216px;margin:auto;padding:32px 28px 60px}
h1,h2,h3,p{margin:0}h1,h2,h3{line-height:1.3;text-wrap:balance}
h1{font-size:clamp(24px,3.15vw,41px);font-weight:650}
h2{font-size:24px}h3{font-size:18px}small{color:var(--sky);font-size:12px;font-weight:700;letter-spacing:.18em}
a{color:var(--sky);text-underline-offset:3px}a:hover{color:#fff}strong{color:var(--sun)}
.hero{display:grid;grid-template-columns:1.08fr 1fr;align-items:center;gap:34px}
.hero img{width:100%;display:block;border-radius:18px;box-shadow:0 18px 48px #03102266}
.hero p{font-size:15px;color:#d6e5f5}.hero h1{margin:9px 0 15px}
.downloads{display:flex;flex-wrap:wrap;gap:8px;margin-top:21px}
.downloads a{border:1px solid #557390;display:inline-flex;border-radius:22px;align-items:center;padding:6px 13px;font-size:14px;text-decoration:none}
.downloads a:first-child{background:var(--sun);color:#192841;border-color:transparent;font-weight:650}
.downloads a:hover,button:hover:enabled{filter:brightness(1.18)}
.reels{display:flex;flex-wrap:wrap;justify-content:center;gap:18px;margin:18px 0 28px}
.reels figure{margin:0;min-width:0;flex:1 1 292px;max-width:640px}
.reels img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#071c39;border-radius:9px;outline:1px solid #4b6b89}
.reels figcaption{display:flex;gap:4px 12px;flex-wrap:wrap;align-items:baseline;justify-content:space-between;margin-top:8px;font-size:14px}
.reels b{color:var(--sun);font-size:16px}
nav{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line);margin:30px 0 24px}
button,input{font:inherit;border:1px solid transparent}
button{cursor:pointer;background:#203f60;color:var(--sky);border-radius:10px;padding:6px 13px;font-weight:600}
button:disabled{color:#98afc6;cursor:default;background:#122a42}
button:focus-visible,a:focus-visible,input:focus-visible{outline:3px solid var(--sun);outline-offset:2px}
nav button{background:none;border-radius:0;font-size:16px;padding:10px 14px 12px;color:#c5d9e9;border-bottom:3px solid transparent}
nav [aria-pressed=true]{color:var(--sun);border-bottom-color:var(--sun)}
#fields{display:grid;grid-template-columns:minmax(280px,320px) minmax(0,1fr);gap:28px;align-items:start}
[hidden]{display:none!important}
aside,article,.paper{background:#102740;border:1px solid var(--line);border-radius:16px;padding:22px;overflow-wrap:anywhere}
aside{position:sticky;top:16px}
aside h2{font-size:20px;display:flex;align-items:center;justify-content:space-between;gap:6px}
#clear{font-size:13px}.ready{color:var(--sun)}
output{display:block;margin:5px 0;color:var(--sky);font-size:14px}
label{display:block;font-size:14px;margin-top:14px;font-weight:600}
input{display:block;line-height:1.45;padding:10px 11px;width:100%;font-size:15px;margin-top:4px;background:#081a30;color:white;border-radius:8px;border-color:var(--line)}
input[aria-invalid=true]{border-color:#ff9a8c}input::placeholder{color:#89a9c0}
aside p{color:#b5cbe0;font-size:13px;margin-top:14px}
article{margin-bottom:14px;background:#0c2038}article h3{display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}
.copy{font-size:14px;min-height:34px}
pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:10px 0 0}code,pre{font:inherit}
pre code{color:#d3e2f0;font:16px/1.6 "Segoe UI",sans-serif}
.paper{max-width:900px;margin:auto;padding:clamp(18px,4vw,50px);line-height:1.8}
.paper h1{font-size:28px}.paper h2,.paper h3{margin-top:1.3em}.paper p,.paper li{margin-top:.85em}.paper code{background:#091b2d;color:#bce9ff;padding:1px 4px;border-radius:4px}.paper ol,.paper ul{padding-left:1.4em}
footer{font-size:14px;line-height:2;margin-top:20px;text-align:center;color:#a9c8df}
@media(max-width:880px),(max-height:660px){aside{position:static}}
@media(max-width:880px){main{padding:18px}.hero{grid-template-columns:1fr;gap:15px}.hero img{max-width:580px}#fields{grid-template-columns:1fr;gap:16px}aside,article{padding:16px}input{font-size:16px}nav{margin:18px 0;gap:0}nav button{font-size:14px;padding:10px 8px}h3{font-size:17px}small{letter-spacing:.08em}}
@media(max-width:400px){main{padding:12px}.downloads{gap:6px}.downloads a{padding:6px 10px}nav button{font-size:13px;padding:10px 6px}.paper h1{font-size:22px}}
@media(max-width:460px){.hero .downloads{display:grid;grid-template-columns:1fr 1fr}.hero .downloads a{justify-content:center}}
.watching{overflow:hidden}
.watching main{visibility:hidden}
#cinema{width:100%;max-width:none;height:100%;max-height:none;margin:0;border:0;padding:0;background:#051326;color:#eef7ff}
#cinema::backdrop{background:#051326}
#theatre{width:100%;height:100%;display:grid;grid-template-rows:minmax(0,1fr) auto;background:#051326}
#film{width:100%;height:100%;object-fit:contain;cursor:pointer}
@media(orientation:portrait){#theatre{grid-template-rows:auto auto;align-content:center}#film{height:auto;aspect-ratio:16/9}}
#film-error{position:absolute;top:40%;left:10%;right:10%;text-align:center}
.transport{width:100%;max-width:1440px;display:flex;align-items:center;gap:14px;padding:10px 24px max(10px,env(safe-area-inset-bottom));margin:auto;font-size:14px}
.transport button,.transport a{white-space:nowrap;padding:6px 12px;border-radius:20px}
#toggle-film{background:var(--sun);color:#112941}
#scrub{min-width:0;flex:1;margin:0;padding:0;accent-color:var(--sun);height:32px;cursor:pointer;background:transparent}
#running-time{font-variant-numeric:tabular-nums;white-space:nowrap}
@media(max-width:680px){.transport{padding:5px 8px max(8px,env(safe-area-inset-bottom));gap:2px 7px;flex-wrap:wrap;justify-content:space-between;font-size:13px}.transport button,.transport a{padding:6px 8px}#scrub{order:-2;flex:1 1 calc(100% - 100px)}#running-time{order:-1}}
</style>
</head>
<body>
<main>
<header class="hero">
<img src="data:image/png;base64,${cover}" width="1920" style="height:auto" height="1080" alt="SKYLOOM · The Other Wing 蓝金折纸蝶">
<div><small>TRACK 3　/　EVENT MINI GAME</small>
<h1>另一只翅膀 · 参赛交接</h1>
<p>冠军 <strong>$6,000 + GDC</strong> 通行证及一人的机票和酒店，亚军 <strong>$2,000</strong>。赛道奖可兼得 <strong>$1,000 Best AI-Powered Workflow Story</strong>。</p>
<p>北京时间 2027-01-13 03:00 截止。公网免费开放至 <strong>2027-02-04 07:00</strong>。<a target="_blank" rel="noopener noreferrer" href="https://cloud9.devpost.com/rules">官方规则</a></p>
<div class="downloads">
<a href="SKYLOOM_Offline.html" target="_blank" rel="noopener">离线试玩</a>
<a href="SKYLOOM_Demo.mp4" data-film aria-haspopup="dialog" target="_blank" rel="noopener">主片 · 92.5 秒</a>
<a href="SKYLOOM_Web.zip" download>静态站</a><a href="SKYLOOM_Source.zip" download>源码</a>
</div></div></header>
<nav aria-label="交接材料">
<button data-view="fields" aria-pressed="true">英文投稿</button>
<button data-view="guide" aria-pressed="false">发布指南</button>
<button data-view="story" aria-pressed="false">AI 工作流</button>
<button data-view="assets" aria-pressed="false">高光与附件</button>
</nav>
<section id="fields" data-tab>
<aside>
<h2>四个公开网址 <button id="clear">清空</button></h2>
<output id="status" aria-live="polite"></output>
<label>试玩入口<input data-name="试玩" type="url" id="WEB_URL" placeholder="可直接游玩的 HTTPS 地址" autocomplete="off"></label>
<label>开源仓库<input data-name="源码" type="url" id="REPO_URL" placeholder="GitHub / GitLab / Bitbucket" autocomplete="off"></label>
<label>工作流案例直链<input data-name="案例" type="url" id="STORY_URL" placeholder="docs/AI_SHOWCASE.md" autocomplete="off"></label>
<label>YouTube 主片<input data-name="视频" type="url" id="VIDEO_URL" placeholder="公开可见的观看地址" autocomplete="off"></label>
<p>建议先填前三项生成视频简介。红框表示格式有误。仅在本页替换，不联网核验、不保存、不提交。刷新清空。</p>
<p>请退出账号逐一复核可访问性，再由本人到 <a href="https://cloud9.devpost.com/" target="_blank" rel="noopener noreferrer">Devpost</a> 提交。</p>
</aside>
<div lang="en">${snippets}</div>
</section>
<section id="guide" class="paper" data-tab hidden>${convert(md('SUBMISSION_GUIDE'))}</section>
<section id="story" class="paper" lang="en" data-tab hidden>${convert(story)}</section>
<section id="assets" class="paper" data-tab hidden>
<h2>英文循环高光</h2><p>完整解压总包后，点击画面可查看原图。Gallery 目录还收录了按演示顺序编号的 9 张英文实机图。</p>
<div class="reels">${highlights}</div>
<h2>影片与静帧</h2>
<div class="downloads"><a href="SKYLOOM_Demo.mp4" data-film aria-haspopup="dialog">MP4 主片</a><a href="SKYLOOM_Demo.webm" data-film aria-haspopup="dialog">WebM 备用</a><a href="SKYLOOM_Demo.srt" download>英文字幕</a><a href="SKYLOOM_Cover.png">视频封面</a><a href="SKYLOOM_Devpost.png">项目卡</a><a href="SKYLOOM_Poster.png">高清海报</a><a href="Gallery/01-home.png">首屏</a></div>
<h2>工程与取证</h2><p>本机已做 PyCharm 命令行检查和复检。作者如需展示真实图形界面调试，请按五分钟指南实操补拍。</p>
<div class="downloads"><a href="docs/JETBRAINS_5_MIN.md">IDE 操作单</a><a href="docs/jetbrains-inspection/M6/REPORT.md">前后报告</a><a href="docs/VERIFICATION_M6.md">本机实测</a><a href="docs/DEVPOST_SUBMISSION.md">英文原稿</a><a href="docs/AI_SHOWCASE.md">案例原稿</a><a href="SHA256SUMS.txt">文件指纹</a></div>
</section>
<footer>SKYLOOM · The Other Wing　/　V1.0</footer>
</main>
<dialog id="cinema" aria-label="SKYLOOM 英文演示片">
<div id="theatre">
<video id="film" playsinline preload="auto" aria-label="SKYLOOM · The Other Wing"></video>
<p id="film-error" role="alert" hidden>影片加载失败，请完整解压交接包或改用另一种格式。</p>
<div class="transport">
<button id="toggle-film" autofocus>播放</button>
<input id="scrub" type="range" min="0" max="92.5" step="0.05" value="0" aria-label="影片进度">
<span id="running-time">0:00 / 1:32</span>
<button id="volume" aria-pressed="false">静音</button>
<button id="expand">全屏</button>
<a id="save-film" href="SKYLOOM_Demo.mp4" download>下载原片</a>
<button id="exit-film">关闭</button>
</div></div></dialog>
<script>(${activate.toString()})();(${filmPlayer.toString()})()</script>
</body></html>`
  mkdirSync(join(root, 'deliverables'), { recursive: true })
  writeFileSync(join(root, 'deliverables', 'SKYLOOM_Submission.html'), page + '\n')
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  submissionPage(process.cwd())
