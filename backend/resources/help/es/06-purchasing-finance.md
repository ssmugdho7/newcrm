# Compras y finanzas

## Agregar un subcontratista o proveedor
Page: /admin/vendors/new
Needs: purchasing.manage
Also: proveedor nuevo subcontratista seguro w-9 licencia certificado
1. Abra **Compras > Proveedores** y presione **Agregar proveedor**.
2. Elija el tipo y complete la empresa, el oficio, el contacto, la licencia y la fecha del seguro. Guarde.
3. En la página del proveedor, agregue el certificado de seguro o el W-9 en **Documentos**.

La lista avisa cuando falta el seguro o está por vencer. Los subcontratistas también pueden postularse en /forms/subcontractor-application. Abra **Revisar solicitudes** en la página de proveedores para aprobarlos o rechazarlos.

## Dar a un proveedor su propio enlace al portal
Page: /admin/vendors
Needs: purchasing.manage
Also: portal de proveedores subcontratista acceso enlace
Abra el proveedor, busque **Portal del proveedor** y presione **Crear enlace**; luego envíelo por correo o cópielo. El proveedor ve sus órdenes, subcontratos y facturas, y puede enviar documentos, sin tener una cuenta. **Desactivar** desactiva el enlace.

## Crear una orden de compra
Page: /admin/purchase-orders/new
Needs: purchasing.manage
Also: pedir materiales oc comprar recibir entrega orden
1. Abra **Compras > Órdenes de compra** y presione **Nueva orden**.
2. Elija el proveedor y el proyecto, agregue las líneas (**Agregar artículo guardado** usa sus artículos de compra) y guarde el borrador.
3. En la orden, use **Copia para el proveedor > Enviar por correo**, o presione **Marcar como pedida** si la pide usted mismo.
4. Cuando llegue, presione **Marcar como recibida**. **Registrar como gasto** agrega el costo al trabajo una sola vez.

## Llevar una lista de los materiales que compra
Page: /admin/purchasing-items
Needs: purchasing.view
Also: artículos de compra materiales costo habitual
Abra **Compras > Artículos de compra**. Con "Administrar compras" puede usar **Agregar un artículo** y poner su costo habitual. Estos artículos se pueden elegir en las órdenes de compra. Los artículos que usted vende están en la **Lista de precios**.

## Comparar cotizaciones de proveedores
Page: /admin/vendor-quotes
Needs: purchasing.manage
Also: cotización de subcontratista aceptar precio comparar
Abra **Compras > Cotizaciones de proveedores** y presione **Agregar cotización**. En una cotización, presione **Aceptar cotización** o **Rechazar**. **Convertir en orden** crea un borrador de orden de compra a partir de una aceptada.

## Registrar y pagar la factura de un proveedor
Page: /admin/vendor-bills/new
Needs: purchasing.manage
Also: factura por pagar deber subcontratista pagar proveedor
1. Abra **Compras > Facturas de proveedores** y presione **Agregar factura**. Elegir una orden de compra completa la mayor parte.
2. Guárdela. Cuando pague, abra la factura y use **Registrar un pago**.
3. **Registrar como gasto** agrega el costo al proyecto una sola vez. No registre también su orden.

La parte de arriba de la lista muestra lo que todavía se debe y lo que está vencido. El CRM registra el pago, pero no envía dinero.

## Escribir un subcontrato y obtener la firma
Page: /admin/vendor-contracts/new
Needs: purchasing.manage
Also: acuerdo con subcontratista contrafirmar contrato de proveedor
1. Abra **Compras > Subcontratos** y presione **Nuevo subcontrato**.
2. Elija el subcontratista, una plantilla si hay, el valor y las fechas, y guarde.
3. Presione **Enviar a firmar**. El subcontratista firma en un enlace privado.
4. Presione **Firmar por la empresa** para firmar por la empresa.

**Configuración > Plantillas de subcontratos** guarda los textos.

## Agregar textos para subcontratos
Page: /admin/vendor-contracts/templates
Needs: purchasing.manage
Also: plantilla de subcontrato texto
Abra **Configuración > Plantillas de subcontratos** y use **Agregar una plantilla**. Los campos como {vendor_name} y {contract_value} se completan cuando se escribe un contrato con ella.

## Registrar un gasto
Page: /admin/expenses/new
Needs: sales.manage
Also: costo recibo gastar costo del trabajo facturable gasto impuesto repetir renta suscripción mensual
1. Abra **Finanzas > Gastos** y presione **Nuevo gasto**.
2. Agregue el recibo y escriba para qué fue, el monto, la categoría, la fecha y el proveedor. Vincule el proyecto para que la ganancia del trabajo sea correcta y marque **Se cobra al cliente** si lo paga el cliente.
3. Si se pagó con una tarjeta de la empresa, elíjala en **Pagado con**.
4. Para un gasto que se repite, como la renta, complete **Repetir (opcional)**. Cada vez se agrega una copia automáticamente.

## Conocer la página de Gastos
Page: /admin/expenses
Needs: sales.view
Also: buscar encontrar gasto totales año facturable sin facturar facturado cobrar al cliente convertir factura exportar excel cambiar varios importar hoja de cálculo csv copiar
Las tarjetas de arriba suman el año: todo, facturable, no facturable, sin facturar y facturado. Presione una para ver esos gastos. **Totales de** cambia el año.
- Abra un gasto y presione **Convertir en factura** para cobrárselo al cliente. Así empieza un borrador de factura.
- **Filtros** encuentra gastos por categoría, forma de pago, tarjeta, fecha o monto. **Columnas** y **Exportar** funcionan como en las otras listas.
- Marque varios gastos y presione **Cambiar los seleccionados** para cambiar su categoría, forma de pago o tarjeta a la vez.
- **Importar** agrega muchos desde una hoja de cálculo guardada como CSV. Presione primero **Revisar archivo**: muestra lo que está mal sin guardar nada.

