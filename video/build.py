"""Writes the demo film's HTML from the web app's own stylesheet. Run: python3 video/build.py"""
import re, pathlib
here = pathlib.Path(__file__).parent
css = (here.parent / 'apps/web/src/styles.css').read_text()
css = re.sub(r"@import[^;]+;\n?", '', css)
css = css[:css.index('@media (prefers-reduced-motion')]
css = css.replace('100dvh', '600px')

SHARED = '''
.stage{position:absolute;inset:0;overflow:hidden;font-family:'Archivo Variable',sans-serif;color:#0b1b5c;font-size:18px}
.band{position:absolute;left:0;top:0;width:1920px;height:180px;background:#ffd21e;z-index:5;padding:0 96px;display:flex;align-items:center;justify-content:space-between}
.say{position:absolute;left:96px;top:50px;font-size:72px;line-height:80px;font-stretch:72%;font-weight:800;letter-spacing:-.01em;white-space:nowrap}
.sample{position:absolute;right:96px;top:72px;font-size:30px;line-height:36px;font-weight:600}
.view{position:absolute;left:0;top:180px;width:1920px;height:900px;overflow:hidden;background:#d5e4f7}
.cam{position:absolute;left:0;top:0;width:1920px;height:900px}
.cursor{position:absolute;left:0;top:0;width:84px;height:84px;z-index:9}
'''
CURSOR = '<svg class="cursor" id="%s" viewBox="0 0 24 24"><path d="M4 2l15 11.2-6.7.9 3.8 7-2.8 1.5-3.8-7.1L4 20.300z" fill="#0b1b5c" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>'

def scene(name, style, body, script):
    (here / 'compositions' / f'{name}.html').write_text(f'''<template>
  <style>
#root{{position:absolute;inset:0;overflow:hidden}}
{style}
  </style>
  <div id="root" data-composition-id="{name}" data-width="1920" data-height="1080">
    <div class="stage">
{body}
    </div>
  </div>
  <script>
    (() => {{
      const tl = gsap.timeline({{ paused: true }});
{script}
      window.__timelines["{name}"] = tl;
    }})();
  </script>
</template>
''')

# 1. The idea: things people already buy by the sachet, then AI.
goods = ['Water', 'Milk', 'Coffee', 'Soap', 'AI?']
strip = ''.join(f'<div class="good{" ai" if g == "AI?" else ""}" id="good-{i}"><b>{g}</b></div>' for i, g in enumerate(goods))
scene('hook', '''
.hook{position:absolute;inset:0;background:#1438c9;color:#fff}
.hook .line{position:absolute;left:110px;top:270px;width:1180px;font-size:190px;line-height:.92;font-stretch:62%;font-weight:850;letter-spacing:-.02em}
.goods{position:absolute;right:130px;top:-20px;width:430px}
.good{height:216px;margin-top:-2px;background:#d5e4f7;color:#1438c9;display:grid;place-items:center;font-size:84px;font-stretch:70%;font-weight:800;
--t:conic-gradient(from 135deg at top,#0000,#000 1deg 89deg,#0000 90deg);
mask:var(--t) 50% 0/43px 21.5px repeat-x,linear-gradient(#000 0 0) 0 50%/100% calc(100% - 42px) no-repeat,conic-gradient(from -45deg at bottom,#0000,#000 1deg 89deg,#0000 90deg) 50% 100%/43px 21.5px repeat-x}
.good.ai{background:#ffd21e;color:#0b1b5c}
.flood{position:absolute;left:0;top:0;width:1920px;height:1080px;background:#ffd21e;z-index:4}
''', f'''<div class="hook"><div class="line" id="hook-a">In Nigeria, you can buy small, by the sachet.</div>
<div class="line" id="hook-b">So why is AI sold by the month?</div><div class="goods">{strip}</div><div class="flood" id="hook-flood" data-layout-ignore></div></div>''', '''
      tl.fromTo("#hook-a",{opacity:1},{opacity:0,duration:.18,ease:"power2.in"},2.9);
      [0,1,2,3].forEach(i=>tl.fromTo("#good-"+i,{y:-1100},{y:0,duration:.5,ease:"power4.out"},.1+(3-i)*.28));
      tl.fromTo("#good-4",{y:-1200,opacity:0},{y:0,opacity:1,duration:.5,ease:"back.out(1.2)"},3.15);
      tl.fromTo("#hook-b",{opacity:0,filter:"blur(8px)"},{opacity:1,filter:"blur(0px)",duration:.2,ease:"power2.out"},3.15);
      tl.fromTo("#hook-flood",{clipPath:"inset(864px 130px 10px 1360px)",opacity:0},{opacity:1,duration:.05},5.55);
      tl.to("#hook-flood",{clipPath:"inset(0px 0px 0px 0px)",duration:.45,ease:"power3.inOut"},5.55);''')

