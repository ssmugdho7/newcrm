# Ventas, contratos y energía solar

## Crear y enviar un presupuesto o una factura
Page: /admin/sales/new
Needs: sales.manage
Also: cotización cobrar factura nueva presupuesto enviar al cliente correo descripción larga unidad opcional agente términos
1. Abra **Ventas > Presupuestos** o **Ventas > Facturas** y presione **Nuevo presupuesto** o **Nueva factura**. La página de un cliente y la de un proyecto también tienen el botón.
2. Busque el cliente. Las direcciones, las notas y los términos se completan solos, y puede cambiarlos aquí.
3. Agregue las líneas, cada una con una descripción larga y una unidad si quiere. **Agregar de la lista de precios** agrega artículos guardados y **Calculadoras** calcula materiales. Marque **Opcional** en lo que el cliente puede dejar fuera, y desmarque **Incluirlo en el total** para mostrar su precio sin sumarlo.
4. Ponga los impuestos, el descuento, las fechas o el plan de pagos si los necesita.
5. Presione **Guardar y enviar**, elija quién lo recibe y presione **Enviar**. **Guardar borrador** lo guarda para después.

Para dejarlo listo sin un correo, ábralo y elija **Más > Marcar como enviado** y luego **Más > Copiar enlace**.

## Cambiar un presupuesto o una factura después de enviarlo
Page: /admin/invoices
Needs: sales.manage
Also: editar factura enviada monto equivocado corregir error anular cancelar eliminar copiar duplicar
Ábralo y presione **Editar**. El cliente ve la versión nueva en el mismo enlace en cuanto usted guarda, y el historial conserva quién lo cambió. Una factura no puede quedar por debajo de lo ya pagado.
- Un presupuesto que el cliente aceptó queda bloqueado. Elija **Más > Retirar la respuesta** o, si está firmado, un administrador elige **Más > Borrar firma**.
- **Más > Retirarlo (anular)** cancela un documento que no tiene pagos. Los borradores se pueden eliminar.
- **Más** también lo copia para otro trabajo.

## Ver si un cliente aceptó un presupuesto
Page: /admin/estimates
Needs: sales.view
Also: aceptar firmar firma rechazar aprobar presupuesto en línea respuesta
El cliente abre el enlace del correo o su portal, lee el presupuesto, escribe su nombre, dibuja su firma y lo acepta, o lo rechaza. Usted recibe un aviso, y el presupuesto muestra la firma con la fecha. Si responde por teléfono o en papel, el personal con "Administrar ventas y finanzas" elige **Más > Marcar como aceptado** o **Más > Marcar como rechazado**. Nadie puede aceptar un presupuesto después de su fecha de vencimiento.

## Convertir un presupuesto en factura
Page: /admin/estimates
Needs: sales.manage
Also: convertir presupuesto aceptado proyecto
Abra el presupuesto enviado y presione **Convertir en factura**. La factura nueva es un borrador con las mismas líneas. Revísela y luego envíela. **Más > Convertir en proyecto** empieza un proyecto con el cliente y las líneas como alcance.

## Pedir un anticipo o dividir una factura en pagos
Page: /admin/sales/new
Needs: sales.manage
Also: depósito cuotas plan de pagos avance pago anticipo enganche vence ahora
Al escribir el presupuesto o la factura, marque **Dividir en cuotas** en **Calendario de pagos**. Ponga a cada parte un nombre, un monto fijo o un porcentaje, y los días después de la emisión en que vence (0 significa el mismo día). La factura muestra lo que vence ahora.

## Registrar un pago
Page: /admin/invoices
Needs: sales.manage
Also: pagado cheque efectivo zelle transferencia recibir dinero parcial pago abono
1. Abra la factura y presione **Registrar pago**.
2. Escriba el monto y la fecha en que se recibió, elija el método y agregue una referencia, como el número del cheque.
3. Presione **Guardar pago**.

Para corregir un error, quite el pago y regístrelo de nuevo. Los pagos con tarjeta que un cliente hace en línea se agregan solos.

