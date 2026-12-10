import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Alert, Anchor, Button, Checkbox, Group, Modal, PasswordInput, Text, TextInput } from '@mantine/core'
import { useForm } from '@mantine/form'
import { useDisclosure } from '@mantine/hooks'
import { IconAlertTriangle, IconCircleCheck, IconClockExclamation, IconKey, IconMailCheck } from '@tabler/icons-react'

import AuthLayout from '../../layouts/AuthLayout.jsx'
import { useAuth } from '../../context/auth-context.js'
import { ApiError } from '../../services/api.js'
import { requestPasswordReset } from '../../services/auth.js'
import { USER_LIMITS } from '../../services/users.js'
import { userValidation } from './user-form.js'

/**
 * "¿Olvidaste tu contraseña?": pide el email y el backend manda el link para
 * elegir una nueva. Se monta recién al abrir el modal, así arranca limpio cada vez.
 */
function ForgotPasswordForm({ initialEmail, onClose }) {
  // 'idle', 'submitting', 'sent' o 'error'.
  const [status, setStatus] = useState({ state: 'idle' })
  const abortRef = useRef(null)

  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: initialEmail },
    validateInputOnBlur: true,
    validate: { email: userValidation.email },
  })

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSubmit = async ({ email }) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ state: 'submitting' })

    try {
      await requestPasswordReset(email, { signal: controller.signal })
      setStatus({ state: 'sent', email: email.trim().toLowerCase() })
    } catch (error) {
      if (controller.signal.aborted) return
      setStatus({
        state: 'error',
        message: error.message ?? 'Ocurrió un error inesperado al pedir el link.',
      })
    }
  }

  const onSubmit = (event) => form.onSubmit(handleSubmit)(event)

  // El backend responde igual exista o no la cuenta: el mensaje tampoco lo afirma.
  if (status.state === 'sent') {
    return (
      <>
        <Alert color="teal" icon={<IconMailCheck />} title="Revisá tu correo">
          Si {status.email} tiene una cuenta, te llega un mail con un link para elegir una contraseña
          nueva. El link dura una hora y sirve una sola vez. Si no lo ves, buscalo en spam.
        </Alert>
        <Group justify="flex-end" mt="lg">
          <Button onClick={onClose}>Entendido</Button>
        </Group>
      </>
    )
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <Text size="sm" mb="md">
        Escribí el email de tu cuenta y te mandamos un link para elegir una contraseña nueva.
      </Text>

      {status.state === 'error' && (
        <Alert color="red" icon={<IconAlertTriangle />} mb="md">
          {status.message}
        </Alert>
      )}

      <TextInput
        label="Email"
        type="email"
        placeholder="hola@inmobiliaria.com"
        autoComplete="email"
        radius="md"
        maxLength={USER_LIMITS.email.max}
        data-autofocus
        key={form.key('email')}
        {...form.getInputProps('email')}
      />
      <Group justify="flex-end" mt="lg">
        <Button variant="default" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={status.state === 'submitting'}>
          Enviar link
        </Button>
      </Group>
    </form>
  )
}

/** A dónde va después de entrar si no venía de otra pantalla del panel. */
const AFTER_LOGIN = '/dashboard'

/**
 * Pantalla de login: `POST /api/auth/login`. Si sale bien, el usuario queda
 * guardado en la sesión (AuthContext) y se entra al panel.
 */