# 2. The real first screen.
def choice(name, options):
    return ''.join(f'<label><input type="radio" name="{name}"{" checked" if i == 0 else ""}><span><strong>{a}</strong><small>{b}</small></span></label>' for i, (a, b) in enumerate(options))
amounts = choice('deposit', [('about ₦159.49', '1 XLM'), ('about ₦318.98', '2 XLM'), ('about ₦797.45', '5 XLM')])
payers = choice('payer', [('Free test wallet', 'Made for you in this browser'), ('Varial', 'Browser extension, was Freighter'), ('Albedo', 'Opens a window, nothing to install')])
start = f'''<main class="start"><div class="pack"><h1>Sachet</h1><p class="pitch">AI for the days you need it, with no monthly plan. Put down a small deposit, pay for each piece of the answer as it arrives, and take back what you don’t use.</p><fieldset><legend>Your deposit</legend><div class="deposits">{amounts}</div></fieldset><fieldset><legend>Pay from</legend><div class="deposits payers">{payers}</div></fieldset><button type="button" id="open-btn">Open a sachet</button><p class="notice"></p></div><div class="small-print"><div><button type="button" class="quiet">Check a bill</button></div><p>1,000 pieces, roughly 1,000 short words, cost about ₦1.59 (0.01 XLM). Your first payment also includes about ₦0.40 (0.0025 XLM) for closing the session on Stellar. Answers come from stand-in.</p><p>This runs on Stellar’s test network with free test money. The keys are made in this browser and stay here.</p><p>Naira amounts are a guide only, using the rate on 2026-12-23.</p></div></main>'''
scene('open', '.open-ui{width:1600px;zoom:1.2}.open-ui .start{min-height:750px;padding:0}', f'''
<div class="band"><div class="say" id="open-say">Put down a small deposit</div><div class="say" id="open-say-1">Your own wallet, or a free test one</div><div class="sample">Sample data, waits shortened</div></div>
<div class="view"><div class="cam" id="open-cam"><div class="open-ui">{start}</div></div></div>{CURSOR % "open-cur"}''', '''
      tl.fromTo("#open-say",{opacity:0},{opacity:1,duration:.2},0);
      tl.to("#open-say",{opacity:0,duration:.15},2.2);
      tl.fromTo("#open-say-1",{opacity:0},{opacity:1,duration:.15},2.4);
      tl.fromTo("#open-cam",{y:900},{y:0,duration:.6,ease:"expo.out"},0);
      tl.fromTo("#open-cam",{scale:1},{scale:1.5,x:-80,y:-190,transformOrigin:"730px 792px",duration:.8,ease:"power2.inOut",immediateRender:false},1.7);
      tl.fromTo("#open-cur",{x:1960,y:1000},{x:OPENX,y:OPENY,duration:.9,ease:"power3.inOut"},2.6);
      tl.fromTo("#open-btn",{scale:1},{scale:.97,duration:.07,yoyo:true,repeat:1},3.6);
      tl.set("#open-btn",{textContent:"Getting free test money…",opacity:.6},3.72);
      tl.set("#open-btn",{textContent:"Locking your deposit on Stellar…"},4.6);
      tl.set("#open-btn",{textContent:"Connecting to the gateway…"},5.6);'''.replace('OPENX', '665').replace('OPENY', '885'))

