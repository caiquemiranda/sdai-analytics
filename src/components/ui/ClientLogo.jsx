import { useState } from 'react'
import { logoUrl } from '../../lib/api.js'

// "Planta Demo" → PD; nome de uma palavra usa 2 letras (Alfa → AL, Atlas → AT), para não repetir
const initials = (name = '') => {
  const words = name.trim().split(/\s+/)
  return (words.length > 1 ? words[0][0] + words[1][0] : name.slice(0, 2)).toUpperCase()
}

const SIZES = {
  sm: 'size-8 text-[11px] rounded-lg',
  md: 'size-11 text-[15px] rounded-xl',
  lg: 'size-14 text-lg rounded-xl',
}
// com logo: altura fixa e largura proporcional (logos costumam ser horizontais)
const LOGO_SIZES = {
  sm: 'h-8 min-w-8 max-w-20 rounded-lg',
  md: 'h-11 min-w-11 max-w-32 rounded-xl',
  lg: 'h-14 min-w-14 max-w-40 rounded-xl',
}

/**
 * Logo do cliente (cadastrada no admin) ou, sem logo, as iniciais do nome.
 * A logo fica num fundo branco fixo: logos de cliente costumam ser feitas para papel claro.
 */
export default function ClientLogo({ client, size = 'md', className = '' }) {
  const [failed, setFailed] = useState(null)
  const url = logoUrl(client)
  if (url && failed !== url) {
    return (
      <span className={`${LOGO_SIZES[size]} grid shrink-0 place-items-center overflow-hidden border border-line bg-white px-1.5 py-1 ${className}`}>
        <img src={url} alt={`Logo de ${client.name}`} className="h-full w-auto max-w-full object-contain" onError={() => setFailed(url)} />
      </span>
    )
  }
  return (
    <span aria-hidden="true" className={`${SIZES[size]} grid shrink-0 place-items-center overflow-hidden ${className} bg-accent/10 font-bold tracking-tight text-accent`}>
      {initials(client?.name)}
    </span>
  )
}
