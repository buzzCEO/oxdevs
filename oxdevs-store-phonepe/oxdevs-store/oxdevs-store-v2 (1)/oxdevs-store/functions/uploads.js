const IMAGE_TYPES=new Set(['png','jpg','jpeg','webp','gif']);
const ASSET_TYPES=new Set(['zip','rbxm','rbxl','rbxmx','rbxlx']);
function filenameFromDisposition(value){
  const m=typeof value==='string'&&/^attachment; filename="([A-Za-z0-9_.-]{1,180})"$/.exec(value);
  return m?m[1]:null;
}
function validImage(buffer){
  if(!Buffer.isBuffer(buffer))return false;
  const png=Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]);
  return (buffer.length>=8&&buffer.subarray(0,8).equals(png))||
    (buffer.length>=3&&buffer[0]===0xff&&buffer[1]===0xd8&&buffer[2]===0xff)||
    (buffer.length>=6&&['GIF87a','GIF89a'].includes(buffer.toString('ascii',0,6)))||
    (buffer.length>=12&&buffer.toString('ascii',0,4)==='RIFF'&&buffer.toString('ascii',8,12)==='WEBP');
}
function validAsset(extension,buffer){
  if(!Buffer.isBuffer(buffer)||!ASSET_TYPES.has(extension))return false;
  if(extension==='zip')return buffer.length>=4&&buffer[0]===0x50&&buffer[1]===0x4b&&[[0x03,0x04],[0x05,0x06],[0x07,0x08]].some(([a,b])=>buffer[2]===a&&buffer[3]===b);
  if(extension==='rbxm'||extension==='rbxl')return buffer.length>=8&&buffer.toString('ascii',0,8)==='<roblox!';
  const text=buffer.toString('utf8').replace(/^\uFEFF/,'').trimStart();
  return text.startsWith('<?xml')||text.startsWith('<roblox');
}
module.exports={IMAGE_TYPES,ASSET_TYPES,filenameFromDisposition,validImage,validAsset};
