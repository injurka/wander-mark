import type { Dirent } from 'node:fs'
/**
 * File processor — recursive Markdown-to-HTML conversion and data extraction.
 *
 * @module
 */

/* eslint-disable e18e/prefer-static-regex */
import type { ContentNavItem, FileMetaData, ProcessingContext } from './types.js'
import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { metadata, renderQuery } from './catalog.js'
import { FRONT_MATTER_REGEX, OBSIDIAN_LINK_REGEX } from './constants.js'
import { ContentNavItemType } from './types.js'
import { ensureDirectoryExists, extractSysnameFromFrontMatter, extractTags, isImageExtension, safeCopyFile, stripMarkdown } from './utils.js'

function resolveWikiLinkTarget(linkPath: string, fileMap: Map<string, string>): string | undefined {
  const normalizedPath = linkPath
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\.md$/i, '')

  return fileMap.get(linkPath)
    || fileMap.get(normalizedPath)
    || fileMap.get(path.posix.basename(normalizedPath))
}

/**
 * Recursively processes a directory of Markdown files.
 *
 * For each entry:
 * - Directories recurse into sub-processing.
 * - Image files are copied to the image destination folder.
 * - `.md` files are parsed, tags extracted, wiki-links rewritten, metadata
 *   collected, and the result written to the export destination.
 * - Other files are copied as-is.
 *
 * Returns a sorted navigation tree for the processed directory.
 */
