import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAvatar,customAvatarSource,MAX_AVATAR_BYTES} from '../public/avatar-data.js';
const image='data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDjKKKK+gPnz//Z';
test('accept real JPEG images and map legacy stock portraits to initials',()=>{
 assert.equal(validateAvatar(image),image);assert.equal(customAvatarSource(image),image);
 for(const preset of ['','batman','gayman']){assert.equal(validateAvatar(preset),'');assert.equal(customAvatarSource(preset),'')}
});
test('reject arbitrary image URLs, active formats, malformed JPEGs and oversize pictures',()=>{
 for(const invalid of ['https://example.com/photo.jpg','data:image/svg+xml;base64,PHN2Zz4=','data:image/jpeg;base64,AAAA','javascript:alert(1)','data:image/jpeg;base64,'+'A'.repeat(4*Math.ceil(MAX_AVATAR_BYTES/3)+4)])assert.throws(()=>validateAvatar(invalid));
 const bytes=Buffer.from(image.split(',')[1],'base64'),start=bytes.indexOf(Buffer.from([0xff,0xc0]));
 assert.ok(start>0);bytes.writeUInt16BE(900,start+7);assert.throws(()=>validateAvatar('data:image/jpeg;base64,'+bytes.toString('base64')),/JPEG up to 384/);
});

test('accept a bounded non-square JPEG without requiring a square crop',()=>{
 const bytes=Buffer.from(image.split(',')[1],'base64'),start=bytes.indexOf(Buffer.from([0xff,0xc0]));
 bytes.writeUInt16BE(4,start+5); // SOF height, width remains 8
 const rectangular='data:image/jpeg;base64,'+bytes.toString('base64');
 assert.equal(validateAvatar(rectangular),rectangular);
});
