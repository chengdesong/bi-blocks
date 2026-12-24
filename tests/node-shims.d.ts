// Minimal ambient declarations for Node built-ins used in tests/cli.test.ts
// so `tsc --noEmit` passes without requiring @types/node as a package dependency.
declare module 'node:fs' {
  const fs: {
    existsSync(path: string): boolean;
    mkdtempSync(prefix: string): string;
    mkdirSync(path: string, options?: { recursive?: boolean }): void;
    readFileSync(path: string, encoding: 'utf8'): string;
    readFileSync(path: string): Uint8Array;
    writeFileSync(path: string, data: string | Uint8Array, encoding?: string): void;
    rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
    readdirSync(path: string): string[];
  };
  export default fs;
}

declare module 'node:os' {
  const os: {
    tmpdir(): string;
  };
  export default os;
}

declare module 'node:path' {
  const path: {
    join(...paths: string[]): string;
    resolve(...paths: string[]): string;
    dirname(p: string): string;
  };
  export default path;
}

declare module 'node:child_process' {
  export function execFileSync(
    file: string,
    args: string[],
    options?: { encoding?: 'utf8'; cwd?: string },
  ): string;
}

declare const process: {
  cwd(): string;
  execPath: string;
};