export async function processDirectoryRecursive(
  sourceCurrentPath: string,
  destBasePath: string,
  relativePath: string,
  imageDestPath: string,
  fileMap: Map<string, string>,
  navigationSysname: string,
  ignoredFolderNames: string[],
  context: ProcessingContext,
): Promise<ContentNavItem[]> {
  const childrenNavItems: ContentNavItem[] = []

  try {
    const entries: Dirent[] = await fs.readdir(sourceCurrentPath, { withFileTypes: true }) as any

    for (const entry of entries) {
      const entryName = entry.name
      const sourceFullPath = path.join(sourceCurrentPath, entryName)
      const extension = path.extname(entryName)

      // --- Игнорирование ---
      if (entry.isDirectory() && ignoredFolderNames.includes(entryName)) {
        console.log(`🚫 Ignoring directory: ${path.join(relativePath, entryName)}`)
        continue
      }
      if (entryName.startsWith('.'))
        continue
      if (entry.isDirectory() && entryName === '-')
        continue

      // --- Изображения ---
      if (entry.isFile() && isImageExtension(extension)) {
        const targetImagePath = path.join(imageDestPath, entryName)
        try {
          await fs.copyFile(sourceFullPath, targetImagePath)
        }
        catch (e: any) { console.error(`Err copy img ${entryName}:`, e.message) }
        continue
      }

      // --- Определение типа и путей ---
      const type = entry.isDirectory() ? ContentNavItemType.Directory : ContentNavItemType.File
      const title = path.basename(entryName, extension)

      let sysname = title
      let targetName = entryName
      let currentChildren: ContentNavItem[] | undefined

      if (type === ContentNavItemType.File && extension.toLowerCase() === '.md') {
        const frontMatterSysname = await extractSysnameFromFrontMatter(sourceFullPath)
        if (frontMatterSysname) {
          sysname = frontMatterSysname
          targetName = `${sysname}${extension}`
        }
      }

      const destRelativePath = path.join(relativePath, targetName)
      const destFullPath = path.join(destBasePath, destRelativePath)

      const urlPathPart = type === ContentNavItemType.File ? sysname : targetName
      const relativeUrlPath = path.join(relativePath, urlPathPart).replace(/\\/g, '/')
      const currentWebUrl = `/${navigationSysname}/${relativeUrlPath}`.replace(/\/+/g, '/')

      let metaData: FileMetaData | undefined

      // --- ОБРАБОТКА ДИРЕКТОРИЙ ---
      if (type === ContentNavItemType.Directory) {
        try {
          await fs.mkdir(destFullPath, { recursive: true })
          currentChildren = await processDirectoryRecursive(
            sourceFullPath,
            destBasePath,
            destRelativePath,
            imageDestPath,
            fileMap,
            navigationSysname,
            ignoredFolderNames,
            context,
          )
        }
        catch (e: any) {
          console.error(`Err mkdir ${destFullPath}:`, e.message)
          continue
        }
      }

      // --- ОБРАБОТКА MARKDOWN ФАЙЛОВ ---
      else if (type === ContentNavItemType.File && extension.toLowerCase() === '.md') {
        try {
          const fileStats = await fs.stat(sourceFullPath)
          let content = await fs.readFile(sourceFullPath, 'utf8')
          // eslint-disable-next-line unused-imports/no-unused-vars
          let linksFound = 0

          // 1. Извлечение тегов (до удаления frontmatter)
          const frontMatterMatch = content.match(FRONT_MATTER_REGEX)
          const yamlContent = frontMatterMatch ? frontMatterMatch[1] : null

          // Для поиска инлайн-тегов берем текст без frontmatter (если он есть), чтобы не дублировать
          const bodyForTags = frontMatterMatch
            ? content.substring(frontMatterMatch[0].length)
            : content

          const extractedTags = extractTags(yamlContent, bodyForTags)

          const fields = metadata(context.catalog?.notes.get(currentWebUrl))
          const uniqueOutboundLinks = new Set<string>()
          const unresolvedLinks = new Set<string>()

          const rewriteLinks = (source: string) => source.replace(OBSIDIAN_LINK_REGEX, (match, linkedFile, alias) => {
            linksFound++
            let linkBaseName = linkedFile.trim()
            try {
              linkBaseName = decodeURIComponent(linkBaseName)
            }
            catch {
              // Ignore URI malformed errors
            }
            const linkText = alias ? alias.trim() : linkBaseName
            const attachment = context.catalog?.attachments.get(linkBaseName)
            if (attachment)
              return `[${linkText}](attachment/${encodeURIComponent(attachment)})`
            const targetUrl = resolveWikiLinkTarget(linkBaseName, fileMap)

            if (targetUrl) {
              if (!uniqueOutboundLinks.has(targetUrl)) {
                uniqueOutboundLinks.add(targetUrl)

                // Graph Links
                context.graphData.links.push({
                  source: currentWebUrl,
                  target: targetUrl,
                })

                // Backlinks
                if (!context.backlinks[targetUrl]) {
                  context.backlinks[targetUrl] = []
                }
                context.backlinks[targetUrl].push({
                  title: sysname,
                  url: currentWebUrl,
                })
              }
              return `[${linkText}](${targetUrl})`
            }
            unresolvedLinks.add(linkBaseName)
            return match
          })

          // Keep the original YAML and examples intact. Expand only top-level Dataview fences.
          const body = bodyForTags.replace(/^(`{3,}|~{3,})([^`~\n]*)\n([\s\S]*?)^\1[ \t]*\r?$|`+[^`\n]+`+|!\[\[[^\]\n]+\]\]|\[\[[^\]\n]+\]\]/gm, (token, fence, lang, query) => {
            if (fence) {
              if (lang.trim() === 'dataview' && context.catalog) {
                const output = renderQuery(query, context.catalog)
                if (output !== undefined)
                  return rewriteLinks(output)
                console.warn('Unsupported Dataview query:', currentWebUrl)
              }
              return token
            }
            if (token.startsWith('![[')) {
              const name = token.slice(3, -2)
              if (isImageExtension(path.extname(name)) && !name.startsWith('_/'))
                return `![[_/${path.posix.basename(name)}]]`
              return token
            }
            return token.startsWith('[[') ? rewriteLinks(token) : token
          })
          content = (frontMatterMatch?.[0] ?? '') + body
          if (unresolvedLinks.size > 0) {
            const sourceRelativePath = path.join(relativePath, entryName).replace(/\\/g, '/')
            const unresolvedTargets = Array.from(unresolvedLinks, link => `[[${link}]]`).join(', ')
            console.warn(`⚠️ Неразрешённые wiki-ссылки в "${sourceRelativePath}": ${unresolvedTargets}`)
          }

          // --- Генерация Метаданных ---
          const cleanText = stripMarkdown(bodyForTags)
          const words = cleanText.split(/\s+/).filter(w => w.length > 0).length

          metaData = {
            ...fields,
            words,
            readingTime: Math.ceil(words / 200) || 1,
            lastModified: fileStats.mtime.toISOString(),
            // A generated table can change when a different note is edited.
            revision: createHash('sha256').update(content).digest('hex'),
          }

          // --- Поиск (Добавляем теги) ---
          context.searchIndex.push({
            ...fields,
            id: currentWebUrl,
            title,
            url: currentWebUrl,
            content: cleanText,
            tags: extractedTags,
          })

          // --- Graph Nodes ---
          context.graphData.nodes.push({
            id: currentWebUrl,
            label: sysname,
            val: 1 + uniqueOutboundLinks.size,
            group: navigationSysname,
          })

          await ensureDirectoryExists(destFullPath)
          await fs.writeFile(destFullPath, content, 'utf8')
        }
        catch (e: any) {
          console.error(`Error processing MD ${entryName}:`, e.message)
          continue
        }
      }

      else if (type === ContentNavItemType.File) {
        await safeCopyFile(sourceFullPath, destFullPath)
        if (extension.toLowerCase() === '.pdf')
          continue
      }

      const navItem: ContentNavItem = { sysname, title, type }
      if (metaData) {
        navItem.meta = metaData
      }
      if (currentChildren && currentChildren.length > 0) {
        navItem.children = currentChildren
      }
      childrenNavItems.push(navItem)
    }
  }
  catch (error: any) {
    console.error(`Ошибка обработки папки ${sourceCurrentPath}:`, error.message)
  }

  childrenNavItems.sort((a, b) => {
    if (a.type !== b.type)
      return a.type === ContentNavItemType.Directory ? -1 : 1

    return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' })
  })

  return childrenNavItems
}
