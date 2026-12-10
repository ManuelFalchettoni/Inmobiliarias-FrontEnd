import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Alert,
  Anchor,
  Button,
  Checkbox,
  Divider,
  PasswordInput,
  SimpleGrid,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core'
import { useForm } from '@mantine/form'
import { IconAlertTriangle, IconMailCheck } from '@tabler/icons-react'

import AuthLayout from '../../layouts/AuthLayout.jsx'
import { ApiError } from '../../services/api.js'
import {
  AGENCY_LIMITS,
  AGENCY_SIGNUP_LIMITS,
  agencyConflictField,
  formatCuit,
  normalizePhone,
  normalizeWebUrl,
  requestAgencySignup,
  toAgencySignupRequest,
} from '../../services/agencies.js'
import { USER_LIMITS } from '../../services/users.js'
import { validation as agencyValidation } from '../dashboard/agency/agency-form.js'
import { userValidation } from './user-form.js'

/**
 * Alta pública de una inmobiliaria (`/registro-inmobiliaria`). Crea la
 * inmobiliaria y su cuenta AGENCY, que puede entrar recién cuando Zaguan la
 * aprueba desde el mail que le llega. Los agentes no usan esta pantalla: se
 * registran en `/registro` con el código de su inmobiliaria.
 */
const initialValues = {
  companyName: '',
  publicName: '',
  cuit: '',
  address: '',
  webURL: '',
  contactName: '',
  email: '',
  phoneNumber: '',
  password: '',
  confirmPassword: '',
  message: '',
  acceptTerms: false,
}

const validate = {
  companyName: agencyValidation.companyName,
  publicName: agencyValidation.publicName,
  cuit: agencyValidation.cuit,
  address: agencyValidation.address,
  webURL: agencyValidation.webURL,
  email: agencyValidation.email,
  phoneNumber: agencyValidation.phoneNumber,
  password: userValidation.password,
  confirmPassword: userValidation.confirmPassword,
  contactName: (value) => {
    const trimmed = String(value ?? '').trim()
    const { min, max } = AGENCY_SIGNUP_LIMITS.contactName
    if (!trimmed) return 'Indique el nombre de quien será el responsable de la cuenta.'
    if (trimmed.length < min) return `El nombre debe tener al menos ${min} caracteres.`
    if (trimmed.length > max) return `El nombre no puede superar los ${max} caracteres.`
    return null
  },
  message: (value) =>
    String(value ?? '').trim().length > AGENCY_SIGNUP_LIMITS.message.max
      ? `El mensaje no puede superar los ${AGENCY_SIGNUP_LIMITS.message.max} caracteres.`
      : null,
  acceptTerms: (value) => (value ? null : 'Debe aceptar los términos y condiciones.'),
}

const CONFLICT_MESSAGES = {
  cuit: 'Ya hay una inmobiliaria registrada con este CUIT.',
  companyName: 'Ya hay una inmobiliaria registrada con esta razón social.',
  email: 'Este email ya está registrado.',
  phoneNumber: 'Este teléfono ya está registrado.',
  address: 'Ya hay una inmobiliaria registrada en esta dirección.',
}

/** Traduce el error del alta a `{ message, fieldErrors }` para el formulario. */
function describeSignupError(error) {
  if (!(error instanceof ApiError)) {
    return { message: 'Ocurrió un error inesperado al enviar la solicitud.', fieldErrors: {} }
  }
  if (error.isConflict) {
    const field = agencyConflictField(error.message)
    return field
      ? { message: CONFLICT_MESSAGES[field], fieldErrors: { [field]: CONFLICT_MESSAGES[field] } }
      : { message: 'Alguno de los datos ya está registrado.', fieldErrors: {} }
  }
  // RateLimitFilter: la misma IP ya pidió varias altas en la última hora.
  if (error.status === 429) {
    return { message: 'Se enviaron demasiadas solicitudes desde esta conexión. Probá de nuevo más tarde.', fieldErrors: {} }
  }
  // El mail a Zaguan no salió: el backend no guardó nada, se puede reintentar.
  if (error.status === 503) {
    return { message: 'No pudimos enviar la solicitud en este momento. Probá de nuevo en unos minutos.', fieldErrors: {} }
  }
  return { message: error.message, fieldErrors: error.fieldErrors }
}

