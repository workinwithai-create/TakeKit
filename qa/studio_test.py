"""Run against a disposable local build with Playwright and fresh browser contexts."""
import asyncio, sys
from playwright.async_api import async_playwright

async def check(engine, url):
    browser = await engine.launch()
    context = await browser.new_context(viewport={'width':1360,'height':960})
    page = await context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    await page.add_init_script("""window.micRequests=0;
      navigator.mediaDevices.getUserMedia=()=>{micRequests++;throw new Error('unexpected mic')};""")
    await page.goto(url)
    await page.wait_for_function("window.__takekit?.ready()")
    assert not await page.is_visible('#recHud')
    await page.click('#play')
    await page.wait_for_function('__takekit.playing()')
    await page.click('#play')
    await page.click('[data-seek="16"]')
    assert await page.evaluate('__takekit.cue()') == 16
    await page.click('[aria-label="Mute Bass"]')
    assert await page.evaluate('__takekit.state.mutes.bass')
    await page.click('#grid a')
    await page.wait_for_function('window.__takekit?.takes().length===4')
    assert await page.evaluate('micRequests') == 0
    choices = await page.evaluate("""()=>__takekit.comps().voice.choice.map(id=>__takekit.takes().findIndex(t=>t.id===id)+1)""")
    print(engine.name, 'picks',choices)
    assert len(choices)==8 and all(t and t!=bad for t,bad in zip(choices,[3,1,2,4,1,3,2,4]))
    await page.click('#abA')
    assert await page.evaluate('__takekit.state.listen') == 'best'
    await page.click('#abB')
    await page.focus('.cell[data-seg="1"]')
    await page.keyboard.press('Enter')
    assert await page.evaluate('!!__takekit.state.locks.voice[1]')
    for width in [320,390,768,1360]:
        await page.set_viewport_size({'width':width,'height':910})
        for view in ['studio','song','inputs','lyrics','chain','mixer','export']:
            await page.click(f'.top [data-open="{view}"]')
            assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (engine.name,width,view)
    await page.click('nav [data-open="studio"]')
    await page.click('#context a')
    await page.wait_for_function("window.__takekit?.ready()")
    assert await page.evaluate('__takekit.takes().length===0 && __takekit.state.bars===64 && __takekit.state.mutes.bass')
    # A trailing one-bar
    # fragment after a full 7-bar import should be preserved separately.
    await page.evaluate("""async()=>{
      const f=__takekit;
      f.setSetting('bars',7);
      const input=await (await fetch('demo.wav')).arrayBuffer();
      const view=new DataView(input);
      const length=44+Math.round(8*240/92*48000)*2;
      view.setUint32(4,length-8,true); view.setUint32(40,length-44,true);
      await f.importFiles([new File([input.slice(0,length)],'fragment.wav')]);
    }""")
    assert await page.evaluate('__takekit.takes().length===2 && __takekit.takes()[1].sung[1]===1')
    assert not errors,errors
    print(engine.name,'PASS')
    await browser.close()

async def main():
    async with async_playwright() as p:
        for engine in [p.chromium,p.webkit]:
            await check(engine,sys.argv[1])

asyncio.run(main())
