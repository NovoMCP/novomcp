/** The heading ids of each docs page, by page address. Written to content/sections.json by scripts/sync.mjs. */
export type Sections = Record<string, string[]>;

/**
 * Repairs the section part of a link to these docs, because the chat has to guess it.
 * Drops a slash after the section name, and links the whole page when it has no such section.
 */
export function fixSectionLink(href: string, sections: Sections) {
  const [, site = '', path, section] = href.match(/^(https:\/\/docs\.novomcp\.com)?(\/[^#?]*)?#(.*)$/) ?? [];
  if (!site && !path) return href;
  const url = path?.endsWith('/') ? path : `${path ?? ''}/`;
  if (!Object.hasOwn(sections, url)) return href;
  const id = section.replace(/\/+$/, '');
  return `${site}${url}${sections[url].includes(id) ? `#${id}` : ''}`;
}
