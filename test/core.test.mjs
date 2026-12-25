import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {LIMITS,inspectFile,checkDecodedDimensions,analysePixels,summary,filterAssets,safeName,cleanTag,contactLayout,makeReport,isPot} from '../core.mjs';
import {crc32} from '../png.mjs';

function png(w,h,extra=[]){
 const chunk=(tag,body)=>{const a=Buffer.alloc(4),b=Buffer.alloc(4),data=Buffer.concat([Buffer.from(tag),body]);a.writeUInt32BE(body.length);b.writeUInt32BE(crc32(data));return Buffer.concat([a,data,b]);};
 const header=Buffer.alloc(13);header.writeUInt32BE(w);header.writeUInt32BE(h,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...extra.map(([a,b])=>chunk(a,b)),chunk('IDAT',deflateSync(Buffer.alloc(10))),chunk('IEND',Buffer.alloc(0))]);
}
function jpeg(w,h,marker=0xc0){
 const head=Buffer.from([255,216,255,marker,0,17,8,h>>8,h&255,w>>8,w&255,3,1,17,0,2,17,1,3,17,1]);
 return Buffer.concat([head,Buffer.from([255,218,0,12,3,1,0,2,0,3,0,0,63,0,0,255,217])]);
}
function riff(chunks){
 const parts=chunks.map(([tag,bytes])=>{const n=Buffer.alloc(4);n.writeUInt32LE(bytes.length);return Buffer.concat([Buffer.from(tag),n,bytes,Buffer.alloc(bytes.length&1)]);});
 const n=Buffer.alloc(4);n.writeUInt32LE(4+parts.reduce((sum,p)=>sum+p.length,0));
 return Buffer.concat([Buffer.from('RIFF'),n,Buffer.from('WEBP'),...parts]);
}
function vp8l(w,h){const data=Buffer.alloc(5);data[0]=0x2f;data.writeUInt32LE(((h-1)<<14)|(w-1),1);return data;}

