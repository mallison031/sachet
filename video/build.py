"""Writes the demo film's HTML around recordings of the bill checker and one real chat. Run: python3 video/build.py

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

def footage(name, seconds, label, captions, extra='', style=''):
    """A recording, with a line of text above it. Each caption is (start, words)."""
    says = ''.join(f'<div class="say" id="{name}-say-{i}">{words}</div>' for i, (_, words) in enumerate(captions))
    js = ''
    for i, (start, _) in enumerate(captions):
        js += f'      tl.fromTo("#{name}-say-{i}",{{opacity:0,y:16}},{{opacity:1,y:0,duration:.25,ease:"power2.out"}},{start});\n'
        if i + 1 < len(captions):
            js += f'      tl.to("#{name}-say-{i}",{{opacity:0,duration:.12}},{captions[i + 1][0] - .14:.2f});\n'
    scene(name, style, f'''<div class="band">{says}<div class="label">{label}</div></div>
<div class="view"><div class="cam" id="{name}-cam"><video id="{name}-film" class="clip" src="assets/footage/{name}.mp4" data-start="0" data-duration="{seconds:g}" data-track-index="0" muted playsinline></video></div></div>''', js + extra)

# 1. The question.
scene('hook', '''
.line{position:absolute;left:110px;top:330px;width:1700px;font-size:168px;line-height:1.04}
#hook-b{color:#38BDF8}''', '''<div class="line display" id="hook-a">AI sellers count what you pay for.</div>
<div class="line display" id="hook-b">Who checks the count?</div>''', '''
      tl.fromTo("#hook-a",{y:0,opacity:1},{y:-40,opacity:0,duration:.2,ease:"power2.in"},2.15);
      tl.fromTo("#hook-b",{y:40,opacity:0},{y:0,opacity:1,duration:.3,ease:"power3.out"},2.3);''')

# 2 to 5. The bill checker, recorded on 27 December 2026 from the page built in this repo.
ZOOM = '#{0}-cam{{transform-origin:50% 0}}'
footage('pass', 4.9, 'Real bill<br>Stellar test network', [(0, 'Check a real bill'), (2.0, 'It matches Stellar’s record')], '''
      tl.fromTo("#pass-cam",{scale:1},{scale:1.3,duration:.6,ease:"power2.inOut"},1.95);''', ZOOM.format('pass'))
footage('forge', 5.2, 'The same bill<br>Forged on purpose', [(0, 'Now double every price'), (1.75, 'Your browser catches it')], '''
      tl.fromTo("#forge-cam",{scale:1},{scale:1.2,duration:.6,ease:"power2.inOut"},1.2);''', ZOOM.format('forge'))
footage('count', 5.4, 'Pretend seller<br>No payment made', [(0, 'A seller bills 12 characters for 10'), (3.0, 'The app stops paying')], '''
      tl.fromTo("#count-cam",{scale:1},{scale:1.35,duration:.6,ease:"power2.inOut"},.9);''', '#count-cam{transform-origin:50% 100%}')
footage('claim', 6, 'Real proof<br>Our own test seller', [(0, 'The seller signs every piece'), (2.05, 'So you hold proof anyone can check')], '''
      tl.fromTo("#claim-cam",{scale:1},{scale:1.4,duration:.6,ease:"power2.inOut"},2.0);''', ZOOM.format('claim'))

# 6 and 7. One paid chat on the live site, 27 December 2026. See docs/EVIDENCE.md.
REAL = 'Real chat, test money<br>Waits sped up'
footage('chat', 13, REAL, [(0, 'Put down a small deposit'), (3.0, 'Ask a question'), (7.7, 'Pay by the character, as it arrives')], '''
      tl.fromTo("#chat-cam",{scale:1},{scale:1.4,duration:.7,ease:"power2.inOut"},7.9);
      tl.to("#chat-cam",{scale:1,duration:.7,ease:"power2.inOut"},11.4);''')
footage('change', 8.5, REAL, [(0, 'Close when you are done'), (2.7, 'Your change comes back'), (5.4, 'Billed 337. Counted 337.')])

# 8. Where to look that session up.
scene('proof', '''
.head{position:absolute;left:110px;top:120px;font-size:98px;line-height:1.05;width:1640px}
.row{position:absolute;left:110px;top:440px;font-size:42px;font-weight:500;line-height:1.3}
.num{font-size:112px;line-height:1.15;color:#38BDF8}
.tx{position:absolute;left:110px;top:790px;font-size:38px;line-height:1.45;font-weight:500;width:1700px}''', '''
<div class="head display" id="pr-h">That was a real paid chat. Anyone can look it up on Stellar</div>
<div class="row" id="pr-1">Paid for one answer<div class="num display">0.0033425 XLM</div></div>
<div class="row" id="pr-2" style="left:1000px">Came back<div class="num display">0.9966575 XLM</div></div>
<div class="tx" id="pr-3">Closing transaction 8fb57490…957634f3<br>Test money only. Recorded on 27 December 2026.</div>''', '''
      tl.fromTo("#pr-h",{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0% 0 0)",duration:.6,ease:"power3.out"},.05);
      tl.fromTo("#pr-1",{opacity:0,y:20},{opacity:1,y:0,duration:.25},.7);
      tl.fromTo("#pr-2",{opacity:0,y:20},{opacity:1,y:0,duration:.25},1.2);
      tl.fromTo("#pr-3",{opacity:0},{opacity:1,duration:.25},1.7);''')

# 9. End card.
scene('end', '''
.endpack{position:absolute;left:360px;top:150px;width:1200px;height:560px;border-radius:48px;background:#11212C;border:2px solid rgba(56,189,248,.45);display:grid;place-content:center;text-align:center}
.mark{font-size:230px;line-height:1}
.tag{font-size:54px;line-height:1.2;margin-top:24px;font-weight:500}
.repo{position:absolute;left:0;width:1920px;top:800px;text-align:center;font-size:60px;color:#38BDF8}''', '''
<div class="endpack" id="end-pack"><div class="mark display">Sachet</div><div class="tag">A bill for AI that both sides sign</div></div><div class="repo display" id="end-repo">sachet-bill.vercel.app</div>''', '''
      tl.fromTo("#end-pack",{y:-900},{y:0,duration:.7,ease:"back.out(1.1)"},0);
      tl.fromTo("#end-repo",{opacity:0},{opacity:1,duration:.2},.8);''')

scenes = [('hook', 4), ('pass', 4.9), ('forge', 5.2), ('count', 5.4), ('claim', 6), ('chat', 13), ('change', 8.5), ('proof', 5.2), ('end', 4.2)]
hosts, starts, t = '', {}, 0
for n, d in scenes:
    starts[n] = t
    hosts += f'<div id="{n}" data-composition-id="{n}" data-composition-src="compositions/{n}.html" data-start="{t:g}" data-duration="{d:g}" data-track-index="1" data-track-kind="graphics" data-width="1920" data-height="1080"></div>\n'
    t = round(t + d, 3)
# What the voice says and when. The same words are on screen, so the film works without sound.
LINES = [(at + starts[n], words) for n, at, words in [
    ('hook', .15, 'AI sellers count what you pay for.'), ('hook', 2.35, 'Who checks the count?'),
    ('pass', .1, 'Check a real bill.'), ('pass', 2.1, "It matches Stellar's record."),
    ('forge', .1, 'Now double every price.'), ('forge', 2.0, 'Your browser catches it.'),
    ('count', .1, 'A seller bills twelve characters for ten.'), ('count', 3.1, 'The app stops paying.'),
    ('claim', .1, 'The seller signs every piece.'), ('claim', 2.15, 'So you hold proof that anyone can check.'),
    ('chat', .1, 'Put down a small deposit.'), ('chat', 3.1, 'Ask a question.'), ('chat', 7.8, 'Pay by the character, as it arrives.'),
    ('change', .1, 'Close when you are done.'), ('change', 2.8, 'Your change comes back.'), ('change', 4.9, 'Billed 337. Counted 337.'),
    ('proof', .6, 'That was a real paid chat. Anyone can look it up on Stellar.'),
    ('end', .7, 'Sachet. A bill for AI that both sides sign.')]]
# Clicks land where the recording clicks. The six payments arrived over about 2.7 seconds, so their pops are evenly spaced.
CUES = [('click', starts[n] + a) for n, a in [('pass', .78), ('forge', .8), ('count', .78), ('claim', .8), ('chat', .43), ('chat', 6.4), ('change', .79)]]
CUES += [('pop', starts['chat'] + 8.04 + i * .54) for i in range(6)]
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
