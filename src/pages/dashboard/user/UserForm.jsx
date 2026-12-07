import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Anchor,
  Box,
  Breadcrumbs,
  Button,
  Card,
  Container,
  Group,
  PasswordInput,
  Select,
  SimpleGrid,
  Text,
  TextInput,
  Title,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconAlertTriangle, IconAt, IconChevronRight, IconCircleCheck } from '@tabler/icons-react'

import { useAuth } from '../../../context/auth-context.js'
import { defaultAgencyId, useAgencyOptions } from '../../../hooks/useAgencyOptions.js'
import { formatCuit, normalizePhone } from '../../../services/agencies.js'
import {
  USER_LIMITS,
  USER_ROL,
  USER_ROL_LABEL,
  USER_ROL_OPTIONS,
  createUser,
  toUserRequest,
} from '../../../services/users.js'
import {
  describeUserError,
  panelUserDefaultValues,
  panelUserValidation,
  userDefaultValues,
  userValidation,
} from '../../auth/user-form.js'
import { useQuery } from '@tanstack/react-query'

import AgencyRegistrationCode from '../../../components/AgencyRegistrationCode.jsx'
import { queryKeys } from '../../../queries/keys.js'
import { findAgency } from '../../../services/agencies.js'

/** Desde el panel no hay términos que aceptar: los acepta quien se registra. */
// Objeto -> lista de pares [clave, valor] -> sin 'acceptTerms' -> objeto otra vez.
const withoutTerms = (object) =>
  Object.fromEntries(Object.entries(object).filter(([key]) => key !== 'acceptTerms'))

// Reglas y valores del registro (reutilizados de user-form.js) más los campos
// propios del panel: inmobiliaria, CUIT y matrícula. El `...` junta los dos objetos.
const validation = { ...withoutTerms(userValidation), ...panelUserValidation }
const defaultValues = { ...withoutTerms(userDefaultValues), ...panelUserDefaultValues }

