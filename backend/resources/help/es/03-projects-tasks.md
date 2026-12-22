# Proyectos y tareas

## Crear un proyecto
Page: /admin/projects/new
Needs: projects.manage
Also: trabajo nuevo proyecto obra empezar equipo
1. Abra **Proyectos** y presione **Nuevo proyecto**.
2. Elija la cuenta del cliente, escriba el nombre, el resumen y el estado, y marque el equipo del proyecto.
3. Marque **Mostrar el proyecto y su descripción en el portal de clientes** si el cliente debe seguirlo.
4. Guarde.

Primero debe existir el cliente. Un proyecto conserva su cliente después de crearlo. El personal solo ve los proyectos en los que participa, a menos que pueda administrar proyectos.

## Editar un proyecto o cambiar su equipo o estado
Page: /admin/projects
Needs: projects.manage
Also: completar terminar proyecto actualizar miembros eliminar
Abra el proyecto y presione **Editar proyecto** arriba. Un proyecto marcado con **Necesita permiso** no se puede completar hasta que la etapa de cada permiso sea "Inspección final aprobada". **Eliminar proyecto** lo mueve a la papelera junto con sus tareas.

## Crear una tarea en un proyecto
Page: /admin/projects
Needs: projects.manage
Also: asignar tarea fecha límite repetir recurrente lista de verificación
1. Abra el proyecto y presione **Crear tarea**.
2. Escriba el nombre, la fecha límite y la descripción, y marque a todas las personas que la hacen. Deben estar en el equipo del proyecto.
3. Para repetirla, complete **Cada** y la unidad. En cada ciclo se crea una copia nueva.
4. Guarde. Las personas asignadas reciben un aviso.

## Agregar un pendiente que no es de un proyecto
Page: /admin/tasks/new
Also: tarea suelta independiente personal asignar alguien pendiente nuevo
1. Abra **Tareas** y presione **Nuevo pendiente**.
2. Escriba qué hay que hacer, la fecha límite y quién lo hace. Puede vincularlo a un cliente o a un prospecto.
3. Guarde.

Para una lista privada que nadie más ve, use **Mi trabajo > Mis pendientes**.

## Buscar una tarea
Page: /admin/tasks
Also: buscar tarea vencida vence esta semana mis tareas filtro
Abra **Tareas**. Escriba parte del nombre de la tarea o del proyecto, elija un estado o una fecha límite (Vencido, Vencen en los próximos 7 días), o marque **Solo mis tareas**, y presione **Aplicar filtro**.

## Actualizar una tarea: estado, lista de verificación, comentarios
Page: /admin/tasks
Also: terminar completar tarea comentar seguir conversación
Abra **Tareas** y abra la tarea. Elija el estado y presione **Actualizar estado**, marque o agregue puntos a la lista de verificación, o escriba en **Conversación**. **Seguir** le avisa de los comentarios y cambios de estado de una tarea que no es suya.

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
Abra el proyecto, use **Agregar etapa**, escriba el nombre, la fecha prevista y el estado, y marque **Mostrar en el portal de clientes** si el cliente debe verla.

## Convertir un alcance del trabajo en tareas
Page: /admin/projects
Needs: projects.manage
Also: programación día 1 plan de ejecución alcance convertir
1. Edite el proyecto. Ponga la **Fecha de inicio** y escriba el **Alcance del trabajo** con líneas como "Day 1: Demolition" y los detalles debajo. Use "Día" en inglés: así lo reconoce el CRM.
2. Guarde, busque **Calendario de ejecución** en el proyecto y presione el botón que crea tareas a partir del alcance.

Se crea una tarea solo para el personal por cada día que no tenga una. Los clientes nunca ven el alcance.

## Registrar permisos de obra e inspecciones
Page: /admin/projects
Needs: projects.manage
Also: permiso inspección final ciudad condado
1. Abra el proyecto y busque **Permisos e inspecciones**.
2. Use **Agregar un permiso**: tipo, número, ciudad o condado, fechas y etapa.
3. Actualice la etapa a medida que avanza. Póngala en "Inspección final aprobada" cuando se apruebe.

## Agregar una orden de cambio o descargar el PDF de cierre
Page: /admin/projects
Needs: projects.manage
Also: orden de cambio trabajo adicional crédito aprobar cierre
1. Abra el proyecto, busque **Órdenes de cambio** y use **Crear una orden de cambio**. Escriba qué cambia, el monto (negativo si es un crédito) y cualquier cambio de calendario.
2. Cuando el cliente esté de acuerdo, escriba la referencia de su aprobación y presione **Aprobar orden de cambio**.

Una orden de cambio aprobada solo se puede anular. **PDF de cierre** en el mismo panel descarga el cierre del proyecto.

## Agregar fotos de obra y conformidades
Page: /admin/projects
Also: fotos imágenes subir cámara firma terminación trabajo conformidad
1. Abra el proyecto y use **Agregar una foto**. En un teléfono se abre la cámara.
2. Agregue una descripción, elija la tarea si hay una y marque **Compartir con el cliente** si el cliente puede verla.

Las conformidades están en la misma parte de la página del proyecto: escriba el nombre y dibuje la firma. Las fotos son JPEG, PNG o WebP, de hasta 3 MB.

## Poner subcontratistas o proveedores en un proyecto
Page: /admin/projects
Needs: purchasing.manage
Also: agregar subcontratista a la obra oficio alcance varios subcontratistas asignar proveedor quitar
1. Abra el proyecto, busque **Subcontratistas** y abra **Agregar un subcontratista o proveedor**.
2. Marque uno o más. El oficio y el alcance que escriba se guardan en cada uno, y después puede cambiarlos uno por uno.
3. Presione **Agregar al proyecto**.

Abra un nombre en la misma lista para cambiar el oficio y el alcance o para usar **Quitar del proyecto**.

## Adjuntar archivos a un proyecto
Page: /admin/projects
Also: documentos planos subir archivos del proyecto
Abra el proyecto, busque **Archivos**, elija el archivo en **Adjuntar un archivo** y presione **Adjuntar**. Es solo para el personal, a menos que marque **Compartir con el cliente**.
