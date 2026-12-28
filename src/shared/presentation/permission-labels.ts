import type { Permission } from "@/shared/application/permissions";

export const PERMISSION_LABELS: Record<Permission, { label: string; description: string }> = {
  "users.manage": {
    label: "Usuarios y permisos",
    description: "Crear usuarios, restablecer contraseñas y ajustar permisos.",
  },
  "audit.view": { label: "Registro de cambios", description: "Ver quién hizo cada cambio y cuándo." },
  "company.manage": {
    label: "Datos de la empresa",
    description: "Nombre, NIT, teléfonos y demás datos que salen en boletas, recibos y estados de cuenta.",
  },
  "customers.view": { label: "Ver clientes", description: "Buscar clientes y ver sus datos." },
  "customers.manage": { label: "Editar clientes", description: "Registrar y editar clientes y zonas." },
  "statements.view": { label: "Estados de cuenta", description: "Ver la deuda de cualquier cliente." },
  "catalog.view": { label: "Ver catálogo", description: "Ver productos, precios y campañas." },
  "catalog.manage": {
    label: "Editar catálogo",
    description: "Productos, presentaciones, precios de referencia y campañas.",
  },
  "notes.view": { label: "Ver boletas", description: "Buscar boletas y ver su detalle." },
  "notes.manage": {
    label: "Registrar boletas",
    description: "Crear, editar y confirmar boletas.",
  },
  "notes.void": {
    label: "Anular boletas",
    description: "Anular boletas confirmadas y fijar desde qué número sigue la numeración.",
  },
  "notes.invoice": {
    label: "Anotar facturas",
    description: "Anotar el número de factura del SIN en boletas ya confirmadas.",
  },
  "payments.manage": {
    label: "Cobranzas",
    description: "Registrar y anular pagos y cargos, y el tipo de cambio del día.",
  },
  "imports.manage": {
    label: "Importar planillas",
    description: "Subir planillas de Excel y revisar sus observaciones.",
  },
  "inventory.view": {
    label: "Ver inventario",
    description: "Ver los almacenes, su stock y el kárdex.",
  },
  "inventory.manage": {
    label: "Administrar inventario",
    description: "Almacenes y sus encargados, abrir y aprobar conteos, y desde cuándo rige el inventario.",
  },
  "inventory.withdraw": {
    label: "Retirar producto",
    description: "Registrar el producto que sale de un almacén sin boleta, a nombre de un técnico.",
  },
  "inventory.count": {
    label: "Contar almacén",
    description: "Registrar lo que hay en el almacén en un conteo físico.",
  },
  "purchases.manage": {
    label: "Compras",
    description: "Proveedores y compras que ingresan producto a un almacén.",
  },
  "legal.view": {
    label: "Ver cobranza legal",
    description: "Los casos con su capital, su interés, sus acuerdos y lo cobrado.",
  },
  "legal.register": {
    label: "Registrar cuentas en cobranza legal",
    description: "Pasar a un cliente a cobranza legal con el capital que debe, y anotar los datos del caso.",
  },
  "legal.manage": {
    label: "Administrar cobranza legal",
    description:
      "Fijar el interés, la tasa y el tipo de cambio de cada caso, los acuerdos de pago y el cierre.",
  },
  "reports.view": {
    label: "Ver reportes",
    description: "Los reportes que su rol permite, con las cifras de sus propias ventas y cobros.",
  },
  "reports.all": {
    label: "Reportes de todos",
    description: "Ver en los reportes las cifras de todos los técnicos, no solo las propias.",
  },
  "travel.report": {
    label: "Rendir viáticos",
    description: "Llenar su informe semanal de viáticos, con las fotos de las facturas, y enviarlo.",
  },
  "travel.manage": {
    label: "Viáticos de todos",
    description: "Ver, aprobar, devolver y marcar como pagados los informes; vehículos y límites mensuales.",
  },
};
