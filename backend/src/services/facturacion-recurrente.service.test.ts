import { describe, expect, it } from 'vitest';

import type { DefinicionCampo } from '../schemas/tipos-partners.schema.js';
import {
  calcularProximaFacturacion,
  extraerDatosAbono,
  sumarFrecuencia,
} from './facturacion-recurrente.service.js';

const ESQUEMA_ABONADO: DefinicionCampo[] = [
  { clave: 'frecuencia', etiqueta: 'Frecuencia', tipo: 'frecuencia', requerido: true },
  { clave: 'fecha_inicio_servicio', etiqueta: 'Inicio', tipo: 'fecha', requerido: true },
  { clave: 'servicios_suscriptos', etiqueta: 'Servicios', tipo: 'servicios', requerido: true },
];

describe('facturacion-recurrente.service', () => {
  it('suma correctamente frecuencias semanales, quincenales y mensuales con fin de mes', () => {
    expect(sumarFrecuencia('2026-01-31', 'mensual')).toBe('2026-02-28');
    expect(sumarFrecuencia('2026-01-15', 'bimestral')).toBe('2026-03-15');
    expect(sumarFrecuencia('2026-01-10', 'trimestral')).toBe('2026-04-10');
    expect(sumarFrecuencia('2026-01-10', 'semestral')).toBe('2026-07-10');
    expect(sumarFrecuencia('2026-03-01', 'anual')).toBe('2027-03-01');
    expect(sumarFrecuencia('2026-03-01', 'semanal')).toBe('2026-03-08');
    expect(sumarFrecuencia('2026-03-01', 'quincenal')).toBe('2026-03-16');
  });

  it('extrae datos de abono dinamicamente segun el esquema del tipo', () => {
    const esquemaCustom: DefinicionCampo[] = [
      { clave: 'ciclo_pago', etiqueta: 'Ciclo', tipo: 'frecuencia', requerido: true },
      { clave: 'arranque', etiqueta: 'Arranque', tipo: 'fecha', requerido: true },
      { clave: 'planes', etiqueta: 'Planes', tipo: 'servicios', requerido: true },
    ];

    const datos = extraerDatosAbono(esquemaCustom, {
      ciclo_pago: 'mensual',
      arranque: '2026-05-01',
      planes: [{ idProducto: '11111111-1111-1111-1111-111111111111', cantidad: 2 }],
    });

    expect(datos).toEqual({
      frecuencia: 'mensual',
      fechaInicio: '2026-05-01',
      servicios: [
        { idProducto: '11111111-1111-1111-1111-111111111111', cantidad: 2, porcentajeDto: 0 },
      ],
    });
  });

  it('calcula proxima facturacion desde fecha de inicio o desde ultima facturacion', () => {
    const detalle = {
      frecuencia: 'mensual',
      fecha_inicio_servicio: '2026-04-01',
      servicios_suscriptos: [{ idProducto: '11111111-1111-1111-1111-111111111111', cantidad: 1 }],
    };

    expect(calcularProximaFacturacion(ESQUEMA_ABONADO, detalle, true, null)).toBe('2026-04-01');
    expect(calcularProximaFacturacion(ESQUEMA_ABONADO, detalle, true, '2026-04-01')).toBe(
      '2026-05-01',
    );
    expect(calcularProximaFacturacion(ESQUEMA_ABONADO, detalle, false, null)).toBeNull();
  });
});
