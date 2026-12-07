/**
 * Validacion de tipo de archivo POR CONTENIDO.
 *
 * ISO 27001 A.8.7 (proteccion contra codigo malicioso) y A.8.28.
 *
 * No se confia ni en la extension ni en el `Content-Type` del multipart: las
 * dos las elige el cliente y el navegador deja mentir en las dos. Un .pdf que
 * en realidad es un HTML con un script, servido desde el origen de la API,
 * seria XSS almacenado.
 *
 * Se lee la firma de los primeros bytes. Para los tipos de texto, que no
 * tienen firma, se valida que el contenido sea UTF-8 valido y sin bytes NUL.
 */

export interface TipoPermitido {
  /** Lo que se guarda en `archivos.mime_type`. */
  mime: string;
  /** Extension con la que se guarda en disco. */
  extension: string;
}

/** Firma de bytes al inicio del archivo. */
interface Firma {
  mime: string;
  extension: string;
  bytes: readonly number[];
  /** Desplazamiento donde empieza la firma. */
  desde?: number;
  /** Comprobacion extra para contenedores que comparten firma. */
  extra?: (b: Buffer) => boolean;
}

/* ZIP: docx y xlsx son contenedores ZIP, asi que comparten la firma PK\x03\x04
   y hay que mirar adentro para distinguirlos. No se descomprime: se busca la
   cadena del directorio interno, que aparece en claro en el encabezado local
   de la primera entrada. */
function zipContiene(b: Buffer, marca: string): boolean {
  /* Solo los primeros 4 KiB: la primera entrada de un OOXML esta al inicio y
     recorrer el archivo entero por cada subida seria gratuito para un
     atacante que mande 10 MB de ZIP. */
  return b.subarray(0, 4096).includes(marca);
}

const FIRMAS: readonly Firma[] = [
  { mime: 'application/pdf', extension: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46] }, // %PDF
  { mime: 'image/png', extension: 'png', bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/jpeg', extension: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  /* WEBP: "RIFF" .... "WEBP" — el tamano va en medio, asi que se comprueba
     la firma del contenedor y la marca en el byte 8. */
  {
    mime: 'image/webp',
    extension: 'webp',
    bytes: [0x52, 0x49, 0x46, 0x46],
    extra: (b) => b.subarray(8, 12).toString('latin1') === 'WEBP',
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
    bytes: [0x50, 0x4b, 0x03, 0x04],
    extra: (b) => zipContiene(b, 'word/'),
  },
  {
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: 'xlsx',
    bytes: [0x50, 0x4b, 0x03, 0x04],
    extra: (b) => zipContiene(b, 'xl/'),
  },
];

/** Tipos de texto, que se reconocen por contenido y no por firma. */
const TEXTO: readonly TipoPermitido[] = [
  { mime: 'text/csv', extension: 'csv' },
  { mime: 'text/plain', extension: 'txt' },
];

/** Para mostrar en los mensajes de error y en la UI. */
export const EXTENSIONES_PERMITIDAS: readonly string[] = [
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
  'csv',
  'docx',
  'xlsx',
];

function coincide(buffer: Buffer, firma: Firma): boolean {
  const desde = firma.desde ?? 0;
  if (buffer.length < desde + firma.bytes.length) return false;
  for (let i = 0; i < firma.bytes.length; i += 1) {
    if (buffer[desde + i] !== firma.bytes[i]) return false;
  }
  return firma.extra ? firma.extra(buffer) : true;
}

/**
 * Texto plano aceptable: UTF-8 valido y sin bytes NUL.
 *
 * El NUL es la senal practica de que algo binario se esta haciendo pasar por
 * texto. Y se exige UTF-8 porque es lo que el resto del sistema asume: un
 * CSV en otra codificacion llegaria con los acentos roto y seria indistinguible
 * de los problemas de encoding que ya tuvimos.
 */
function esTextoUtf8(buffer: Buffer): boolean {
  if (buffer.includes(0x00)) return false;
  /* TextDecoder con fatal:true falla ante una secuencia UTF-8 invalida, que es
     exactamente la comprobacion que hace falta. */
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Determina el tipo real del contenido.
 *
 * `extensionDeclarada` solo se usa para desempatar entre csv y txt, que son
 * indistinguibles por contenido. Nunca para decidir si el archivo se acepta.
 */
export function detectarTipo(
  buffer: Buffer,
  extensionDeclarada: string,
): TipoPermitido | null {
  for (const firma of FIRMAS) {
    if (coincide(buffer, firma)) {
      return { mime: firma.mime, extension: firma.extension };
    }
  }

  if (esTextoUtf8(buffer)) {
    const ext = extensionDeclarada.toLowerCase();
    const texto = TEXTO.find((t) => t.extension === ext);
    /* Si no declaro csv ni txt pero el contenido es texto, se guarda como
       txt: aceptar el contenido es la decision, el nombre solo elige la
       etiqueta. */
    return texto ?? { mime: 'text/plain', extension: 'txt' };
  }

  return null;
}

/** Extension del nombre original, sin punto y en minusculas. */
export function extensionDe(nombre: string): string {
  const i = nombre.lastIndexOf('.');
  if (i <= 0 || i === nombre.length - 1) return '';
  return nombre.slice(i + 1).toLowerCase();
}

/* ---------------------------------------------------------------------
   Familias de tipo, para el filtro del explorador
   --------------------------------------------------------------------- */

/**
 * Agrupacion por lo que el usuario entiende, no por mime exacto.
 *
 * El panel filtra por familia porque "planilla" es lo que la persona busca,
 * no `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`.
 *
 * `csv` cae en `texto` y no en `planilla` a proposito: el panel lo
 * previsualiza como texto plano, igual que un `.txt`, y la coherencia entre
 * el filtro y lo que se ve al abrirlo importa mas que la taxonomia.
 *
 * `otro` no tiene mimes propios: es el complemento del resto. Hoy esta vacio
 * en la practica, pero existe para que los archivos de una tanda vieja o de
 * un tipo que se deje de aceptar no desaparezcan del explorador.
 */
export const FAMILIAS_ARCHIVO = ['imagen', 'documento', 'planilla', 'texto', 'otro'] as const;

export type FamiliaArchivo = (typeof FAMILIAS_ARCHIVO)[number];

const MIMES_POR_FAMILIA: Record<Exclude<FamiliaArchivo, 'otro'>, readonly string[]> = {
  imagen: ['image/png', 'image/jpeg', 'image/webp'],
  documento: [
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  planilla: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  texto: ['text/plain', 'text/csv'],
};

/** Todos los mimes clasificados; el complemento de esto es `otro`. */
const MIMES_CONOCIDOS: readonly string[] = Object.values(MIMES_POR_FAMILIA).flat();

/**
 * Traduce una familia al par (mimes, negado) que consume el SQL.
 *
 * Se devuelve `negado` en lugar de armar el fragmento aqui para que la capa
 * de datos siga siendo la unica que escribe SQL: el repositorio lo usa como
 * `(a.mime_type = ANY($n)) <> $negado`.
 */
export function mimesDeFamilia(familia: FamiliaArchivo): {
  mimes: readonly string[];
  negado: boolean;
} {
  if (familia === 'otro') return { mimes: MIMES_CONOCIDOS, negado: true };
  return { mimes: MIMES_POR_FAMILIA[familia], negado: false };
}
