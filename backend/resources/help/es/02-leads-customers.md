# Prospectos y clientes

## Agregar un prospecto
Page: /admin/leads/new
Also: consulta nueva crear prospecto nuevo lead
1. Abra **Prospectos** y presione **Nuevo prospecto**.
2. Complete el nombre y los datos de contacto, y luego el estado, el origen y el personal asignado (una persona o varias). Los administradores ven un **+** junto al estado y al origen.
3. Presione **Crear prospecto**.

Marque **Prospecto público** si todo el personal debe verlo. Las personas asignadas reciben un aviso.

## Conocer la página de prospectos
Page: /admin/leads
Also: lista contadores filtrar columnas exportar excel csv cambiar varios prospectos no deseado spam perdido tablero embudo lead
Los botones de arriba cuentan los prospectos: **Prospectos actuales** (todos menos los perdidos y los no deseados), **Mis prospectos** y cada estado. Presione uno para ver solo esos. El **Estado** de cada fila se guarda en cuanto elige otro.
- **Ver como tablero** dibuja una columna por estado. Arrastre una tarjeta a otra columna, o use **Mover a**.
- **Filtros** busca prospectos por origen, persona, etiqueta, lugar, valor o fecha. **Columnas** y **Exportar** funcionan como en las otras listas.
- Marque varios prospectos y presione **Cambiar los seleccionados** para darles un estado, origen, personas o etiquetas, hacerlos públicos o privados, o marcarlos como no deseados.

Los prospectos no deseados quedan fuera de la lista y de los contadores. Al buscar por nombre sí aparecen.

## Dar seguimiento a un prospecto: estado, notas, llamadas y recordatorios
Page: /admin/leads
Also: actualizar prospecto cambiar estado editar registrar llamada contactado último contacto archivos tareas propuestas no deseado perdido imprimir actividad lead
1. Abra **Prospectos** y abra el prospecto. La lista al costado (una fila que se desliza en el teléfono) tiene su perfil, propuestas, tareas, archivos, recordatorios, notas, citas, llamadas y actividad.
2. Elija otro **Estado** arriba; se guarda solo. **Editar detalles** cambia lo demás.
3. Escriba en **Notas**. Marque **Me puse en contacto con este prospecto** para anotar también el último contacto. Puede editar o eliminar sus propias notas.
4. Registre una llamada en **Llamadas y mensajes**, agregue un seguimiento en **Recordatorios** o escriba qué pasó en **Actividad**.

**Más** tiene **Marcar como perdido**, **Marcar como no deseado**, imprimir y eliminar.

## Asignar un prospecto a una o varias personas
Page: /admin/leads
Also: reasignar prospecto cambiar responsable vendedor varios empleados quitar asignación lead
1. Abra el prospecto y busque **Asignado a**.
2. Presione **Cambiar** (o **Asignar**), marque a todas las personas que deben trabajarlo y presione la **×** junto a un nombre para quitar a esa persona.
3. Presione **Guardar**. Las personas que agregó reciben un aviso.

Todas las personas asignadas pueden abrir y actualizar el prospecto.

## Convertir un prospecto en cliente
Page: /admin/leads
Needs: customers.manage
Also: convertir ganado pasar a cliente copiar notas campos lead
1. Abra el prospecto y presione **Convertir en cliente**.
2. Revise los datos de la cuenta. Puede agregar un contacto al mismo tiempo, copiar las notas del prospecto y elegir a dónde van sus campos propios.
3. Guarde. El prospecto queda como ganado y vinculado al cliente nuevo. Sus archivos y tareas se pasan también.

## Importar prospectos desde una hoja de cálculo
Page: /admin/leads/import
Needs: admin
Also: csv excel subir muchos prospectos en bloque importar leads
1. Guarde la hoja de cálculo como CSV. La primera fila nombra las columnas y la columna Name es obligatoria.
2. Abra **Prospectos** y presione **Importar**. **Descargar una plantilla** muestra las columnas.
3. Elija el archivo, el estado, el origen y quién recibe los prospectos. Cada persona que marque recibe todos los prospectos del archivo.
4. Presione **Revisar archivo** para ver qué filas se omitirían y luego **Importar prospectos**.

Hasta 2,000 prospectos y 2 MB por archivo.

## Cambiar los estados y orígenes de los prospectos
Page: /admin/lead-settings
Needs: admin
Also: etapas del embudo renombrar agregar estado origen color
1. Abra **Configuración > Estados y orígenes de prospectos**.
2. Agregue, renombre o cambie el color de un estado u origen y guárdelo.

