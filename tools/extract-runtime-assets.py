"""Rebuild native runtime assets from the US raw BIN, without changing the source.
Usage: python tools/extract-runtime-assets.py path/to/disc.bin
Requires ffmpeg on PATH only for the music conversion.
"""
import argparse, hashlib, json, shutil, struct, subprocess, tempfile, wave
from pathlib import Path

parser=argparse.ArgumentParser();parser.add_argument('image',type=Path);parser.add_argument('--skip-music',action='store_true');args=parser.parse_args()
root=Path(__file__).resolve().parent.parent;out=root/'assets';out.mkdir(exist_ok=True)
image=args.image.open('rb')
def read(lba,size):
    data=bytearray()
    for i in range((size+2047)//2048):
        image.seek((lba+i)*2352);sector=image.read(2352)
        if sector[:12]!=bytes.fromhex('00ffffffffffffffffffff00') or sector[15]!=2:raise ValueError('Expected raw Mode 2 data sector')
        data.extend(sector[24:2072])
    return bytes(data[:size])
files={}
def directory(lba,size,prefix=''):
    data=read(lba,size);p=0
    while p<len(data):
        length=data[p]
        if not length:p=(p//2048+1)*2048;continue
        record=data[p:p+length];p+=length;name=record[33:33+record[32]]
        if name in (b'\0',b'\1'):continue
        name=name.decode('ascii').split(';')[0];extent=struct.unpack_from('<I',record,2)[0];n=struct.unpack_from('<I',record,10)[0]
        if record[25]&2:directory(extent,n,prefix+name+'/')
        else:files[prefix+name]=(extent,n)
pvd=read(16,2048)
if pvd[1:6]!=b'CD001' or pvd[40:72].strip()!=b'COOLBOARDERS2':raise ValueError('Expected Cool Boarders 2 raw ISO9660 volume')
directory(struct.unpack_from('<I',pvd,158)[0],struct.unpack_from('<I',pvd,166)[0])
mapping={'as1.dat':'DATA/CRS/CRS_AS1.DAT','as1.fbd':'DATA/CRSFBD/AS1.FBD','rider.pmd':'DATA/CHR/FR/1P/FRM1.PMD','rider.fbd':'DATA/CHR/FR/FBD/FRM1_00.FBD','rider-animation.dat':'DATA/CHR/TOD_MAN0.DAT'}
manifest={}
for target,source in mapping.items():
    data=read(*files[source]);(out/target).write_bytes(data);manifest[target]={'source':source,'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
board=read(*files['DATA/CHR/BOARD.DAT']);offset=6508;clut=struct.unpack_from('<I',board,offset+8)[0];pixel=offset+8+clut;size=struct.unpack_from('<I',board,pixel)[0]
if struct.unpack_from('<II',board,offset)!=(0x10,9):raise ValueError('Expected 8-bit board TIM design')
data=struct.pack('<I8H',0x14246,768,495,256,1,512,0,64,64)+board[offset+20:offset+8+clut]+board[pixel+12:pixel+size]
(out/'board.fbd').write_bytes(data);manifest['board.fbd']={'source':'DATA/CHR/BOARD.DAT TIM at byte 6508','conversion':'FBD container; palette relocated to 768,495 and image to 512,0','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
exe=read(*files['SCUS_943.58'])[2048:];bank=read(*files['SOUND/CS/SEAS1.VB']);row=struct.unpack_from('<4I',exe,0x800478d0-0x80010000+59*16);offsets=struct.unpack_from('<'+'I'*(row[3]+1),exe,row[2]-0x80010000)
if offsets[-1]!=len(bank):raise ValueError('AS1 sound offset table does not match the bank')
effects=[];coefficients=[(0,0),(60,0),(115,-52),(98,-55),(122,-60)]
for sample in range(6):
    data=bank[offsets[sample]:offsets[sample+1]];pcm=[];old=older=0
    for p in range(0,len(data),16):
        block=data[p:p+16];shift=block[0]&15;predictor=block[0]>>4
        if predictor>4 or shift>12:raise ValueError('Unexpected sound block encoding')
        a,b=coefficients[predictor]
        for n in range(28):
            nibble=(block[2+n//2]>>((n&1)*4))&15
            if nibble&8:nibble-=16
            value=max(-32768,min(32767,((nibble<<12)>>shift)+((old*a+older*b+32)>>6)));pcm.append(value);older=old;old=value
        if block[1]&1:break
    name=f'effect-{sample}.wav'
    with wave.open(str(out/name),'wb') as wav:wav.setnchannels(1);wav.setsampwidth(2);wav.setframerate(16000);wav.writeframes(struct.pack('<'+'h'*len(pcm),*pcm))
    data=(out/name).read_bytes();manifest[name]={'source':f'SOUND/CS/SEAS1.VB sample {sample}','conversion':'SPU ADPCM to mono 16kHz PCM WAV','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()};effects.append({'id':sample,'source':'SOUND/CS/SEAS1.VB','start':offsets[sample],'end':offsets[sample+1],'rate':16000,'samples':len(pcm),'peak':max(abs(v) for v in pcm)})
(out/'effects.json').write_text(json.dumps(effects,indent=2)+'\n',encoding='utf-8')
if not args.skip_music:
    ffmpeg=shutil.which('ffmpeg')
    if not ffmpeg:raise RuntimeError('ffmpeg is required for music; use --skip-music to extract geometry only')
    with tempfile.TemporaryDirectory(prefix='cb2-audio-') as scratch:
        pcm=Path(scratch)/'track.pcm';image.seek(65949*2352);pcm.write_bytes(image.read((83707-65949)*2352))
        subprocess.run([ffmpeg,'-hide_banner','-loglevel','error','-y','-f','s16le','-ar','44100','-ac','2','-i',str(pcm),'-codec:a','libmp3lame','-b:a','128k',str(out/'music.mp3')],check=True)
if (out/'music.mp3').exists():
    data=(out/'music.mp3').read_bytes();manifest['music.mp3']={'source':'CUE audio track 02, sectors 65949..83706','conversion':'44.1kHz stereo PCM to 128kbps MP3','bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}
(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
print('Wrote',len(manifest),'runtime assets to',out)
