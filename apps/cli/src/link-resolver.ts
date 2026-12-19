import type { Dirent } from 'node:fs'
import type { Catalog } from './catalog.js'
/**
 * Link resolver — builds a file-name-to-URL map for Obsidian link resolution.
 *
 * @module
 */

/* eslint-disable e18e/prefer-static-regex */
import fs from 'node:fs/promises'
import path from 'node:path'
import { readNote, registerAliases } from './catalog.js'

import { extractSysnameFromFrontMatter } from './utils.js'

/**
 * Scans a source directory recursively and builds a map from unambiguous base
 * file names (and partial path segments) to their final web URLs.
 *
 * For each `.md` file, reads optional `sysname` from front matter — if
 * present, the sysname is used as the URL segment instead of the file name.
 * Entries are registered for every path suffix; duplicate base names are
 * omitted so they cannot silently resolve to the wrong note.
 */
export async function buildFileMapRecursive(
  sourceBasePath: string,
  currentSourcePath: string,
  navigationSysname: string,
  fileMap: Map<string, string>,
  ignoredFolderNames: string[],
  ambiguousBaseNames: Set<string> = new Set(),
  catalog: Catalog = { notes: new Map(), attachments: new Map() },
): Promise<void> {
  try {
    const entries: Dirent[] = await fs.readdir(currentSourcePath, { withFileTypes: true }) as any

    for (const entry of entries) {
      const entryName = entry.name
      const sourceFullPath = path.join(currentSourcePath, entryName)
      const extension = path.extname(entryName)

      if (entry.isDirectory() && ignoredFolderNames.includes(entryName)) {
        console.log(`🚫 Ignoring directory for file mapping: ${path.join(path.relative(sourceBasePath, currentSourcePath), entryName)}`)
        continue
      }

      if (entryName.startsWith('.') || (entry.isDirectory() && entryName === '-')) {
        continue
      }

      if (entry.isDirectory()) {
        await buildFileMapRecursive(sourceBasePath, sourceFullPath, navigationSysname, fileMap, ignoredFolderNames, ambiguousBaseNames, catalog)
      }
      else if (entry.isFile() && extension.toLowerCase() === '.md') {
        const baseName = path.basename(entryName, extension)
        const frontMatterSysname = await extractSysnameFromFrontMatter(sourceFullPath)

        const urlFileNamePart = frontMatterSysname ?? baseName
        const relativePathFromSourceBase = path.relative(sourceBasePath, path.dirname(sourceFullPath))
        const finalRelativePath = path.join(relativePathFromSourceBase, urlFileNamePart).replace(/\\/g, '/')

        const targetUrl = `/${navigationSysname}/${finalRelativePath}`

        catalog.notes.set(targetUrl, readNote(await fs.readFile(sourceFullPath, 'utf8'), baseName, targetUrl))
        const fullRelativePath = path.join(relativePathFromSourceBase, baseName).replace(/\\/g, '/')
        const parts = fullRelativePath.split('/')

        if (!ambiguousBaseNames.has(baseName)) {
          if (fileMap.has(baseName)) {
            console.warn(`⚠️ Duplicate base file name found: "${baseName}". Basename links will be left unresolved.`)
            fileMap.delete(baseName)
            ambiguousBaseNames.add(baseName)
          }
          else {
            fileMap.set(baseName, targetUrl)
          }
        }

        let currentKey = ''

        for (let i = parts.length - 1; i >= 0; i--) {
          currentKey = currentKey ? `${parts[i]}/${currentKey}` : parts[i]

          if (currentKey !== baseName)
            fileMap.set(currentKey, targetUrl)
        }
      }
      else if (extension.toLowerCase() === '.pdf') {
        const relative = path.relative(sourceBasePath, sourceFullPath).replaceAll('\\', '/')
        catalog.attachments.set(entryName, catalog.attachments.has(entryName) ? '' : relative)
        if (relative !== entryName)
          catalog.attachments.set(relative, relative)
      }
    }
    if (sourceBasePath === currentSourcePath)
      registerAliases(catalog, fileMap, ambiguousBaseNames)
  }
  catch (error: any) {
    console.error(`Error scanning directory for map ${currentSourcePath}:`, error.message)
  }
}
