import { useEffect } from 'react'

/**
 * Enquanto a página de relatório está aberta, o documento fica em "modo relatório":
 * a impressão sai em folhas A4 sem a margem (nem o cabeçalho/rodapé) do navegador.
 */
export function useReportMode() {
  useEffect(() => {
    document.documentElement.classList.add('report-mode')
    return () => document.documentElement.classList.remove('report-mode')
  }, [])
}

/** Regra de página da impressão do relatório (vai num <style> dentro da página). */
export const REPORT_PAGE_CSS = '@media print { @page { size: A4 portrait; margin: 0; } }'
