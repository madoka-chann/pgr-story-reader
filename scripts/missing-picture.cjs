// 本机开发时缺了图片，用这张代替：深底、细线框、写明缺图。文字用 SVG 写，不用图片文件。
"use strict";
const {createHash}=require("node:crypto");
const SCENE=/^art\/media\//,PICTURE=/\.(?:png|jpe?g|webp)$/i;
const draw=(width,height)=>{
  const text=Math.round(height/18),line=Math.max(1,Math.round(height/360)),edge=Math.round(height/24);
  const body=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`+
    `<rect width="100%" height="100%" fill="#111720"/><rect x="${edge}" y="${edge}" width="${width-edge*2}" height="${height-edge*2}" fill="none" stroke="#4a5563" stroke-width="${line}"/>`+
    `<path d="M${edge} ${edge}L${width-edge} ${height-edge}M${width-edge} ${edge}L${edge} ${height-edge}" stroke="#232c38" stroke-width="${line}"/>`+
    `<text x="50%" y="50%" fill="#c4ccd3" font-size="${text}" font-family="system-ui,sans-serif" text-anchor="middle" dominant-baseline="middle">缺图</text></svg>`);
  return {type:"image/svg+xml",body,size:body.length,digest:createHash("sha256").update(body).digest("hex")};
};
// 台词框右下角“下一句”的小三角，写“缺图”看不清，照样画一个。
const next=(body=>({type:"image/svg+xml",body,size:body.length,digest:createHash("sha256").update(body).digest("hex")}))(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M6 9h12l-6 7z" fill="#c4ccd3"/></svg>'));
const wide=draw(960,540),square=draw(240,240);
/** 这个网址该是图片时，给一张占位图；不是图片返回空。 */
exports.missingPicture=name=>!PICTURE.test(name)?null:name.endsWith("/story-dialog-next.png")?next:SCENE.test(name)?wide:square;
