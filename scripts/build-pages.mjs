import { mkdir, copyFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const outputDirectory = resolve('public');
const frontendFiles = ['index.html', 'style.css', 'script.js'];

await mkdir(outputDirectory, { recursive: true });
await Promise.all(
  frontendFiles.map(file => copyFile(file, resolve(outputDirectory, file)))
);
