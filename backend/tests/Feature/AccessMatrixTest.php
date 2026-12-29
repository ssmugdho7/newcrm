<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\CustomerAccount;
use App\Models\User;
use App\Support\ModuleLock;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route as RouteDefinition;
use Illuminate\Support\Facades\Route;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Guardrail: every API route must be declared here with the roles allowed to reach it.
 *
 * Adding an endpoint without updating this matrix fails the suite, so each new route gets an
 * explicit access decision. "Reachable" means the role passes authorization (any status other
 * than 401/403/404 for a placeholder record). Record-level scoping is covered by the feature tests.
 */
class AccessMatrixTest extends TestCase
{
    use RefreshDatabase;

    /** @var list<string> Routes that intentionally work without a session. */
    private const PUBLIC = [
        // Several reads in one request: each of them goes through the checks of its own route (ReadTogetherTest).
        'GET api/v1/together',
        'GET api/v1/public/appearance',
        'GET api/v1/public/appearance/media/{id}',
        'GET api/v1/public/documents/{kind}/{document}/{hash}',
        'POST api/v1/public/documents/estimate/{document}/{hash}/answer',
        'GET api/v1/public/documents/invoice/{document}/{hash}/payment',
        'POST api/v1/public/documents/invoice/{document}/{hash}/payment',
        'POST api/v1/public/webhooks/square',
        // Twilio webhooks: refused unless signed with the account's auth token.
        'POST api/v1/public/webhooks/twilio/sms',
        'POST api/v1/public/webhooks/twilio/sms/status',
        'POST api/v1/public/webhooks/twilio/voice/incoming',
        'POST api/v1/public/webhooks/twilio/voice/browser',
        'POST api/v1/public/webhooks/twilio/voice/browser-answer',
        'POST api/v1/public/webhooks/twilio/voice/after',
        'POST api/v1/public/webhooks/twilio/voice/recording',
        'POST api/v1/public/webhooks/twilio/voice/connect',
        'POST api/v1/public/webhooks/twilio/voice/dialed',
        'POST api/v1/public/webhooks/twilio/voice/status',
        'POST api/v1/public/webhooks/twilio/voice/done',
        'GET api/v1/public/webhooks/facebook-leads',
        'GET api/v1/public/content-images/{hash}',
        'POST api/v1/public/webhooks/facebook-leads',
        'GET api/v1/public/documents/{kind}/{document}/{hash}/pdf',
        'GET api/v1/public/agreements/{kind}/{agreement}/{hash}',
        'GET api/v1/public/agreements/{kind}/{agreement}/{hash}/pdf',
        'GET api/v1/public/agreements/{kind}/{agreement}/{hash}/files/{file}',
        'GET api/v1/public/media/{key}',
        'GET api/v1/public/google-sign-in',
        'GET api/v1/public/customer-signup',
        'POST api/v1/auth/register',
        'POST api/v1/public/agreements/{kind}/{agreement}/{hash}/answer',
        'GET api/v1/public/agreements/{kind}/{agreement}/{hash}/comments',
        'POST api/v1/public/agreements/{kind}/{agreement}/{hash}/comments',
        'GET api/v1/public/vendor-contracts/{contract}/{hash}',
        'GET api/v1/public/purchase-orders/{order}/{hash}',
        'GET api/v1/public/vendor-application',
        'GET api/v1/public/job-application',
        'POST api/v1/public/record-views/{kind}/{record}/{hash}',
        'GET api/v1/public/store',
        'GET api/v1/public/store/products/{product}/image',
        'POST api/v1/public/job-application',
        'GET api/v1/public/vendor-portal/{vendor}/{hash}',
        'POST api/v1/public/vendor-portal/{vendor}/{hash}/files',
        'POST api/v1/public/vendor-application',
        'POST api/v1/public/purchase-orders/{order}/{hash}/confirm',
        'POST api/v1/public/vendor-contracts/{contract}/{hash}/answer',
        'GET api/v1/public/booking',
        'GET api/v1/public/booking/availability',
        'POST api/v1/public/booking',
        'GET api/v1/public/bookings/{key}',
        'POST api/v1/public/bookings/{key}/cancel',
        'GET api/v1/public/lead-forms/{key}',
        'POST api/v1/public/lead-forms/{key}',
        // The public solar calculator (404 while off) and the customer's report and proposal links.
        'GET api/v1/public/notes/{token}',
        'GET api/v1/public/solar/calculator',
        'POST api/v1/public/solar/estimate',
        'GET api/v1/public/solar/reports/{token}',
        'GET api/v1/public/solar/proposals/{token}',
        'POST api/v1/public/solar/proposals/{token}/answer',
        'POST api/v1/public/solar/proposals/{token}/comments',
        'GET api/v1/public/knowledge-base',
        'GET api/v1/public/knowledge-base/articles/{slug}',
        'POST api/v1/auth/login',
        'POST api/v1/auth/two-factor-challenge',
        'DELETE api/v1/auth/two-factor-challenge',
        'POST api/v1/auth/google',
        'POST api/v1/auth/forgot-password',
        'POST api/v1/auth/reset-password',
    ];

