"""Deterministically build the iPad app, hash-pinned loader and icon routes."""
from pathlib import Path
import base64, hashlib, json, re, shutil
BASE=Path(__file__).resolve().parent
SRC=BASE/'src';LIB=SRC/'lib';PUB=BASE/'public';DEPLOY=BASE/'deployment'
libs=['date-utils.js','calendar-parser.js','subject-filter.js','analysis-utils.js','analysis-ui.js','completion-bridge.js','api-client.js','calendar-ui.js','storage-coordinator.js','motion.js','glass-nav.js','date-picker.js','subject-picker.js','global-motion.js','ui-feedback.js','tutorial-website.js']
library='\n'.join((LIB/name).read_text(encoding='utf-8') for name in libs)
icon128=(SRC/'assets/icon128-optimized.png').read_bytes();icon180=(SRC/'assets/apple-touch-icon.png').read_bytes()
html=(SRC/'index.html').read_text(encoding='utf-8')
parts={'/*__STYLE__*/':'\n'.join((SRC/name).read_text(encoding='utf-8') for name in ['style.css','ui-motion.css','subject-cards.css','website-motion.css','plugin-layout.css','tutorial.css']),
       '/*__LIBRARIES__*/':library,
       '/*__TRUSTED_ORIGINS__*/':json.dumps(json.loads((SRC/'origin-config.json').read_text()),ensure_ascii=True),
       '/*__APP__*/':(SRC/'app.js').read_text(encoding='utf-8')}
for placeholder,text in parts.items():
 assert html.count(placeholder)==1
 if placeholder!='/*__STYLE__*/':assert '</script' not in text.lower()
 html=html.replace(placeholder,text)
assert html.count('/*__ICON128__*/')==2
html=html.replace('/*__ICON128__*/',base64.b64encode(icon128).decode('ascii'))
assert 'BETTERSMS_IPAD_CAPTURE' not in html and 'id="import-file"' not in html
PUB.mkdir(exist_ok=True);DEPLOY.mkdir(exist_ok=True);(DEPLOY/'api').mkdir(exist_ok=True)
payload=html.encode('utf-8');digest=hashlib.sha256(payload).hexdigest();(PUB/'index.html').write_bytes(payload)
(PUB/'favicon.png').write_bytes(icon128);(PUB/'apple-touch-icon.png').write_bytes(icon180)
loader=(SRC/'bootstrap.html').read_text(encoding='utf-8')
for placeholder,value in {'/*__ORIGINS__*/':parts['/*__TRUSTED_ORIGINS__*/'], '/*__SHA256__*/':digest, '/*__LENGTH__*/':str(len(payload))}.items():
 assert loader.count(placeholder)==1;loader=loader.replace(placeholder,value)
(PUB/'bootstrap-test.html').write_text(loader,encoding='utf-8');(DEPLOY/'index.html').write_text(loader,encoding='utf-8')
shutil.copyfile(BASE/'api/school.js',DEPLOY/'api/school.js')
config=json.loads((SRC/'deploy-config.json').read_text(encoding='utf-8'));file_id=config['payloadDriveId']
assert re.fullmatch(r'[A-Za-z0-9_-]{15,100}',file_id)
assert not file_id.startswith('PENDING_'), 'Assign the public payload ID before building.'
favicon_id=config['faviconDriveId'];apple_id=config['appleIconDriveId']
assert all(re.fullmatch(r'[A-Za-z0-9_-]{15,100}',i) for i in [favicon_id,apple_id])
vercel={'version':2,'rewrites':[
 {'source':'/_static-v2','destination':f'https://drive.usercontent.google.com/download?id={file_id}&export=download'},
 {'source':'/favicon.png','destination':f'https://drive.usercontent.google.com/download?id={favicon_id}&export=download'},
 {'source':'/apple-touch-icon.png','destination':f'https://drive.usercontent.google.com/download?id={apple_id}&export=download'}],
 'headers':[{'source':'/(.*)','headers':[{'key':'Referrer-Policy','value':'no-referrer'},{'key':'X-Content-Type-Options','value':'nosniff'}]}]}
(DEPLOY/'vercel.json').write_text(json.dumps(vercel,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
print(f'Built iPad site: {len(payload)} bytes; SHA-256 {digest}.')
print('Built hash-pinned loader, fixed-endpoint function and extension-matched icon routes.')
