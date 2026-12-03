import argparse, hashlib, json, struct
from pathlib import Path

parser = argparse.ArgumentParser(description='Read-only raw PS1 ISO9660 inventory and selected extraction')
parser.add_argument('image', type=Path)
parser.add_argument('--out', type=Path, default=Path('outputs/analysis'))
args = parser.parse_args()
args.out.mkdir(parents=True, exist_ok=True)
f = args.image.open('rb')
def sector(lba):
    f.seek(lba * 2352)
    raw = f.read(2352)
    if raw[:12] != bytes.fromhex('00ffffffffffffffffffff00'):
        raise ValueError(f'Invalid raw sector {lba}')
    return raw[24:2072] if raw[15] == 2 else raw[16:2064]
def read(lba, size):
    return b''.join(sector(lba+i) for i in range((size+2047)//2048))[:size]
pvd = sector(16)
assert pvd[1:6] == b'CD001'
files=[]
def walk(lba, size, prefix=''):
    data=read(lba,size); pos=0
    while pos<len(data):
        length=data[pos]
        if not length:
            pos=(pos//2048+1)*2048; continue
        rec=data[pos:pos+length]; pos+=length
        name=rec[33:33+rec[32]]
        if name in (b'\x00',b'\x01'): continue
        name=name.decode('ascii').split(';')[0]
        extent=struct.unpack_from('<I',rec,2)[0]; size2=struct.unpack_from('<I',rec,10)[0]
        path=prefix+name
        if rec[25]&2: walk(extent,size2,path+'/')
        else:
            try:
                content=read(extent,min(size2,2048))
                error=None
            except ValueError as exc:
                content=b''; error=str(exc)
            item=dict(path=path,lba=extent,size=size2,header_hex=content[:32].hex())
            if error: item['read_error']=error
            files.append(item)
            if name=='SYSTEM.CNF' or content.startswith(b'PS-X EXE'):
                content=read(extent,size2)
                item['sha256']=hashlib.sha256(content).hexdigest()
                target=args.out/path; target.parent.mkdir(parents=True,exist_ok=True); target.write_bytes(content)
                if content.startswith(b'PS-X EXE'):
                    item['executable']=dict(zip(['initial_pc','initial_gp','load_address','load_size'],[hex(x) for x in struct.unpack_from('<4I',content,16)]))
                    item['strings']=[s.decode('ascii') for s in __import__('re').findall(rb'[ -~]{8,}',content)][:250]
report=dict(image=str(args.image),image_bytes=args.image.stat().st_size,volume=pvd[40:72].decode('ascii').strip(),files=files)
walk(struct.unpack_from('<I',pvd,158)[0],struct.unpack_from('<I',pvd,166)[0])
(args.out/'inventory.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
print(json.dumps({k:v for k,v in report.items() if k!='files'},indent=2))
for x in files: print(f"{x['lba']:7} {x['size']:10} {x['path']}" )