    /** @var list<string> Protected routes a customer contact may reach. */
    private const CUSTOMER = [
        // What this person's own pages read, kept for them alone.
        'PUT api/v1/page-reads',
        'GET api/v1/portal/documents/{document}/payment',
        'POST api/v1/portal/documents/{document}/payment',
        'POST api/v1/portal/store/orders',
        'POST api/v1/portal/record-views/{kind}/{record}',
        'GET api/v1/auth/me',
        'POST api/v1/auth/logout',
        'GET api/v1/settings/upload-types',
        'PATCH api/v1/auth/profile',
        'PUT api/v1/auth/password',
        'GET api/v1/portal/appointments',
        'GET api/v1/portal/projects',
        'GET api/v1/portal/projects/{project}',
        'GET api/v1/portal/projects/{project}/milestones',
        'GET api/v1/portal/projects/{project}/field',
        'GET api/v1/portal/projects/{project}/photos/{photo}',
        'POST api/v1/portal/projects/{project}/signoffs',
        'GET api/v1/portal/documents',
        'GET api/v1/portal/documents/{document}',
        'GET api/v1/portal/documents/{document}/pdf',
        'POST api/v1/portal/documents/{document}/answer',
        'GET api/v1/portal/agreements',
        'GET api/v1/portal/custom-fields',
        'GET api/v1/portal/agreements/{agreement}',
        'GET api/v1/portal/agreements/{agreement}/pdf',
        'GET api/v1/portal/agreements/{agreement}/files/{file}',
        'POST api/v1/portal/agreements/{agreement}/answer',
        'GET api/v1/portal/statement',
        'GET api/v1/portal/agreements/{agreement}/comments',
        'POST api/v1/portal/agreements/{agreement}/comments',
        'GET api/v1/support/departments',
        'GET api/v1/support/tickets',
        'POST api/v1/support/tickets',
        'GET api/v1/support/tickets/{id}',
        'POST api/v1/support/tickets/{id}/replies',
        'GET api/v1/support/tickets/{id}/attachments/{attachment}',
        'GET api/v1/announcements',
        'GET api/v1/announcements/{announcement}',
        'POST api/v1/announcements/{announcement}/dismiss',
        // Training manuals: customers read the guides in books shown to customers.
        'GET api/v1/training',
        'GET api/v1/training/books/{book}',
        'GET api/v1/training/articles/{article}',
        'GET api/v1/files',
        'POST api/v1/files',
        'GET api/v1/files/trash',
        'POST api/v1/files/trash/{id}/restore',
        'GET api/v1/files/{id}/download',
        'DELETE api/v1/files/{id}',
    ];

