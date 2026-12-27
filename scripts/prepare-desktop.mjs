import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const source = path.resolve('dist');
const target = path.resolve('desktop-dist');
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
await cp(source, target, { recursive: true });

const indexPath = path.join(target, 'index.html');
let html = await readFile(indexPath, 'utf8');
html = html.replace(/(src|href)="\/(?!\/)/g, '$1="./');
await writeFile(indexPath, html);
