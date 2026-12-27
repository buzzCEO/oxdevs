const {test}=require('node:test'),assert=require('node:assert');
const {filenameFromDisposition,validImage,validAsset}=require('../functions/uploads');
test('accepts only supported attachment names',()=>{
  assert.equal(filenameFromDisposition('attachment; filename="model.rbxm"'),'model.rbxm');
  assert.equal(filenameFromDisposition('inline; filename="model.rbxm"'),null);
  assert.equal(filenameFromDisposition('attachment; filename="../model.zip"'),null);
});
test('checks actual image signatures, not MIME labels',()=>{
  assert.ok(validImage(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])));
  assert.ok(validImage(Buffer.from('GIF89a')));
  assert.ok(validImage(Buffer.from('RIFFxxxxWEBP')));
  assert.ok(!validImage(Buffer.from('not actually an image')));
});
test('checks actual Roblox and archive file signatures',()=>{
  assert.ok(validAsset('zip',Buffer.from([0x50,0x4b,0x03,0x04])));
  assert.ok(validAsset('rbxm',Buffer.from('<roblox!')));
  assert.ok(validAsset('rbxl',Buffer.from('<roblox!')));
  assert.ok(validAsset('rbxmx',Buffer.from('<?xml version="1.0"?><roblox/>')));
  assert.ok(!validAsset('zip',Buffer.from('not a zip')));
  assert.ok(!validAsset('rbxm',Buffer.from('not a Roblox model')));
});