# 3. The real chat, with the meter filling up.
texts = ['Keep them in the shade, in one layer, with the stem side down so they do', ' not bruise. Wash them only when you are ready to sell, because wet skin rots faster.', ' Check them every morning and take out any soft ones before they spoil the rest.', ' Sell the ripest first, and leave the firm green ones to ripen for tomorrow.']
prices = [('0.00266', '16 pieces + fee'), ('0.00016', '16 pieces'), ('0.00016', '16 pieces'), ('0.00014', '14 pieces')]
totals = [('0.00266', '₦0.42', '0.99734', '₦159.07'), ('0.00282', '₦0.45', '0.99718', '₦159.04'), ('0.00298', '₦0.48', '0.99702', '₦159.01'), ('0.00312', '₦0.50', '0.99688', '₦158.99')]
question = 'How do I keep tomatoes fresh longer at my stall?'
spans = ''.join(f'<span id="ans-{i}">{t}</span>' for i, t in enumerate(texts))
packs = ''.join(f'<li id="pk-{i}"><button type="button" class="packet" id="pkb-{i}"><span>{p}</span><small>{u}</small></button></li>' for i, (p, u) in enumerate(prices))
chat = f'''<div class="chat"><header><h1>Sachet</h1><button type="button" class="quiet" id="close-btn">Close and get my change</button></header><aside class="meter"><dl><div><dt>Paid</dt><dd><strong id="m-paid-n">about ₦0.00</strong><small id="m-paid">0 XLM</small></dd></div><div><dt>Still yours</dt><dd><strong id="m-left-n">about ₦159.49</strong><small id="m-left">1 XLM</small></dd></div></dl><ol>{packs}</ol></aside><main><div class="turns"><p class="question" id="ask-q">{question}</p><p class="answer" id="ask-a">{spans}<span class="waiting" id="ask-w">Paying for the next piece…</span></p></div><form><label>Your question</label><div class="box" id="ask-box"></div><button type="button" id="ask-btn">Ask</button></form></main></div>'''
AT = [4.3, 6.1, 9.4, 11.0]
js = '''
      tl.fromTo("#chat-say-0",{opacity:0},{opacity:1,duration:.2},0);
'''
for n in range(4, len(question) + 1, 3):
    js += f'      tl.set("#ask-box",{{textContent:{question[:n]!r}}},{0.7 + n * 0.032:.3f});\n'
js += f'''      tl.set("#ask-box",{{textContent:{question!r}}},2.3);
      tl.fromTo("#ask-btn",{{opacity:.6}},{{opacity:1,duration:.1}},.9);
      tl.fromTo("#chat-cur",{{x:1960,y:1000}},{{x:1240,y:995,duration:.8,ease:"power3.inOut"}},2.1);
      tl.fromTo("#ask-btn",{{scale:1}},{{scale:.95,duration:.07,yoyo:true,repeat:1}},3.0);
      tl.set("#ask-box",{{textContent:""}},3.12);
      tl.set("#ask-btn",{{textContent:"Stop paying"}},3.12);
      tl.fromTo("#ask-q",{{opacity:0}},{{opacity:1,duration:.1}},3.12);
      tl.fromTo("#ask-w",{{opacity:0}},{{opacity:1,duration:.1}},3.2);
      tl.to("#chat-cur",{{x:1960,y:1000,duration:.6,ease:"power3.in"}},3.4);
      tl.to("#chat-say-0",{{opacity:0,duration:.15}},4.1);
      tl.fromTo("#chat-say-1",{{opacity:0}},{{opacity:1,duration:.15}},4.3);
      tl.to("#chat-say-1",{{opacity:0,duration:.15}},12.4);
      tl.fromTo("#chat-say-2",{{opacity:0}},{{opacity:1,duration:.15}},12.6);
      tl.to("#chat-say-2",{{opacity:0,duration:.15}},15.2);
      tl.fromTo("#chat-say-3",{{opacity:0}},{{opacity:1,duration:.15}},15.4);
      tl.fromTo("#chat-cam",{{scale:1}},{{scale:1.55,duration:.8,ease:"power2.inOut"}},7.4);
      tl.to("#chat-cam",{{scale:1,duration:.8,ease:"power2.inOut"}},11.5);
'''
for i, t in enumerate(AT):
    p, n, l, ln = totals[i]
    js += f'''      tl.fromTo("#pk-{i}",{{yPercent:-60,opacity:0}},{{yPercent:0,opacity:1,duration:.3,ease:"power3.out"}},{t});
      tl.set("#m-paid",{{textContent:"{p} XLM"}},{t}); tl.set("#m-paid-n",{{textContent:"about {n}"}},{t});
      tl.set("#m-left",{{textContent:"{l} XLM"}},{t}); tl.set("#m-left-n",{{textContent:"about {ln}"}},{t});
      tl.fromTo("#ans-{i}",{{opacity:0}},{{opacity:1,duration:.12}},{t + .1});
'''
js += '''      tl.set("#ask-w",{display:"none"},11.2);
      ["#ans-0","#ans-1","#ans-2","#ans-3"].forEach((id,i)=>{tl.set(id,{display:"none"},0);tl.set(id,{display:"inline"},[4.3,6.1,9.4,11.0][i]);});
      tl.set("#ask-btn",{textContent:"Ask",opacity:.6},11.4);
      tl.set("#chat-cur",{x:1960,y:500},12.3);
      tl.to("#chat-cur",{x:1835,y:705,duration:.7,ease:"power3.out"},12.5);
      tl.set("#pkb-1",{backgroundColor:"#ffd21e",color:"#0b1b5c"},13.3);
      tl.set("#ans-1",{backgroundColor:"#ffd21e",boxShadow:"0 0 0 3px #ffd21e"},13.3);
      tl.to("#chat-cur",{x:1330,y:250,duration:.7,ease:"power3.inOut"},15.3);
      tl.fromTo("#close-btn",{scale:1},{scale:.96,duration:.07,yoyo:true,repeat:1},16.1);
      tl.set("#close-btn",{textContent:"Closing on Stellar…",opacity:.6},16.25);'''
