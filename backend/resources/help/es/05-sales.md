# Ventas, contratos y energía solar

## Crear y enviar un presupuesto o una factura
Page: /admin/sales/new
Needs: sales.manage
Also: cotización cobrar factura nueva presupuesto enviar al cliente publicar correo
1. Abra **Ventas > Presupuestos y facturas** y presione **Nuevo documento**.
2. Elija el cliente, luego el tipo de documento (presupuesto, factura o nota de crédito) y un título.
3. Agregue las líneas. **Agregar de la lista de precios** agrega artículos guardados y **Calculadoras** calcula materiales.
4. Ponga los impuestos, el descuento, las fechas o el plan de pagos si los necesita, y presione **Guardar borrador**.
5. Abra el borrador, revíselo, deje marcado **Enviarlo al cliente por correo** y presione **Publicar en el portal del cliente**.

Después de publicar, los montos no pueden cambiar. **Anular documento** cancela uno que no tiene pagos.

## Convertir un presupuesto en factura
Page: /admin/sales
Needs: sales.manage
Also: convertir presupuesto aceptado
Abra el presupuesto publicado y presione **Convertir en factura**. La factura nueva es un borrador con las mismas líneas. Revísela y luego publíquela.

## Pedir un anticipo o dividir una factura en pagos
Page: /admin/sales/new
Needs: sales.manage
Also: depósito cuotas plan de pagos avance pago anticipo enganche vence ahora
Al escribir el presupuesto o la factura, marque **Dividir en cuotas** en **Calendario de pagos**. Ponga a cada parte un nombre, un monto fijo o un porcentaje, y los días después de la emisión en que vence (0 significa el mismo día). La factura publicada muestra lo que vence ahora.

## Registrar un pago
Page: /admin/sales
Needs: sales.manage
Also: pagado cheque efectivo zelle transferencia recibir dinero parcial pago abono
1. Abra la factura y presione **Registrar pago**.
2. Escriba el monto y la fecha en que se recibió, elija el método y agregue una referencia, como el número del cheque.
3. Presione **Guardar pago**.

Para corregir un error, quite el pago y regístrelo de nuevo. Los pagos con tarjeta que un cliente hace en línea se agregan solos.

## Ver quién debe dinero
Page: /admin/sales
Needs: sales.view
Also: vencido sin pagar pendiente de pago saldo deuda deben
Abra **Ventas > Presupuestos y facturas** y elija la vista **En espera de pago** u **Vencido**. **Finanzas > Informes** muestra los saldos según su atraso y los clientes que más deben.

## Enviar otra vez una factura, compartir su enlace o descargar el PDF
Page: /admin/sales
Needs: sales.view
Also: reenviar correo enlace del cliente imprimir pdf descargar factura
Abra el documento publicado. **Enviar al cliente por correo** lo envía otra vez (necesita "Administrar ventas y finanzas"), **Enlace para el cliente** abre la página que el cliente ve sin iniciar sesión, y **Descargar PDF** guarda una copia.

## Hacer que una factura se repita
Page: /admin/sales/new
Needs: sales.manage
Also: recurrente mensual suscripción repetir factura
En el formulario de la factura, elija **Con qué frecuencia** en **Repetir esta factura**, y una fecha de fin si la hay. Después de publicarla, en cada fecha se crea un borrador nuevo para que lo revise y publique. **Dejar de repetir** en la factura lo termina.

## Dar crédito a un cliente
Page: /admin/sales/new
Needs: sales.manage
Also: nota de crédito reembolso reducir pagó de más devolución
1. Cree un documento nuevo de tipo nota de crédito y publíquelo.
2. En la nota de crédito, busque **Usar este crédito**, elija la factura y el monto, y presione **Aplicar crédito**.

El reembolso a una tarjeta se hace en Square. Después quite el pago aquí.

