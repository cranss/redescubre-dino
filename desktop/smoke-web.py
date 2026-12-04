# Smoke: open web/index.html from file:// (no server) in headless Chrome, screenshot intro/title/stage 1.
import sys, json, time
from playwright.sync_api import sync_playwright
web, out = sys.argv[1], sys.argv[2]
errs, logs = [], []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True,
        args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_page(viewport={'width': 1366, 'height': 768})
    pg.on('console', lambda m: (logs.append(f'[{m.type}] {m.text}'), m.type == 'error' and errs.append(m.text)))
    pg.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
    pg.on('requestfailed', lambda r: errs.append('reqfail: ' + r.url[:120] + ' ' + str(r.failure)))
    pg.goto('file://' + web + '/index.html')
    pg.wait_for_selector('[data-act="intro-continue"]', timeout=60000)
    time.sleep(2); pg.screenshot(path=f'{out}/web-1-intro.png')
    pg.click('[data-act="intro-continue"]'); time.sleep(3)
    pg.screenshot(path=f'{out}/web-2-title.png')
    scr = pg.evaluate('document.body.dataset.screen')
    pg.evaluate('window.__dino.skipToStage(0); window.__dino.setDemo && window.__dino.setDemo(true)')
    time.sleep(8); pg.screenshot(path=f'{out}/web-3-stage1.png')
    st = pg.evaluate('(()=>{const s=window.__dino.state; return JSON.stringify({screen:document.body.dataset.screen, mode:s.mode, eats:s.eats, stage:s.stageIndex ?? s.stageIdx})})()')
    b.close()
open(f'{out}/web-console.log', 'w').write('\n'.join(logs + ['--- errors ---'] + errs))
print('title-screen:', scr, 'state:', st); print('errors:', len(errs)); [print(' ', e) for e in errs[:20]]
