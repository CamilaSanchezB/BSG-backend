/**
 * Esquemas de entrada del modulo usuarios.
 *
 * El campo `contrasena` NO EXISTE en ninguno de estos esquemas, y eso es
 * deliberado: con `.strict()`, si el panel manda una contrasena en el alta
 * recibe 400 `campo_no_permitido`. La credencial la define siempre el titular
 * canjeando una invitacion (ISO 27001 A.5.17).
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

/* Minimo 12 y maximo 128. El maximo no es capricho: sin tope, un cuerpo de
   megabytes convierte el hasheo Argon2 en una denegacion de servicio. */
export const contrasenaSchema = z
  .string()
  .min(12, 'debe tener al menos 12 caracteres')
  .max(128, 'no puede superar los 128 caracteres');

/**
 * Nombre de rol: la clave natural de `roles.nombre` (UNIQUE).
 *
 * Se valida solo el FORMATO aqui, no la lista de valores. Un enum fijo en el
 * codigo haria que un rol creado desde el ABM no se pudiera asignar hasta
 * desplegar el backend, que es exactamente el acoplamiento que el panel pidio
 * evitar con los modulos. La existencia se comprueba contra la tabla `roles`
 * en el servicio, que devuelve 400 con el nombre del rol inexistente.
 */
export const nombreRol = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9_]{2,39}$/,
    'tiene que empezar con minuscula y usar solo minusculas, digitos y _ (3 a 40)',
  );

export const listarUsuariosQuery = z
  .object({
    pagina: z.coerce.number().int().positive().default(1),
    porPagina: z.coerce.number().int().positive().max(100).default(20),
    /** Texto libre sobre nombre y email. */
    busqueda: z.string().trim().min(1).max(100).optional(),
    /* `activo` sin valor por defecto: el listado muestra activos e inactivos
       salvo que se pida lo contrario. Un panel de administracion que esconde
       los usuarios desactivados hace invisible justo lo que hay que revisar
       en una auditoria de accesos (A.5.18). */
    activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    esAgente: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    rol: nombreRol.optional(),
    idCliente: uuidSchema.optional(),
  })
  .strict();

export const usuarioIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const crearUsuarioBody = z
  .object({
    email: z.string().trim().toLowerCase().email().max(254),
    nombre: z.string().trim().min(2).max(120),
    /* Al menos un rol: un usuario sin roles no puede hacer nada. El tope de
       20 es arbitrario pero acotado: antes era 4 porque habia 4 roles fijos,
       y con el ABM publicado esa cuenta ya no vale. */
    roles: z.array(nombreRol).min(1).max(20),
    /** true = usuario interno que atiende tickets (fila en `agentes`). */
    esAgente: z.boolean().default(false),
    /** Partners sobre los que se habilita, para usuarios de cliente. */
    idClientes: z.array(uuidSchema).max(50).default([]),
    /** Area predeterminada al cargar tickets (opcional, solo para usuarios de cliente). */
    idAreaPredeterminada: uuidSchema.nullable().optional(),
    /** Contrasena manual opcional. Si se omite, se genera invitacion y se envia por correo. */
    contrasena: contrasenaSchema.optional(),
  })
  .strict()
  .refine((d) => d.esAgente || d.idClientes.length > 0, {
    message:
      'un usuario que no es agente interno tiene que estar habilitado sobre al menos un cliente',
    path: ['idClientes'],
  })
  .refine((d) => !(d.esAgente && d.idClientes.length > 0), {
    message: 'un agente interno no se habilita sobre clientes',
    path: ['idClientes'],
  })
  .refine((d) => !(d.esAgente && d.idAreaPredeterminada != null), {
    message: 'un agente interno no tiene area predeterminada',
    path: ['idAreaPredeterminada'],
  });

/**
 * Edicion parcial.
 *
 * `email` no es editable a proposito: es el identificador de la cuenta y
 * cambiarlo sin revalidar la casilla permitiria apropiarse de una sesion
 * ajena. Si llega, el esquema estricto devuelve 400 `campo_no_permitido`.
 *
 * Desactivar es `activo: false` aca, no una ruta aparte: es un atributo del
 * usuario y no una operacion distinta.
 */
export const actualizarUsuarioBody = z
  .object({
    nombre: z.string().trim().min(2).max(120).optional(),
    activo: z.boolean().optional(),
    roles: z.array(nombreRol).min(1).max(20).optional(),
    esAgente: z.boolean().optional(),
    idClientes: z.array(uuidSchema).max(50).optional(),
    idAreaPredeterminada: uuidSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (d) =>
      d.nombre !== undefined ||
      d.activo !== undefined ||
      d.roles !== undefined ||
      d.esAgente !== undefined ||
      d.idClientes !== undefined ||
      d.idAreaPredeterminada !== undefined,
    { message: 'hay que enviar al menos un campo a modificar' },
  );

/** Canje de la invitacion o restablecimiento. Es publico: no hay sesion todavia. */
export const canjearInvitacionBody = z
  .object({
    token: z.string().trim().min(20).max(200),
    contrasena: contrasenaSchema,
  })
  .strict();

/** Restablecimiento de contrasena por un administrador. */
export const restablecerContrasenaBody = z
  .object({
    modo: z.enum(['invitacion', 'manual']),
    contrasena: contrasenaSchema.optional(),
  })
  .strict()
  .refine((d) => (d.modo === 'manual' ? d.contrasena !== undefined : d.contrasena === undefined), {
    message: 'en modo manual debe enviar contrasena; en modo invitacion no debe enviarla',
    path: ['contrasena'],
  });

export const tokenParams = z
  .object({
    token: z.string().trim().min(20).max(200),
  })
  .strict();

export type ListarUsuariosQuery = z.infer<typeof listarUsuariosQuery>;
export type UsuarioIdParams = z.infer<typeof usuarioIdParams>;
export type CrearUsuarioBody = z.infer<typeof crearUsuarioBody>;
export type ActualizarUsuarioBody = z.infer<typeof actualizarUsuarioBody>;
export type CanjearInvitacionBody = z.infer<typeof canjearInvitacionBody>;
export type RestablecerContrasenaBody = z.infer<typeof restablecerContrasenaBody>;
export type TokenParams = z.infer<typeof tokenParams>;
