import { createContext, useContext } from 'react'

/**
 * Contexto de exportação de imagens: quem está na tela (cliente, recorte) para a
 * legenda do PNG. Sem provedor, os cards não mostram o botão "Imagem".
 * Valor: { caption: string[], file: string }
 */
export const ExportContext = createContext(null)
export const useExport = () => useContext(ExportContext)