/** Alta de usuario desde el panel (`/dashboard/usuarios/nuevo`), con rol e inmobiliaria. */
export default function UserForm() {
  const [status, setStatus] = useState({ state: 'idle' })
  const abortRef = useRef(null)
  const { user: me, isAdmin } = useAuth()
  // AGENCY y AGENT dan de alta en su inmobiliaria (ver defaultAgencyId).
  const initialAgencyId = defaultAgencyId(me)
  const agencies = useAgencyOptions(initialAgencyId)
  // Un usuario ADMIN solo lo crea otro admin: al resto el backend le da 403.
  const rolOptions = isAdmin ? USER_ROL_OPTIONS : USER_ROL_OPTIONS.filter((o) => o.value !== USER_ROL.ADMIN)
  // La inmobiliaria propia, para mostrar su código de registro: la otra forma de
  // sumar agentes es que se registren solos con ese código. El admin no tiene.
  const ownAgency = useQuery({
    queryKey: queryKeys.agencies.detail(me?.agencyId),
    queryFn: ({ signal }) => findAgency(me.agencyId, { signal }),
    enabled: me?.agencyId != null,
  }).data

  const form = useForm({
    mode: 'uncontrolled',
    // `form.reset()` vuelve a estos valores: la inmobiliaria propia se conserva.
    initialValues: { ...defaultValues, agencyId: initialAgencyId },
    validateInputOnBlur: true,
    validate: validation,
  })

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSubmit = async (values) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ state: 'submitting' })

    try {
      const user = await createUser(toUserRequest(values), { signal: controller.signal })
      // Vacía el formulario para cargar otro usuario y muestra el aviso con el creado.
      form.reset()
      setStatus({ state: 'created', user })
    } catch (error) {
      if (controller.signal.aborted) return

      const { message, fieldErrors } = describeUserError(error)
      const fields = Object.keys(fieldErrors)
      if (fields.length > 0) {
        form.setErrors(fieldErrors)
        // `preventScroll`: pone el cursor sin mover la página, que se lleva
        // arriba (abajo) para mostrar el aviso.
        form.getInputNode(fields[0])?.focus({ preventScroll: true })
      }
      setStatus({ state: 'error', message })
    }
    // Arriba de todo, donde aparece el aviso de éxito o de error.
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const onSubmit = (event) => form.onSubmit(handleSubmit)(event)
  const isSubmitting = status.state === 'submitting'

  return (
    <>
      <Box bg="white" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
        <Container size="md" py="xl">
          <Breadcrumbs separator={<IconChevronRight size={14} />} mb="xs">
            <Anchor component={Link} to="/dashboard/usuarios" size="xs" c="dimmed" fw={600}>
              Usuarios
            </Anchor>
            <Text size="xs" c="var(--mantine-primary-color-filled)" fw={600}>
              Nuevo usuario
            </Text>
          </Breadcrumbs>
          <Title order={1} size="h2" mb={4}>
            Alta de usuario
          </Title>
          <Text c="dimmed">
            Cree una cuenta con su rol y su inmobiliaria. Ninguno de los dos se puede cambiar después. La
            contraseña se guarda hasheada y el usuario puede cambiarla.
          </Text>
        </Container>
      </Box>

      <form onSubmit={onSubmit} noValidate>
      <Container size="md" py="xl">
        {/* Un agente también puede crearse la cuenta solo, con el código de registro. */}
        {ownAgency && (
          <Box mb="xl">
            <AgencyRegistrationCode agency={ownAgency} canRegenerate />
          </Box>
        )}

        {status.state === 'created' && (
          <Alert
            color="success"
            icon={<IconCircleCheck />}
            title="Usuario creado"
            mb="lg"
            withCloseButton
            onClose={() => setStatus({ state: 'idle' })}
          >
            <b>{status.user?.name}</b> ({status.user?.email}) quedó registrado
            {status.user?.id != null && ` con el identificador #${status.user.id}`} y rol{' '}
            <b>{USER_ROL_LABEL[status.user?.rol] ?? status.user?.rol}</b>.
          </Alert>
        )}

        {status.state === 'error' && (
          <Alert
            color="danger"
            icon={<IconAlertTriangle />}
            title="No se pudo crear el usuario"
            mb="lg"
            withCloseButton
            onClose={() => setStatus({ state: 'idle' })}
          >
            {status.message}
          </Alert>
        )}

        <Card withBorder radius="lg" padding="xl">
          <SimpleGrid cols={{ base: 1, sm: 2 }}>
            <TextInput
              label="Nombre"
              placeholder="María Pérez"
              description={`Entre ${USER_LIMITS.name.min} y ${USER_LIMITS.name.max} caracteres`}
              withAsterisk
              maxLength={USER_LIMITS.name.max}
              key={form.key('name')}
              {...form.getInputProps('name')}
            />
            <Select
              label="Rol"
              description="Define qué puede hacer la cuenta en la plataforma"
              data={rolOptions}
              allowDeselect={false}
              withAsterisk
              key={form.key('rol')}
              {...form.getInputProps('rol')}
            />
            <Select
              label="Inmobiliaria"
              placeholder={agencies.state === 'loading' ? 'Cargando inmobiliarias...' : 'Elegir'}
              description={
                agencies.locked
                  ? 'La cuenta se crea en tu inmobiliaria'
                  : agencies.state === 'error'
                    ? `No se pudieron cargar: ${agencies.message}`
                    : 'La agencia a la que pertenece la cuenta'
              }
              data={agencies.options}
              searchable
              nothingFoundMessage="Sin coincidencias"
              disabled={agencies.locked || agencies.state === 'loading'}
              withAsterisk
              style={{ gridColumn: '1 / -1' }}
              key={form.key('agencyId')}
              {...form.getInputProps('agencyId')}
            />
            <TextInput
              label="Email"
              placeholder="maria@inmobiliaria.com"
              type="email"
              leftSection={<IconAt size={16} />}
              withAsterisk
              maxLength={USER_LIMITS.email.max}
              key={form.key('email')}
              {...form.getInputProps('email')}
            />
            <TextInput
              label="Teléfono"
              placeholder="+5491112345678"
              description="Se guarda compacto, hasta 15 caracteres"
              type="tel"
              withAsterisk
              key={form.key('phoneNumber')}
              {...form.getInputProps('phoneNumber')}
              onBlur={(event) => {
                form.setFieldValue('phoneNumber', normalizePhone(event.currentTarget.value))
                form.validateField('phoneNumber')
              }}
            />
            <TextInput
              label="CUIT"
              placeholder="20-30123456-7"
              description="Opcional; para agentes"
              inputMode="numeric"
              maxLength={USER_LIMITS.cuit.max}
              key={form.key('cuit')}
              {...form.getInputProps('cuit')}
              onBlur={(event) => {
                form.setFieldValue('cuit', formatCuit(event.currentTarget.value))
                form.validateField('cuit')
              }}
            />
            <TextInput
              label="Matrícula"
              placeholder="CMCPSI 1234"
              description="Opcional; para agentes"
              maxLength={USER_LIMITS.license.max}
              key={form.key('license')}
              {...form.getInputProps('license')}
            />
            <PasswordInput
              label="Contraseña"
              placeholder={`Entre ${USER_LIMITS.password.min} y ${USER_LIMITS.password.max} caracteres`}
              autoComplete="new-password"
              withAsterisk
              maxLength={USER_LIMITS.password.max}
              key={form.key('password')}
              {...form.getInputProps('password')}
            />
            <PasswordInput
              label="Repetir contraseña"
              autoComplete="new-password"
              withAsterisk
              maxLength={USER_LIMITS.password.max}
              key={form.key('confirmPassword')}
              {...form.getInputProps('confirmPassword')}
            />
          </SimpleGrid>

          <Group justify="flex-end" mt="xl">
            <Button variant="subtle" color="gray" onClick={() => form.reset()} disabled={isSubmitting}>
              Limpiar
            </Button>
            <Button type="submit" leftSection={<IconCircleCheck size={18} />} loading={isSubmitting}>
              Crear usuario
            </Button>
          </Group>
        </Card>
      </Container>
      </form>
    </>
  )
}
