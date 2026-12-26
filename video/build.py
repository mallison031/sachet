"""Writes the demo film's HTML around a recording of one real chat. Run: python3 video/build.py

The lines and cues at the end are also read by sound.py, which makes the voice, music and clicks."""
import pathlib
here = pathlib.Path(__file__).parent

# The colours and fonts of apps/web/src/styles.css.
STYLE = '''
.stage{position:absolute;inset:0;overflow:hidden;font-family:'DM Sans','Archivo Variable',sans-serif;color:#EDEEF7;
background:radial-gradient(circle at 12% 10%,rgba(56,189,248,.20),transparent 44%),radial-gradient(circle at 88% 82%,rgba(56,189,248,.12),transparent 46%),#09090F}
.display,.say{font-family:'Space Grotesk','Archivo Variable',sans-serif;font-weight:700;letter-spacing:-.03em}
.band{position:absolute;left:0;top:0;width:1920px;height:180px;background:#09090F;border-bottom:2px solid rgba(56,189,248,.36);z-index:5}
.say{position:absolute;left:96px;top:50px;font-size:66px;line-height:80px;white-space:nowrap}
.label{position:absolute;right:96px;top:54px;text-align:right;font-family:'JetBrains Mono',monospace;font-size:28px;line-height:36px;font-weight:500;color:#38BDF8}
.view{position:absolute;left:0;top:180px;width:1920px;height:900px;overflow:hidden}
.cam{position:absolute;left:0;top:0;width:1920px;height:900px;transform-origin:100% 0}
.cam video{position:absolute;left:0;top:0;width:1920px;height:900px;object-fit:contain}
'''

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

def footage(name, seconds, captions, extra=''):
    """A part of the recording, with a line of text above it. Each caption is (start, words)."""
    says = ''.join(f'<div class="say" id="{name}-say-{i}">{words}</div>' for i, (_, words) in enumerate(captions))
    js = ''
    for i, (start, _) in enumerate(captions):
        js += f'      tl.fromTo("#{name}-say-{i}",{{opacity:0,y:16}},{{opacity:1,y:0,duration:.25,ease:"power2.out"}},{start});\n'
        if i + 1 < len(captions):
            js += f'      tl.to("#{name}-say-{i}",{{opacity:0,duration:.12}},{captions[i + 1][0] - .14:.2f});\n'
    scene(name, '', f'''<div class="band">{says}<div class="label">Real chat, test money<br>Waits sped up</div></div>
<div class="view"><div class="cam" id="{name}-cam"><video id="{name}-film" class="clip" src="assets/footage/{name}.mp4" data-start="0" data-duration="{seconds:g}" data-track-index="0" muted playsinline></video></div></div>''', js + extra)

# 1. The idea: things people already buy by the sachet, then AI.
goods = ['Water', 'Milk', 'Coffee', 'Soap', 'AI?']
strip = ''.join(f'<div class="good display{" ai" if g == "AI?" else ""}" id="good-{i}">{g}</div>' for i, g in enumerate(goods))
scene('hook', '''
.line{position:absolute;left:110px;top:240px;width:1180px;font-size:142px;line-height:1.02}
.goods{position:absolute;right:130px;top:12px;width:430px}
.good{height:196px;margin-bottom:19px;border-radius:32px;background:#17181F;border:2px solid rgba(237,238,247,.2);display:grid;place-items:center;font-size:72px}
.good.ai{background:#38BDF8;border-color:#38BDF8;color:#09090F}
.flood{position:absolute;left:0;top:0;width:1920px;height:1080px;background:#38BDF8;z-index:4}
''', f'''<div class="line display" id="hook-a">In Nigeria, you can buy small, by the sachet.</div>
<div class="line display" id="hook-b">So why is AI sold by the month?</div><div class="goods">{strip}</div><div class="flood" id="hook-flood" data-layout-ignore></div>''', '''
      tl.fromTo("#hook-a",{opacity:1},{opacity:0,duration:.18,ease:"power2.in"},2.9);
      [0,1,2,3].forEach(i=>tl.fromTo("#good-"+i,{y:-1100},{y:0,duration:.5,ease:"power4.out"},.1+(3-i)*.28));
      tl.fromTo("#good-4",{y:-1200,opacity:0},{y:0,opacity:1,duration:.5,ease:"back.out(1.2)"},3.15);
      tl.fromTo("#hook-b",{opacity:0},{opacity:1,duration:.2,ease:"power2.out"},3.15);
      tl.fromTo("#hook-flood",{clipPath:"inset(872px 130px 12px 1360px round 32px)",opacity:0},{opacity:1,duration:.05},5.55);
      tl.to("#hook-flood",{clipPath:"inset(0px 0px 0px 0px round 0px)",duration:.42,ease:"power3.inOut"},5.55);
      tl.to("#hook-flood",{backgroundColor:"#09090F",duration:.3,ease:"power2.in"},5.67);''')

# 2 to 4. The recording: one session on the live site, 26 December 2026. See docs/EVIDENCE.md.
footage('open', 7.3, [(0, 'This is Sachet'), (1.6, 'Put down a small deposit'), (5.1, 'It is locked on Stellar')])
footage('chat', 16.8, [(0, 'Ask anything'), (5.2, 'Pay for each piece as it arrives'), (10.6, 'See what each payment bought'), (14.2, 'Stop whenever you like')], '''
      tl.fromTo("#chat-cam",{scale:1},{scale:1.4,duration:.7,ease:"power2.inOut"},5.3);
      tl.to("#chat-cam",{scale:1,duration:.7,ease:"power2.inOut"},9.3);''')