## Llevar una lista de precios
Page: /admin/sales/items
Needs: sales.view
Also: artículos productos servicios guardados precios importar csv
Abra **Ventas > Lista de precios**. Con "Administrar ventas y finanzas" puede usar **Agregar un artículo**, cambiar precios, organizar los artículos en grupos o usar **Importar de un archivo** para un CSV. Cambiar un precio nunca cambia los documentos ya escritos.

## Cambiar los impuestos, los números de factura, los datos de la empresa o el aspecto de los PDF
Page: /admin/sales/settings
Needs: admin
Also: configuración de ventas dirección de la empresa logotipo en la factura impuesto numeración prefijo pie de página licencia diseño pdf tasa
1. Abra **Configuración > Configuración de ventas**.
2. **Datos de la empresa** tiene el nombre, la dirección, el teléfono, el número fiscal y el logotipo que se imprime en los PDF (PNG o JPEG, de hasta 300 KB).
3. **Diseño de los PDF** define el papel, el tamaño del texto, el color y el pie de página. **Tasas de impuesto** y **Números de los documentos** están en la misma página.
4. Guarde cada sección con su propio botón.

El personal con "Administrar ventas y finanzas" puede ver esta página, pero solo los administradores la cambian.

## Aceptar pagos con tarjeta en línea
Page: /admin/addons
Needs: admin
Also: square tarjeta de crédito pagar en línea enlace de pago
Los pagos con tarjeta pasan por Square. Abra **Configuración > Complementos y conexiones**, busque **Pagos con tarjeta (Square)** y presione **Conectar**, o **Probar conexión** si ya está conectado. Los clientes verán un formulario de tarjeta en sus facturas sin pagar, en el portal y en el enlace de la factura.

## Escribir un contrato y conseguir la firma
Page: /admin/contracts/new
Needs: sales.manage
Also: acuerdo firma electrónica firmar en línea enviar a firmar contrato hacer crear borrador llenar plantilla
1. Abra **Ventas > Contratos** y presione **Nuevo contrato**. La página de un cliente y la de un proyecto también tienen el botón.
2. En **Información del contrato**, busque el cliente y complete el asunto, el valor, el tipo y las fechas, y luego los campos propios de la empresa en **Más detalles**. Al pegar una dirección completa se llenan la calle, la ciudad, el estado y el código postal de la propiedad.
3. Abra **Plantillas**, elija una y presione **Reemplazar el texto**, o escriba en **Contenido**. Los nombres y montos de los datos aparecen marcados en el texto de inmediato y cambian con ellos. **Insertar campo** agrega otro.
4. La nota amarilla encima del texto dice qué sigue vacío. Presione un nombre para ir a completarlo.
5. Presione **Guardar contrato** y luego **Enviar a firmar**. Elija quién lo recibe, agregue un mensaje si quiere y presione **Enviar**.

El cliente lo lee, escribe su nombre y dibuja su firma, y sus iniciales donde el texto las pide. Usted recibe un aviso. Para dejarlo listo sin un correo, elija **Más > Marcar como enviado** y luego **Más > Copiar enlace**.

## Buscar, ordenar y exportar contratos
Page: /admin/contracts
Needs: sales.view
Also: lista contratos vencidos por vencer filtrar exportar excel csv columnas gráficos valor por tipo
Los contadores de arriba muestran cuántos contratos están activos, vencidos, por vencer (7 días) o son nuevos. Presione uno para verlos; una barra de los gráficos muestra ese tipo. **Filtros** reduce la lista por estado, firma, tipo, año, fechas y valor, y **Guardar filtro** la conserva para la próxima vez. Presione el nombre de una columna para ordenar. **Exportar** da un archivo de Excel o imprime la lista, y **Columnas** muestra u oculta columnas, también los campos propios de la empresa. Un borde rojo marca un contrato vencido que nadie firmó.

