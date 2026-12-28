# Proyectos y tareas

## Crear un proyecto
Page: /admin/projects/new
Needs: projects.manage
Also: trabajo nuevo proyecto obra empezar equipo
1. Abra **Proyectos** y presione **Nuevo proyecto**.
2. Elija la cuenta del cliente, escriba el nombre, elija el estado, las fechas y el **Tipo de cobro**, escriba el precio y el resumen, y marque el equipo del proyecto.
3. Marque **Mostrar el proyecto y su descripción en el portal de clientes** si el cliente debe seguirlo.
4. Guarde.

Primero debe existir el cliente. Un proyecto conserva su cliente después de crearlo. El personal solo ve los proyectos en los que participa, a menos que pueda administrar proyectos.

## Buscar proyectos o cambiar varios a la vez
Page: /admin/projects
Also: lista de proyectos buscar filtrar atrasados columnas exportar csv excel gantt cronograma obras estados conteo
Abra **Proyectos**. Las tarjetas de arriba cuentan los trabajos activos, vencidos y con permiso, y su valor. Presione una tarjeta o un estado debajo de ellas para ver solo esos. **Filtros** tiene miembro del equipo, tipo de cobro, fechas y etiqueta.

- Presione el nombre de una columna para ordenar por ella. **Columnas** oculta columnas o agrega precio, horas y sus propios campos. El CRM recuerda ambas cosas.
- Marque proyectos y presione **Cambiar los seleccionados** para pasarlos a otro estado, exportarlos o eliminarlos.
- **Exportar** guarda la lista como archivo para Excel.
- **Ver como cronograma** dibuja cada proyecto como una barra desde su fecha de inicio hasta su fecha límite.

## Ver todo sobre un proyecto
Page: /admin/projects
Also: página del proyecto pestañas dinero facturado pagado gastos margen horas avance facturas presupuestos contratos de una obra
Abra un proyecto. Arriba se ve el valor del contrato y lo facturado, pagado y gastado. La lista al costado (una fila que se desliza en el teléfono) tiene sus tareas, hojas de horas, permisos, órdenes de cambio, archivos, facturas, presupuestos, contratos, gastos, solicitudes de soporte, notas y lo demás. **Resumen** muestra el avance, los días que quedan, las horas y el dinero en detalle. El dinero solo se muestra si su cuenta puede ver las ventas.

## Editar un proyecto o cambiar su equipo o estado
Page: /admin/projects
Needs: projects.manage
Also: completar terminar proyecto actualizar miembros eliminar fijar
Abra el proyecto y presione **Editar proyecto** arriba. Para cambiar solo el estado, presione **Marcar como**. Si termina un proyecto que aún tiene tareas abiertas, el CRM ofrece completarlas también. **Más** tiene **Fijar proyecto**, que lo marca para usted, y, para administradores, **Ver el proyecto como cliente**.

El avance sigue las tareas terminadas, o desmarque **Calcular el avance a partir de las tareas terminadas** en la página de edición y póngalo a mano. Un proyecto marcado con **Necesita permiso** no se puede completar hasta que la etapa de cada permiso sea "Inspección final aprobada". **Eliminar proyecto** lo mueve a la papelera junto con sus tareas.

## Cambiar las fechas de un proyecto o anotar un retraso
Page: /admin/projects
Needs: projects.manage
Also: cronograma fecha límite mover posponer atraso lluvia retraso motivo calendario gantt
1. Abra el proyecto, presione **Más** y luego **Ajustar cronograma**.
2. Cambie la fecha de inicio o la fecha límite y escriba el motivo. Para anotar solo un retraso, deje las fechas como están.
3. Presione **Guardar**. El cambio y el motivo quedan en la actividad del proyecto.

**Cronograma** en la lista al costado dibuja las tareas como barras, agrupadas por etapa, persona o estado.

## Copiar un proyecto
Page: /admin/projects
Needs: projects.manage
Also: duplicar proyecto plantilla misma obra otra vez reutilizar tareas
1. Abra el proyecto, presione **Más** y luego **Copiar proyecto**.
2. Escriba el nombre nuevo, elija el cliente y la fecha de inicio, y marque qué llevar también: equipo, etapas, tareas y sus listas de verificación, personas y seguidores.
3. Presione **Copiar proyecto**. Las fechas conservan su distancia a la fecha de inicio y las tareas quedan sin empezar.