export default function AgencySignup() {
  // 'idle', 'submitting', 'error' o 'sent' (la solicitud salió).
  const [status, setStatus] = useState({ state: 'idle' })
  const abortRef = useRef(null)

  const form = useForm({
    mode: 'uncontrolled',
    initialValues,
    validateInputOnBlur: true,
    validate,
  })

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSubmit = async (values) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ state: 'submitting' })

    try {
      const request = toAgencySignupRequest(values)
      await requestAgencySignup(request, { signal: controller.signal })
      setStatus({ state: 'sent', email: request.email, companyName: request.companyName })
    } catch (error) {
      if (controller.signal.aborted) return
      const { message, fieldErrors } = describeSignupError(error)
      const fields = Object.keys(fieldErrors)
      if (fields.length > 0) {
        form.setErrors(fieldErrors)
        form.getInputNode(fields[0])?.focus()
      }
      setStatus({ state: 'error', message })
    }
  }

  const onSubmit = (event) => form.onSubmit(handleSubmit)(event)

  if (status.state === 'sent') {
    return (
      <AuthLayout title="Solicitud enviada">
        <Alert color="success" icon={<IconMailCheck />} title="Recibimos tus datos">
          Vamos a verificar a <strong>{status.companyName}</strong> y te avisamos a {status.email} cuando la
          cuenta esté aprobada. Desde ese momento vas a poder iniciar sesión con ese email y tu contraseña.
        </Alert>
        <Button component={Link} to="/login" fullWidth mt="xl" size="md" radius="md" variant="light">
          Volver al inicio de sesión
        </Button>
      </AuthLayout>
    )
  }

  const isSubmitting = status.state === 'submitting'
  // Props comunes de todos los inputs.
  const field = (name) => ({ size: 'md', radius: 'md', ...form.getInputProps(name) })

  return (
    <AuthLayout title="Registrá tu inmobiliaria">
      <Text c="dimmed" mb="lg">
        Completá los datos y los revisamos. Cuando aprobemos la cuenta te llega un mail y ya podés entrar.
      </Text>

      {status.state === 'error' && (
        <Alert
          color="danger"
          icon={<IconAlertTriangle />}
          title="No se pudo enviar la solicitud"
          mb="md"
          withCloseButton
          onClose={() => setStatus({ state: 'idle' })}
        >
          {status.message}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate>
        <Divider label="La inmobiliaria" labelPosition="left" mb="sm" />
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput
            label="Razón social"
            placeholder="Hábitat Prime S.R.L."
            maxLength={AGENCY_LIMITS.companyName.max}
            withAsterisk
            key={form.key('companyName')}
            {...field('companyName')}
          />
          <TextInput
            label="Nombre comercial"
            placeholder="Hábitat Prime"
            maxLength={AGENCY_LIMITS.publicName.max}
            withAsterisk
            key={form.key('publicName')}
            {...field('publicName')}
          />
        </SimpleGrid>
        <TextInput
          label="CUIT"
          placeholder="30-71234567-1"
          inputMode="numeric"
          maxLength={13}
          mt="md"
          withAsterisk
          key={form.key('cuit')}
          {...field('cuit')}
          onBlur={(event) => {
            form.setFieldValue('cuit', formatCuit(event.currentTarget.value))
            form.validateField('cuit')
          }}
        />
        <TextInput
          label="Dirección"
          placeholder="Av. Pellegrini 1234, Rosario"
          maxLength={AGENCY_LIMITS.address.max}
          mt="md"
          withAsterisk
          key={form.key('address')}
          {...field('address')}
        />
        <TextInput
          label="Sitio web"
          placeholder="habitatprime.com.ar"
          autoComplete="url"
          maxLength={AGENCY_LIMITS.webURL.max}
          mt="md"
          key={form.key('webURL')}
          {...field('webURL')}
          onBlur={(event) => {
            const value = event.currentTarget.value
            if (value.trim()) form.setFieldValue('webURL', normalizeWebUrl(value))
            form.validateField('webURL')
          }}
        />

        <Divider label="Tu cuenta" labelPosition="left" mt="xl" mb="sm" />
        <TextInput
          label="Nombre del responsable"
          placeholder="María Pérez"
          autoComplete="name"
          maxLength={AGENCY_SIGNUP_LIMITS.contactName.max}
          withAsterisk
          key={form.key('contactName')}
          {...field('contactName')}
        />
        <TextInput
          label="Email"
          placeholder="hola@inmobiliaria.com"
          description="Con este email vas a iniciar sesión"
          type="email"
          autoComplete="email"
          maxLength={AGENCY_LIMITS.email.max}
          mt="md"
          withAsterisk
          key={form.key('email')}
          {...field('email')}
        />
        <TextInput
          label="Teléfono"
          placeholder="+5493415551234"
          type="tel"
          autoComplete="tel"
          mt="md"
          withAsterisk
          key={form.key('phoneNumber')}
          {...field('phoneNumber')}
          onBlur={(event) => {
            form.setFieldValue('phoneNumber', normalizePhone(event.currentTarget.value))
            form.validateField('phoneNumber')
          }}
        />
        <SimpleGrid cols={{ base: 1, sm: 2 }} mt="md">
          <PasswordInput
            label="Contraseña"
            placeholder={`Entre ${USER_LIMITS.password.min} y ${USER_LIMITS.password.max} caracteres`}
            autoComplete="new-password"
            maxLength={USER_LIMITS.password.max}
            withAsterisk
            key={form.key('password')}
            {...field('password')}
          />
          <PasswordInput
            label="Repetir contraseña"
            placeholder="Repetí tu contraseña"
            autoComplete="new-password"
            maxLength={USER_LIMITS.password.max}
            withAsterisk
            key={form.key('confirmPassword')}
            {...field('confirmPassword')}
          />
        </SimpleGrid>
        <Textarea
          label="Mensaje"
          placeholder="Algo que quieras contarnos (opcional)"
          autosize
          minRows={2}
          maxRows={6}
          maxLength={AGENCY_SIGNUP_LIMITS.message.max}
          mt="md"
          key={form.key('message')}
          {...field('message')}
        />

        <Checkbox
          label="Acepto los términos y condiciones"
          mt="xl"
          key={form.key('acceptTerms')}
          {...form.getInputProps('acceptTerms', { type: 'checkbox' })}
        />

        <Button type="submit" fullWidth mt="xl" size="md" radius="md" loading={isSubmitting}>
          Enviar solicitud
        </Button>
      </form>

      <Text mt="lg">
        ¿Sos agente de una inmobiliaria?{' '}
        <Anchor component={Link} to="/registro" fw={500}>
          Registrate con su código
        </Anchor>
      </Text>
      <Text mt="xs">
        ¿Ya tenés una cuenta?{' '}
        <Anchor component={Link} to="/login" fw={500}>
          Iniciá sesión
        </Anchor>
      </Text>
    </AuthLayout>
  )
}
