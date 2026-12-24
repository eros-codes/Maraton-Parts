import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFile, stat } from 'fs/promises';
import { resolve } from 'path';

// The storefront's built index.html, which the server-rendered pages are
// made from. Read again whenever a deploy replaces it.
@Injectable()
export class StorefrontTemplate {
  private cached: { html: string; mtimeMs: number } | null = null;

  constructor(private readonly config: ConfigService) {}

  // FRONT_DIST_DIR, or front/dist next to the backend folder - where both
  // the server (`maraton update`) and a development checkout have it.
  private file(): string {
    const configured = this.config.get<string>('FRONT_DIST_DIR')?.trim();
    return resolve(configured || '../front/dist', 'index.html');
  }

  async read(): Promise<string> {
    const file = this.file();
    const { mtimeMs } = await stat(file);
    if (this.cached?.mtimeMs !== mtimeMs) {
      this.cached = { html: await readFile(file, 'utf8'), mtimeMs };
    }
    return this.cached.html;
  }
}