    /** @var list<string> Protected routes a non-administrator staff member may reach. */
    private const STAFF = [
        'PUT api/v1/page-reads',
        // Team chat: every staff member; rooms someone isn't in answer 404.
        'GET api/v1/chat/rooms',
        'POST api/v1/chat/rooms',
        'GET api/v1/chat/rooms/{room}',
        'PATCH api/v1/chat/rooms/{room}',
        'DELETE api/v1/chat/rooms/{room}',
        'POST api/v1/chat/rooms/{room}/leave',
        'POST api/v1/chat/rooms/{room}/read',
        'POST api/v1/chat/rooms/{room}/messages',
        'PATCH api/v1/chat/messages/{message}',
        'DELETE api/v1/chat/messages/{message}',
        'POST api/v1/chat/messages/{message}/reaction',
        'GET api/v1/chat/messages/{message}/file',
        // Saved replies: every staff member searches and inserts them.
        'GET api/v1/support/predefined-replies',
        'GET api/v1/support/predefined-replies/{reply}',
        'GET api/v1/auth/me',
        'GET api/v1/settings/upload-types',
        'GET api/v1/announcements',
        'GET api/v1/announcements/{announcement}',
        'POST api/v1/announcements/{announcement}/dismiss',
        // Training manuals: staff read the books open to them.
        'GET api/v1/training',
        'GET api/v1/training/books/{book}',
        'GET api/v1/training/articles/{article}',
        'POST api/v1/auth/logout',
        'GET api/v1/dashboard',
        'PUT api/v1/dashboard/layout',
        'PUT api/v1/dashboard/clocks',
        'GET api/v1/staff',
        'GET api/v1/leads',
        'POST api/v1/leads',
        'PATCH api/v1/leads/{lead}',
        'GET api/v1/addons/navigation',
        'GET api/v1/addons/workspace-notice',
        'GET api/v1/addons/quick-resources',
        'GET api/v1/projects',
        'GET api/v1/projects/{project}',
        // The Projects page and a project's own page: only the projects somebody can see.
        'GET api/v1/projects/summary',
        'GET api/v1/projects/export',
        'GET api/v1/projects/timelines',
        'GET api/v1/projects/{project}/overview',
        'GET api/v1/projects/{project}/gantt',
        'GET api/v1/project-statuses',
        'PUT api/v1/projects/{project}/pin',
        'GET api/v1/projects/{project}/milestones',
        'GET api/v1/projects/{project}/field',
        'POST api/v1/projects/{project}/photos',
        'GET api/v1/projects/{project}/photos/{photo}',
        'PATCH api/v1/projects/{project}/photos/{photo}',
        'DELETE api/v1/projects/{project}/photos/{photo}',
        'POST api/v1/projects/{project}/signoffs',
        'GET api/v1/projects/{project}/files',
        'POST api/v1/projects/{project}/files',
        'GET api/v1/projects/{project}/files/{file}',
        'GET api/v1/tasks',
        'GET api/v1/tasks/{task}',
        'PATCH api/v1/tasks/{task}/status',
        // Any staff member can add, edit and remove their own standalone to-dos; project tasks still need projects.manage.
        'POST api/v1/tasks',
        'PUT api/v1/tasks/{task}',
        'DELETE api/v1/tasks/{task}',
        'POST api/v1/tasks/{task}/follow',
        'DELETE api/v1/tasks/{task}/follow',
        'GET api/v1/support/departments',
        // Names for lists and filters; only administrators edit them.
        'GET api/v1/support/services',
        'GET api/v1/expense-categories',
        // Only the tickets each person sees. Changing many skips the ones they don't work on; deleting, departments and people need support.manage.
        'GET api/v1/support/tickets/summary',
        'GET api/v1/support/tickets/export',
        'POST api/v1/support/tickets/bulk',
        'POST api/v1/support/tickets/merge',
        'GET api/v1/support/tickets',
        'GET api/v1/support/tickets/{id}',
        'PATCH api/v1/support/tickets/{id}',
        'POST api/v1/support/tickets/{id}/replies',
        'GET api/v1/support/tickets/{id}/attachments/{attachment}',
        'PATCH api/v1/auth/profile',
        'PUT api/v1/auth/password',
        'POST api/v1/auth/two-factor',
        'POST api/v1/auth/two-factor/confirm',
        'POST api/v1/auth/two-factor/recovery-codes',
        'DELETE api/v1/auth/two-factor',
        'GET api/v1/leads/{lead}',
        'GET api/v1/leads/{lead}/notes',
        'POST api/v1/leads/{lead}/notes',
        'PATCH api/v1/lead-notes/{note}',
        'DELETE api/v1/lead-notes/{note}',
        'POST api/v1/leads/{lead}/activity',
        // Only the leads each person sees. Changing many skips the ones they can only look at; deleting needs leads.delete.
        'GET api/v1/leads/summary',
        'GET api/v1/leads/export',
        'POST api/v1/leads/bulk',
        'GET api/v1/lead-catalog',
        'GET api/v1/projects/{project}/activity',
        'GET api/v1/projects/{project}/time',
        // Only the tasks each person sees, and only the changes they may make to each.
        'GET api/v1/tasks/summary',
        'GET api/v1/tasks/export',
        'GET api/v1/tasks/overview',
        'POST api/v1/tasks/bulk',
        'POST api/v1/tasks/{task}/copy',
        'GET api/v1/checklist-templates',
        'POST api/v1/checklist-templates',
        'DELETE api/v1/checklist-templates/{template}',
        'POST api/v1/tasks/{task}/checklist',
        'PATCH api/v1/task-checklist/{item}',
        'DELETE api/v1/task-checklist/{item}',
        'POST api/v1/tasks/{task}/comments',
        'DELETE api/v1/task-comments/{comment}',
        'GET api/v1/time-entries',
        'DELETE api/v1/time-entries/{entry}',
        'GET api/v1/timer',
        'POST api/v1/timer/stop',
        'POST api/v1/tasks/{task}/timer',
        'POST api/v1/tasks/{task}/time',
        'GET api/v1/appointment-options',
        'GET api/v1/appointments',
        'POST api/v1/appointments',
        'GET api/v1/appointments/{appointment}',
        'PUT api/v1/appointments/{appointment}',
        'DELETE api/v1/appointments/{appointment}',
        'POST api/v1/appointments/{appointment}/updates',
        'POST api/v1/appointments/{appointment}/booking',
        'GET api/v1/my-jobs',
        'GET api/v1/projects/{project}/permits',
        'POST api/v1/projects/{project}/permits',
        'PUT api/v1/projects/{project}/permits/{permit}',
        'DELETE api/v1/projects/{project}/permits/{permit}',
        'GET api/v1/projects/{project}/change-orders',
        'POST api/v1/projects/{project}/change-orders',
        'PUT api/v1/projects/{project}/change-orders/{order}',
        'POST api/v1/projects/{project}/change-orders/{order}/transition',
        'DELETE api/v1/projects/{project}/change-orders/{order}',
        'GET api/v1/projects/{project}/closeout-pdf',
        'GET api/v1/projects/{project}/scope',
        'GET api/v1/time-off',
        'POST api/v1/time-off',
        'POST api/v1/time-off/{timeOff}/decision',
        'POST api/v1/time-off/{timeOff}/cancel',
        'GET api/v1/work-log',
        'POST api/v1/work-log',
        'PUT api/v1/work-log/{entry}',
        'DELETE api/v1/work-log/{entry}',
        'POST api/v1/projects/{project}/scope-tasks',
        'GET api/v1/calendar-events',
        'POST api/v1/calendar-events',
        'GET api/v1/calendar-events/{event}',
        'PUT api/v1/calendar-events/{event}',
        'DELETE api/v1/calendar-events/{event}',
        'GET api/v1/help',
        'POST api/v1/help/ask',
        'GET api/v1/voice',
        'GET api/v1/voice/answers',
        'POST api/v1/voice/think',
        'GET api/v1/links',
        'POST api/v1/links',
        'PATCH api/v1/links/{link}',
        'DELETE api/v1/links/{link}',
        'GET api/v1/todos',
        'POST api/v1/todos',
        'POST api/v1/todos/reorder',
        'PATCH api/v1/todos/{todo}',
        'DELETE api/v1/todos/{todo}',
        'GET api/v1/media',
        'POST api/v1/media/folders',
        'PATCH api/v1/media/folders/{folder}',
        'DELETE api/v1/media/folders/{folder}',
        'POST api/v1/media/files',
        'PATCH api/v1/media/files/{file}',
        'DELETE api/v1/media/files/{file}',
        'GET api/v1/media/files/{file}/download',
        'GET api/v1/reminders',
        'POST api/v1/reminders',
        'PATCH api/v1/reminders/{reminder}',
        'DELETE api/v1/reminders/{reminder}',
        'GET api/v1/call-logs',
        'POST api/v1/call-logs',
        'DELETE api/v1/call-logs/{call}',
        // Notes on customers and projects: only for records the person can see.
        'GET api/v1/record-notes',
        'POST api/v1/record-notes',
        'PATCH api/v1/record-notes/{note}',
        'DELETE api/v1/record-notes/{note}',
        // Every note in one list: staff see those on records they may open, their own and those given to them. The settings are the administrators'.
        'GET api/v1/notes',
        'POST api/v1/notes',
        'GET api/v1/notes/setup',
        'GET api/v1/notes/export',
        'POST api/v1/notes/import',
        'POST api/v1/notes/bulk',
        'GET api/v1/notes/records/{source}',
        'GET api/v1/notes/{note}',
        'PATCH api/v1/notes/{note}',
        'DELETE api/v1/notes/{note}',
        'POST api/v1/notes/{note}/share',
        'DELETE api/v1/notes/{note}/share',
        // Custom fields on a record: each record type checks the same grant as the record's own page.
        'GET api/v1/custom-field-values',
        'PUT api/v1/custom-field-values',
        // Tags on records: staff only; each record type follows the record's own page.
        'GET api/v1/record-tags',
        'GET api/v1/record-tags/record',
        'PUT api/v1/record-tags/record',
        // History of leads and sales documents: whoever can open the record.
        'GET api/v1/record-activity',
        'GET api/v1/notifications',
        'POST api/v1/notifications/read',
        // Each staff member's own daily alarms.
        'GET api/v1/alarms',
        'POST api/v1/alarms',
        'PUT api/v1/alarms/{alarm}',
        'DELETE api/v1/alarms/{alarm}',
        'POST api/v1/alarms/{alarm}/dismiss',
        'POST api/v1/alarms/{alarm}/snooze',
        'POST api/v1/alarms/{alarm}/audio',
        'GET api/v1/alarms/{alarm}/audio',
        'DELETE api/v1/alarms/{alarm}/audio',
        // Each staff member's own personal details.
        'POST api/v1/staff-activity',
        'GET api/v1/profile/staff-activity',
        'GET api/v1/profile/personal-details',
        'PUT api/v1/profile/personal-details',
        // Phone: the overview, a staff member's own number, texts and calls on records they can open.
        'GET api/v1/phone/overview',
        'PUT api/v1/phone/my-phone',
        'GET api/v1/phone/texts',
        'PATCH api/v1/phone/calls/{call}',
        'GET api/v1/phone/calls/{call}/recording',
    ];

