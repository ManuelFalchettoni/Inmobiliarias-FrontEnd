/**
 * Valores por defecto y validación del alta de usuario.
 *
 * Lo usan el registro público (`/registro`, entra como AGENT) y el alta desde el
 * panel (`/dashboard/usuarios/nuevo`, con rol a elección). Las reglas replican
 * el `UserRequest` del backend para que el error aparezca antes del 400.
 */
import { ApiError } from '../../services/api.js'
import { isValidCuit, normalizePhone, onlyDigits } from '../../services/agencies.js'
import { PUBLIC_SIGNUP_ROL, USER_LIMITS, userConflictField } from '../../services/users.js'

const CONFLICT_MESSAGES = {
  email: 'Ya existe una cuenta con este email.',
  phoneNumber: 'Este teléfono ya está registrado en otra cuenta.',
}

/**
 * Traduce el error del alta a `{ message, fieldErrors }`: los 400 de validación
 * traen el campo en el mensaje y los 409 se reconocen por su prefijo.
 */
export function describeUserError(error) {
  // `instanceof` pregunta si el error es un ApiError (vino del backend) o algo
  // inesperado del navegador. Solo los ApiError traen status y campos.
  if (!(error instanceof ApiError)) {
    return { message: 'Ocurrió un error inesperado al crear la cuenta.', fieldErrors: {} }
  }
  // El código de registro no existe o es de una inmobiliaria dada de baja.
  if (error.status === 400 && String(error.message).toLowerCase() === 'invalid agency code') {
    const message = 'El código no corresponde a ninguna inmobiliaria. Revisalo con tu inmobiliaria.'
    return { message, fieldErrors: { agencyCode: message } }
  }
  if (error.isConflict) {
    const field = userConflictField(error.message)
    // `{ [field]: ... }`: la clave del objeto sale de la variable. Si field es
    // 'email', queda { email: 'Ya existe una cuenta con este email.' }.
    return field
      ? { message: CONFLICT_MESSAGES[field], fieldErrors: { [field]: CONFLICT_MESSAGES[field] } }
      : { message: 'Alguno de los datos ya está registrado.', fieldErrors: {} }
  }
  return { message: error.message, fieldErrors: error.fieldErrors }
}

export const userDefaultValues = {
  name: '',
  email: '',
  phoneNumber: '',
  password: '',
  confirmPassword: '',
  rol: PUBLIC_SIGNUP_ROL,
  acceptTerms: false,
}

// Email: algo sin espacios ni @, una @, algo, un punto y al menos 2 caracteres
// al final ("juan@mail.com"). `^` y `$` obligan a que toda la cadena coincida.
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Reglas de Mantine Form: una función por campo que recibe el valor (y todos
 * los valores del formulario como segundo argumento) y devuelve el mensaje de
 * error, o `null` si está bien.
 */
export const userValidation = {
  name: (value) => {
    const trimmed = String(value ?? '').trim()
    const { min, max } = USER_LIMITS.name
    if (!trimmed) return 'Indique el nombre.'
    if (trimmed.length < min) return `El nombre debe tener al menos ${min} caracteres.`
    if (trimmed.length > max) return `El nombre no puede superar los ${max} caracteres.`
    return null
  },

  email: (value) => {
    const trimmed = String(value ?? '').trim()
    if (!trimmed) return 'Indique el email.'
    if (!EMAIL_PATTERN.test(trimmed)) return 'El email no tiene un formato válido.'
    if (trimmed.length > USER_LIMITS.email.max) {
      return `El email no puede superar los ${USER_LIMITS.email.max} caracteres.`
    }
    return null
  },

  phoneNumber: (value) => {
    const raw = String(value ?? '').trim()
    if (!raw) return 'Indique un teléfono de contacto.'
    // Un + opcional al principio (`\+?`) y después solo dígitos, espacios,
    // paréntesis y guiones.
    if (!/^\+?[\d\s()-]+$/.test(raw)) return 'Use solo números, espacios, guiones y un + inicial.'

    // El largo se mide sobre el teléfono compactado, que es lo que se guarda.
    const { min, max } = USER_LIMITS.phoneNumber
    const normalized = normalizePhone(raw)
    if (normalized.length < min) return `El teléfono debe tener al menos ${min} dígitos.`
    if (normalized.length > max) return `El teléfono no puede superar los ${max} caracteres (con el + del país).`
    return null
  },

  password: (value) => {
    const { min, max } = USER_LIMITS.password
    if (!value) return 'Indique una contraseña.'
    if (value.length < min) return `La contraseña debe tener al menos ${min} caracteres.`
    if (value.length > max) return `La contraseña no puede superar los ${max} caracteres.`
    return null
  },

  // Usa el segundo argumento (`values`) para comparar con otro campo. Esta
  // regla existe solo en el front: el backend no recibe la repetición.
  confirmPassword: (value, values) => {
    if (!value) return 'Repita la contraseña.'
    return value === values.password ? null : 'Las contraseñas no coinciden.'
  },

  rol: (value) => (value ? null : 'Elija un rol.'),

  acceptTerms: (value) => (value ? null : 'Debe aceptar los términos y condiciones.'),
}

/**
 * Campos que solo pide el alta desde el panel: el registro público no tiene
 * inmobiliaria. CUIT y matrícula son opcionales, pensados para los agentes.
 */
export const panelUserDefaultValues = {
  agencyId: null,
  cuit: '',
  license: '',
}

export const panelUserValidation = {
  agencyId: (value) => (value ? null : 'Elija la inmobiliaria del usuario.'),

  cuit: (value) => {
    const digits = onlyDigits(value)
    // Opcional: vacío es válido. Si se escribe algo, se valida completo.
    if (!digits) return null
    if (digits.length !== 11) return 'El CUIT debe tener 11 dígitos.'
    if (!isValidCuit(value)) return 'El dígito verificador no coincide. Revise el número.'
    return null
  },

  license: (value) => {
    const { max } = USER_LIMITS.license
    return String(value ?? '').trim().length > max
      ? `La matrícula no puede superar los ${max} caracteres.`
      : null
  },
}