footage('bill', 7, [(0, 'Your change comes back'), (2.0, 'Your own browser checks the bill')])

# 5. Where to look that session up.
scene('proof', '''
.head{position:absolute;left:110px;top:120px;font-size:98px;line-height:1.05;width:1640px}
.row{position:absolute;left:110px;top:440px;font-size:42px;font-weight:500;line-height:1.3}
.num{font-size:112px;line-height:1.15;color:#38BDF8}
.tx{position:absolute;left:110px;top:790px;font-size:38px;line-height:1.45;font-weight:500;width:1700px}''', '''
<div class="head display" id="pr-h">That was a real chat. Anyone can look it up on Stellar’s test network</div>
<div class="row" id="pr-1">Paid for one answer<div class="num display">0.00382 XLM</div></div>
<div class="row" id="pr-2" style="left:1000px">Came back<div class="num display">0.99618 XLM</div></div>
<div class="tx" id="pr-3">Closing transaction 331b6cea…1f3f043c<br>Test money only. Recorded on 26 December 2026.</div>''', '''
      tl.fromTo("#pr-h",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:.6,ease:"power3.out"},.05);
      tl.fromTo("#pr-1",{opacity:0,y:20},{opacity:1,y:0,duration:.25},1.0);
      tl.fromTo("#pr-2",{opacity:0,y:20},{opacity:1,y:0,duration:.25},1.8);
      tl.fromTo("#pr-3",{opacity:0},{opacity:1,duration:.25},2.4);''')

# 6. End card.
scene('end', '''
.endpack{position:absolute;left:460px;top:150px;width:1000px;height:560px;border-radius:48px;background:#11212C;border:2px solid rgba(56,189,248,.45);display:grid;place-content:center;text-align:center}
.mark{font-size:230px;line-height:1}
.tag{font-size:54px;line-height:1.2;margin-top:24px;font-weight:500}
.repo{position:absolute;left:0;width:1920px;top:800px;text-align:center;font-size:60px;color:#38BDF8}''', '''
<div class="endpack" id="end-pack"><div class="mark display">Sachet</div><div class="tag">AI for the days you need it</div></div><div class="repo display" id="end-repo">github.com/mallison031/sachet</div>''', '''
      tl.fromTo("#end-pack",{y:-900},{y:0,duration:.7,ease:"back.out(1.1)"},0);
      tl.fromTo("#end-repo",{opacity:0},{opacity:1,duration:.2},.8);''')

scenes = [('hook', 6), ('open', 7.3), ('chat', 16.8), ('bill', 7), ('proof', 7), ('end', 3.9)]
hosts, starts, t = '', {}, 0
for n, d in scenes:
    starts[n] = t
    hosts += f'<div id="{n}" data-composition-id="{n}" data-composition-src="compositions/{n}.html" data-start="{t:g}" data-duration="{d:g}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>\n'
    t = round(t + d, 3)
# What the voice says and when. The same words are on screen, so the film works without sound.
LINES = [(at + starts[n], words) for n, at, words in [
    ('hook', .25, 'In Nigeria, you can buy small, by the sachet.'), ('hook', 3.2, 'So why is AI sold by the month?'),
    ('open', .2, 'This is Sachet.'), ('open', 1.7, 'Put down a small deposit.'), ('open', 5.2, 'It is locked on Stellar.'),
    ('chat', .3, 'Ask anything.'), ('chat', 5.3, 'Pay for each piece, as it arrives.'), ('chat', 11.3, 'See what each payment bought.'), ('chat', 14.9, 'Stop whenever you like.'),
    ('bill', .1, 'Your change comes back.'), ('bill', 2.1, 'Your own browser checks the bill.'),
    ('proof', .3, 'That was a real chat.'), ('proof', 1.9, "Anyone can look it up, on Stellar's test network."),
    ('end', .7, 'Sachet. AI for the days you need it.')]]
# Clicks land where the recording clicks. The nine payments arrived over about 3.3 seconds, so their pops are evenly spaced.
CUES = [('pop', 3.15), ('whoosh', 5.5), ('click', starts['open'] + 4.89)]
CUES += [('click', starts['chat'] + a) for a in (2.32, 4.19, 11.04, 14.62)]
CUES += [('pop', starts['chat'] + 5.28 + i * .41) for i in range(9)]
CUES += [('whoosh', starts['proof'] - .1), ('whoosh', starts['end'])]
LENGTH = t
audio = f'<audio id="sound" src="assets/sound.m4a" data-start="0" data-duration="{t:g}" data-track-index="2" data-volume="1"></audio>\n'
(here / 'index.html').write_text(f'''<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=1920, height=1080" />
<title>Sachet demo</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@500;700&family=Space+Grotesk:wght@500;700&display=block" rel="stylesheet" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
@font-face{{font-family:'Archivo Variable';src:url('assets/fonts/archivo.woff2') format('woff2');font-weight:100 900;font-stretch:62% 125%}}
*{{box-sizing:border-box}}
body{{margin:0;width:1920px;height:1080px;overflow:hidden;background:#09090F}}
{STYLE}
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
