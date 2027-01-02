/** The OU tree and the portfolio tree as CSV files. Admins only. */

import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useAccessMutation } from './organizations'

export type CsvTree = 'org-units' | 'portfolio-items'

/** What a file does to the tree. With an error on any row, nothing is saved. */
export interface TreeImport {
  added: string[]
  changed: string[]
  unchanged: number
  newTypes: string[]
  ignoredColumns: string[]
  errors: Array<{ row: number; message: string }>
  saved: boolean
}

export function useTreeCsvExample(tree: CsvTree) {
  return useQuery({
    queryKey: [tree, 'example-csv'],
    queryFn: () => api.get<{ columns: string[]; rows: string[][] }>(`/${tree}/example-csv/`),
  })
}

export function usePreviewTreeImport(tree: CsvTree) {
  return useMutation({
    mutationFn: (file: File) =>
      api.uploadFile<TreeImport>(`/${tree}/import-csv/`, file, undefined, 'file'),
  })
}

export function useImportTree(tree: CsvTree) {
  return useAccessMutation((file: File) =>
    api.uploadFile<TreeImport>(`/${tree}/import-csv/`, file, { confirm: 'true' }, 'file')
  )
}