test('PNG header geometry, CRC, size and APNG checks',()=>{
 assert.deepEqual(inspectFile(png(7,5)),{format:'PNG',mime:'image/png',width:7,height:5});
 assert.throws(()=>inspectFile(png(4096,4096)),/pixels/);
 assert.throws(()=>inspectFile(png(5000,1)),/width/);
 assert.throws(()=>inspectFile(png(4,4,[['acTL',Buffer.alloc(8)]])),/Animated PNG/);
 const broken=png(4,4);broken[19]^=1;assert.throws(()=>inspectFile(broken),/damaged data/);
});
test('JPEG marker parser reads baseline and progressive dimensions, rejects invalid lengths and oversized headers',()=>{
 assert.deepEqual(inspectFile(jpeg(240,128)),{format:'JPEG',mime:'image/jpeg',width:240,height:128});
 assert.equal(inspectFile(jpeg(180,120,0xc2)).height,120);
 assert.throws(()=>inspectFile(jpeg(5,5,0xc3)),/unsupported/);
 assert.throws(()=>inspectFile(jpeg(5000,5)),/width/);
 assert.throws(()=>inspectFile(jpeg(5,5).subarray(0,-1)),/incomplete/);
});
test('WebP lossless and lossy frame headers, extended dimensions, animations',()=>{
 assert.deepEqual(inspectFile(riff([['VP8L',vp8l(64,31)]])),{format:'WebP',mime:'image/webp',width:64,height:31});
 const lossy=Buffer.from([0,0,0,157,1,42,128,0,64,0]);assert.equal(inspectFile(riff([['VP8 ',lossy]])).width,128);
 const ext=Buffer.alloc(10);ext[4]=63;ext[7]=30;
 assert.equal(inspectFile(riff([['VP8X',ext],['VP8L',vp8l(64,31)]])).height,31);
 ext[0]=2;assert.throws(()=>inspectFile(riff([['VP8X',ext],['VP8L',vp8l(64,31)]])),/Animated/);
 ext[0]=0;assert.throws(()=>inspectFile(riff([['VP8X',ext],['VP8L',vp8l(3,3)]])),/Inconsistent/);
 assert.throws(()=>inspectFile(riff([['VP8L',vp8l(5000,1)]])),/width/);
});
test('rejects spoofed input and large compressed bytes before decoding',()=>{
 assert.throws(()=>inspectFile(Buffer.from('not an image, at all')),/Choose a static/);
 assert.throws(()=>inspectFile(Buffer.alloc(LIMITS.fileBytes+1)),/larger/);
});
test('decoded dimensions allow only correct normal or transposed orientation',()=>{
 assert.doesNotThrow(()=>checkDecodedDimensions({width:8,height:4},4,8));
 assert.throws(()=>checkDecodedDimensions({width:8,height:4},4,4),/do not match/);
 assert.throws(()=>checkDecodedDimensions({width:5000,height:1},5000,1),/width/);
});
const pixels=alphas=>Uint8ClampedArray.from(alphas.flatMap(a=>[30,60,90,a]));
test('opaque, empty, binary and partial alpha determined from pixel values',()=>{
 assert.equal(analysePixels(pixels([255,255,255,255]),2,2).alpha,'opaque');
 assert.equal(analysePixels(pixels([0,0,0,0]),2,2).alpha,'transparent');
 assert.equal(analysePixels(pixels([255,0,0,255]),2,2).alpha,'cutout');
 assert.equal(analysePixels(pixels([255,0,127,255]),2,2).alpha,'translucent');
});
test('exact alpha counts, content bounds, coverage and edge contact',()=>{
 const a=analysePixels(pixels([0,0,0,0,0,255,128,0,0,0,0,0]),4,3);
 assert.deepEqual(a.bounds,{x:1,y:1,width:2,height:1});
 assert.equal(a.visiblePixels,2);assert.equal(a.partialAlphaPixels,1);assert.equal(a.transparentPixels,10);assert.equal(a.coveragePercent,16.67);assert.equal(a.touchesEdge,false);
 assert.equal(a.powerOfTwo,false);
 const b=analysePixels(pixels([0,0,0,0]),2,2);assert.equal(b.bounds,null);assert.equal(b.touchesEdge,false);
 assert.equal(analysePixels(pixels([255,0,0,0]),2,2).touchesEdge,true);
 assert.throws(()=>analysePixels(pixels([1,2]),2,2),/unexpected length/);
});
test('power-of-two helper',()=>{for(const n of [1,2,32,4096])assert.equal(isPot(n),true);for(const n of [0,-2,3,256.2,96])assert.equal(isPot(n),false);});
const items=[
 {name:'UI 01.png',tag:'UI',format:'PNG',sourceBytes:1024,...analysePixels(pixels([0,0,255,0]),2,2)},
 {name:'Фон.jpg',tag:'Texture',format:'JPEG',sourceBytes:2000,...analysePixels(pixels([255,255,255]),3,1)},
 {name:'Пиксель.webp',tag:'',format:'WebP',sourceBytes:32,...analysePixels(pixels([128]),1,1)},
];
test('filter combinations respect query, format, alpha, geometry and tag',()=>{
 assert.deepEqual(filterAssets(items,{query:'ui',format:'PNG',alpha:'any',geometry:'pot',tag:'tag:UI'}),[items[0]]);
 assert.deepEqual(filterAssets(items,{tag:'none'}),[items[2]]);
 assert.deepEqual(filterAssets(items,{alpha:'opaque',geometry:'npot'}),[items[1]]);
 assert.deepEqual(filterAssets(items,{query:'ФОН'}),[items[1]]);
 assert.equal(filterAssets(items,{query:'missing'}).length,0);
});
test('reports contain only listed metadata, not decoded pixels or image objects',()=>{
 const data=makeReport(items.map(i=>({...i,thumb:'PRIVATE',file:'private file'})));
 assert.equal(data.schema,'assetinspector.report.v1');
 assert.deepEqual(data.summary,{files:3,sourceBytes:3056,nonOpaque:2,nonPowerOfTwo:1});
 assert.ok(!JSON.stringify(data).includes('PRIVATE'));
 assert.ok(!JSON.stringify(data).includes('private file'));
 assert.deepEqual(data.assets[0].bounds,{x:0,y:1,width:1,height:1});
 assert.throws(()=>makeReport([]),/Select between/);
});
test('safe labels do not retain control, path or direction override characters',()=>{
 assert.equal(safeName('a/b\\c\u202ed.png'),'a_b_cd.png');
 assert.equal(safeName('\x00'),'image');
 assert.equal(cleanTag('\x00 alpha \u202e '),'alpha');
 assert.equal(cleanTag('a'.repeat(100)).length,36);
});
test('contact layout all capacities remains bounded',()=>{
 for(let n=1;n<=LIMITS.count;n++){const l=contactLayout(n);assert.ok(l.cols*l.rows>=n);assert.ok(l.width*l.height<4*1024*1024);assert.ok(l.width<=4096&&l.height<=4096);}
 assert.throws(()=>contactLayout(49),/Select between/);
});