O quédese en el prospecto: el **+** junto a **Estado** y **Origen** agrega uno o cambia un nombre, y lo que escribió se queda.

Siempre existen los estados de ganado y perdido. No se puede quitar un estado u origen que use algún prospecto.

## Poner un formulario de prospectos en el sitio web
Page: /admin/lead-forms
Needs: admin
Also: formulario web insertar contacto captar facebook anuncios lead ads
1. Abra **Configuración > Formularios de prospectos** (o **Prospectos > Formularios web**) y presione **Nuevo formulario**.
2. Elija de dónde vienen los prospectos, el estado, el origen, quién los recibe (una persona o varias) y qué campos pedir. Guárdelo.
3. Abra el formulario y copie el **Enlace público** o el **Código para insertar en su sitio web**.

Cada envío se convierte en un prospecto. Desmarque **Aceptar envíos** para pausar un formulario. Los anuncios de Facebook también necesitan Facebook conectado en **Configuración > Complementos y conexiones**.

## Conocer la página de clientes
Page: /admin/customers
Needs: customers.manage
Also: lista contadores saldo vip atrasados hogares empresas filtro columnas exportar excel csv varios contacto principal
Las tarjetas de arriba cuentan los clientes activos, lo facturado, lo que todavía se debe, los proyectos activos y los contactos que entraron hoy. Presione una para ver esos clientes. Los botones de abajo muestran **Hogares**, **Empresas**, **Atrasado**, **VIP** (con $25,000 o más facturados) e **Inactivo**.
- **Filtros** busca clientes por grupo, responsable, ciudad o código postal, fecha, o por lo que tienen, como una factura sin pagar.
- **Columnas** agrega saldos, direcciones, responsables, etiquetas y sus propios campos personalizados. El CRM recuerda su elección.
- **Exportar** guarda la lista para Excel o Google Sheets.
- Marque varios clientes y presione **Cambiar los seleccionados** para marcarlos como activos o inactivos, elegir sus grupos, exportarlos o eliminarlos.
- **Contactos** muestra a todas las personas de todos los clientes, con su último acceso.

## Agregar un cliente
Page: /admin/customers/new
Needs: customers.manage
Also: cliente nuevo cuenta crear sitio web hogar empresa
1. Abra **Clientes** y presione **Nuevo cliente**.
2. Escriba el nombre. El teléfono, el sitio web, hogar o empresa, los grupos, la dirección de facturación y la dirección del servicio son opcionales. Guarde.
3. En la página del cliente, abra **Contactos** y presione **Agregar contacto** para agregar a las personas. La primera es el contacto principal, que aparece en la lista.

## Importar clientes desde una hoja de cálculo
Page: /admin/customers/import
Needs: customers.manage
Also: csv excel subir muchos clientes agregar lista
1. Abra **Clientes** y presione **Importar clientes**.
2. Guarde su hoja de cálculo como CSV. Necesita una columna Name o Company. **Descargar una plantilla** muestra las columnas.
3. Elija el archivo y presione **Revisar archivo**. El CRM dice cuántos están listos y por qué se omiten filas.
4. Presione **Importar clientes**. Los contactos llegan sin acceso al portal y nadie recibe un correo.

## Qué hay en la página de un cliente
Page: /admin/customers
Needs: customers.manage
Also: perfil del cliente pestañas facturas pagos presupuestos propuestas contratos proyectos tareas archivos tickets mapa notas recordatorios llamadas
Abra un cliente. Arriba se ve lo facturado, lo pagado y lo que todavía se debe, con **Nueva factura**, **Nuevo presupuesto** y **Estado de cuenta**. La lista del lado (una fila en el teléfono) abre el perfil, los contactos, las notas, las facturas, los pagos, las propuestas, los presupuestos, los gastos, los contratos, los proyectos, las tareas, los tickets, los archivos, las citas, los recordatorios, las llamadas y mensajes, y un mapa de la dirección. Cada una tiene un botón para agregar lo siguiente.

## Dar a un cliente acceso al portal
Page: /admin/customers
Needs: customers.manage
Also: portal acceso entrar bloqueado contacto contraseña cliente iniciar sesión derechos invitar idioma español enlace correo
1. Abra el cliente y luego **Contactos**. Presione **Agregar contacto**, o **Editar** en el menú junto a un contacto.
2. Escriba su nombre y correo y marque **Permitir acceso al portal de clientes**.
3. Para un contacto nuevo, marque **Enviar un enlace por correo para que elija su contraseña**. O escriba una contraseña de al menos 12 caracteres y dígasela usted mismo: el CRM no la envía por correo.
4. Marque lo que puede ver: Proyectos, Facturas, Presupuestos, Soporte, Contratos, Propuestas. Guarde.

