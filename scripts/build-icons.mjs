import {writeFile} from 'node:fs/promises';
import {deflateSync} from 'node:zlib';
import {crc32} from '../png.mjs';
function color(x,y){
  // Original AssetInspector frame mark rendered on a padded dark square.
  if(x>=-1&&x<=41&&y>=-1&&y<=41){
    const dx=Math.abs(x-20),dy=Math.abs(y-20);
    const rounded=(dx<=18&&dy<=18)&&(dx<=13||dy<=13||(dx-13)**2+(dy-13)**2<=25);
    if(rounded){
      const cross=(x>=16&&x<=24&&y>=16&&y<=24);
      if(cross)return [143,185,239];
      const stroke=(Math.abs(x-9)<1.1||Math.abs(x-31)<1.1)&&(y>=9&&y<=15||y>=25&&y<=31)||
        (Math.abs(y-9)<1.1||Math.abs(y-31)<1.1)&&(x>=9&&x<=15||x>=25&&x<=31);
      if(stroke)return [169,199,235];
      return [25,38,56];
    }
  }
  return [13,17,26];
}
function chunk(type,payload){
  const n=Buffer.alloc(4),crc=Buffer.alloc(4),data=Buffer.concat([Buffer.from(type),payload]);
  n.writeUInt32BE(payload.length);crc.writeUInt32BE(crc32(data));return Buffer.concat([n,data,crc]);
}
for(const size of [192,512]){
  const raw=Buffer.alloc((3*size+1)*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)raw.set(color(x/size*56-8,y/size*56-8),y*(3*size+1)+1+x*3);
  const h=Buffer.alloc(13);h.writeUInt32BE(size);h.writeUInt32BE(size,4);h[8]=8;h[9]=2;
  await writeFile(new URL(`../assets/install-${size}.png`,import.meta.url),Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',h),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))]));
}
