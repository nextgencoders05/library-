"""Rebuild the static browser modules from the editable sources."""
from pathlib import Path
import re
root=Path(__file__).resolve().parents[1]
dest=root/'assets'/'library-app'
shared=root/'supabase/functions/_shared'
for folder, target in [(root/'js',dest),(shared,dest/'receipt'),(shared/'qr',dest/'receipt'/'qr')]:
    target.mkdir(parents=True,exist_ok=True)
    for path in folder.glob('*.mjs'):
        if folder==shared and path.name=='domain.mjs':
            continue
        source=path.read_text().replace('../supabase/functions/_shared/','./receipt/')
        source=re.sub(r"""(['"])(\.[^'"]*?)\.mjs\1""",r'\1\2.js\1',source)
        if path.name=='slip.mjs':
            start=source.index("  if(typeof document==='undefined')")
            end=source.index('  if(globalThis.pdfMake)',start)
            source=source[:start]+source[end:]
        (target/path.with_suffix('.js').name).write_text(source)
    if folder==shared/'qr':
        (target/'LICENSE').write_bytes((folder/'LICENSE').read_bytes())
(dest/'receipt/FONT-LICENSE.txt').write_bytes((shared/'FONT-LICENSE.txt').read_bytes())
