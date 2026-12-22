# Prospectos y clientes

## Agregar un prospecto
Page: /admin/leads/new
Also: consulta nueva crear prospecto nuevo lead
1. Abra **Prospectos** y presione **Nuevo prospecto**.
2. Complete el nombre y los datos de contacto, y luego el estado, el origen y el personal asignado (una persona o varias).
3. Presione **Crear prospecto**.

Marque **Prospecto público** si todo el personal debe verlo. Las personas asignadas reciben un aviso.

## Dar seguimiento a un prospecto: estado, notas, llamadas y recordatorios
Page: /admin/leads
Also: actualizar prospecto embudo tablero etapa cambiar estado arrastrar editar registrar llamada lead
1. Abra **Prospectos** y abra el prospecto.
2. Cambie el **Estado**, presione **Editar detalles**, escriba una nota en **Notas**, use **Registrar una llamada** en **Llamadas** o agregue un seguimiento en **Recordatorios**.

En la página de prospectos, **Tablero** los muestra en columnas. Arrastre una tarjeta a otra columna, o use **Mover a**, para cambiar su estado.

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
Also: convertir ganado pasar a cliente lead
1. Abra el prospecto y presione **Convertir en cliente**.
2. Revise los datos de la cuenta. Puede agregar un contacto al mismo tiempo.
3. Guarde. El prospecto queda como ganado y vinculado al cliente nuevo.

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

Siempre existen los estados de ganado y perdido. No se puede quitar un estado u origen que use algún prospecto.

## Poner un formulario de prospectos en el sitio web
Page: /admin/lead-forms
Needs: admin
Also: formulario web insertar contacto captar facebook anuncios lead ads
1. Abra **Configuración > Formularios de prospectos** (o **Prospectos > Formularios web**) y presione **Nuevo formulario**.
2. Elija de dónde vienen los prospectos, el estado, el origen, quién los recibe (una persona o varias) y qué campos pedir. Guárdelo.
3. Abra el formulario y copie el **Enlace público** o el **Código para insertar en su sitio web**.

Cada envío se convierte en un prospecto. Desmarque **Aceptar envíos** para pausar un formulario. Los anuncios de Facebook también necesitan Facebook conectado en **Configuración > Complementos y conexiones**.

## Agregar un cliente
Page: /admin/customers/new
Needs: customers.manage
Also: cliente nuevo cuenta crear
1. Abra **Clientes** y presione **Nuevo cliente**.
2. Escriba el nombre, el teléfono principal, la dirección de facturación y la dirección del servicio, y guarde.
3. En la página del cliente, presione **Agregar contacto** para agregar a las personas.

## Dar a un cliente acceso al portal
Page: /admin/customers
Needs: customers.manage
Also: portal acceso entrar bloqueado contacto contraseña cliente iniciar sesión derechos invitar idioma español
1. Abra el cliente y presione **Agregar contacto**, o **Editar** junto a un contacto.
2. Escriba su nombre y correo, ponga una contraseña de al menos 12 caracteres y marque **Permitir acceso al portal de clientes**.
3. Marque lo que puede ver: Proyectos, Facturas, Presupuestos, Soporte, Contratos, Propuestas.
4. Guarde y dígale usted mismo la contraseña. El CRM no la envía por correo. También puede usar **Forgot password?** en la página de inicio de sesión de clientes.

**Idioma del portal** cambia su portal y sus correos al español.

## Editar un cliente o quitar el acceso de un contacto
Page: /admin/customers
Needs: customers.manage
Also: cambiar dirección teléfono correo bloquear contacto desactivar portal
Abra el cliente. **Editar cliente** cambia los datos de la cuenta. **Editar** junto a un contacto cambia a esa persona. Desmarque **Permitir acceso al portal de clientes** para cerrar su sesión y bloquear el acceso de inmediato.

## Organizar clientes en grupos y asignar responsables de cuenta
Page: /admin/customers/groups
Needs: customers.manage
Also: grupos de clientes segmento categoría responsable gerente de cuenta encargado
1. Abra **Configuración > Grupos de clientes** (o **Clientes > Grupos**) y agregue el grupo.
2. Abra un cliente, busque **Encargados y grupos de la cuenta**, elija y presione **Guardar encargados y grupos**.

La página de clientes se puede filtrar por grupo o con **Solo los clientes que administro**.

## Ver o imprimir el estado de cuenta de un cliente
Page: /admin/customers
Needs: sales.view
Also: saldo deuda historial estado de cuenta pdf
Abra el cliente y presione **Estado de cuenta**. Elija las fechas y luego imprímalo o guárdelo como PDF desde la ventana de impresión. No incluye borradores ni documentos anulados.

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