export default function Login() {
  const navigate = useNavigate()
  const location = useLocation()
  const { login, user, expired } = useAuth()
  // Lo deja el registro al terminar: `{ name, email }` de la cuenta recién creada.
  const registered = location.state?.registered
  // Lo deja RequireAuth (App.jsx): la pantalla del panel a la que se quería entrar.
  const from = location.state?.from
  // Lo deja ResetPassword al cambiar la contraseña con el link del mail.
  const passwordReset = location.state?.passwordReset

  const [status, setStatus] = useState({ state: 'idle' })
  const abortRef = useRef(null)
  // ResetPassword manda `forgot: true` cuando el link venció, para pedir otro de una.
  const [forgotOpened, forgot] = useDisclosure(Boolean(location.state?.forgot))
  // Si ya escribió el email en el login, el modal arranca con ese.
  const [forgotEmail, setForgotEmail] = useState('')
  const openForgot = () => {
    setForgotEmail(form.getValues().email)
    forgot.open()
  }

  const form = useForm({
    mode: 'uncontrolled',
    initialValues: { email: registered?.email ?? '', password: '', remember: false },
    validateInputOnBlur: true,
    validate: {
      email: userValidation.email,
      password: (value) => (value ? null : 'Indique la contraseña.'),
    },
  })

  useEffect(() => () => abortRef.current?.abort(), [])

  const handleSubmit = async (values) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setStatus({ state: 'submitting' })

    try {
      await login(values, { signal: controller.signal })
      navigate(from ?? AFTER_LOGIN, { replace: true })
    } catch (error) {
      if (controller.signal.aborted) return
      // 401: email inexistente, usuario dado de baja o contraseña incorrecta.
      // El backend no dice cuál a propósito, y acá tampoco.
      // 400: la contraseña no cumple 8 a 20 caracteres; tampoco puede ser correcta.
      const badCredentials = error instanceof ApiError && (error.status === 401 || error.status === 400)
      // 403: la contraseña es correcta, pero su inmobiliaria todavía no fue aprobada.
      const pendingAgency = error instanceof ApiError && error.status === 403
      setStatus({
        state: 'error',
        message: badCredentials
          ? 'El email o la contraseña no son correctos.'
          : pendingAgency
            ? 'Tu inmobiliaria todavía no fue verificada. Te avisamos por mail cuando esté aprobada.'
            : error.message ?? 'Ocurrió un error inesperado al iniciar sesión.',
      })
    }
  }

  const onSubmit = (event) => form.onSubmit(handleSubmit)(event)

  // Ya hay sesión (la cookie sigue vigente): directo al panel.
  if (user) return <Navigate to={from ?? AFTER_LOGIN} replace />

  return (
    <AuthLayout title="Iniciá sesión">
      {expired && status.state !== 'error' && (
        <Alert color="yellow" icon={<IconClockExclamation />} title="Tu sesión venció" mb="md">
          Volvé a iniciar sesión para seguir donde estabas.
        </Alert>
      )}

      {registered && status.state !== 'error' && (
        <Alert color="success" icon={<IconCircleCheck />} title="Cuenta creada" mb="md">
          {registered.name}, tu cuenta quedó registrada con {registered.email}.
        </Alert>
      )}

      {passwordReset && status.state !== 'error' && (
        <Alert color="teal" icon={<IconCircleCheck />} title="Contraseña cambiada" mb="md">
          Ya podés iniciar sesión con tu contraseña nueva.
        </Alert>
      )}

      {status.state === 'error' && (
        <Alert
          color="danger"
          icon={<IconAlertTriangle />}
          title="No se pudo iniciar sesión"
          mb="md"
          withCloseButton
          onClose={() => setStatus({ state: 'idle' })}
        >
          {status.message}
        </Alert>
      )}

      <form onSubmit={onSubmit} noValidate>
        <TextInput
          label="Email"
          type="email"
          placeholder="hola@inmobiliaria.com"
          autoComplete="email"
          size="md"
          radius="md"
          maxLength={USER_LIMITS.email.max}
          key={form.key('email')}
          {...form.getInputProps('email')}
        />
        <PasswordInput
          label="Contraseña"
          placeholder="Tu contraseña"
          autoComplete="current-password"
          mt="md"
          size="md"
          radius="md"
          maxLength={USER_LIMITS.password.max}
          key={form.key('password')}
          {...form.getInputProps('password')}
        />

        <Group justify="space-between" mt="xl">
          <Checkbox
            label="Mantener sesión iniciada"
            key={form.key('remember')}
            {...form.getInputProps('remember', { type: 'checkbox' })}
          />
          <Anchor component="button" type="button" size="sm" c="dimmed" onClick={openForgot}>
            ¿Olvidaste tu contraseña?
          </Anchor>
        </Group>

        <Button type="submit" fullWidth mt="xl" size="md" radius="md" loading={status.state === 'submitting'}>
          Iniciar sesión
        </Button>
      </form>

      <Modal
        opened={forgotOpened}
        onClose={forgot.close}
        title={
          <Group gap="xs">
            <IconKey size={18} />
            <Text fw={600}>Recuperar la contraseña</Text>
          </Group>
        }
        centered
        radius="md"
      >
        <ForgotPasswordForm initialEmail={forgotEmail} onClose={forgot.close} />
      </Modal>

      <Text mt="lg">
        ¿No tenés una cuenta?{' '}
        <Anchor component={Link} to="/registro" fw={500}>
          Registrate
        </Anchor>
      </Text>
      <Text mt="xs">
        ¿Tenés una inmobiliaria?{' '}
        <Anchor component={Link} to="/registro-inmobiliaria" fw={500}>
          Registrala
        </Anchor>
      </Text>
    </AuthLayout>
  )
}
