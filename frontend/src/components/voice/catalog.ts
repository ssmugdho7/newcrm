/** What the voice knows about this CRM: its pages, lists, filters and new-record forms, with what people call them. */
import { allows, isGroup, navEntries, settingSections, type Access, type AddonLink } from "@/components/shell/nav";
import type { Permission } from "@/lib/crm";
import { businessZone } from "@/lib/follow-up";
import { english, type Dictionary } from "@/lib/i18n";
import type { Where } from "./answers";
import type { Catalog, Create, FilterId, ListPage, Names, Page } from "./understand";

/** Extra pages that are no link in the menu. */
const beside: { href: string; label: string; access?: Permission }[] = [{ href: "/admin/customers/contacts", label: "Contacts", access: "customers.manage" }];

/** Other names people use, on top of the label in the menu. */
const also: Record<string, [en: string, es: string]> = {
  "/admin": ["Overview,Dashboard,Home,Home page,Main page,Start page", "Resumen,Panel,Inicio,Tablero,Página principal,Escritorio"],
  "/admin/leads": ["Leads,Prospects", "Clientes potenciales,Prospectos,Leads"],
  "/admin/customers": ["Customers,Clients", "Clientes"],
  "/admin/customers/contacts": ["Contacts,Contact people", "Contactos,Personas de contacto"],
  "/admin/projects": ["Projects,Jobs", "Proyectos,Obras,Trabajos"],
  "/admin/tasks": ["Tasks", "Tareas"],
  "/admin/calendar": ["Calendar,Schedule,Agenda,Appointments", "Calendario,Agenda,Citas"],
  "/admin/my-jobs": ["My jobs", "Mis trabajos,Mis obras"],
  "/admin/todos": ["My to-dos,To-do list,Todos", "Mis pendientes,Lista de pendientes,Pendientes"],
  "/admin/reminders": ["Reminders,My reminders", "Recordatorios,Mis recordatorios"],
  "/admin/alarms": ["My alarms,Alarms", "Mis alarmas,Alarmas"],
  "/admin/notes": ["My notes", "Mis notas"],
  "/admin/time": ["Timesheet,Timesheets,My hours", "Hoja de horas,Hojas de horas,Mis horas"],
  "/admin/work-log": ["Work log", "Registro de trabajo,Diario de trabajo"],
  "/admin/time-off": ["Time off,Vacations,Days off", "Tiempo libre,Vacaciones,Días libres,Ausencias"],
  "/admin/chat": ["Team chat,Chat,Messages", "Chat del equipo,Chat,Mensajes"],
  "/admin/phone": ["Phone and texts,Calls,Texts", "Teléfono y mensajes,Llamadas"],
  "/admin/support": ["Support,Tickets,Support tickets", "Soporte,Tickets,Solicitudes de soporte"],
  "/admin/announcements": ["Announcements", "Anuncios,Avisos"],
  "/admin/proposals": ["Proposals,Bids", "Propuestas"],
  "/admin/estimates": ["Estimates,Quotes,Quotations", "Presupuestos,Estimados,Cotizaciones"],
  "/admin/invoices": ["Invoices,Bills to customers", "Facturas"],
  "/admin/payments": ["Payments", "Pagos"],
  "/admin/credit-notes": ["Credit notes,Credits", "Notas de crédito"],
  "/admin/contracts": ["Contracts,Agreements", "Contratos"],
  "/admin/sales/items": ["Price list,Products and services,Products,Services", "Lista de precios,Productos y servicios,Productos,Servicios"],
  "/admin/solar": ["Solar", "Solar,Energía solar"],
  "/admin/vendors": ["Vendors,Subcontractors,Suppliers", "Proveedores,Subcontratistas"],
  "/admin/purchase-orders": ["Purchase orders,POs", "Órdenes de compra,Pedidos de compra"],
  "/admin/vendor-quotes": ["Vendor quotes,Supplier quotes", "Cotizaciones de proveedores,Presupuestos de proveedores"],
  "/admin/vendor-bills": ["Vendor bills,Bills,Bills to pay,Supplier bills", "Facturas de proveedores,Cuentas por pagar"],
  "/admin/vendor-contracts": ["Subcontracts,Subcontractor agreements", "Subcontratos"],
  "/admin/purchasing-items": ["Purchasing items,Materials", "Artículos de compra,Materiales"],
  "/admin/expenses": ["Expenses,Costs,Spending", "Gastos"],
  "/admin/accounting": ["Accounting,Books,Finance,Bookkeeping", "Contabilidad,Finanzas"],
  "/admin/reports": ["Reports,Sales report", "Informes,Reportes"],
  "/admin/team": ["Team and payroll,Team,Payroll,Employees,Who works here,People who work here", "Equipo y nómina,Nómina,Planilla,Equipo,Empleados,Quién trabaja aquí,Quiénes trabajan aquí"],
  "/admin/team/activity": ["Active time", "Tiempo activo"],
  "/admin/applicants": ["Job applicants,Applicants,Hiring", "Solicitantes de empleo,Solicitantes,Candidatos"],
  "/admin/files": ["Files", "Archivos"],
  "/admin/media": ["Media,Pictures,Photos", "Medios,Fotos,Imágenes"],
  "/admin/training": ["Training,Training manuals", "Capacitación,Entrenamiento"],
  "/admin/knowledge-base": ["Knowledge base,Help articles", "Base de conocimiento,Artículos de ayuda"],
  "/admin/links": ["Links", "Enlaces"],
  "/admin/calculators": ["Calculators,Calculator", "Calculadoras,Calculadora"],
  "/admin/store": ["Online store,Store", "Tienda en línea,Tienda"],
  "/admin/settings": ["Settings,Setup,Preferences,Configuration", "Configuración,Ajustes"],
  "/admin/profile": ["Your profile,My profile,Profile,My account", "Tu perfil,Mi perfil,Perfil,Mi cuenta"],
  "/admin/staff": ["Staff and permissions,Staff,Users,Permissions", "Personal y permisos,Personal,Usuarios,Permisos"],
  "/admin/lead-settings": ["Lead statuses and sources,Lead statuses,Lead sources,Statuses,Sources", "Estados y orígenes de prospectos,Estados de los prospectos,Orígenes de los prospectos,Fuentes de los prospectos,Estados,Fuentes"],
  "/admin/customers/groups": ["Customer groups,Groups", "Grupos de clientes,Grupos"],
  "/admin/calendar/booking": ["Booking page,Online booking", "Página de citas,Página de reservas"],
  "/admin/addons": ["Add-ons and connections,Add-ons,Connections,Integrations", "Complementos y conexiones,Complementos,Conexiones,Integraciones"],
  "/admin/trash": ["Trash,Recycle bin", "Papelera,Papelera de reciclaje"],
};