## Facturar un proyecto
Page: /admin/projects
Needs: sales.manage
Also: cobrar proyecto horas gastos precio tiempo factura de avance
1. Abra el proyecto y presione **Facturar proyecto**.
2. Elija un monto del precio, o las horas registradas en una línea, una línea por tarea o una línea por hoja de horas. Marque los gastos facturables que quiera agregar.
3. Presione **Crear factura en borrador**, revise las líneas y envíela como cualquier otra factura.

Las horas y los gastos que ya están en una factura no se vuelven a ofrecer. Si elimina el borrador, vuelven a aparecer.

## Cambiar los estados de proyecto
Page: /admin/project-statuses
Needs: admin
Also: renombrar agregar etapa paso del proyecto color orden flujo
Abra **Configuración > Estados de proyecto**. Agregue, renombre, cambie el color o reordene los pasos. **Equivale a** dice si sus proyectos cuentan como planificados, en curso, completados o cancelados. Un estado que algún proyecto usa no se puede quitar. El **+** junto al estado, en el formulario del proyecto, también agrega uno o cambia un nombre.

## Crear una tarea en un proyecto
Page: /admin/projects
Needs: projects.manage
Also: asignar tarea fecha límite repetir recurrente lista de verificación prioridad etapa tarifa facturable
1. Abra el proyecto, elija **Tareas** en la lista al costado y presione **Nueva tarea**.
2. Escriba el nombre y la descripción, elija la prioridad, las fechas y la etapa, y marque a todas las personas que la hacen. Deben estar en el equipo del proyecto.
3. Para repetirla, complete **Cada** y la unidad. En cada ciclo se crea una copia nueva.
4. Guarde. Las personas asignadas reciben un aviso.

## Agregar una tarea que no es de un proyecto
Page: /admin/tasks/new
Also: tarea suelta independiente pendiente personal asignar alguien nueva cliente prospecto factura presupuesto ticket relacionada adjuntar archivo
1. Abra **Tareas** y presione **Nueva tarea**.
2. En **Relacionada con (opcional)** elija de qué se trata, como un cliente, prospecto, factura o contrato, y búsquelo por nombre. Si elige un proyecto, se abre el formulario de ese proyecto.
3. Escriba qué hay que hacer, la prioridad, la fecha límite y quién lo hace. Marque los puntos guardados que necesita y agregue archivos.
4. Guarde. Marque **Pública: todo el personal puede verla** si no es solo para las personas asignadas.

Para una lista privada que nadie más ve, use **Mi trabajo > Mis pendientes**.

## Conocer la página de tareas
Page: /admin/tasks
Also: buscar tarea vencida vence hoy esta semana mis tareas filtro tablero columnas exportar excel cambiar varias copiar
Las tarjetas de arriba cuentan las tareas de cada estado y cuántas son suyas. Presione una para verlas. Los botones de abajo muestran lo que falta completar, las tareas de hoy, las vencidas y más.
- **Estado** y **Prioridad** de cada fila se guardan en cuanto elige otra opción.
- **Ver como tablero** dibuja una columna por estado. Arrastre una tarjeta, o use **Mover a**.
- **Filtros** busca tareas por persona, etiqueta, fecha o de qué se tratan. **Columnas** y **Exportar** funcionan como en las otras listas.
- Marque varias tareas y presione **Cambiar los seleccionados** para cambiar de una vez su estado, prioridad, fecha límite, personas o etiquetas.

## Ver las tareas de todos en un mes
Page: /admin/tasks/overview
Also: resumen de tareas informe personal mes terminadas a tiempo atrasadas horas registradas
Abra **Tareas** y presione **Resumen de tareas**. Cada persona tiene una tabla con las tareas que empezaron, vencieron o se terminaron en el mes, si fueron a tiempo y el tiempo registrado. Elija arriba otro mes, persona o estado.

## Actualizar una tarea: estado, lista de verificación, comentarios, archivos
Page: /admin/tasks
Also: terminar completar reabrir tarea comentar seguir conversación copiar duplicar imprimir plantilla asignar punto archivo
Abra **Tareas** y abra la tarea. Presione **Marcar como completada**, o elija arriba otro estado o prioridad; se guarda solo.
- **Lista de control**: marque o agregue puntos y elija quién hace cada uno. El marcador junto a un punto lo guarda para otras tareas, y **Puntos guardados** agrega uno guardado.
- **Archivos** guarda fotos y papeles, y **Conversación** los comentarios.
- **Seguir** le avisa de los comentarios y cambios de estado de una tarea que no es suya.
- **Más** tiene **Copiar tarea**, con sus personas, lista de verificación y etiquetas si las quiere, imprimir y eliminar.