scene('chat', '''.chat-ui{width:1280px;height:600px;zoom:1.5}#chat-cam{transform-origin:100% 0}
.box{min-height:78px;padding:.7rem .9rem;border:2px solid #0b1b5c;border-radius:4px;background:#fff}''', f'''
<div class="band"><div class="say" id="chat-say-0">Ask anything</div><div class="say" id="chat-say-1">Pay for each piece as it arrives</div><div class="say" id="chat-say-2">See what each payment bought</div><div class="say" id="chat-say-3">Stop whenever you like</div><div class="sample">Sample data</div></div>
<div class="view"><div class="cam" id="chat-cam"><div class="chat-ui">{chat}</div></div></div>{CURSOR % "chat-cur"}''', js)

# 4. The real bill.
checks = ['Chunks and vouchers are complete and in order', 'Chunk prices match the price list', 'The buyer signed this price list', 'Vouchers match the running total', 'Voucher signatures are valid', 'Totals add up', 'Closing transaction matches the chain', 'The bill lists exactly what arrived']
items = ''.join(f'<li id="ck-{i}">{c}</li>' for i, c in enumerate(checks))
scene('bill', '.bill-ui{width:1200px;zoom:1.6}.bill-ui .receipt{margin:1.2rem auto;min-width:42rem}#bill-cam{transform-origin:50% 0}.verdict{position:relative;height:3.2rem;width:36rem}.verdict h2{position:absolute;left:0;top:0;width:36rem}', f'''
<div class="band"><div class="say" id="bill-say-0">Your change comes back</div><div class="say" id="bill-say-1">Your browser checks the bill</div><div class="sample">Sample data</div></div>
<div class="view"><div class="cam" id="bill-cam"><div class="bill-ui"><main class="receipt"><h1>Your change is back</h1><dl><div><dt>You paid</dt><dd><strong>about ₦0.50</strong><small>0.00312 XLM</small></dd></div><div><dt>You got back</dt><dd><strong>about ₦158.99</strong><small>0.99688 XLM</small></dd></div></dl><section><div class="verdict"><h2 id="v-0">Checking the bill against Stellar</h2><h2 id="v-1">This bill matches Stellar’s records and what you received</h2></div><ul class="checks">{items}</ul></section></main></div></div></div>''', '''
      tl.fromTo("#bill-say-0",{opacity:0},{opacity:1,duration:.15},0);
      tl.fromTo("#bill-cam",{y:900},{y:0,duration:.7,ease:"power3.out"},0);
      tl.to("#bill-cam",{y:-330,duration:.8,ease:"power2.inOut"},2.7);
      tl.to("#bill-say-0",{opacity:0,duration:.15},2.7);
      tl.fromTo("#bill-say-1",{opacity:0},{opacity:1,duration:.15},2.9);
      tl.set("#v-1",{opacity:0},0); tl.set("#v-0",{opacity:0},3.8); tl.set("#v-1",{opacity:1},3.8);
      tl.fromTo(".checks li",{opacity:0},{opacity:1,duration:.12,stagger:.1},3.8);''')