## Ver todos los pagos e imprimir un recibo
Page: /admin/payments
Needs: sales.view
Also: pagos recibidos lista recibo pdf exportar dinero cobrado
Abra **Ventas > Pagos**. **Filtros** limita por método y fechas, y la línea bajo el título suma lo que aparece. **Recibo** abre un recibo en PDF para el cliente. **Exportar** da un archivo de Excel.

## Ver quién debe dinero
Page: /admin/invoices
Needs: sales.view
Also: vencido sin pagar pendiente de pago saldo deuda deben
Abra **Ventas > Facturas**. Los montos de arriba muestran lo que está **Por cobrar**, **Atrasado** y **Pagado**; presione uno para ver esas facturas. En una factura vencida, **Enviar aviso de atraso** le escribe al cliente, y **Más > Pausar recordatorios de atraso** detiene los automáticos. **Finanzas > Informes** muestra los saldos según su atraso y los clientes que más deben.

## Buscar, ordenar y exportar presupuestos y facturas
Page: /admin/estimates
Needs: sales.view
Also: lista buscar filtro estado año agente exportar excel csv columnas contadores
Los contadores de arriba muestran cuántos hay en cada estado. Presione uno para verlos. **Filtros** limita por estado, año, agente de ventas, fechas y total, y **Guardar filtro** guarda un conjunto para la próxima vez. Presione el nombre de una columna para ordenar. **Exportar** da un archivo de Excel o imprime la lista, y **Columnas** muestra u oculta columnas.

## Enviar otra vez una factura, compartir su enlace o descargar el PDF
Page: /admin/invoices
Needs: sales.view
Also: reenviar correo enlace del cliente imprimir pdf descargar factura
Abra el documento. **Enviar por correo** lo envía otra vez (necesita "Administrar ventas y finanzas"), **Ver como cliente** abre la página que el cliente ve sin iniciar sesión, **Más > Copiar enlace** copia ese enlace, y el menú PDF tiene **Ver PDF** y **Descargar PDF**.

## Llevar tareas, notas y archivos en un presupuesto o una factura
Page: /admin/invoices
Needs: sales.manage
Also: archivo adjunto tarea nota recordatorio nota interna factura presupuesto
Ábralo y use las pestañas bajo el documento: **Archivos adjuntos**, **Tareas**, **Notas**, **Recordatorios** y **Correos e historial**. El proyecto, el agente de ventas y la **Nota interna** están en **Para la oficina**; el cliente nunca ve esa nota.

## Hacer que una factura se repita
Page: /admin/sales/new
Needs: sales.manage
Also: recurrente mensual suscripción repetir factura
En el formulario de la factura, elija **Con qué frecuencia** en **Repetir esta factura**, y una fecha de fin si la hay. Después de enviarla, en cada fecha se crea un borrador nuevo para que lo revise y lo envíe. **Más > Dejar de repetir** en la factura lo termina.

## Dar crédito a un cliente
Page: /admin/credit-notes
Needs: sales.manage
Also: nota de crédito reembolso reducir pagó de más devolución
1. Abra **Ventas > Notas de crédito**, presione **Nueva nota de crédito**, complétela y envíela, o elija **Más > Marcar como enviado**.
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
3. **Diseño de los PDF** define el papel, el tamaño del texto, el color y el pie de página. **Tasas de impuesto**, **Números de los documentos** y **Notas y términos habituales** están en la misma página.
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
3. Abra **Plantillas**, elija una y presione **Reemplazar el texto**, o escriba en **Contenido**. La barra tiene estilos de texto, colores, imágenes, enlaces y videos de YouTube o Vimeo. Los nombres y montos de los datos aparecen marcados en el texto de inmediato y cambian con ellos. **Insertar campo** agrega otro.
4. La nota amarilla encima del texto dice qué sigue vacío. Presione un nombre para ir a completarlo.
5. Presione **Guardar contrato** y luego **Enviar a firmar**. Elija quién lo recibe, agregue un mensaje si quiere y presione **Enviar**.

El cliente lo lee, escribe su nombre y dibuja su firma, y sus iniciales donde el texto las pide. Usted recibe un aviso. Para dejarlo listo sin un correo, elija **Más > Marcar como enviado** y luego **Más > Copiar enlace**.