## Registrar su tiempo
Page: /admin/time
Also: cronómetro hoja de horas registrar tiempo reloj entrada iniciar detener temporizador
1. Abra una tarea y presione **Iniciar cronómetro**. El cronómetro en marcha aparece arriba en todas las páginas.
2. Presione detener cuando termine.

Para agregar tiempo después, abra la tarea y use **+ Registrar tiempo a mano**. **Mi trabajo > Hoja de horas** muestra su semana. Al iniciar otro cronómetro se detiene el primero.

## Agregar etapas a un proyecto
Page: /admin/projects
Needs: projects.manage
Also: etapa hito fecha prevista avance
Abra el proyecto, elija **Etapas** en la lista al costado, escriba el nombre, las fechas y el estado, marque **Mostrar en el portal de clientes** si el cliente debe verla y presione **Agregar etapa**.

## Convertir un alcance del trabajo en tareas
Page: /admin/projects
Needs: projects.manage
Also: programación día 1 plan de ejecución alcance convertir
1. Presione **Editar proyecto**. Ponga la fecha de inicio y escriba el **Alcance del trabajo** con líneas como "Day 1: Demolition" y los detalles debajo. Use "Día" en inglés: así lo reconoce el CRM.
2. Guarde, busque **Calendario de ejecución** en el proyecto y presione el botón que crea tareas a partir del alcance.

Se crea una tarea solo para el personal por cada día que no tenga una. Los clientes nunca ven el alcance.

## Registrar permisos de obra e inspecciones
Page: /admin/projects
Needs: projects.manage
Also: permiso inspección final ciudad condado
1. Abra el proyecto y elija **Permisos de obra** en la lista al costado.
2. Use **Agregar un permiso**: tipo, número, ciudad o condado, fechas y etapa.
3. Actualice la etapa a medida que avanza. Póngala en "Inspección final aprobada" cuando se apruebe.

## Agregar una orden de cambio o descargar el PDF de cierre
Page: /admin/projects
Needs: projects.manage
Also: orden de cambio trabajo adicional crédito aprobar cierre
1. Abra el proyecto, elija **Órdenes de cambio** en la lista al costado y use **Crear una orden de cambio**. Escriba qué cambia, el monto (negativo si es un crédito) y cualquier cambio de calendario.
2. Cuando el cliente esté de acuerdo, escriba la referencia de su aprobación y presione **Aprobar orden de cambio**.

Una orden de cambio aprobada solo se puede anular. **PDF de cierre** en el mismo panel descarga el cierre del proyecto.

## Agregar fotos de obra y conformidades
Page: /admin/projects
Also: fotos imágenes subir cámara firma terminación trabajo conformidad
1. Abra el proyecto, elija **Archivos y fotos** en la lista al costado y use **Agregar una foto**. En un teléfono se abre la cámara.
2. Agregue una descripción, elija la tarea si hay una y marque **Compartir con el cliente** si el cliente puede verla.

Las conformidades están en la misma página: escriba el nombre y dibuje la firma. Las fotos son JPEG, PNG o WebP, de hasta 3 MB.

## Poner subcontratistas o proveedores en un proyecto
Page: /admin/projects
Needs: purchasing.manage
Also: agregar subcontratista a la obra oficio alcance varios subcontratistas asignar proveedor quitar
1. Abra el proyecto, elija **Subcontratistas** en la lista al costado y abra **Agregar un subcontratista o proveedor**.
2. Marque uno o más. El oficio y el alcance que escriba se guardan en cada uno, y después puede cambiarlos uno por uno.
3. Presione **Agregar al proyecto**.

Abra un nombre en la misma lista para cambiar el oficio y el alcance o para usar **Quitar del proyecto**.

## Adjuntar archivos a un proyecto
Page: /admin/projects
Also: documentos planos subir archivos del proyecto
Abra el proyecto, elija **Archivos y fotos** en la lista al costado y luego el archivo en **Adjuntar un archivo** y presione **Adjuntar**. Es solo para el personal, a menos que marque **Compartir con el cliente**.
