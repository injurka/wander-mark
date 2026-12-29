enum ContentNavItemType {
  File = 'file',
  Directory = 'directory',
}

interface NoteFields {
  level?: string
  status?: string
  verified?: string
  vue_version?: string
  aliases?: string[]
  type?: string
}

interface FileMetaData extends NoteFields {
  words: number
  readingTime: number // в минутах
  revision?: string
  lastModified: string // ISO date
}

interface ContentNavItem {
  sysname: string
  title: string
  type: ContentNavItemType
  children?: ContentNavItem[]
  landing?: string
  cover?: string
  subtitle?: string
  meta?: FileMetaData
}

interface VaultMetaSettings {
  info?: {
    title?: string
    description?: string
    sysname?: string
    [key: string]: any
  }
  scripts?: string[]
  styles?: string[]
  [key: string]: any
}

interface VaultMetaBacklinkItem {
  title: string
  url: string
}

type BacklinksMap = Record<string, VaultMetaBacklinkItem[]>

interface VaultMetaSearchIndexItem extends NoteFields {
  id: string
  title: string
  url: string
  content: string
  tags?: string[]
}

export { ContentNavItemType }
export type {
  BacklinksMap,
  ContentNavItem,
  FileMetaData,
  VaultMetaBacklinkItem,
  VaultMetaSearchIndexItem,
  VaultMetaSettings,
}