const states = (...names: FilterId[]): Partial<Record<FilterId, string>> => Object.fromEntries(names.map((name) => [name, `state=${name}`]));
/** The lists with a search box that reads ?q=, and what their address calls each filter. */
const lists: Record<string, Partial<Record<FilterId, string>>> = {
  "/admin/leads": { ...states("mine", "unassigned", "won", "lost", "junk"), active: "state=current", open: "state=current" },
  "/admin/customers": { ...states("active", "inactive"), overdue: "state=past_due", unpaid: "state=past_due" },
  "/admin/projects": { ...states("active", "overdue", "finished", "mine"), progress: "state=active", open: "state=active" },
  "/admin/tasks": { ...states("open", "mine", "unassigned", "today", "overdue", "week", "recurring", "billable"), invoiced: "state=billed" },
  "/admin/estimates": { ...states("draft", "sent", "expired", "declined", "accepted", "invoiced", "not_invoiced"), cancelled: "state=void" },
  "/admin/invoices": { ...states("unpaid", "overdue", "partial", "paid", "draft", "recurring"), open: "state=unpaid_any", cancelled: "state=void" },
  "/admin/credit-notes": { ...states("open", "draft"), cancelled: "state=void" },
  "/admin/contracts": { ...states("active", "expired", "expiring", "waiting", "draft"), signed: "signature=signed", unsigned: "signature=unsigned" },
  "/admin/proposals": { ...states("draft", "sent", "open", "declined", "accepted", "expired", "waiting"), unsigned: "state=waiting", cancelled: "state=void" },
  "/admin/expenses": { ...states("billable"), not_invoiced: "state=unbilled", invoiced: "state=billed", recurring: "state=repeating" },
  "/admin/support": { ...states("mine", "unassigned"), open: "state=active", active: "state=active" },
  "/admin/vendor-bills": { ...states("unpaid", "overdue", "paid", "open"), cancelled: "state=void" },
  "/admin/purchase-orders": { draft: "status=draft", ordered: "status=sent", sent: "status=sent", received: "status=received", cancelled: "status=cancelled" },
  ...Object.fromEntries(
    ["payments", "vendors", "vendor-quotes", "purchasing-items", "customers/contacts", "sales/items", "applicants", "files", "knowledge-base", "solar"].map((name) => [`/admin/${name}`, {}]),
  ),
};

