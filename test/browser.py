"""Actual Chromium integration, optional repository screenshot capture."""
from argparse import ArgumentParser
from base64 import b64decode
import json
import os
from pathlib import Path
import struct
import subprocess
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright,expect

ROOT=Path(__file__).resolve().parents[1]
PARSER=ArgumentParser()
PARSER.add_argument('--screenshots',action='store_true')
ARGS=PARSER.parse_args()

def create_fixture(page,fmt,w,h,kind):
    data=page.evaluate("""([fmt,w,h,kind])=>{
      const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
      if(kind==='full'){x.fillStyle='#336ba2';x.fillRect(0,0,w,h);}
      if(kind==='partial'){x.fillStyle='#ff9933';x.fillRect(2,3,1,1);x.fillStyle='rgba(20,90,150,.5)';x.fillRect(3,3,1,1);}
      if(kind==='binary'){x.fillStyle='#4db5c8';x.fillRect(2,1,4,3);}
      return c.toDataURL('image/'+fmt,.96);
    }""",[fmt,w,h,kind])
    return b64decode(data.split(',',1)[1])

def set_count(page,n):expect(page.locator('#metric-total')).to_have_text(str(n))
def download(page,id):
    with page.expect_download() as e:page.locator('#'+id).click()
    item=e.value
    assert item.failure() is None
    return item.suggested_filename,item.path().read_bytes()

def monitor(page,origin):
    errors=[];web=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('console',lambda msg:errors.append(msg.text) if msg.type=='error' else None)
    def request(req):
        url=urlparse(req.url)
        if url.scheme in ('http','https'):
            web.append(req.url)
            assert url.netloc==urlparse(origin).netloc and req.method in ('GET','HEAD')
    page.on('request',request)
    return errors,web

def desktop(browser,url):
    context=browser.new_context(viewport={'width':1440,'height':1000},locale='en-US',accept_downloads=True)
    page=context.new_page();errors,web=monitor(page,url)
    page.goto(url);set_count(page,6)
    expect(page.locator('#detail-name')).to_have_text('Dock_panel.png')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
    if ARGS.screenshots:
        page.screenshot(path=ROOT/'docs/desktop.png',full_page=True,animations='disabled')
        _,demo_output=download(page,'export-sheet')
        (ROOT/'docs/contact-sheet.png').write_bytes(demo_output)
    png=create_fixture(page,'png',8,8,'partial')
    jpeg=create_fixture(page,'jpeg',9,7,'full')
    webp=create_fixture(page,'webp',10,6,'binary')
    with page.expect_file_chooser() as picker:page.get_by_role('button',name='Add images').click()
    picker.value.set_files([
      {'name':'Partial.png','mimeType':'image/png','buffer':png},
      {'name':'Opaque.jpg','mimeType':'image/jpeg','buffer':jpeg},
      {'name':'Binary.webp','mimeType':'image/webp','buffer':webp},
      {'name':'fake.png','mimeType':'image/png','buffer':b'not an image file'},
    ])
    set_count(page,3)
    expect(page.locator('#status')).to_contain_text('Skipped: 1')
    expect(page.locator('#metric-alpha')).to_have_text('2')
    expect(page.locator('#metric-npot')).to_have_text('2')
    expect(page.locator('#detail-name')).to_have_text('Partial.png')
    expect(page.locator('#detail-box')).to_have_text('2, 3 / 2 × 1')
    expect(page.locator('#detail-coverage')).to_have_text('3.13%')
    name,report=download(page,'export-json')
    assert name=='assetinspector-report.json'
    data=json.loads(report);a,b,c=data['assets']
    assert [i['format'] for i in [a,b,c]]==['PNG','JPEG','WebP']
    assert (a['opaquePixels'],a['partialAlphaPixels'],a['transparentPixels'])==(1,1,62)
    assert a['bounds']=={'x':2,'y':3,'width':2,'height':1}
    assert b['alpha']=='opaque' and b['width']==9 and b['height']==7 and b['touchesEdge']
    assert c['alpha']=='cutout' and c['width']==10 and c['height']==6 and c['visiblePixels']==12
    page.locator('#tag').fill('Review / Проверка')
    page.locator('#show-bounds').uncheck()
    expect(page.locator('#tag')).to_have_value('Review / Проверка')
    page.get_by_role('button',name='Save',exact=True).click()
    page.locator('#tag-filter').select_option(value='tag:Review / Проверка')
    expect(page.locator('#visible-count')).to_have_text('1')
    page.locator('#tag-filter').select_option('all')
    page.locator('#alpha').select_option('any')
    page.locator('#geometry').select_option('npot')
    expect(page.locator('#visible-count')).to_have_text('1')
    page.get_by_role('button',name='Deselect',exact=True).click()
    page.get_by_role('button',name='Select visible',exact=True).click()
    _,raw=download(page,'export-json');assert [i['name'] for i in json.loads(raw)['assets']]==['Binary.webp']
    page.locator('#geometry').select_option('all')
    page.locator('#alpha').select_option('all')
    page.locator('#query').fill('ПРОВЕРКА')
    expect(page.locator('#visible-count')).to_have_text('1')
    page.get_by_role('button',name='Select visible',exact=True).click()
    expect(page.locator('#selection-total')).to_contain_text('2 selected')
    page.locator('#query').fill('')
    page.get_by_role('button',name='Select visible',exact=True).click()
    name,raw=download(page,'export-sheet')
    assert name=='assetinspector-contact.png' and raw[:8]==b'\x89PNG\r\n\x1a\n'
    assert struct.unpack('>II',raw[16:24])==(508,522)
    # Decode the downloaded visual index in the browser, checking both geometry and visible imagery.
    from base64 import b64encode
    verify=page.evaluate("""async payload=>{
      const bytes=Uint8Array.from(atob(payload),c=>c.charCodeAt(0)), img=await createImageBitmap(new Blob([bytes],{type:'image/png'}));
      const c=document.createElement('canvas');c.width=img.width;c.height=img.height;
      const x=c.getContext('2d');x.drawImage(img,0,0);img.close();
      const p=x.getImageData(264,90,224,137).data;
      return [...p].some((v,i)=>i%4===0&&v>=45&&v<=58&&p[i+1]>=100&&p[i+1]<=115&&p[i+2]>=153&&p[i+2]<=172&&p[i+3]===255);
    }""",b64encode(raw).decode())
    assert verify
    # Offline shell is an explicit opt-in, with a precise own-app allowlist.
    assert page.evaluate('caches.keys()')==[]
    page.get_by_role('button',name='Save offline').click()
    expect(page.get_by_role('button',name='Available offline')).to_be_disabled()
    page.wait_for_function('() => Boolean(navigator.serviceWorker.controller)')
    filenames=page.evaluate("""async()=>{
      const scope=(await navigator.serviceWorker.getRegistration()).scope;
      const name=(await caches.keys()).find(n=>n.startsWith('assetinspector / '+scope));
      return (await (await caches.open(name)).keys()).map(q=>q.url.slice(scope.length)).sort();
    }""")
    assert set(filenames)=={'index.html','style.css','app.mjs','core.mjs','png.mjs','limits.mjs','demo.mjs','i18n.mjs','manifest.webmanifest','assets/icon.svg','assets/install-192.png','assets/install-512.png'}
    context.set_offline(True)
    blank=create_fixture(page,'png',3,5,'empty')
    page.locator('#files').set_input_files({'name':'Empty.png','mimeType':'image/png','buffer':blank})
    set_count(page,4)
    page.get_by_role('button',name='Inspect Empty.png').click()
    expect(page.locator('#detail-alpha')).to_have_text('Clear')
    expect(page.locator('#detail-box')).to_have_text('—')
    expect(page.locator('#preview-empty')).to_be_visible()
    page.get_by_role('button',name='Remove from library').click();set_count(page,3)
    page.on('dialog',lambda dialog:dialog.accept())
    page.get_by_role('button',name='Clear all').click();set_count(page,0)
    assert page.locator('#export-json').is_disabled()
    page.reload();set_count(page,6)
    expect(page.locator('#detail-name')).to_have_text('Dock_panel.png')
    assert not errors,errors
    assert not any('Partial.png' in u for u in web)
    context.close()
    print('PASS desktop: real PNG/JPEG/WebP batch + invalid file, pixel alpha/bounds, tags/filters, selection, JSON and contact sheet, offline import and reload')