    /** @var list<string> Protected routes reserved for administrators (in addition to the staff list). */
    private const ADMIN_ONLY = [
        // Custom fields: administrators define them; showing a sensitive value needs the record's own grant.
        // Clearing the signature on an accepted contract or proposal.
        'POST api/v1/agreements/{agreement}/clear-signature',
        // Wording of customer emails.
        'GET api/v1/email-templates',
        'GET api/v1/email-templates/{key}',
        'PUT api/v1/email-templates/{key}',
        'DELETE api/v1/email-templates/{key}',
        'POST api/v1/email-templates/{key}/preview',
        'GET api/v1/custom-fields',
        'POST api/v1/custom-fields',
        'PATCH api/v1/custom-fields/{field}',
        'POST api/v1/custom-fields/{field}/reveal',
        // Booking page setup: the appointments grant.
        'GET api/v1/booking/settings',
        'PUT api/v1/booking/settings',
        'PUT api/v1/booking/hours',
        'POST api/v1/booking/services',
        'PUT api/v1/booking/services/{service}',
        'DELETE api/v1/booking/services/{service}',
        // Online store catalog: reading needs sales.view, changes need sales.manage.
        'GET api/v1/store/products',
        'POST api/v1/store/products',
        'POST api/v1/store/products/{product}',
        'DELETE api/v1/store/products/{product}',
        'GET api/v1/store/products/{product}/image',
        // Price list: reading needs sales.view, changes need sales.manage.
        'GET api/v1/sales/items',
        'POST api/v1/sales/items',
        'POST api/v1/sales/items/import',
        'PATCH api/v1/sales/items/{item}',
        'DELETE api/v1/sales/items/{item}',
        'POST api/v1/sales/items/groups',
        'PATCH api/v1/sales/items/groups/{group}',
        'DELETE api/v1/sales/items/groups/{group}',
        // Saved ticket replies: only administrators add, change or delete them.
        'POST api/v1/support/predefined-replies',
        'PATCH api/v1/support/predefined-replies/{reply}',
        'DELETE api/v1/support/predefined-replies/{reply}',
        // Announcements: only administrators write, change or delete them.
        'GET api/v1/announcements/manage',
        'POST api/v1/announcements',
        'PATCH api/v1/announcements/{announcement}',
        'DELETE api/v1/announcements/{announcement}',
        // Training manuals: writing books and articles needs training.manage.
        'POST api/v1/training/books',
        'PATCH api/v1/training/books/{book}',
        'DELETE api/v1/training/books/{book}',
        'POST api/v1/training/articles',
        'PATCH api/v1/training/articles/{article}',
        'DELETE api/v1/training/articles/{article}',
        // Knowledge base: reading needs knowledge_base.view, changes need knowledge_base.manage.
        'GET api/v1/knowledge-base',
        'GET api/v1/knowledge-base/articles/{article}',
        'POST api/v1/knowledge-base/articles',
        'PATCH api/v1/knowledge-base/articles/{article}',
        'DELETE api/v1/knowledge-base/articles/{article}',
        'POST api/v1/knowledge-base/groups',
        'PATCH api/v1/knowledge-base/groups/{group}',
        'DELETE api/v1/knowledge-base/groups/{group}',
        'GET api/v1/record-views',
        'GET api/v1/team/activity',
        'GET api/v1/job-applications',
        'GET api/v1/job-applications/{application}',
        'PATCH api/v1/job-applications/{application}',
        'DELETE api/v1/job-applications/{application}',
        'GET api/v1/job-applications/{application}/files/{file}',
        'GET api/v1/team',
        'GET api/v1/team/export',
        'GET api/v1/team/{member}',
        'PUT api/v1/team/{member}',
        'POST api/v1/team/{member}/reveal',
        'GET api/v1/team/{member}/personal-details',
        'PUT api/v1/team/{member}/personal-details',
        'GET api/v1/vendors',
        'POST api/v1/vendors',
        'GET api/v1/vendors/{vendor}',
        'PATCH api/v1/vendors/{vendor}',
        'DELETE api/v1/vendors/{vendor}',
        'POST api/v1/vendors/{vendor}/files',
        'POST api/v1/vendors/{vendor}/application',
        'POST api/v1/vendors/{vendor}/portal',
        'GET api/v1/vendors/{vendor}/files/{file}',
        'DELETE api/v1/vendors/{vendor}/files/{file}',
        'GET api/v1/purchase-orders',
        'POST api/v1/purchase-orders',
        'GET api/v1/purchase-orders/options',
        'GET api/v1/purchase-orders/{order}',
        'PATCH api/v1/purchase-orders/{order}',
        'POST api/v1/purchase-orders/{order}/transition',
        'POST api/v1/purchase-orders/{order}/expense',
        'POST api/v1/purchase-orders/{order}/email',
        'DELETE api/v1/purchase-orders/{order}',
        'GET api/v1/projects/{project}/vendors',
        'POST api/v1/projects/{project}/vendors',
        'PATCH api/v1/projects/{project}/vendors/{link}',
        'DELETE api/v1/projects/{project}/vendors/{link}',
        'GET api/v1/vendor-contracts',
        'POST api/v1/vendor-contracts',
        'GET api/v1/vendor-contracts/options',
        'GET api/v1/vendor-contracts/{contract}',
        'PATCH api/v1/vendor-contracts/{contract}',
        'POST api/v1/vendor-contracts/{contract}/transition',
        'POST api/v1/vendor-contracts/{contract}/countersign',
        'DELETE api/v1/vendor-contracts/{contract}',
        'GET api/v1/purchasing-items',
        'POST api/v1/purchasing-items',
        'PATCH api/v1/purchasing-items/{item}',
        'DELETE api/v1/purchasing-items/{item}',
        'GET api/v1/vendor-bills',
        'POST api/v1/vendor-bills',
        'GET api/v1/vendor-bills/options',
        'GET api/v1/vendor-bills/{bill}',
        'PATCH api/v1/vendor-bills/{bill}',
        'POST api/v1/vendor-bills/{bill}/transition',
        'POST api/v1/vendor-bills/{bill}/payments',
        'DELETE api/v1/vendor-bills/{bill}/payments/{payment}',
        'POST api/v1/vendor-bills/{bill}/expense',
        'DELETE api/v1/vendor-bills/{bill}',
        'GET api/v1/vendor-quotes',
        'POST api/v1/vendor-quotes',
        'GET api/v1/vendor-quotes/{quote}',
        'PATCH api/v1/vendor-quotes/{quote}',
        'POST api/v1/vendor-quotes/{quote}/transition',
        'POST api/v1/vendor-quotes/{quote}/order',
        'DELETE api/v1/vendor-quotes/{quote}',
        'GET api/v1/vendor-contract-templates',
        'POST api/v1/vendor-contract-templates',
        'PATCH api/v1/vendor-contract-templates/{template}',
        'DELETE api/v1/vendor-contract-templates/{template}',
        'POST api/v1/sales/documents/{document}/apply-credit',
        'GET api/v1/agreements',
        'POST api/v1/agreements',
        'GET api/v1/agreements/{agreement}',
        'GET api/v1/agreements/{agreement}/pdf',
        'PATCH api/v1/agreements/{agreement}',
        'POST api/v1/agreements/{agreement}/transition',
        'POST api/v1/agreements/{agreement}/send',
        'DELETE api/v1/agreements/{agreement}',
        'GET api/v1/contracts/summary',
        'GET api/v1/contracts/export',
        'GET api/v1/contracts/options',
        'POST api/v1/contracts/live-fields',
        'GET api/v1/contract-types',
        'POST api/v1/contract-types',
        'PATCH api/v1/contract-types/{type}',
        'DELETE api/v1/contract-types/{type}',
        'PATCH api/v1/agreements/{agreement}/details',
        'POST api/v1/agreements/{agreement}/copy',
        'POST api/v1/agreements/{agreement}/mark-signed',
        'GET api/v1/agreements/{agreement}/fields',
        'GET api/v1/agreements/{agreement}/tasks',
        'GET api/v1/agreements/{agreement}/renewals',
        'POST api/v1/agreements/{agreement}/renewals',
        'DELETE api/v1/agreements/{agreement}/renewals/{renewal}',
        'GET api/v1/agreements/{agreement}/preview',
        'GET api/v1/agreements/{agreement}/milestones',
        'POST api/v1/agreements/{agreement}/milestones',
        'PATCH api/v1/agreements/{agreement}/milestones/{milestone}',
        'DELETE api/v1/agreements/{agreement}/milestones/{milestone}',
        'GET api/v1/agreements/{agreement}/documents',
        'PUT api/v1/agreements/{agreement}/documents/{document}',
        'GET api/v1/proposals',
        'GET api/v1/proposals/summary',
        'GET api/v1/proposals/board',
        'GET api/v1/proposals/export',
        'POST api/v1/proposals/{agreement}/state',
        'POST api/v1/proposals/{agreement}/convert',
        // Contract templates and merge fields: reading needs sales.view, changes need sales.manage.
        'GET api/v1/agreement-templates',
        'POST api/v1/agreement-templates',
        'GET api/v1/agreement-templates/fields',
        'POST api/v1/agreement-templates/images',
        'GET api/v1/agreement-templates/{template}',
        'PATCH api/v1/agreement-templates/{template}',
        'DELETE api/v1/agreement-templates/{template}',
        'GET api/v1/customers/{customer}/statement',
        'GET api/v1/customers/{customer}/statement/pdf',
        'POST api/v1/customers/{customer}/statement/send',
        'GET api/v1/agreements/{agreement}/comments',
        'POST api/v1/agreements/{agreement}/comments',
        'DELETE api/v1/agreement-comments/{comment}',
        'DELETE api/v1/leads/{lead}',
        'POST api/v1/leads/import',
        'GET api/v1/lead-forms',
        'POST api/v1/lead-forms',
        'PATCH api/v1/lead-forms/{form}',
        'DELETE api/v1/lead-forms/{form}',
        'POST api/v1/lead-statuses',
        'PATCH api/v1/lead-statuses/{status}',
        'DELETE api/v1/lead-statuses/{status}',
        'POST api/v1/lead-sources',
        'PATCH api/v1/lead-sources/{source}',
        'DELETE api/v1/lead-sources/{source}',
        'GET api/v1/trash',
        'POST api/v1/trash/{type}/{id}/restore',
        'GET api/v1/addons',
        'POST api/v1/addons/{key}/install',
        'POST api/v1/addons/{key}/test-connection',
        'PUT api/v1/addons/{key}/settings',
        'DELETE api/v1/addons/{key}',
        'GET api/v1/module-locks',
        'PUT api/v1/module-locks/{module}',
        'DELETE api/v1/module-locks/{module}',
        'GET api/v1/integrations',
        'PUT api/v1/integrations/{provider}',
        'POST api/v1/integrations/{provider}/test',
        'DELETE api/v1/integrations/{provider}',
        'GET api/v1/appearance',
        'POST api/v1/appearance',
        'DELETE api/v1/appearance/images/{slot}',
        'PUT api/v1/settings/upload-types',
        'GET api/v1/hosting/connection',
        'PUT api/v1/hosting/connection',
        'DELETE api/v1/hosting/connection',
        'GET api/v1/hosting/domains',
        'GET api/v1/hosting/mailboxes',
        'POST api/v1/hosting/mailboxes',
        'PATCH api/v1/hosting/mailboxes/password',
        'PATCH api/v1/hosting/mailboxes/quota',
        'DELETE api/v1/hosting/mailboxes',
        'GET api/v1/hosting/forwarders',
        'POST api/v1/hosting/forwarders',
        'DELETE api/v1/hosting/forwarders',
        'GET api/v1/customers',
        'POST api/v1/customers',
        'GET api/v1/customers/{customer}',
        'PATCH api/v1/customers/{customer}',
        'GET api/v1/customers/{customer}/contacts',
        'POST api/v1/customers/{customer}/contacts',
        'GET api/v1/customers/{customer}/contacts/{contact}',
        'PATCH api/v1/customers/{customer}/contacts/{contact}',
        'PUT api/v1/customers/{customer}/assignments',
        // The Customers page: counters, CSV, import and changes to many at once need customers.manage, as does the contact list.
        'GET api/v1/customers/summary',
        'GET api/v1/customers/export',
        'POST api/v1/customers/bulk',
        'POST api/v1/customers/import',
        'GET api/v1/customers/{customer}/overview',
        'PUT api/v1/customers/{customer}/active',
        'DELETE api/v1/customers/{customer}',
        'GET api/v1/contacts',
        'GET api/v1/contacts/export',
        'DELETE api/v1/customers/{customer}/contacts/{contact}',
        'POST api/v1/customers/{customer}/contacts/{contact}/invite',
        // Looking at the portal as a contact: administrators only, and it can't change anything.
        'POST api/v1/customers/{customer}/contacts/{contact}/visit',
        'GET api/v1/customer-groups',
        'POST api/v1/customer-groups',
        'PUT api/v1/customer-groups/{group}',
        'DELETE api/v1/customer-groups/{group}',
        'GET api/v1/leads/{lead}/conversion',
        'POST api/v1/leads/{lead}/conversion',
        'GET api/v1/project-account-options',
        'POST api/v1/projects',
        'POST api/v1/projects/bulk',
        'PATCH api/v1/projects/{project}/status',
        'PATCH api/v1/projects/{project}/timeline',
        'POST api/v1/projects/{project}/copy',
        // Invoicing a project needs sales.manage.
        'GET api/v1/projects/{project}/billables',
        'POST api/v1/projects/{project}/invoice',
        // The company's project statuses: only administrators change them.
        'POST api/v1/project-statuses',
        'PUT api/v1/project-statuses/order',
        'PATCH api/v1/project-statuses/{status}',
        'DELETE api/v1/project-statuses/{status}',
        'PUT api/v1/projects/{project}',
        'DELETE api/v1/projects/{project}',
        'POST api/v1/projects/{project}/milestones',
        'PUT api/v1/projects/{project}/milestones/{milestone}',
        'DELETE api/v1/projects/{project}/milestones/{milestone}',
        'DELETE api/v1/support/tickets/{id}',
        'GET api/v1/support/tickets/contacts',
        'GET api/v1/files/accounts',
        'POST api/v1/files/links',
        'PATCH api/v1/files/{id}/sharing',
        'GET api/v1/sales/documents',
        'GET api/v1/sales/settings',
        'GET api/v1/sales/documents/{document}/pdf',
        'PUT api/v1/sales/settings/numbering',
        'PUT api/v1/sales/settings/pdf-layout',
        'PUT api/v1/sales/settings/defaults',
        'GET api/v1/sales/summary',
        'GET api/v1/sales/options',
        'GET api/v1/sales/documents/export',
        'POST api/v1/sales/documents/{document}/copy',
        'POST api/v1/sales/documents/{document}/answer',
        'PATCH api/v1/sales/documents/{document}/details',
        'GET api/v1/sales/documents/{document}/tasks',
        'GET api/v1/sales/payments',
        'GET api/v1/sales/payments/export',
        'GET api/v1/sales/payments/{payment}/pdf',
        'POST api/v1/sales/settings/company',
        'POST api/v1/sales/settings/taxes',
        'PATCH api/v1/sales/settings/taxes/{tax}',
        'GET api/v1/records/{type}/{id}/files',
        'GET api/v1/records/{type}/{id}/files/{file}',
        'PATCH api/v1/records/{type}/{id}/files/{file}',
        'POST api/v1/records/{type}/{id}/files',
        'DELETE api/v1/records/{type}/{id}/files/{file}',
        'POST api/v1/sales/documents',
        'GET api/v1/sales/documents/{document}',
        'PATCH api/v1/sales/documents/{document}',
        'POST api/v1/sales/documents/{document}/transition',
        'DELETE api/v1/sales/documents/{document}',
        'POST api/v1/sales/documents/{document}/convert',
        'POST api/v1/sales/documents/{document}/stop-recurring',
        'POST api/v1/sales/documents/{document}/send',
        'POST api/v1/sales/documents/{document}/payments',
        'DELETE api/v1/sales/payments/{payment}',
        'GET api/v1/expenses',
        'POST api/v1/expenses',
        'GET api/v1/expenses/{expense}',
        'PATCH api/v1/expenses/{expense}',
        'DELETE api/v1/expenses/{expense}',
        // The expenses page: reading needs sales.view, changing needs sales.manage. Categories and ticket services are the administrators'.
        'GET api/v1/expenses/summary',
        'GET api/v1/expenses/export',
        'POST api/v1/expenses/bulk',
        'POST api/v1/expenses/import',
        'POST api/v1/expenses/{expense}/invoice',
        'PUT api/v1/notes/color',
        'POST api/v1/notes/labels/{kind}',
        'PATCH api/v1/notes/labels/{kind}/{label}',
        'DELETE api/v1/notes/labels/{kind}/{label}',
        'POST api/v1/expense-categories',
        'PUT api/v1/expense-categories/order',
        'PATCH api/v1/expense-categories/{category}',
        'DELETE api/v1/expense-categories/{category}',
        'POST api/v1/support/services',
        'PATCH api/v1/support/services/{service}',
        'DELETE api/v1/support/services/{service}',
        'GET api/v1/finance/summary',
        'GET api/v1/finance/options',
        'POST api/v1/support/departments',
        'PATCH api/v1/support/departments/{department}',
        'DELETE api/v1/support/departments/{department}',
        'POST api/v1/support/departments/{department}/mail-check',
        'GET api/v1/staff-members',
        'POST api/v1/staff-members',
        'PATCH api/v1/staff-members/{member}',
        'POST api/v1/staff-members/{member}/invite',
        'DELETE api/v1/staff-members/{member}/two-factor',
        // Accounting ledger: reading needs accounting.view, changes need accounting.manage.
        'GET api/v1/accounting/accounts',
        'POST api/v1/accounting/accounts',
        'PATCH api/v1/accounting/accounts/{account}',
        'DELETE api/v1/accounting/accounts/{account}',
        'GET api/v1/accounting/entries',
        'POST api/v1/accounting/entries',
        'GET api/v1/accounting/entries/{entry}',
        'PUT api/v1/accounting/entries/{entry}',
        'DELETE api/v1/accounting/entries/{entry}',
        'GET api/v1/accounting/reports/{report}',
        'GET api/v1/accounting/reports/{report}/csv',
        'GET api/v1/accounting/settings',
        'PUT api/v1/accounting/settings',
        'POST api/v1/accounting/rebuild',
        'GET api/v1/accounting/checks',
        'POST api/v1/accounting/checks',
        'GET api/v1/accounting/checks/{check}',
        'PUT api/v1/accounting/checks/{check}',
        'POST api/v1/accounting/checks/{check}/void',
        'GET api/v1/accounting/reconciliations',
        'POST api/v1/accounting/reconciliations',
        'GET api/v1/accounting/reconciliations/{reconciliation}',
        'PATCH api/v1/accounting/reconciliations/{reconciliation}',
        'POST api/v1/accounting/reconciliations/{reconciliation}/finish',
        'DELETE api/v1/accounting/reconciliations/{reconciliation}',
        'GET api/v1/accounting/budgets',
        'POST api/v1/accounting/budgets',
        'GET api/v1/accounting/budgets/{budget}',
        'PATCH api/v1/accounting/budgets/{budget}',
        'DELETE api/v1/accounting/budgets/{budget}',
        // Bank feeds: reading needs accounting.view, sorting and uploads accounting.manage; connecting banks is for administrators.
        'GET api/v1/accounting/bank',
        'POST api/v1/accounting/bank/link',
        'POST api/v1/accounting/bank/link/finish',
        'POST api/v1/accounting/bank/import',
        'PATCH api/v1/accounting/bank/feeds/{feed}',
        'POST api/v1/accounting/bank/connections/{connection}/sync',
        'DELETE api/v1/accounting/bank/connections/{connection}',
        'GET api/v1/accounting/bank/transactions',
        'POST api/v1/accounting/bank/transactions/confirm',
        'GET api/v1/accounting/bank/transactions/{transaction}',
        'POST api/v1/accounting/bank/transactions/{transaction}/sort',
        'POST api/v1/accounting/bank/transactions/{transaction}/exclude',
        'POST api/v1/accounting/bank/transactions/{transaction}/undo',
        'GET api/v1/accounting/export/{file}',
        // Phone inbox, call list, placing calls and texts (phone.use) and phone settings (administrators).
        'GET api/v1/phone/staff',
        'GET api/v1/phone/conversations',
        'POST api/v1/phone/texts',
        'POST api/v1/phone/texts/read',
        'GET api/v1/phone/calls',
        'POST api/v1/phone/calls',
        'POST api/v1/phone/browser-token',
        'GET api/v1/phone/settings',
        'PUT api/v1/phone/settings',
        'GET api/v1/telegram/settings',
        'PUT api/v1/telegram/settings',
        'POST api/v1/telegram/test',
        'GET api/v1/telegram/recent-chats',
        // Solar (solar.manage; contracts also need sales.manage).
        'GET api/v1/solar/analyses',
        'POST api/v1/solar/analyses',
        'GET api/v1/solar/analyses/{analysis}',
        'DELETE api/v1/solar/analyses/{analysis}',
        'POST api/v1/solar/analyses/{analysis}/lead',
        'POST api/v1/solar/analyses/{analysis}/proposals',
        'POST api/v1/solar/analyses/{analysis}/contracts',
        'POST api/v1/solar/proposals/{proposal}/send',
        'POST api/v1/solar/proposals/{proposal}/comments',
        'GET api/v1/solar/settings',
        'PUT api/v1/solar/settings',
        'POST api/v1/solar/equipment',
        'PUT api/v1/solar/equipment/{equipment}',
        'DELETE api/v1/solar/equipment/{equipment}',
        'POST api/v1/solar/utilities',
        'PUT api/v1/solar/utilities/{utility}',
        'DELETE api/v1/solar/utilities/{utility}',
    ];

