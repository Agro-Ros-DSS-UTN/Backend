/**
 * @file company.entity.js
 * @description Modelo Sequelize para las Empresas cliente.
 * Representa a los clientes comerciales, acopios, productores o industrias.
 * Permite estructurar relaciones jerárquicas multi-nivel (casa matriz, regiones y subsedes)
 * e implementa baja lógica (`paranoid: true`) mediante la columna `deletedAt` para
 * salvaguardar la trazabilidad de órdenes, visitas y contratos.
 */

import { DataTypes } from 'sequelize';
import sequelize from '../../shared/config/database.js';

/**
 * Niveles jerárquicos admitidos para una empresa cliente dentro de la estructura corporativa:
 * - 'independiente': Empresa autónoma sin relación de casa matriz o filial.
 * - 'madre': Casa central o casa matriz corporativa.
 * - 'region': División regional o zonal subordinada a una empresa madre.
 * - 'subsede': Sucursal, acopio local o planta subordinada.
 */
export const COMPANY_LEVELS = ['independiente', 'madre', 'region', 'subsede'];

// Empresa cliente (antes EmpresaCliente). Baja lógica con fecha_baja (paranoid):
// las consultas normales no la ven, pero su historial queda intacto.
/**
 * Modelo Company:
 * Define la tabla 'companies' y los atributos tributarios, geográficos y comerciales de cada cliente.
 */
export const Company = sequelize.define('Company', {
  // Identificador numérico primario
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },

  // Razón social o denominación legal obligatoria
  legalName: { type: DataTypes.STRING(150), allowNull: false, validate: { notEmpty: true } },

  // Nombre de fantasía o denominación comercial
  tradeName: { type: DataTypes.STRING(150), allowNull: true },

  // Descripción, observaciones o perfil comercial
  description: { type: DataTypes.TEXT, allowNull: true },

  // CUIT (Clave Única de Identificación Tributaria)
  cuit: { type: DataTypes.STRING(20), allowNull: false },

  // Domicilio físico o dirección de la sede
  address: { type: DataTypes.STRING(150), allowNull: true },

  // Tipo o rubro de empresa (ej: Productor, Acopio, Semillero, Cooperativa)
  companyType: { type: DataTypes.STRING(50), allowNull: false },

  // Superficie productiva estimada en hectáreas
  areaHa: { type: DataTypes.DECIMAL(10, 2), allowNull: true },

  // Proveedor o competidor actual que le brinda servicios agronómicos
  currentSupplier: { type: DataTypes.STRING(150), allowNull: true },

  // Nivel jerárquico dentro del esquema corporativo
  level: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'independiente', validate: { isIn: [COMPANY_LEVELS] } },

  // Clave foránea que referencia a la empresa matriz (parentCompanyId)
  parentCompanyId: { type: DataTypes.INTEGER, allowNull: true },

  // Identificador de la localidad geográfica asociada
  localityId: { type: DataTypes.STRING(20), allowNull: true },

  // Coordenada geográfica: Latitud
  latitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Coordenada geográfica: Longitud
  longitude: { type: DataTypes.DECIMAL(10, 7), allowNull: true },

  // Identificador del usuario del sistema que registró la empresa
  createdById: { type: DataTypes.STRING(20), allowNull: true },

  // Fecha y hora de alta del registro
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
}, {
  tableName: 'companies',
  timestamps: true,
  createdAt: false,
  updatedAt: false,
  paranoid: true, // Habilita borrado suave (soft delete): no destruye físicamente el registro
  deletedAt: 'deletedAt', // Nombre del campo donde se guarda la fecha de eliminación
});