const anyone = ["customer", "lead", "project"] as const,
  buyer = ["customer", "project"] as const;
/** The rules know some of these by their id: what comes after "for" is not the same in an invoice and in an expense. */
const creates: { id: string; href: string; access?: Permission | "admin"; names: [en: string, es: string]; extra?: Partial<Create> }[] = [
  { id: "Lead", href: "/admin/leads/new", names: ["lead,prospect", "prospecto,cliente potencial,lead"] },
  { id: "Customer", href: "/admin/customers/new", access: "customers.manage", names: ["customer,client", "cliente"] },
  { id: "Project", href: "/admin/projects/new", access: "projects.manage", names: ["project,job", "proyecto,obra"], extra: { forIs: "customer", from: ["customer"] } },
  { id: "Task", href: "/admin/tasks/new", names: ["task", "tarea"], extra: { dated: true, from: anyone } },
  { id: "To-do", href: "/admin/todos", names: ["to do,todo,to do item", "pendiente"], extra: { forIs: "text" } },
  { id: "Appointment", href: "/admin/calendar/new", names: ["appointment,booking,visit", "cita,visita"], extra: { dated: true, forIs: "customer", from: anyone } },
  { id: "Calendar event", href: "/admin/calendar/events/new", names: ["calendar event,event,meeting", "evento,reunión,evento del calendario"], extra: { dated: true } },
  { id: "Estimate", href: "/admin/sales/new?kind=estimate", access: "sales.manage", names: ["estimate,quote", "presupuesto,estimado,cotización"], extra: { forIs: "customer", from: buyer } },
  { id: "Invoice", href: "/admin/sales/new?kind=invoice", access: "sales.manage", names: ["invoice", "factura"], extra: { forIs: "customer", from: buyer } },
  { id: "Credit note", href: "/admin/sales/new?kind=credit_note", access: "sales.manage", names: ["credit note", "nota de crédito"], extra: { forIs: "customer", from: buyer } },
  { id: "Contract", href: "/admin/contracts/new", access: "sales.manage", names: ["contract", "contrato"], extra: { forIs: "customer", from: anyone } },
  { id: "Proposal", href: "/admin/proposals/new", access: "sales.manage", names: ["proposal", "propuesta"], extra: { forIs: "customer", from: anyone } },
  { id: "Expense", href: "/admin/expenses/new", access: "sales.manage", names: ["expense,cost", "gasto"], extra: { forIs: "text", from: buyer } },
  { id: "Vendor", href: "/admin/vendors/new", access: "purchasing.manage", names: ["vendor,supplier,subcontractor", "proveedor,subcontratista"] },
  { id: "Purchase order", href: "/admin/purchase-orders/new", access: "purchasing.manage", names: ["purchase order,order", "orden de compra,pedido"] },
  { id: "Vendor bill", href: "/admin/vendor-bills/new", access: "purchasing.manage", names: ["vendor bill,bill", "factura de proveedor,cuenta por pagar"] },
  { id: "Vendor quote", href: "/admin/vendor-quotes/new", access: "purchasing.manage", names: ["vendor quote,supplier quote", "cotización de proveedor"] },
  { id: "Subcontract", href: "/admin/vendor-contracts/new", access: "purchasing.manage", names: ["subcontract", "subcontrato"] },
  { id: "Ticket", href: "/admin/support/new", access: "support.manage", names: ["ticket,support ticket", "ticket,solicitud de soporte"], extra: { from: buyer, forIs: "customer" } },
  { id: "Announcement", href: "/admin/announcements/new", access: "admin", names: ["announcement", "anuncio,aviso"] },
];