def mobile(browser,url):
    context=browser.new_context(viewport={'width':390,'height':844},locale='ru-RU',is_mobile=True,has_touch=True,device_scale_factor=1,reduced_motion='reduce')
    page=context.new_page();errors,_=monitor(page,url)
    page.goto(url);set_count(page,6)
    expect(page.locator('html')).to_have_attribute('lang','ru')
    if ARGS.screenshots:page.screenshot(path=ROOT/'docs/mobile.png',full_page=True,animations='disabled')
    for w in [320,360,390]:
        page.set_viewport_size({'width':w,'height':844})
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),w
    page.get_by_role('button',name='Проверить Steel_tile.png').tap()
    expect(page.locator('#detail-name')).to_have_text('Steel_tile.png')
    expect(page.locator('#detail-pot')).to_have_text('Да')
    page.locator('#tag').fill('мой тег')
    page.get_by_role('button',name='Переключить на английский').tap()
    expect(page.locator('#tag')).to_have_value('мой тег')
    expect(page.get_by_role('heading',name='Know every asset.')).to_be_visible()
    page.reload();set_count(page,6)
    expect(page.locator('html')).to_have_attribute('lang','en')
    page.get_by_role('button',name='Switch to Russian').tap()
    expect(page.get_by_role('heading',name='Порядок в ассетах.')).to_be_visible()
    assert not errors,errors
    context.close()
    print('PASS mobile: 320/360/390 widths, touch inspect, localized RU/EN and language preference')

def main():
    with subprocess.Popen(['node','server.mjs'],cwd=ROOT,env={**os.environ,'PORT':'0','BASE_PATH':'/apps/assetinspector/'},stdout=subprocess.PIPE,text=True) as server:
        try:
            url=server.stdout.readline().strip().split(' · ',1)[1]
            with sync_playwright() as pw:
                options={'executable_path':os.environ['CHROMIUM']} if os.getenv('CHROMIUM') else {}
                browser=pw.chromium.launch(**options)
                desktop(browser,url);mobile(browser,url);browser.close()
        finally:server.terminate()
if __name__=='__main__':main()
