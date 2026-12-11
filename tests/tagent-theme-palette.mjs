import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
execFileSync(process.execPath,['scripts/tagent-theme-colors.mjs','--check'],{stdio:'inherit'});
const css=readFileSync('components/leads/theme/theme.css','utf8');
function luminance(hex){
 let h=hex.slice(1);if(h.length===3)h=[...h].map(c=>c+c).join('');
 const rgb=h.match(/../g).map(c=>parseInt(c,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const blocks=css.split('color-scheme:').slice(0,2);
const base={};
for(const [index,block] of blocks.entries()){
 Object.assign(base,Object.fromEntries([...block.matchAll(/--ta-([\w-]+):(#\w+)/g)].map(m=>[m[1],m[2]])));
 for(const fg of ['text','muted','blue','purple','teal','cyan','green','red','amber','orange','pink'])
 for(const bg of ['canvas','surface','raised'])assert.ok(contrast(base[fg],base[bg])>=4.5,`${index}: ${fg} on ${bg}`);
 for(const color of ['blue','purple','teal','cyan','green','red','amber','orange','pink'])assert.ok(contrast(base['on-accent'],base[color+'-solid'])>=4.5,`${color} filled control`);
 assert.ok(contrast(base['input-border'],base.surface)>=3,'Input boundaries');
}
console.log('PASS both theme palettes: normal text 4.5:1, filled controls 4.5:1, input boundaries 3:1.');
