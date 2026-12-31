import { execFile } from 'child_process';
import { mkdir } from 'fs/promises';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export interface TilePyramid {
  maxZoom: number;
  width: number;
  height: number;
  files: { relativePath: string; absolutePath: string }[];
}

export async function buildTilePyramid(pngPath: string, outDir: string, width: number, height: number): Promise<TilePyramid> {
  const maxZoom = Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / 256)));
  const files: TilePyramid['files'] = [];
  await mkdir(outDir, { recursive: true });

  for (let z = 0; z <= maxZoom; z += 1) {
    const scale = 2 ** (z - maxZoom);
    const levelWidth = Math.max(1, Math.round(width * scale));
    const levelHeight = Math.max(1, Math.round(height * scale));
    const levelPath = path.join(outDir, `level-${z}.png`);
    await execFileAsync('magick', [pngPath, '-resize', `${levelWidth}x${levelHeight}!`, levelPath]);

    const cols = Math.ceil(levelWidth / 256);
    const rows = Math.ceil(levelHeight / 256);
    await mkdir(path.join(outDir, String(z)), { recursive: true });

    for (let x = 0; x < cols; x += 1) {
      for (let y = 0; y < rows; y += 1) {
        const relativePath = `${z}/${x}_${y}.png`;
        const absolutePath = path.join(outDir, relativePath);
        await execFileAsync('magick', [
          levelPath,
          '-crop',
          `256x256+${x * 256}+${y * 256}`,
          '+repage',
          '-background',
          'white',
          '-extent',
          '256x256',
          absolutePath,
        ]);
        files.push({ relativePath, absolutePath });
      }
    }
  }

  return { maxZoom, width, height, files };
}