# 5. A real run, from docs/EVIDENCE.md.
scene('proof', '''.proof{position:absolute;inset:0;background:#1438c9;color:#fff}
.proof .head{position:absolute;left:110px;top:120px;font-size:120px;line-height:.95;font-stretch:62%;font-weight:850;width:1600px}
.proof .row{position:absolute;left:110px;font-size:44px;font-weight:600;line-height:1.2}
.proof .num{font-size:130px;font-stretch:70%;font-weight:800;line-height:1;font-variant-numeric:tabular-nums;color:#ffd21e}
.proof .tx{position:absolute;left:110px;top:800px;font-size:40px;line-height:1.35;font-weight:500;width:1700px}''', '''
<div class="proof"><div class="head" id="pr-h">A real session on Stellar’s test network, 25 December 2026</div>
<div class="row" id="pr-1" style="top:460px">Paid for one short answer<div class="num">0.00268 XLM</div></div>
<div class="row" id="pr-2" style="top:460px;left:1000px">Came back<div class="num">0.99732 XLM</div></div>
<div class="tx" id="pr-3">Closing transaction 7c0be00e…a4554266<br>Test money only. The full record is in the project’s evidence file.</div></div>''', '''
      tl.fromTo("#pr-h",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:.6,ease:"power3.out"},.05);
      tl.fromTo("#pr-1",{opacity:0},{opacity:1,duration:.15},1.0);
      tl.fromTo("#pr-2",{opacity:0},{opacity:1,duration:.15},1.9);
      tl.fromTo("#pr-3",{opacity:0},{opacity:1,duration:.25},3.0);''')

# 6. End card.
scene('end', '''.end{position:absolute;inset:0;background:#ffd21e}
.endpack{position:absolute;left:460px;top:150px;width:1000px;height:560px;--tooth:50px!important;background:#1438c9;color:#fff;display:grid;place-content:center;text-align:center;padding:0!important}
.endpack .mark{font-size:260px;line-height:.85;font-stretch:62%;font-weight:850;letter-spacing:-.02em}
.endpack .tag{font-size:58px;line-height:1.1;margin-top:34px;font-weight:600}
.repo{position:absolute;left:0;width:1920px;top:800px;text-align:center;font-size:64px;font-stretch:78%;font-weight:750}''', '''
<div class="end"><div class="pack endpack" id="end-pack"><div class="mark">Sachet</div><div class="tag">AI for the days you need it</div></div><div class="repo" id="end-repo">github.com/mallison031/sachet</div></div>''', '''
      tl.fromTo("#end-pack",{y:-900},{y:0,duration:.7,ease:"back.out(1.1)"},0);
      tl.fromTo("#end-repo",{opacity:0},{opacity:1,duration:.2},.8);''')

scenes = [('hook', 6), ('open', 6.8), ('chat', 17.2), ('bill', 7.4), ('proof', 7), ('end', 3.8)]
hosts, starts, t = '', {}, 0
for i, (n, d) in enumerate(scenes):
    starts[n] = t
    hosts += f'<div id="{n}" data-composition-id="{n}" data-composition-src="compositions/{n}.html" data-start="{t:g}" data-duration="{d:g}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>\n'
    t = round(t + d, 3)
sounds = [('pop', starts['hook'] + 3.3), ('whoosh-short', 5.6), ('click', starts['open'] + 3.6), ('typing', starts['chat'] + .75), ('click', starts['chat'] + 3.0)]
sounds += [('pop', starts['chat'] + a) for a in AT]
sounds += [('click', starts['chat'] + 13.25), ('click', starts['chat'] + 16.1), ('whoosh-short', starts['bill']), ('pop', starts['bill'] + 3.8), ('whoosh-short', starts['end'])]
dur = {'pop': .72, 'click': .36, 'whoosh-short': .57, 'typing': 1.5}
audio = ''.join(f'<audio id="s{i}" src="assets/sfx/{n}.mp3" data-start="{a:.2f}" data-duration="{dur[n]}" data-track-index="{2 + i % 2}" data-volume="0.6"></audio>\n' for i, (n, a) in enumerate(sounds))
(here / 'index.html').write_text(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1920, height=1080" />
<title>Sachet demo</title>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
@font-face{{font-family:'Archivo Variable';src:url('assets/fonts/archivo-ext.woff2') format('woff2');font-weight:100 900;font-stretch:62% 125%;unicode-range:U+0100-02FF,U+1E00-1EFF,U+20A0-20AB,U+20AD-20C0}}
@font-face{{font-family:'Archivo Variable';src:url('assets/fonts/archivo.woff2') format('woff2');font-weight:100 900;font-stretch:62% 125%;unicode-range:U+0000-00FF,U+2000-206F,U+20AC,U+2122}}
/* From apps/web/src/styles.css */
{css}
body{{width:1920px;height:1080px;overflow:hidden}}
{SHARED}
</style>
</head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="{t:g}" data-width="1920" data-height="1080">
{hosts}{audio}</div>
<script>window.__timelines=window.__timelines||{{}};window.__timelines["main"]=gsap.timeline({{paused:true}});</script>
</body>
</html>
''')
print('seconds', t, starts)