/** "/admin/vendor-bills" → "vendor_bills", the name the rules use. */
const idOf = (href: string) => href.replace(/^\/admin\/?/, "").replace(/[/-]/g, "_") || "dashboard";
const split = (text: string) => text.split(",");
const named = ([en, es]: [string, string]): Names => ({ en: split(en), es: split(es) });

/** Only what this person can open. `spanish` gives the pages without an own entry above their Spanish name. */
export function catalogFor(access: Access, addons: AddonLink[], spanish: Dictionary = {}): Catalog {
  const links = [
    ...navEntries(access, addons, english).flatMap((entry) => (isGroup(entry) ? entry.links : [entry])),
    ...settingSections(access, addons, english).flatMap((section) => section.links),
    ...beside.filter((page) => !page.access || allows(access, page.access)),
  ];
  const pages: Page[] = links.map(({ href, label }) => ({ id: idOf(href), href, names: also[href] ? named(also[href]) : { en: [label], es: spanish[label] ? [spanish[label]] : [] } }));
  return {
    pages,
    lists: pages
      .filter(({ href }) => lists[href])
      .map(({ id, href }): ListPage => ({
        page: id,
        search: (q) => `${href}?${new URLSearchParams(q ? { q } : {})}`,
        filters: Object.fromEntries(Object.entries(lists[href]).map(([name, query]) => [name, `${href}?${query}`])),
      })),
    creates: creates.filter((item) => !item.access || allows(access, item.access)).map(({ id, href, names, extra }) => ({ id, href, names: named(names), ...extra })),
  };
}

/** Where one record is, and the page this person must be able to open for it. */
const records: Record<string, [at: string, needs?: string]> = {
  lead: ["/admin/leads"],
  customer: ["/admin/customers"],
  project: ["/admin/projects"],
  task: ["/admin/tasks"],
  ticket: ["/admin/support"],
  proposal: ["/admin/proposals"],
  expense: ["/admin/expenses"],
  sale: ["/admin/sales", "/admin/invoices"],
  appointment: ["/admin/calendar"],
  event: ["/admin/calendar/events", "/admin/calendar"],
  vendor: ["/admin/vendors"],
};
/** The records behind a spoken answer: the same ones, for the same days. */
export function whereFor({ pages }: Catalog, spanish: Dictionary = {}): Where {
  const open = (href: string) => pages.some((page) => page.href === href);
  return {
    zone: businessZone,
    called: (name, lang) => (lang === "es" && spanish[name]) || name,
    record: (kind, id) => {
      const [at, needs = at] = records[kind] ?? [];
      return at && needs && open(needs) ? `${at}/${id}` : undefined;
    },
    list: ({ about, late, team, name }, { days, who, count, proposals = 0 }) => {
      const at = (href: string, query: Record<string, string | undefined> = {}) => {
        const asked = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])));
        return open(href) ? `${href}${asked.size ? `?${asked}` : ""}` : undefined;
      };
      const [from, to] = days ?? [];
      const customer = who?.[0] && String(who[0].id);
      switch (about) {
        case "leads":
          return at("/admin/leads", { created_from: from, created_to: to });
        case "customers":
          return at("/admin/customers", { created_from: from, created_to: to });
        case "received":
          return at("/admin/payments", { from, to, customer });
        case "invoiced":
          return at("/admin/invoices", { issued_from: from, issued_to: to, customer });
        case "owed":
          return at("/admin/invoices", { state: "unpaid_any", customer });
        case "overdue":
          return at("/admin/invoices", { state: "overdue", customer });
        // "Gas" is looked for in more places than the list's own search does.
        case "spent":
          return name ? undefined : at("/admin/expenses", { from, to });
        case "estimates":
          return proposals * 2 > count ? at("/admin/proposals", { state: "waiting", customer }) : at("/admin/estimates", { state: "sent", customer });
        case "best":
          return at("/admin/customers", { sort: "billed", dir: "desc" });
        case "appointments":
          return at("/admin/calendar", { day: from });
        case "tasks":
          return at("/admin/tasks", { state: late ? "overdue" : team ? undefined : "mine", due_from: from, due_to: to });
        case "projects":
          return at("/admin/projects", { state: late ? "overdue" : days ? undefined : "active", customer });
        case "tickets":
          return at("/admin/support", { state: days ? undefined : "active", from, to });
        default:
          return undefined;
      }
    },
  };
}
