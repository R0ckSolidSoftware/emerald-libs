import { unzipSync } from 'fflate';

/** Normalizes a resource identifier; unqualified names belong to Minecraft. */
export function resourceId(name: string): string {
  const parts = name.split(':');
  const namespace = parts.length === 1 ? 'minecraft' : parts[0];
  const path = parts.length === 1 ? parts[0] : parts[1];
  if (
    parts.length > 2 ||
    !namespace ||
    !/^[a-z0-9_.-]+$/.test(namespace) ||
    ['.', '..'].includes(namespace) ||
    !path ||
    !/^[a-z0-9_./-]+$/.test(path) ||
    path.split('/').some((part) => part === '' || part === '.' || part === '..')
  ) {
    throw new Error(`Invalid resource identifier: ${name}.`);
  }
  return `${namespace}:${path}`;
}

/** Reads only validated resource paths from layered official archives. */
export type Resources = {
  json: (kind: 'items' | 'models' | 'atlases' | 'font', id: string) => unknown;
  texture: (id: string) => Uint8Array | undefined;
  /** Optional PNG metadata; icon generation draws the first animation frame. */
  animation?: (id: string) => unknown;
};

/** Maps a normalized resource to its exact archive location. */
function resourcePath(kind: string, id: string, extension: string): string {
  const [namespace, path] = resourceId(id).split(':');
  return `assets/${namespace}/${kind}/${path}.${extension}`;
}

/**
 * Builds a namespaced reader over the jar followed by higher-priority packs.
 * Files stay in memory; no archive entry is extracted onto the filesystem.
 */
export function resourceArchive(archives: readonly Uint8Array[]): Resources {
  const files = new Map<string, Uint8Array>();
  const atlases = new Map<string, Uint8Array[]>();
  for (const archive of archives) {
    let size = 0;
    const names = new Set<string>();
    const entries = unzipSync(archive, {
      filter: (file) => {
        const name = file.name;
        if (
          name.includes('\\') ||
          name.startsWith('/') ||
          /^[A-Za-z]:/.test(name) ||
          name.split('/').some((part) => part === '.' || part === '..')
        ) {
          throw new Error(`Unsafe archive path: ${name}.`);
        }
        const wanted =
          /^assets\/[^/]+\/(items|models|atlases|font)\/.+\.json$/.test(name) ||
          /^assets\/[^/]+\/textures\/.+\.png(?:\.mcmeta)?$/.test(name);
        if (!wanted) {
          return false;
        }
        if (names.has(name)) {
          throw new Error(`Duplicate archive resource: ${name}.`);
        }
        names.add(name);
        size += Math.max(file.size, file.originalSize);
        if (
          file.size > 8 * 1024 * 1024 ||
          file.originalSize > 8 * 1024 * 1024 ||
          (file.compression === 0 && file.size !== file.originalSize) ||
          size > 256 * 1024 * 1024 ||
          names.size > 30_000
        ) {
          throw new Error('Archive resource limits exceeded.');
        }
        return true;
      },
    });
    let retainedSize = 0;
    Object.entries(entries).forEach(([name, bytes]) => {
      retainedSize += bytes.length;
      if (bytes.length > 8 * 1024 * 1024 || retainedSize > 256 * 1024 * 1024) {
        throw new Error('Archive resource limits exceeded.');
      }
      files.set(name, bytes);
      if (/^assets\/[^/]+\/atlases\//.test(name)) {
        atlases.set(name, [...(atlases.get(name) ?? []), bytes]);
      }
    });
  }
  const parsed = new Map<string, unknown>();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return {
    json: (kind, id) => {
      const path = resourcePath(kind, id, 'json');
      if (!parsed.has(path)) {
        const bytes = files.get(path);
        if (kind === 'atlases' && bytes !== undefined) {
          const sources: unknown[] = (atlases.get(path) ?? []).flatMap(
            (entry) => {
              const value: unknown = JSON.parse(decoder.decode(entry));
              if (
                typeof value !== 'object' ||
                value === null ||
                !('sources' in value) ||
                !Array.isArray(value.sources)
              ) {
                throw new Error(`Malformed atlas ${id}.`);
              }
              return value.sources;
            },
          );
          parsed.set(path, { sources });
        } else {
          parsed.set(
            path,
            bytes === undefined ? undefined : JSON.parse(decoder.decode(bytes)),
          );
        }
      }
      return parsed.get(path);
    },
    texture: (id) => files.get(resourcePath('textures', id, 'png')),
    animation: (id) => {
      const bytes = files.get(resourcePath('textures', id, 'png.mcmeta'));
      return bytes === undefined
        ? undefined
        : JSON.parse(decoder.decode(bytes));
    },
  };
}
