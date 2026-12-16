import { Toaster } from 'sonner'
import { useTheme } from '@/hooks/useAuth'

export function ThemedToaster() {
  const { resolved } = useTheme()
  return <Toaster theme={resolved} position="top-right" richColors closeButton duration={4000} />
}