Para un contacto que ya existe, el menú junto a su nombre tiene **Enviar un enlace de contraseña**. También puede usar **Forgot password?** en la página de inicio de sesión de clientes. **Idioma del portal** cambia su portal y sus correos al español.

## Ver el portal como lo ve un cliente
Page: /admin/customers
Needs: admin
Also: entrar como cliente ver como cliente vista previa portal revisar
Abra el cliente y presione **Más**, luego **Ver el portal como este cliente**. O elija a una persona en **Contactos**. Puede mirar todo, pero no se puede cambiar, firmar ni enviar nada. Presione **Volver al CRM** cuando termine. Se cierra solo después de 30 minutos.

## Editar un cliente, desactivarlo o eliminarlo
Page: /admin/customers
Needs: customers.manage
Also: cambiar dirección teléfono correo bloquear contacto desactivar portal inactivo quitar cliente
Abra el cliente. **Editar cliente** cambia los datos de la cuenta. En **Contactos**, **Editar** cambia a una persona y **Eliminar** la quita. Desmarque **Permitir acceso al portal de clientes** para cerrar la sesión de alguien y bloquear su acceso de inmediato.
- **Marcar como inactivo** (en **Más**, o el interruptor de la lista) conserva todos los registros, pero ningún contacto del cliente puede entrar.
- **Eliminar** solo funciona con un cliente sin proyectos, documentos ni otros registros. Marque los demás como inactivos.

## Organizar clientes en grupos y asignar responsables de cuenta
Page: /admin/customers/groups
Needs: customers.manage
Also: grupos de clientes segmento categoría responsable gerente de cuenta encargado agregar renombrar grupo nuevo en el formulario
1. Marque los grupos al agregar un cliente o al presionar **Editar cliente**. **Agregar grupo**, junto a ellos, crea uno nuevo o cambia un nombre. **Configuración > Grupos de clientes** (o **Clientes > Grupos**) tiene la lista completa.
2. Para los encargados, abra un cliente, busque **Encargados y grupos de la cuenta**, elija y presione **Guardar encargados y grupos**.

**Filtros** en la página de clientes busca por grupo o responsable. Para elegir los grupos de muchos clientes a la vez, márquelos y presione **Cambiar los seleccionados**.

## Ver o imprimir el estado de cuenta de un cliente
Page: /admin/customers
Needs: sales.view
Also: saldo deuda historial estado de cuenta pdf correo enviar atraso
Abra el cliente y presione **Estado de cuenta**. Elija las fechas y presione **Mostrar**. Luego presione **Imprimir**, guarde el **PDF** o presione **Correo electrónico** para enviarlo con el PDF a los contactos que elija. También muestra cuánto atraso tienen las facturas abiertas. No incluye borradores ni documentos anulados.

## Permitir que los clientes se registren solos
Page: /admin/addons
Needs: admin
Also: registro crear cuenta en línea inscripción registrarse
Abra **Configuración > Complementos y conexiones**, busque **Registro de clientes** en las funciones opcionales e instálelo (o desinstálelo para cerrar el registro). Entonces aparece un enlace **Create an account** en la página de inicio de sesión de clientes. Los administradores reciben un aviso por cada registro nuevo.

## Agregar etiquetas o datos adicionales a un registro
Page: /admin/customers
Also: etiquetas campos personalizados más datos dirección de la propiedad código de entrada apn
Los registros como clientes, proyectos, tareas, presupuestos, facturas, contratos y solicitudes tienen un panel **Etiquetas** (**Editar etiquetas**). Las listas se pueden filtrar por etiqueta. Los clientes nunca ven las etiquetas.
Los datos adicionales aparecen en **Más detalles** (**Editar detalles**). Un administrador elige qué datos existen en **Configuración > Campos personalizados**.

## Agregar o cambiar campos personalizados
Page: /admin/custom-fields
Needs: admin
Also: campos adicionales campo nuevo formulario más información
1. Abra **Configuración > Campos personalizados** y use **Agregar un campo**.
2. Póngale un nombre, elija el registro donde va y su tipo (para una lista, una opción por línea).
3. Marque si los clientes lo ven en su portal o si es un dato sensible.
4. Presione **Agregar campo**. Aparece en cada registro en **Más detalles**.