## Cambiar las categorías de gastos
Page: /admin/expense-categories
Needs: admin
Also: renombrar categoría agregar tipo de costo orden materiales mano de obra
Abra **Configuración > Categorías de gastos**. Cambie un nombre y presione **Guardar**, o agregue una nueva al final. Las flechas fijan el orden en que se ofrecen. Una categoría que ya tiene gastos se puede renombrar, pero no quitar. El **+** junto a la categoría, en el formulario del gasto, también agrega una o cambia un nombre.

## Ver ingresos, gastos y quién debe dinero
Page: /admin/reports
Needs: sales.view
Also: reporte ganancia flujo de efectivo año cobrado ingresos
Abra **Finanzas > Informes** y elija el año. Muestra lo facturado, lo cobrado, los gastos y el efectivo neto, los saldos sin pagar y los gastos por categoría. Para el estado de resultados o el balance general, use **Finanzas > Contabilidad > Informes**.

## Usar los libros de contabilidad
Page: /admin/accounting
Needs: accounting.view
Also: contabilidad contable catálogo de cuentas libro diario mayor balance general resultados balanza de comprobación
**Finanzas > Contabilidad** tiene pestañas para el catálogo de cuentas, los movimientos bancarios, el libro diario, los cheques, la conciliación, los planes de presupuesto, los reportes y la configuración. Las facturas publicadas, los pagos y los gastos se asientan solos. Para cambiar uno de esos asientos, cambie la factura, el pago o el gasto. Con "Llevar la contabilidad" puede presionar **Agregar cuenta**, **Asiento contable** o **Transferencia**.

## Ver lo gastado con la tarjeta de crédito de la empresa
Page: /admin/accounting/reports
Needs: accounting.view
Also: informe tarjeta de crédito empresa cargos gastos proveedor deuda estado de cuenta
1. Agregue cada tarjeta una vez: **Finanzas > Contabilidad**, **Agregar cuenta**, tipo **Tarjeta de crédito**.
2. En cada gasto, elija la tarjeta en **Pagado con**. Los cargos que llegan por **Movimientos bancarios** también cuentan.
3. Abra **Finanzas > Contabilidad > Informes** y presione **Tarjetas de crédito**. Muestra lo que se debía, cada cargo, los pagos y lo que se debe ahora, por categoría y proveedor. **Exportar** da un archivo para Excel.

La misma página tiene gastos por proveedor, entradas y salidas de dinero, resultados por mes, quién nos debe, a quién le debemos, ventas por cliente e impuesto sobre ventas.

## Traer movimientos del banco y de las tarjetas
Page: /admin/accounting/bank
Needs: accounting.manage
Also: movimientos bancarios estado de cuenta csv subir plaid conectar banco tarjeta de crédito transacciones relacionar
1. Abra **Finanzas > Contabilidad > Movimientos bancarios** y presione **Subir un estado de cuenta**. Elija la cuenta y el archivo CSV del sitio web de su banco.
2. Recorra la lista. **Confirmar** acepta una coincidencia con algo que ya está en los libros. **Agregar** lo asienta en la cuenta que elija. **Más** permite relacionarlo a mano, dividirlo o excluirlo.
3. **Deshacer** revierte una decisión.

Un administrador también puede presionar **Conectar un banco** para que los movimientos nuevos lleguen solos. Eso necesita las claves de Plaid en **Configuración > Complementos y conexiones**.

## Escribir e imprimir un cheque
Page: /admin/accounting/checks/new
Needs: accounting.manage
Also: cheque imprimir anular banco
1. Abra **Finanzas > Contabilidad > Cheques** y presione **Hacer cheque**.
2. Elija la cuenta bancaria, a quién se paga y las cuentas a las que va. Si deja el número en blanco, se asigna solo.
3. Guarde y luego presione **Imprimir cheque**. **Anular cheque** lo saca de los libros y conserva su número.

## Conciliar los libros con el estado de cuenta del banco
Page: /admin/accounting/reconcile
Needs: accounting.manage
Also: conciliar conciliación estado de cuenta bancario
1. Abra **Finanzas > Contabilidad > Conciliar**, elija la cuenta y escriba la fecha final y el saldo final del estado de cuenta. Presione **Empezar a conciliar**.
2. Marque cada línea que está en el estado de cuenta.
3. Cuando la diferencia sea cero, presione **Terminar**. **Guardar para después** conserva lo marcado.

## Planear un presupuesto anual
Page: /admin/accounting/budgets
Needs: accounting.manage
Also: plan de presupuesto ingresos gastos real planificar
Abra **Finanzas > Contabilidad > Presupuestos contables**, use **Nuevo presupuesto contable** y empiece con el año pasado o en blanco. **Editar montos** completa cada mes, y **Repartir por igual** reparte una cifra anual. La página compara el plan con las cifras reales.

## Enviar los libros al contador o a QuickBooks
Page: /admin/accounting/reports
Needs: accounting.view
Also: quickbooks exportar iif csv contador impuestos
Abra **Finanzas > Contabilidad > Informes**, elija las fechas y use **Exportar para QuickBooks** al final.

## Elegir cómo se asientan facturas y gastos en los libros
Page: /admin/accounting/settings
Needs: accounting.manage
Also: configuración contable asentar base devengado efectivo año fiscal
Abra **Configuración > Configuración contable**. Elija la base, el primer mes del año fiscal y la cuenta para cada tipo de asiento. **Volver a registrar todo** aplica los cambios también a los registros anteriores, así que los reportes pasados cambian.
