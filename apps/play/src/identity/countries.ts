/** The list of countries and their flags. */

// Only loads the flags that are needed.
const rawLoaders = import.meta.glob('./flags/*.svg', {
  query: '?url',
  import: 'default',
}) as Record<string, () => Promise<string>>;

/** Upper-case alpha-2 country code to a lazy importer of its flag's URL. */
export const FLAG_LOADERS: Record<string, () => Promise<string>> = {};
for (const [path, loader] of Object.entries(rawLoaders)) {
  const code = path.slice(path.lastIndexOf('/') + 1, -'.svg'.length).toUpperCase();
  FLAG_LOADERS[code] = loader;
}

/** One selectable country: its alpha-2 code and localized display name. */
export interface Country {
  code: string;
  name: string;
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

export const COUNTRIES: Country[] = Object.keys(FLAG_LOADERS)
  .map((code): Country | null => {
    let name: string | undefined;
    try {
      name = regionNames.of(code);
    } catch {
      name = undefined;
    }
    return name && name !== code ? { code, name } : null;
  })
  .filter((c): c is Country => c !== null)
  .sort((a, b) => a.name.localeCompare(b.name));

export function loadFlagUrl(code: string): Promise<string> | null {
  const loader = FLAG_LOADERS[code.toUpperCase()];
  return loader ? loader() : null;
}

/** Whether a code has a drawable flag, without triggering its lazy load. */
export function hasFlag(code: string): boolean {
  return Boolean(FLAG_LOADERS[code.toUpperCase()]);
}