## Cambiar un contrato después de enviarlo o firmarlo
Page: /admin/contracts
Needs: sales.manage
Also: editar contrato firmado anular borrar firma modificar copiar renovar marcar como firmado papel
- **Aún sin firmar**: ábralo, cámbielo y presione **Guardar contrato**. El cliente ve el texto nuevo en el mismo enlace.
- **Firmado**: el tipo, el proyecto, la descripción y los campos propios de la empresa todavía se pueden cambiar. Para cambiar el texto, un administrador elige **Más > Borrar firma**, que lo devuelve a borrador.
- **Firmado en papel**: **Más > Marcar como firmado**. Adjunte el escaneo en **Archivos adjuntos**.
- **Nuevo plazo o precio**: abra **Historial de renovaciones** y presione **Renovar contrato**.
- **El mismo contrato para otra persona**: **Más > Copiar contrato**.
- **Ya no es válido**: **Más > Retirarlo (anular)**.

## Guardar tareas, notas y archivos en un contrato
Page: /admin/contracts
Needs: sales.manage
Also: contrato adjunto tarea nota recordatorio comentario convertir en proyecto
Abra el contrato y use sus pestañas: **Archivos adjuntos**, **Comentarios** (el cliente los lee), **Tareas**, **Notas** y **Recordatorios** (solo el personal), y **Correos y vistas**, que muestra cuándo lo abrió el cliente. **Más > Convertir en proyecto** empieza un proyecto con su cliente y sus datos.

## Agregar o renombrar tipos de contrato
Page: /admin/contracts/types
Needs: sales.manage
Also: tipo de contrato clase categoría techo solar
Abra **Ventas > Contratos** y presione **Tipos de contrato**, o presione **+** junto al tipo mientras escribe un contrato. Al eliminar un tipo, sus contratos se quedan, sin tipo.

## Escribir una propuesta
Page: /admin/proposals/new
Needs: sales.manage
Also: oferta cotización prospecto cliente aceptar propuesta
Abra **Ventas > Propuestas** y presione **Nueva propuesta**. Funciona como un contrato, con una fecha **Abierta hasta** en lugar de inicio y fin, y puede ir a un prospecto además de a un cliente. Después de esa fecha nadie puede aceptarla.

## Guardar plantillas con los textos de los contratos
Page: /admin/agreements/templates
Needs: sales.manage
Also: texto del contrato plantilla propuesta
Abra **Configuración > Plantillas de contratos** y presione **Nueva plantilla**, o presione **Guardar como plantilla** mientras escribe un contrato. Cambiar una plantilla nunca cambia los contratos ya escritos con ella.

## Hacer un análisis y una propuesta solar
Page: /admin/solar
Needs: solar.manage
Also: paneles solares techo ahorro propuesta solar energía
1. Abra **Ventas > Solar** (o presione **Análisis solar** en un prospecto).
2. Escriba el nombre, la dirección y el consumo anual o la factura mensual promedio, y presione **Hacer el análisis**.
3. En el resultado, presione **Preparar una propuesta** y luego **Enviar por correo**, o copie el enlace del cliente.
4. **Crear un contrato** empieza un contrato a partir de ella (también necesita "Administrar ventas y finanzas").

## Cambiar los precios, equipos o la calculadora pública de energía solar
Page: /admin/solar/settings
Needs: solar.manage
Also: configuración solar precio por vatio panel compañía eléctrica
Abra **Configuración > Configuración solar**. Cambie los números, los equipos o las compañías eléctricas. Marque **Cualquiera con el enlace puede obtener un cálculo** en la calculadora pública para abrir la página pública.

## Vender servicios en la tienda en línea
Page: /admin/store
Needs: sales.view
Also: tienda en línea producto pedido comprar precio venta
Un administrador activa la tienda en **Configuración > Complementos y conexiones** (**Tienda en línea**). Luego **Ventas > Tienda en línea** muestra los pedidos y los productos. Con "Administrar ventas y finanzas", use **Agregar un producto** y marque **A la venta en la tienda**. Cada pedido se convierte en una factura que el cliente puede pagar en línea.