## Ver un contrato como el cliente antes de enviarlo
Page: /admin/contracts
Needs: sales.view
Also: vista previa borrador ver como cliente digital pdf antes de enviar revisar
Guarde el contrato y presione **Vista previa como cliente**. Muestra el texto, los archivos y el formulario de firma como los recibirá el cliente, y **Ver PDF** muestra la copia impresa. No se envía nada. Una vez enviado, **Ver como cliente** abre el enlace del propio cliente.

## Elegir quién trabaja en un contrato y quién puede abrirlo
Page: /admin/contracts
Needs: sales.manage
Also: asignar empleado personal acceso privado restringir contrato responsable
Abra el contrato y, en **Información del contrato**, elija a las personas en **Personal asignado**. Reciben un aviso y se enteran cuando el cliente firma o comenta. Marque **Solo el personal asignado, quien lo escribió y los administradores pueden abrir este contrato** para ocultarlo al resto del equipo.

## Planear etapas y facturar un contrato por partes
Page: /admin/contracts
Needs: sales.manage
Also: etapa avance paso depósito factura contrato saldo por facturar
1. Abra el contrato y su pestaña **Etapas**. Presione **Etapa nueva** y escriba el nombre, la fecha y el monto por facturar.
2. Marque una etapa cuando esté terminada.
3. Presione **Crear factura** junto a una etapa. La factura se abre con su nombre y monto ya escritos.
4. La pestaña **Facturas** muestra lo facturado, lo pagado y lo que falta. Puede agregar una factura que el cliente ya tiene.

## Agregar anexos, una garantía o fotos a un contrato
Page: /admin/contracts
Needs: sales.manage
Also: anexo adjuntar garantía fotos seguro permiso documento imagen archivo contrato
Abra la pestaña **Archivos adjuntos** del contrato, agregue el archivo, elija qué es en **¿Qué es?** y compártalo con el cliente. El cliente lo ve debajo del texto donde firma, y el PDF lo menciona. Después de la firma, ese archivo no se puede cambiar.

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
1. Abra **Ventas > Propuestas** y presione **Nueva propuesta**. Elija un cliente o un prospecto y complete el asunto y las fechas. Después de la fecha **Abierta hasta** nadie puede aceptarla.
2. En **Líneas**, presione **Agregar línea** o **Agregar de la lista de precios**. El descuento, el impuesto y el total se calculan solos. Marque **Opcional** para un extra, y desmarque **Incluirlo en el total** para ofrecerlo sin cobrarlo.
3. En **Dirigida a**, escriba otro nombre, correo o dirección solo cuando sea distinto del que ya tiene el cliente.
4. Escriba el texto en **Contenido**, o empiece desde **Plantillas**. **Insertar campo** tiene la tabla de líneas y totales; sin ella, la tabla va debajo del texto.
5. Presione **Guardar propuesta** y luego **Enviar a firmar**.

La persona en **Asignado a** recibe los avisos. Desmarque **El cliente puede comentar** para desactivar los comentarios.

## Seguir las propuestas en una lista o un tablero
Page: /admin/proposals
Needs: sales.view
Also: tablero arrastrar estado abierta revisada rechazada aceptada vencida exportar filtrar propuestas
Los contadores muestran cuántas propuestas hay en cada estado y cuánto suman. Presione **Ver como tablero** para verlas en columnas, y arrastre una tarjeta a otra columna o use **Mover a** en la tarjeta. Esto solo cambia el estado; nadie recibe un correo. Una propuesta que el cliente firmó se queda donde está. **Filtros** reduce la lista por estado, persona, fechas y total, y la lista también tiene **Exportar** y **Columnas**.

## Convertir una propuesta en presupuesto o factura
Page: /admin/proposals
Needs: sales.manage
Also: pasar propuesta a factura pasar propuesta a presupuesto propuesta aceptada cobrar
Abra la propuesta y elija **Más > Convertir en presupuesto** o **Más > Convertir en factura**. El borrador nuevo tiene las mismas líneas, descuento e impuesto, y la propuesta pasa a aceptada si no lo estaba. Cada propuesta se convierte una sola vez. Si es de un prospecto, primero conviértalo en cliente.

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
