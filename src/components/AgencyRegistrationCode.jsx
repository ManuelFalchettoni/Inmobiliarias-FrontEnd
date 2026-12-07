import { useEffect, useRef, useState } from 'react'
import { ActionIcon, Alert, Button, Card, CopyButton, Group, Text, Title, Tooltip } from '@mantine/core'
import { IconCheck, IconCopy, IconKey, IconRefresh } from '@tabler/icons-react'
import { useQueryClient } from '@tanstack/react-query'

import ConfirmAction from './ConfirmAction.jsx'
import { queryKeys } from '../queries/keys.js'
import { ApiError } from '../services/api.js'
import { regenerateRegistrationCode } from '../services/agencies.js'

/**
 * El código de registro de la inmobiliaria: lo pide `/registro` y la cuenta
 * nueva entra como agente de esta inmobiliaria. Se muestra con un botón para
 * copiarlo y, con `canRegenerate` (ADMIN y AGENCY), otro para generar uno nuevo
 * por si se filtró: el anterior deja de servir.
 *
 * `agency` es el `AgencyResponse` de la caché; al regenerar se actualiza esa
 * caché y este componente recibe el código nuevo.
 */
export default function AgencyRegistrationCode({ agency, canRegenerate = false, bordered = true }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const abortRef = useRef(null)

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleRegenerate = async () => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setBusy(true)
    setNotice(null)

    try {
      const updated = await regenerateRegistrationCode(agency.id, { signal: controller.signal })
      queryClient.setQueryData(queryKeys.agencies.detail(agency.id), updated)
      queryClient.invalidateQueries({ queryKey: queryKeys.agencies.lists() })
      setNotice({ color: 'success', message: 'Código nuevo generado. El anterior ya no sirve para registrarse.' })
    } catch (error) {
      if (controller.signal.aborted) return
      setNotice({
        color: 'danger',
        message: error instanceof ApiError ? error.message : 'No se pudo generar un código nuevo.',
      })
    } finally {
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  const code = agency.registrationCode

  const content = (
    <>
      <Group gap="xs" mb={4} wrap="nowrap">
        <IconKey size={18} />
        <Title order={2} size="h4">
          Código de registro
        </Title>
      </Group>
      <Text size="sm" c="dimmed" mb="md">
        Pasáselo a los agentes de {agency.publicName}: lo ponen al crear su cuenta en la página de registro y
        quedan como agentes de la inmobiliaria. Sin este código no se puede crear una cuenta.
      </Text>

      <Group gap="sm" wrap="wrap">
        <Text ff="monospace" fw={700} fz={24} lts={3} data-testid="registration-code">
          {code ?? '—'}
        </Text>
        {code && (
          <CopyButton value={code} timeout={2000}>
            {({ copied, copy }) => (
              <Tooltip label={copied ? 'Copiado' : 'Copiar'} withArrow>
                <ActionIcon
                  variant="light"
                  color={copied ? 'success' : undefined}
                  onClick={copy}
                  aria-label="Copiar el código de registro"
                >
                  {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
                </ActionIcon>
              </Tooltip>
            )}
          </CopyButton>
        )}
        {canRegenerate && (
          <ConfirmAction label="¿Generar otro? El actual deja de servir" onConfirm={handleRegenerate} disabled={busy}>
            {(trigger) => (
              <Button
                {...trigger}
                size="compact-sm"
                variant="subtle"
                leftSection={<IconRefresh size={14} />}
                loading={busy}
              >
                Generar uno nuevo
              </Button>
            )}
          </ConfirmAction>
        )}
      </Group>

      {notice && (
        <Alert color={notice.color} mt="md" withCloseButton onClose={() => setNotice(null)}>
          {notice.message}
        </Alert>
      )}
    </>
  )

  return bordered ? (
    <Card withBorder radius="lg" padding="xl">
      {content}
    </Card>
  ) : (
    content
  )
}
