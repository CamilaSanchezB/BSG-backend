/**
 * Esquemas de entrada del ABM de roles.
 *
 * `nombre` NO existe en el cuerpo del PATCH, y eso es deliberado: con
 * `.strict()`, mandarlo da 400 `campo_no_permitido`. El nombre es el
 * identificador en uso (viaja en `POST /usuarios`, en `GET /usuarios?rol=` y
 * en `usuario.roles`), y el panel reconoce al rol administrador por su nombre
 * para deshabilitar las casillas que causarian auto-bloqueo: renombrarlo
 * apagaria esa guarda sin ningun error visible.
 */
import { z } from 'zod';

export const uuidSchema = z.string().uuid('debe ser un UUID valido');

/**
 * Alfabeto restringido a proposito: el nombre viaja como clave en query
 * params y en arrays JSON, asi que no hay que escaparlo nunca.
 */
export const nombreRolNuevo = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9_]{2,39}$/,
    'tiene que empezar con minuscula y usar solo minusculas, digitos y _ (3 a 40)',
  );

export const descripcionRol = z.string().trim().min(3).max(200);

/**
 * Una celda de la matriz.
 *
 * `modulo` no se valida contra un enum fijo del codigo: se comprueba contra la
 * tabla `modulos` en el servicio. Si estuviera en un enum, agregar un modulo
 * a la base exigiria desplegar el backend para poder asignarlo.
 */
export const permisoModulo = z
  .object({
    modulo: z.string().trim().min(1).max(30),
    lectura: z.boolean(),
    escritura: z.boolean(),
  })
  .strict();

/**
 * La matriz completa.
 *
 * Invariante: escritura sin lectura no existe. Un rol que puede modificar un
 * modulo pero no verlo no es mas restrictivo, es incoherente. El panel lo hace
 * imposible en la interfaz, pero el backend lo rechaza igual en lugar de
 * normalizarlo en silencio: si llega, es un bug de algun cliente y conviene
 * que se note.
 *
 * La ruta del error apunta a la celda exacta (`permisos.3.escritura`) porque
 * es la grafia que ya produce el middleware de validacion para los arrays.
 */
export const matrizPermisos = z
  .array(permisoModulo)
  .min(1)
  .max(50)
  .superRefine((permisos, ctx) => {
    const vistos = new Set<string>();

    permisos.forEach((p, i) => {
      if (vistos.has(p.modulo)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [i, 'modulo'],
          message: 'el modulo aparece repetido en la matriz',
        });
      }
      vistos.add(p.modulo);

      if (p.escritura && !p.lectura) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [i, 'escritura'],
          message: 'no se puede conceder escritura sin lectura',
        });
      }
    });
  });

export const rolIdParams = z
  .object({
    id: uuidSchema,
  })
  .strict();

export const crearRolBody = z
  .object({
    nombre: nombreRolNuevo,
    descripcion: descripcionRol,
    permisos: matrizPermisos,
  })
  .strict();

/**
 * Edicion parcial. Sin `nombre` (ver cabecera) y con al menos un campo:
 * un PATCH vacio seria una escritura que no escribe y ademas invalidaria el
 * testigo de concurrencia de otro cliente sin motivo.
 */
export const actualizarRolBody = z
  .object({
    descripcion: descripcionRol.optional(),
    permisos: matrizPermisos.optional(),
    /** Testigo de concurrencia optimista, igual que en tickets. */
    fechaActualizacion: z
      .string()
      .datetime({ offset: true, message: 'debe ser una fecha ISO-8601 con zona' })
      .optional(),
  })
  .strict()
  .refine((d) => d.descripcion !== undefined || d.permisos !== undefined, {
    message: 'hay que enviar al menos uno de: descripcion, permisos',
  });

export type CrearRolBody = z.infer<typeof crearRolBody>;
export type ActualizarRolBody = z.infer<typeof actualizarRolBody>;
export type RolIdParams = z.infer<typeof rolIdParams>;
export type PermisoModulo = z.infer<typeof permisoModulo>;