    /** The help chat and the voice answer 423 while they are locked; here it is about who may use them. */
    protected function setUp(): void
    {
        parent::setUp();
        foreach (ModuleLock::MODULES as $module) {
            ModuleLock::change($module, true, null);
        }
    }

    public function test_every_api_route_has_an_access_decision(): void
    {
        $declared = array_unique([...self::PUBLIC, ...self::CUSTOMER, ...self::STAFF, ...self::ADMIN_ONLY]);
        $actual = array_keys($this->apiRoutes());

        $this->assertSame([], array_values(array_diff($actual, $declared)),
            'New API routes need an entry in AccessMatrixTest (PUBLIC, CUSTOMER, STAFF or ADMIN_ONLY).');
        $this->assertSame([], array_values(array_diff($declared, $actual)),
            'AccessMatrixTest lists routes that no longer exist. Remove them.');
    }

    public function test_api_routes_are_versioned_and_protected_routes_are_private(): void
    {
        foreach ($this->apiRoutes() as $signature => $route) {
            $this->assertStringStartsWith('api/v1/', $route->uri(), "$signature must be versioned under /api/v1");

            if (in_array($signature, self::PUBLIC, true)) {
                continue;
            }

            $middleware = $route->gatherMiddleware();
            $this->assertContains('auth:sanctum', $middleware, "$signature must require a Sanctum session");
            $this->assertContains('cache.headers:private;no_store', $middleware, "$signature must not be cached");
        }
    }

