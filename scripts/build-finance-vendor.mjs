import { mkdirSync, copyFileSync, existsSync, readdirSync, cpSync } from 'node:fs';
import { join } from 'node:path';
const source='node_modules/rrule';
const output='assets/vendor';
mkdirSync(output,{recursive:true});
const bundle=join(source,'dist/es5/rrule.min.js');
if(!existsSync(bundle))throw new Error('Pinned RRule browser bundle not found');
copyFileSync(bundle,join(output,'rrule.min.js'));
const license=readdirSync(source).find(n=>/^licen[cs]e(?:\..*)?$/i.test(n));
if(!license)throw new Error('RRule license missing');
copyFileSync(join(source,license),join(output,'rrule-LICENSE.txt'));
console.log('RRule browser bundle and license copied to local assets.');
const dineroSource='node_modules/dinero.js';
const dineroBundle=join(dineroSource,'dist/umd/index.production.js');
if(!existsSync(dineroBundle))throw new Error('Pinned Dinero browser bundle missing');
copyFileSync(dineroBundle,join(output,'dinero.min.js'));
const dineroLicense=readdirSync(dineroSource).find(n=>/^licen[cs]e(?:\..*)?$/i.test(n));
if(dineroLicense)copyFileSync(join(dineroSource,dineroLicense),join(output,'dinero-LICENSE.txt'));
if(!existsSync(join(output,'dinero-LICENSE.txt')))throw new Error('Dinero license missing');
console.log('Dinero 2.0.2 browser bundle and license copied to local assets.');

// Only publish the application's static files, never source tests or database scripts.
const tslibLicense=readdirSync('node_modules/tslib').find(n=>/^license(?:\..*)?$/i.test(n));
if(tslibLicense)copyFileSync(join('node_modules/tslib',tslibLicense),join(output,'tslib-LICENSE.txt'));
mkdirSync('public',{recursive:true});
for(const file of ['index.html','manifest.webmanifest'])copyFileSync(file,join('public',file));
for(const dir of ['assets','icons','videos'])cpSync(dir,join('public',dir),{recursive:true});
console.log('Static public directory generated with application assets and bundled dependencies.');
