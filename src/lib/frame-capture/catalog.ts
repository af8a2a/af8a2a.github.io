// Build-time only (uses node:fs). Lists captures published under public/captures/<id>/capture.json.
import fs from 'node:fs';
import path from 'node:path';
import type { FrameCapture } from './types';

export interface CaptureEntry {
  id: string;
  /** Site-relative URL of capture.json. */
  src: string;
  capture: FrameCapture;
}

const ROOT = path.resolve('public/captures');

export function listCaptures(): CaptureEntry[] {
  if (!fs.existsSync(ROOT)) return [];
  return fs
    .readdirSync(ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, d.name, 'capture.json')))
    .map((d) => ({
      id: d.name,
      src: `/captures/${d.name}/capture.json`,
      capture: JSON.parse(fs.readFileSync(path.join(ROOT, d.name, 'capture.json'), 'utf8')) as FrameCapture,
    }))
    .filter((e) => import.meta.env.DEV || !e.capture.draft)
    .sort((a, b) => Number(!!a.capture.synthetic) - Number(!!b.capture.synthetic) || b.capture.capturedAt.localeCompare(a.capture.capturedAt));
}