    public function test_signed_out_requests_to_protected_routes_are_rejected(): void
    {
        foreach ($this->apiRoutes() as $signature => $route) {
            if (in_array($signature, self::PUBLIC, true)) {
                continue;
            }

            $this->app['auth']->forgetGuards();
            $status = $this->json($this->method($route), $this->placeholderUri($route))->status();
            $this->assertSame(401, $status, "$signature answered HTTP $status without a session");
        }
    }

    public function test_customers_reach_only_portal_routes(): void
    {
        $account = CustomerAccount::factory()->create();
        $customer = User::factory()->create(['role' => UserRole::Customer, 'customer_account_id' => $account->id]);

        $this->assertRoleBoundary($customer, self::CUSTOMER);
    }

    public function test_staff_cannot_reach_administrator_or_portal_routes(): void
    {
        $staff = User::factory()->create(['role' => UserRole::Staff]);

        $this->assertRoleBoundary($staff, self::STAFF);
    }

    public function test_administrators_cannot_use_the_customer_portal(): void
    {
        $admin = User::factory()->create(['role' => UserRole::Admin]);
        Sanctum::actingAs($admin);

        foreach ($this->apiRoutes() as $signature => $route) {
            if (! str_starts_with($route->uri(), 'api/v1/portal/')) {
                continue;
            }

            $this->assertContains($this->json($this->method($route), $this->placeholderUri($route))->status(), [403, 404], $signature);
        }
    }

    /**
     * @param  list<string>  $allowed
     */
    private function assertRoleBoundary(User $user, array $allowed): void
    {
        foreach ($this->apiRoutes() as $signature => $route) {
            if (in_array($signature, self::PUBLIC, true) || in_array($signature, $allowed, true) || str_ends_with($signature, '/logout')) {
                continue;
            }

            $this->app['auth']->forgetGuards();
            Sanctum::actingAs($user);
            $status = $this->json($this->method($route), $this->placeholderUri($route))->status();

            $this->assertContains($status, [403, 404], "{$user->role->value} reached $signature (HTTP $status)");
        }
    }

    /**
     * @return array<string, RouteDefinition>
     */
    private function apiRoutes(): array
    {
        $routes = [];
        foreach (Route::getRoutes() as $route) {
            if (str_starts_with($route->uri(), 'api/')) {
                $routes[$this->method($route).' '.$route->uri()] = $route;
            }
        }
        ksort($routes);

        return $routes;
    }

    private function method(RouteDefinition $route): string
    {
        return $route->methods()[0];
    }

    private function placeholderUri(RouteDefinition $route): string
    {
        return '/'.preg_replace_callback('/\{([^}?]+)\??\}/', function (array $match) use ($route): string {
            $pattern = $route->wheres[$match[1]] ?? null;

            // A whereIn() constraint such as "background|foreground" takes its first allowed value.
            if (is_string($pattern) && preg_match('/^[a-z_-]+(\|[a-z_-]+)*$/', $pattern) === 1) {
                return explode('|', $pattern)[0];
            }

            return '1';
        }, $route->uri());
    }
}
