<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Models\Agreement;
use App\Models\AgreementTemplate;
use App\Models\Alarm;
use App\Models\Appointment;
use App\Models\CallLog;
use App\Models\CustomerAccount;
use App\Models\CustomerFile;
use App\Models\CustomField;
use App\Models\CustomFieldValue;
use App\Models\EmployeeRecord;
use App\Models\JobApplication;
use App\Models\LeadForm;
use App\Models\LedgerAccount;
use App\Models\LedgerEntry;
use App\Models\RecordTag;
use App\Models\SalesDocument;
use App\Models\SolarAnalysis;
use App\Models\SolarEquipment;
use App\Models\SolarProposal;
use App\Models\StaffLink;
use App\Models\StoreOrder;
use App\Models\StoreProduct;
use App\Models\TextMessage;
use App\Models\TimeOffRequest;
use App\Models\User;
use App\Support\Auth\Totp;
use App\Support\Ledger\LedgerSettings;
use App\Support\Legacy\LegacyImporter;
use App\Support\Legacy\LegacyPassword;
use App\Support\Permissions;
use App\Support\Phone\PhoneSettings;
use App\Support\Solar\SolarSettings;
use App\Support\Telegram\TelegramAlerts;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** Runs the importer against a small synthetic copy of the legacy (Perfex) schema. */
class LegacyImportTest extends TestCase
{
    use RefreshDatabase;

    private string $uploads;

    protected function setUp(): void
    {
        parent::setUp();
        config(['database.connections.legacy' => ['driver' => 'sqlite', 'database' => ':memory:', 'prefix' => '']]);
        Storage::fake('local');
        $this->uploads = sys_get_temp_dir().'/legacy-uploads-'.uniqid();
        File::ensureDirectoryExists($this->uploads.'/clients/10');
        File::put($this->uploads.'/clients/10/site-plan.pdf', '%PDF-1.4 plan');
        File::ensureDirectoryExists($this->uploads.'/training_manual');
        File::put($this->uploads.'/training_manual/diagram.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
        $this->legacySchema();
        $this->legacyData();
    }

    protected function tearDown(): void
    {
        File::deleteDirectory($this->uploads);
        parent::tearDown();
    }

    private function legacySchema(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tblstaff', function (Blueprint $t) {
            $t->increments('staffid');
            $t->string('email');
            $t->string('firstname');
            $t->string('lastname');
            $t->string('phonenumber')->nullable();
            $t->string('password')->nullable();
            $t->dateTime('datecreated');
            $t->integer('admin')->default(0);
            $t->integer('active')->default(1);
            $t->integer('two_factor_auth_enabled')->default(0);
            $t->string('google_auth_secret')->nullable();
            $t->integer('role')->default(0);
            $t->string('default_language')->nullable();
        });
        $s->create('tblstaff_permissions', function (Blueprint $t) {
            $t->integer('staff_id');
            $t->string('feature');
            $t->string('capability');
        });
        $s->create('tblclients', function (Blueprint $t) {
            $t->increments('userid');
            $t->string('company')->nullable();
            $t->string('phonenumber')->nullable();
            $t->string('address')->nullable();
            $t->string('city')->nullable();
            $t->string('state')->nullable();
            $t->string('zip')->nullable();
            $t->string('billing_street')->nullable();
            $t->string('billing_city')->nullable();
            $t->string('billing_state')->nullable();
            $t->string('billing_zip')->nullable();
            $t->string('shipping_street')->nullable();
            $t->string('shipping_city')->nullable();
            $t->string('shipping_state')->nullable();
            $t->string('shipping_zip')->nullable();
            $t->integer('leadid')->nullable();
            $t->dateTime('datecreated');
            $t->string('default_language')->nullable();
        });
        $s->create('tblsmart_daily_productivity_entries', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staff_id');
            $t->date('entry_date');
            $t->string('title');
            $t->text('description')->nullable();
            $t->integer('minutes_spent')->default(0);
            $t->string('category', 100)->default('Other Process');
            $t->dateTime('created_at');
        });
        $s->create('tblscto_requests', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staff_id');
            $t->string('leave_type', 40);
            $t->string('subject', 190);
            $t->dateTime('starts_at');
            $t->dateTime('ends_at');
            $t->text('reason')->nullable();
            $t->string('status', 20)->default('pending');
            $t->integer('reviewed_by')->nullable();
            $t->dateTime('reviewed_at')->nullable();
            $t->text('review_note')->nullable();
            $t->dateTime('created_at');
            $t->dateTime('updated_at');
        });
        $s->create('tblscto_recipients', function (Blueprint $t) {
            $t->integer('request_id');
            $t->integer('staff_id');
        });
        $s->create('tblscto_comments', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('request_id');
            $t->integer('staff_id');
            $t->text('body');
            $t->dateTime('created_at');
        });
        $s->create('tblscto_attachments', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('request_id');
        });
        $s->create('tblcustomers_groups', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
        });
        $s->create('tblcustomer_groups', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('groupid');
            $t->integer('customer_id');
        });
        $s->create('tblcustomer_admins', function (Blueprint $t) {
            $t->integer('staff_id');
            $t->integer('customer_id');
            $t->dateTime('date_assigned')->nullable();
        });
        $s->create('tblcontacts', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('userid');
            $t->integer('is_primary')->default(0);
            $t->string('firstname');
            $t->string('lastname');
            $t->string('email');
            $t->string('phonenumber')->nullable();
            $t->string('title')->nullable();
            $t->string('password')->nullable();
            $t->integer('active')->default(1);
            $t->dateTime('datecreated');
        });
        $s->create('tblcontact_permissions', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('permission_id');
            $t->integer('userid');
        });
        $s->create('tblleads_status', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->integer('statusorder')->nullable();
            $t->string('color')->nullable();
        });
        $s->create('tblknowledge_base_groups', function (Blueprint $t) {
            $t->increments('groupid');
            $t->string('name');
            $t->text('group_slug')->nullable();
            $t->text('description')->nullable();
            $t->integer('active');
            $t->string('color')->nullable();
            $t->integer('group_order')->default(0);
        });
        $s->create('tblknowledge_base', function (Blueprint $t) {
            $t->increments('articleid');
            $t->integer('articlegroup');
            $t->text('subject');
            $t->text('description');
            $t->text('slug');
            $t->integer('active');
            $t->dateTime('datecreated');
            $t->integer('article_order')->default(0);
            $t->integer('staff_article')->default(0);
        });
        $s->create('tblitems_groups', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name', 191);
        });
        $s->create('tblitems', function (Blueprint $t) {
            $t->increments('id');
            $t->text('description');
            $t->text('long_description')->nullable();
            $t->decimal('rate', 15, 2);
            $t->integer('tax')->nullable();
            $t->string('unit', 40)->nullable();
            $t->integer('group_id')->default(0);
        });
        $s->create('tbltickets_predefined_replies', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name', 191);
            $t->mediumText('message');
        });
        $s->create('tblannouncements', function (Blueprint $t) {
            $t->increments('announcementid');
            $t->string('name', 191);
            $t->text('message')->nullable();
            $t->integer('showtousers');
            $t->integer('showtostaff');
            $t->dateTime('dateadded');
            $t->string('userid', 100);
            $t->integer('showname')->default(0);
        });
        foreach (['tblchatmessages' => 'reciever_id', 'tblchatgroupmessages' => 'group_id'] as $table => $target) {
            $s->create($table, function (Blueprint $t) use ($target) {
                $t->increments('id');
                $t->integer('sender_id');
                $t->integer($target);
                $t->longText('message');
                $t->integer('viewed')->default(0);
                $t->dateTime('time_sent')->nullable();
                $t->text('reactions')->nullable();
                $t->dateTime('edited_at')->nullable();
            });
        }
        $s->create('tblchatgroups', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('created_by_id');
            $t->string('group_name');
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblchatgroupmembers', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('group_id');
            $t->integer('member_id');
        });
        $s->create('tblwiki_books', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name', 191)->nullable();
            $t->text('short_description')->nullable();
            $t->integer('customer_visible')->default(0);
            $t->string('area_type', 30)->default('crm');
            $t->string('assign_type', 20)->nullable();
            $t->text('assign_ids')->nullable();
            $t->integer('author_id')->default(0);
            $t->integer('created_by')->nullable();
            $t->integer('updated_by')->nullable();
            $t->timestamps();
        });
        $s->create('tblwiki_articles', function (Blueprint $t) {
            $t->increments('id');
            $t->string('title', 191)->nullable();
            $t->text('description')->nullable();
            $t->longText('content')->nullable();
            $t->integer('view_counter')->default(0);
            $t->integer('author_id')->nullable();
            $t->integer('created_by')->nullable();
            $t->integer('updated_by')->nullable();
            $t->integer('book_id')->nullable();
            $t->integer('is_publish')->default(0);
            $t->string('audience', 30)->default('internal');
            $t->string('type')->nullable();
            $t->timestamps();
        });
        $s->create('tbldismissed_announcements', function (Blueprint $t) {
            $t->increments('dismissedannouncementid');
            $t->integer('announcementid');
            $t->integer('staff');
            $t->integer('userid');
        });
        $s->create('tblviews_tracking', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->dateTime('date');
        });
        $s->create('tblleads_sources', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
        });
        $s->create('tblleads', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->string('company')->nullable();
            $t->text('description')->nullable();
            $t->string('city')->nullable();
            $t->integer('assigned')->default(0);
            $t->string('additional_assigned_staff')->nullable();
            $t->dateTime('dateadded');
            $t->integer('status');
            $t->integer('source');
            $t->integer('addedfrom')->default(0);
            $t->string('email')->nullable();
            $t->string('phonenumber')->nullable();
            $t->integer('lost')->default(0);
            $t->integer('junk')->default(0);
            $t->integer('is_public')->default(0);
            $t->decimal('lead_value', 15, 2)->nullable();
            $t->integer('from_form_id')->default(0);
        });
        $s->create('tblweb_to_lead', function (Blueprint $t) {
            $t->increments('id');
            $t->string('form_key', 32);
            $t->integer('lead_source');
            $t->integer('lead_status');
            $t->integer('notify_lead_imported')->default(1);
            $t->integer('responsible')->default(0);
            $t->string('name');
            $t->mediumText('form_data')->nullable();
            $t->string('submit_btn_name', 40)->nullable();
            $t->text('success_submit_msg')->nullable();
            $t->integer('allow_duplicate')->default(1);
            $t->dateTime('dateadded');
        });
        $s->create('tblnotes', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->text('description');
            $t->integer('addedfrom');
            $t->dateTime('dateadded');
        });
        $s->create('tblprojects', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->text('description')->nullable();
            $t->integer('status');
            $t->integer('clientid');
            $t->date('project_created');
            $t->date('start_date')->nullable();
        });
        $s->create('tblcustomfields', function (Blueprint $t) {
            $t->increments('id');
            $t->string('fieldto');
            $t->string('name');
            $t->string('type')->default('input');
            $t->text('options')->nullable();
            $t->integer('field_order')->default(0);
            $t->integer('active')->default(1);
            $t->integer('show_on_client_portal')->default(0);
        });
        $s->create('tblcustomfieldsvalues', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('relid');
            $t->integer('fieldid');
            $t->string('fieldto');
            $t->text('value');
        });
        $s->create('tblsce_permits', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('project_id');
            $t->string('permit_type', 100);
            $t->string('permit_number', 100)->nullable();
            $t->string('jurisdiction', 191)->nullable();
            $t->string('status', 40)->default('planned');
            $t->date('applied_date')->nullable();
            $t->date('issued_date')->nullable();
            $t->date('expiration_date')->nullable();
            $t->string('inspection_status', 80)->nullable();
            $t->text('notes')->nullable();
            $t->dateTime('created_at');
        });
        $s->create('tblsce_change_orders', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('project_id');
            $t->string('title');
            $t->text('description')->nullable();
            $t->decimal('amount', 12, 2)->default(0);
            $t->string('status', 20)->default('draft');
            $t->string('approval_reference', 120)->nullable();
            $t->dateTime('created_at');
        });
        $s->create('tblproject_members', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('project_id');
            $t->integer('staff_id');
        });
        $s->create('tbltasks', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->text('description')->nullable();
            $t->integer('status');
            $t->date('duedate')->nullable();
            $t->integer('rel_id')->nullable();
            $t->string('rel_type')->nullable();
            $t->integer('visible_to_client')->default(0);
            $t->integer('addedfrom')->default(0);
            $t->integer('is_added_from_contact')->default(0);
            $t->dateTime('dateadded');
            $t->date('startdate')->nullable();
            $t->integer('recurring')->default(0);
            $t->integer('repeat_every')->nullable();
            $t->string('recurring_type')->nullable();
            $t->integer('cycles')->default(0);
            $t->integer('total_cycles')->default(0);
            $t->date('last_recurring_date')->nullable();
            $t->integer('is_recurring_from')->nullable();
        });
        $s->create('tbltask_assigned', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staffid');
            $t->integer('taskid');
        });
        $s->create('tbltask_followers', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staffid');
            $t->integer('taskid');
        });
        $s->create('tbltickets', function (Blueprint $t) {
            $t->increments('ticketid');
            $t->integer('userid');
            $t->integer('contactid');
            $t->string('subject');
            $t->text('message');
            $t->integer('admin')->nullable();
            $t->integer('status');
            $t->integer('assigned')->default(0);
            $t->dateTime('date');
            $t->dateTime('lastreply')->nullable();
            $t->integer('priority')->default(2);
            $t->integer('department')->default(0);
        });
        $s->create('tbldepartments', function (Blueprint $t) {
            $t->increments('departmentid');
            $t->string('name');
            $t->string('email')->nullable();
            $t->integer('hidefromclient')->default(0);
            $t->string('host')->nullable();
            $t->string('password')->nullable();
            $t->string('encryption')->nullable();
            $t->string('imap_username')->nullable();
            $t->string('folder')->nullable();
            $t->integer('delete_after_import')->default(0);
        });
        $s->create('tblstaff_departments', function (Blueprint $t) {
            $t->increments('staffdepartmentid');
            $t->integer('staffid');
            $t->integer('departmentid');
        });
        $s->create('tbltickets_priorities', function (Blueprint $t) {
            $t->increments('priorityid');
            $t->string('name');
        });
        $s->create('tblticket_attachments', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('ticketid');
            $t->integer('replyid')->nullable();
            $t->string('file_name');
            $t->string('filetype')->nullable();
            $t->dateTime('dateadded');
        });
        $s->create('tblticket_replies', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('ticketid');
            $t->integer('contactid')->default(0);
            $t->text('message');
            $t->integer('admin')->nullable();
            $t->dateTime('date');
        });
        foreach (['tblinvoices' => 'duedate', 'tblestimates' => 'expirydate', 'tblcreditnotes' => 'duedate'] as $table => $due) {
            $s->create($table, function (Blueprint $t) use ($due, $table) {
                $t->increments('id');
                $t->integer('clientid');
                $t->integer('number');
                $t->string('prefix');
                $t->dateTime('datecreated');
                $t->date('date');
                $t->date($due)->nullable();
                $t->decimal('subtotal', 15, 2);
                $t->decimal('total_tax', 15, 2);
                $t->decimal('total', 15, 2);
                $t->decimal('adjustment', 15, 2)->nullable();
                $t->decimal('discount_total', 15, 2)->default(0);
                $t->integer('addedfrom');
                $t->string('hash')->nullable();
                $t->integer('status');
                $t->text('clientnote')->nullable();
                if ($table === 'tblestimates') {
                    $t->integer('invoiceid')->nullable();
                }
            });
        }
        $s->create('tblitemable', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->string('description');
            $t->text('long_description')->nullable();
            $t->decimal('qty', 15, 2);
            $t->decimal('rate', 15, 2);
            $t->integer('item_order')->default(0);
        });
        $s->create('tblinvoicepaymentrecords', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('invoiceid');
            $t->decimal('amount', 15, 2);
            $t->string('paymentmode');
            $t->string('paymentmethod')->nullable();
            $t->date('date');
            $t->dateTime('daterecorded');
            $t->text('note')->nullable();
            $t->string('transactionid')->nullable();
        });
        $s->create('tblfiles', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->string('file_name');
            $t->integer('visible_to_customer')->default(0);
            $t->string('external')->nullable();
            $t->string('external_link')->nullable();
            $t->integer('staffid')->default(0);
            $t->integer('contact_id')->default(0);
            $t->dateTime('dateadded');
        });
        $s->create('tblcredits', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('invoice_id');
            $t->integer('credit_id');
            $t->integer('staff_id');
            $t->date('date');
            $t->dateTime('date_applied');
            $t->decimal('amount', 15, 2);
        });
        $s->create('tblexpenses_categories', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
        });
        $s->create('tblitem_tax', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('itemid');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->decimal('taxrate', 15, 2);
            $t->string('taxname');
        });
        $s->create('tbloptions', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->text('value');
        });
        $s->create('tbltaxes', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->decimal('taxrate', 15, 2);
        });
        $s->create('tblexpenses', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('category');
            $t->decimal('amount', 15, 2);
            $t->integer('tax')->nullable();
            $t->integer('tax2')->default(0);
            $t->string('reference_no')->nullable();
            $t->text('note')->nullable();
            $t->string('expense_name')->nullable();
            $t->integer('clientid')->default(0);
            $t->integer('project_id')->default(0);
            $t->integer('billable')->default(0);
            $t->date('date');
            $t->integer('addedfrom');
            $t->dateTime('dateadded');
        });
        $s->create('tblcontracts', function (Blueprint $t) {
            $t->increments('id');
            $t->text('content')->nullable();
            $t->text('description')->nullable();
            $t->string('subject')->nullable();
            $t->integer('client');
            $t->date('datestart')->nullable();
            $t->date('dateend')->nullable();
            $t->integer('addedfrom')->default(0);
            $t->dateTime('dateadded');
            $t->decimal('contract_value', 15, 2)->nullable();
            $t->integer('trash')->default(0);
            $t->integer('not_visible_to_client')->default(0);
            $t->string('hash')->nullable();
            $t->integer('signed')->default(0);
            $t->integer('marked_as_signed')->default(0);
            $t->string('signature')->nullable();
            $t->string('acceptance_firstname')->nullable();
            $t->string('acceptance_lastname')->nullable();
            $t->string('acceptance_email')->nullable();
            $t->dateTime('acceptance_date')->nullable();
            $t->string('acceptance_ip')->nullable();
        });
        foreach (['tblcontract_comments' => 'contract_id', 'tblproposal_comments' => 'proposalid'] as $table => $column) {
            $s->create($table, function (Blueprint $t) use ($column) {
                $t->increments('id');
                $t->mediumText('content')->nullable();
                $t->integer($column);
                $t->integer('staffid')->default(0);
                $t->dateTime('dateadded');
            });
        }
        $s->create('tblproposals', function (Blueprint $t) {
            $t->increments('id');
            $t->string('subject')->nullable();
            $t->text('content')->nullable();
            $t->integer('addedfrom')->default(0);
            $t->dateTime('datecreated');
            $t->decimal('total', 15, 2)->nullable();
            $t->date('open_till')->nullable();
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->string('hash')->nullable();
            $t->integer('status')->default(6);
            $t->string('signature')->nullable();
            $t->string('acceptance_firstname')->nullable();
            $t->string('acceptance_lastname')->nullable();
            $t->string('acceptance_email')->nullable();
            $t->dateTime('acceptance_date')->nullable();
            $t->string('acceptance_ip')->nullable();
        });
        $s->create('tblsmartsource_subcontractors', function (Blueprint $t) {
            $t->increments('id');
            $t->string('company');
            $t->string('contact_name')->nullable();
            $t->string('email')->nullable();
            $t->string('phone')->nullable();
            $t->string('trade')->nullable();
            $t->string('license_number')->nullable();
            $t->date('insurance_expiration')->nullable();
            $t->text('address')->nullable();
            $t->string('city')->nullable();
            $t->string('state')->nullable();
            $t->string('zip')->nullable();
            $t->string('status');
            $t->text('notes')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
            $t->text('dbpr_link')->nullable();
            $t->integer('portal_enabled')->default(0);
            $t->string('portal_token')->nullable();
            $t->string('category')->nullable();
        });
        $s->create('tblsmartsource_subcontractor_files', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->string('file_name');
            $t->integer('staffid')->nullable();
            $t->dateTime('dateadded');
            $t->string('original_file_name')->nullable();
        });
        $s->create('tblsmartsource_subcontractor_contracts', function (Blueprint $t) {
            $t->increments('id');
            $t->string('subject')->default('');
            $t->integer('subcontractor_id')->default(0);
            $t->integer('project_id')->nullable();
            $t->decimal('contract_value', 15, 2)->default(0);
            $t->date('start_date')->nullable();
            $t->string('status')->default('draft');
            $t->string('public_token')->nullable();
            $t->longText('content')->nullable();
            $t->integer('template_id')->nullable();
            $t->integer('is_trash')->default(0);
            $t->longText('subcontractor_signature')->nullable();
            $t->dateTime('subcontractor_signed_at')->nullable();
            $t->string('acceptance_firstname')->nullable();
            $t->string('acceptance_lastname')->nullable();
            $t->dateTime('datecreated')->nullable();
        });
        $s->create('tblsmartsource_subcontractor_project_links', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('subcontractor_id');
            $t->integer('project_id');
            $t->string('trade')->nullable();
            $t->mediumText('scope')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
        });
        $s->create('tblsmartsource_subcontractor_templates', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->longText('content')->nullable();
            $t->dateTime('datecreated');
        });
        $s->create('tblsuppliers', function (Blueprint $t) {
            $t->increments('id');
            $t->string('supplier_name');
            $t->string('website')->nullable();
            $t->string('phone')->nullable();
            $t->string('email')->nullable();
            $t->string('trade')->nullable();
            $t->string('supplier_type')->nullable();
            $t->string('short_description')->nullable();
            $t->text('notes')->nullable();
            $t->integer('staff_id')->nullable();
            $t->dateTime('created_date')->nullable();
        });
        $s->create('tblpurchasing_hub_vendors', function (Blueprint $t) {
            $t->increments('id');
            $t->string('vendor_name');
            $t->string('contact_name')->nullable();
            $t->string('email')->nullable();
            $t->string('phone')->nullable();
            $t->string('trade')->nullable();
            $t->string('status');
            $t->string('insurance_status');
            $t->text('address')->nullable();
            $t->text('notes')->nullable();
            $t->integer('is_active');
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
        });
        $s->create('tblpurchasing_hub_orders', function (Blueprint $t) {
            $t->increments('id');
            $t->string('order_number')->nullable();
            $t->integer('vendor_id')->nullable();
            $t->string('project_name')->nullable();
            $t->date('order_date')->nullable();
            $t->date('expected_date')->nullable();
            $t->string('status');
            $t->decimal('subtotal', 15, 2);
            $t->decimal('tax_total', 15, 2);
            $t->decimal('total', 15, 2);
            $t->text('notes')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
            $t->dateTime('updated_at')->nullable();
            $t->text('shipping_address')->nullable();
            $t->string('sent_to')->nullable();
            $t->dateTime('sent_at')->nullable();
            $t->integer('project_id')->nullable();
            $t->string('client_name')->nullable();
            $t->string('invoice_number')->nullable();
            $t->integer('receipt_confirmed')->default(0);
            $t->dateTime('receipt_confirmed_at')->nullable();
        });
        $s->create('tblpurchasing_hub_items', function (Blueprint $t) {
            $t->increments('id');
            $t->string('item_code')->nullable();
            $t->string('item_name');
            $t->string('sku')->nullable();
            $t->text('description')->nullable();
            $t->string('category')->nullable();
            $t->string('sub_category')->nullable();
            $t->string('unit_name')->nullable();
            $t->decimal('purchase_price', 15, 2);
            $t->decimal('sales_rate', 15, 2);
            $t->integer('is_active');
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
        });
        $s->create('tblpurchasing_hub_quotes', function (Blueprint $t) {
            $t->increments('id');
            $t->string('quote_number')->nullable();
            $t->integer('vendor_id')->nullable();
            $t->string('project_name')->nullable();
            $t->date('quote_date')->nullable();
            $t->string('status');
            $t->decimal('amount', 15, 2);
            $t->text('notes')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
        });
        $s->create('tblpurchasing_hub_bills', function (Blueprint $t) {
            $t->increments('id');
            $t->string('bill_number')->nullable();
            $t->integer('vendor_id')->nullable();
            $t->string('project_name')->nullable();
            $t->date('bill_date')->nullable();
            $t->date('due_date')->nullable();
            $t->string('status');
            $t->decimal('amount', 15, 2);
            $t->decimal('amount_paid', 15, 2);
            $t->text('notes')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('datecreated');
            $t->dateTime('updated_at')->nullable();
            $t->string('payment_status');
            $t->dateTime('paid_at')->nullable();
        });
        $s->create('tblpurchasing_hub_document_items', function (Blueprint $t) {
            $t->increments('id');
            $t->string('document_type');
            $t->integer('document_id');
            $t->string('item_code')->nullable();
            $t->string('sku')->nullable();
            $t->text('description')->nullable();
            $t->string('unit')->nullable();
            $t->decimal('quantity', 15, 4);
            $t->decimal('unit_price', 15, 2);
            $t->decimal('line_total', 15, 2);
            $t->integer('sort_order');
        });
        $s->create('tblproject_signatures', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('project_id');
            $t->integer('signed_by_staff_id')->nullable();
            $t->integer('signed_by_contact_id')->nullable();
            $t->string('signed_name');
            $t->text('notes')->nullable();
            $t->string('signature_path')->nullable();
            $t->binary('signature_blob')->nullable();
            $t->dateTime('created_at');
        });
        $s->create('tbltask_signature_signers', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('task_id');
            $t->string('signer_type');
            $t->integer('signer_id');
            $t->integer('required');
            $t->dateTime('signed_at')->nullable();
            $t->text('signature')->nullable();
            $t->string('ip_address')->nullable();
        });
        $s->create('tblhrp_employees_value', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staff_id')->nullable();
            $t->date('month');
            $t->string('job_title')->nullable();
            $t->string('income_tax_number')->nullable();
            $t->text('residential_address')->nullable();
            $t->string('income_tax_rate')->nullable();
            $t->date('probationary_effective')->nullable();
            $t->date('probationary_expiration')->nullable();
            $t->date('primary_effective')->nullable();
            $t->date('primary_expiration')->nullable();
            $t->string('bank_name')->nullable();
            $t->string('account_number')->nullable();
            $t->text('social_security_no')->nullable();
        });
        $s->create('tblemployees_tracker_assignments', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('project_id');
            $t->integer('staff_id');
            $t->string('service_type')->nullable();
            $t->text('job_notes')->nullable();
            $t->dateTime('scheduled_start')->nullable();
            $t->integer('enabled');
            $t->integer('notify_client');
            $t->integer('last_eta_minutes')->nullable();
            $t->string('last_eta_text', 100)->nullable();
            $t->dateTime('last_notified_at')->nullable();
            $t->dateTime('created_at');
        });
    }

    private function legacyData(): void
    {
        $db = DB::connection('legacy');
        $when = '2024-03-01 10:00:00';
        $db->table('tblstaff')->insert([
            ['staffid' => 1, 'email' => 'Owner@Example.test', 'firstname' => 'Olive', 'lastname' => 'Owner', 'password' => crypt('owner-secret-1', '$2a$08$abcdefghijklmnopqrstuv'), 'datecreated' => $when, 'admin' => 1, 'active' => 1, 'two_factor_auth_enabled' => 0, 'google_auth_secret' => null],
            ['staffid' => 2, 'email' => 'crew@example.test', 'firstname' => 'Cody', 'lastname' => 'Crew', 'password' => LegacyPassword::portable('crew-secret-22', '$P$Babcdefgh'), 'datecreated' => $when, 'admin' => 0, 'active' => 1, 'two_factor_auth_enabled' => 2, 'google_auth_secret' => 'JBSWY3DPEHPK3PXP'],
            ['staffid' => 4, 'email' => 'not an email', 'firstname' => 'Nell', 'lastname' => 'Noemail', 'password' => null, 'datecreated' => $when, 'admin' => 0, 'active' => 1, 'two_factor_auth_enabled' => 0, 'google_auth_secret' => null],
            ['staffid' => 3, 'email' => 'gone@example.test', 'firstname' => 'Gail', 'lastname' => 'Gone', 'password' => 'md5-not-supported', 'datecreated' => $when, 'admin' => 0, 'active' => 0, 'two_factor_auth_enabled' => 1, 'google_auth_secret' => null],
        ]);
        $db->table('tblstaff')->where('staffid', 2)->update(['default_language' => 'spanish']);
        $db->table('tblstaff_permissions')->insert([
            ['staff_id' => 2, 'feature' => 'leads', 'capability' => 'view'],
            ['staff_id' => 2, 'feature' => 'invoices', 'capability' => 'create'],
            ['staff_id' => 2, 'feature' => 'customers', 'capability' => 'view_own'],
            ['staff_id' => 2, 'feature' => 'expenses', 'capability' => 'view'],
            ['staff_id' => 3, 'feature' => 'invoices', 'capability' => 'view'],
            ['staff_id' => 3, 'feature' => 'estimates', 'capability' => 'view'],
            ['staff_id' => 3, 'feature' => 'knowledge_base', 'capability' => 'view'],
            ['staff_id' => 2, 'feature' => 'training_manual_articles', 'capability' => 'view'],
            ['staff_id' => 4, 'feature' => 'training_manual_articles', 'capability' => 'edit'],
        ]);
        $db->table('tblstaff')->where('staffid', 2)->update(['role' => 6]);
        $db->table('tblchatmessages')->insert([
            ['id' => 1, 'sender_id' => 1, 'reciever_id' => 2, 'message' => 'Don&#039;t forget the <b>permit</b> &amp; keys', 'viewed' => 1, 'time_sent' => '2026-07-01 10:00:00', 'reactions' => '{"\\u2764\\ufe0f":["2"]}', 'edited_at' => null],
            ['id' => 2, 'sender_id' => 2, 'reciever_id' => 1, 'message' => 'https://crm.example.test//modules/prchat/uploads/pasted-image-1.png', 'viewed' => 1, 'time_sent' => '2026-07-01 10:05:00', 'reactions' => null, 'edited_at' => null],
            ['id' => 3, 'sender_id' => 2, 'reciever_id' => 1, 'message' => 'https://crm.example.test/modules/prchat/uploads/lost.pdf', 'viewed' => 0, 'time_sent' => '2026-07-01 10:06:00', 'reactions' => null, 'edited_at' => null],
            ['id' => 4, 'sender_id' => 1, 'reciever_id' => 0, 'message' => 'To nobody', 'viewed' => 0, 'time_sent' => '2026-07-01 10:07:00', 'reactions' => null, 'edited_at' => null],
        ]);
        $db->table('tblchatgroups')->insert(['id' => 5, 'created_by_id' => 1, 'group_name' => 'presence-Marketing-Team', 'created_at' => $when]);
        $db->table('tblchatgroupmembers')->insert([['group_id' => 5, 'member_id' => 1], ['group_id' => 5, 'member_id' => 2], ['group_id' => 5, 'member_id' => 99]]);
        $db->table('tblchatgroupmessages')->insert(['id' => 1, 'group_id' => 5, 'sender_id' => 1, 'message' => 'Hello team', 'time_sent' => '2026-07-02 09:00:00']);
        $db->table('tblwiki_books')->insert([
            ['id' => 1, 'name' => 'Sales academy', 'short_description' => '<p>Door to door</p>', 'customer_visible' => 0, 'area_type' => 'crm', 'assign_type' => 'roles', 'assign_ids' => 'role_6,role_7', 'author_id' => 1, 'created_at' => $when, 'updated_at' => $when],
            ['id' => 2, 'name' => 'IT notes', 'short_description' => null, 'customer_visible' => 0, 'area_type' => 'crm', 'assign_type' => 'specific_staff', 'assign_ids' => '', 'author_id' => 1, 'created_at' => $when, 'updated_at' => $when],
            ['id' => 3, 'name' => 'Your project', 'short_description' => 'Guides', 'customer_visible' => 1, 'area_type' => 'customer', 'assign_type' => 'all_staff', 'assign_ids' => '', 'author_id' => 1, 'created_at' => $when, 'updated_at' => $when],
        ]);
        $db->table('tblwiki_articles')->insert([
            ['id' => 1, 'title' => 'Canvassing', 'description' => 'Knock', 'content' => '<p>Knock twice</p><video controls><source src="https://media.example.test/knock.mp4" type="video/mp4"></video>', 'view_counter' => 4, 'author_id' => 1, 'book_id' => 1, 'is_publish' => 1, 'audience' => 'internal', 'type' => 'document', 'created_at' => $when, 'updated_at' => $when],
            ['id' => 2, 'title' => 'Server', 'description' => null, 'content' => '<p>Passwords policy</p><img src="https://crm.justsmartchoice.com/uploads/training_manual/diagram.png" alt="Diagram"><img src="/uploads/media/missing.png" alt="Gone"><img src="https://cdn.example.test/x.png" alt="Elsewhere">', 'view_counter' => 0, 'author_id' => 1, 'book_id' => 2, 'is_publish' => 1, 'audience' => 'internal', 'type' => 'document', 'created_at' => $when, 'updated_at' => $when],
            ['id' => 3, 'title' => 'Preparing your home', 'description' => 'Checklist', 'content' => '<p>Clear the driveway</p>', 'view_counter' => 1, 'author_id' => 1, 'book_id' => 3, 'is_publish' => 1, 'audience' => 'customer_portal', 'type' => 'article', 'created_at' => $when, 'updated_at' => $when],
            ['id' => 4, 'title' => 'Mind map', 'description' => null, 'content' => null, 'view_counter' => 0, 'author_id' => 1, 'book_id' => 1, 'is_publish' => 1, 'audience' => 'internal', 'type' => 'mindmap', 'created_at' => $when, 'updated_at' => $when],
            ['id' => 5, 'title' => 'Orphan', 'description' => null, 'content' => '<p>x</p>', 'view_counter' => 0, 'author_id' => 1, 'book_id' => 9, 'is_publish' => 1, 'audience' => 'internal', 'type' => 'document', 'created_at' => $when, 'updated_at' => $when],
        ]);
        $db->table('tblknowledge_base_groups')->insert([
            ['groupid' => 2, 'name' => 'Frequently Asked Questions', 'group_slug' => 'faq-s', 'description' => '<p>Common <b>questions</b></p>', 'active' => 1, 'color' => '#EF4444', 'group_order' => 2],
            ['groupid' => 1, 'name' => 'Administration', 'group_slug' => 'administration', 'description' => null, 'active' => 0, 'color' => 'blue', 'group_order' => 1],
        ]);
        $db->table('tblknowledge_base')->insert([
            ['articleid' => 5, 'articlegroup' => 2, 'subject' => 'Payment methods', 'description' => '<p onclick="x()">We take <b>cards</b>.</p><script>alert(1)</script>', 'slug' => 'payment-methods', 'active' => 1, 'datecreated' => $when, 'article_order' => 3, 'staff_article' => 0],
            ['articleid' => 6, 'articlegroup' => 2, 'subject' => 'Contract review', 'description' => '<p>Read it</p><img src="uploads/training_manual/diagram.png" alt="Same diagram">', 'slug' => 'contract-review ', 'active' => 1, 'datecreated' => $when, 'article_order' => 1, 'staff_article' => 0],
            ['articleid' => 7, 'articlegroup' => 1, 'subject' => 'Company email list', 'description' => '<p>Internal</p>', 'slug' => 'company-email-list', 'active' => 1, 'datecreated' => $when, 'article_order' => 0, 'staff_article' => 1],
            ['articleid' => 8, 'articlegroup' => 9, 'subject' => 'Orphan', 'description' => '<p>No group</p>', 'slug' => 'orphan', 'active' => 1, 'datecreated' => $when, 'article_order' => 0, 'staff_article' => 0],
        ]);
        $db->table('tblitems_groups')->insert([['id' => 5, 'name' => 'Plumbing'], ['id' => 6, 'name' => 'Masonry  & Concrete ']]);
        $db->table('tblitems')->insert([
            ['id' => 1, 'description' => 'Plumbing Repairs ', 'long_description' => "Minor Plumbing Repairs (Leaky Faucet, Toilet Repair)  \n", 'rate' => 95.00, 'tax' => null, 'unit' => 'Hour', 'group_id' => 5],
            ['id' => 2, 'description' => 'Block install', 'long_description' => '', 'rate' => 4.50, 'tax' => 1, 'unit' => 'Each.', 'group_id' => 0],
            ['id' => 3, 'description' => '', 'long_description' => 'Site prep', 'rate' => 2000.00, 'tax' => null, 'unit' => null, 'group_id' => 6],
        ]);
        $db->table('tbltickets_predefined_replies')->insert([
            ['id' => 3, 'name' => 'Kindly  leave a review', 'message' => "<p>Thanks!</p>\n<p>Review us <a href=\"https://g.page/r/x\">here</a>.</p>"],
            ['id' => 4, 'name' => 'Empty', 'message' => '<p>&nbsp;</p>'],
        ]);
        $db->table('tblannouncements')->insert([
            ['announcementid' => 1, 'name' => 'All team members', 'message' => '<p>Meeting at 9.</p><p><a href="https://meet.example.test/x" onclick="steal()">Join</a></p><script>x()</script>', 'showtousers' => 0, 'showtostaff' => 1, 'dateadded' => $when, 'userid' => 'Olive  Owner', 'showname' => 1],
            ['announcementid' => 2, 'name' => 'Holiday hours', 'message' => '<p>Closed Monday.</p>', 'showtousers' => 1, 'showtostaff' => 0, 'dateadded' => $when, 'userid' => 'Olive Owner', 'showname' => 0],
        ]);
        $db->table('tbldismissed_announcements')->insert([
            ['announcementid' => 1, 'staff' => 1, 'userid' => 2], ['announcementid' => 1, 'staff' => 1, 'userid' => 2],
            ['announcementid' => 2, 'staff' => 0, 'userid' => 20], ['announcementid' => 9, 'staff' => 1, 'userid' => 2],
        ]);
        $db->table('tblviews_tracking')->insert([
            ['rel_id' => 5, 'rel_type' => 'kb_article', 'date' => $when], ['rel_id' => 5, 'rel_type' => 'kb_article', 'date' => $when],
            ['rel_id' => 6, 'rel_type' => 'kb_article', 'date' => $when], ['rel_id' => 5, 'rel_type' => 'invoice', 'date' => $when],
        ]);
        $db->table('tblleads_status')->insert([['id' => 1, 'name' => 'New', 'statusorder' => 1, 'color' => '#111111'], ['id' => 2, 'name' => 'Site Visit', 'statusorder' => 2, 'color' => '#22aa22']]);
        $db->table('tblleads_sources')->insert([['id' => 1, 'name' => 'Facebook'], ['id' => 2, 'name' => 'Referral']]);
        $db->table('tblweb_to_lead')->insert(['id' => 3, 'form_key' => 'a1b2c3d4e5f60718293a4b5c6d7e8f90', 'lead_source' => 2, 'lead_status' => 1, 'responsible' => 2,
            'name' => 'Roof quote', 'form_data' => json_encode([['type' => 'text', 'name' => 'name', 'required' => true], ['type' => 'text', 'name' => 'phonenumber', 'required' => true], ['type' => 'text', 'name' => 'form-cf-4'], ['type' => 'textarea', 'name' => 'description']]),
            'submit_btn_name' => 'Get a quote', 'success_submit_msg' => '<p>Thanks!</p>', 'allow_duplicate' => 0, 'dateadded' => $when]);
        $db->table('tblleads')->insert([
            ['id' => 5, 'from_form_id' => 3, 'name' => 'Lena Lead', 'company' => 'Lena Roofing', 'description' => '<p>Needs a <b>roof</b></p>', 'city' => 'Tampa', 'assigned' => 2, 'additional_assigned_staff' => '1', 'dateadded' => $when, 'status' => 2, 'source' => 1, 'addedfrom' => 1, 'email' => 'lena@example.test', 'lost' => 0, 'is_public' => 1, 'lead_value' => 12500.50],
        ]);
        $db->table('tblnotes')->insert(['rel_id' => 5, 'rel_type' => 'lead', 'description' => 'Called back', 'addedfrom' => 2, 'dateadded' => $when]);
        $db->table('tblclients')->insert(['userid' => 10, 'company' => 'Harbor Homes', 'phonenumber' => '555-0100', 'billing_street' => '1 Main St', 'billing_city' => 'Tampa', 'billing_state' => 'FL', 'billing_zip' => '33601', 'leadid' => 5, 'datecreated' => $when, 'default_language' => 'spanish']);
        $db->table('tblsmart_daily_productivity_entries')->insert([
            ['id' => 1, 'staff_id' => 2, 'entry_date' => '2026-12-04', 'title' => 'Bathroom estimate', 'description' => 'Measured and priced', 'minutes_spent' => 90, 'category' => 'Project Task', 'created_at' => $when],
            ['id' => 2, 'staff_id' => 2, 'entry_date' => '2026-12-04', 'title' => 'Calls', 'description' => null, 'minutes_spent' => 0, 'category' => 'Other Process', 'created_at' => $when],
            ['id' => 3, 'staff_id' => 88, 'entry_date' => '2026-12-03', 'title' => 'Ghost', 'description' => null, 'minutes_spent' => 10, 'category' => 'Project Task', 'created_at' => $when],
        ]);
        $db->table('tblscto_requests')->insert([
            ['id' => 1, 'staff_id' => 2, 'leave_type' => 'medical', 'subject' => 'Surgery follow-up', 'starts_at' => '2026-11-20 13:00:00', 'ends_at' => '2026-11-20 20:00:00', 'reason' => '<p>Doctor</p>', 'status' => 'approved', 'reviewed_by' => 1, 'reviewed_at' => '2026-11-19 09:00:00', 'review_note' => null, 'created_at' => $when, 'updated_at' => $when],
            ['id' => 2, 'staff_id' => 2, 'leave_type' => 'jury duty', 'subject' => 'Court', 'starts_at' => '2026-12-08 08:00:00', 'ends_at' => '2026-12-09 17:00:00', 'reason' => null, 'status' => 'pending', 'reviewed_by' => null, 'reviewed_at' => null, 'review_note' => null, 'created_at' => $when, 'updated_at' => $when],
            ['id' => 3, 'staff_id' => 99, 'leave_type' => 'sick', 'subject' => 'Gone', 'starts_at' => '2026-11-01 08:00:00', 'ends_at' => '2026-11-02 08:00:00', 'reason' => null, 'status' => 'pending', 'reviewed_by' => null, 'reviewed_at' => null, 'review_note' => null, 'created_at' => $when, 'updated_at' => $when],
        ]);
        $db->table('tblscto_recipients')->insert([['request_id' => 1, 'staff_id' => 1], ['request_id' => 1, 'staff_id' => 2], ['request_id' => 1, 'staff_id' => 55]]);
        $db->table('tblscto_comments')->insert(['id' => 1, 'request_id' => 1, 'staff_id' => 1, 'body' => 'Get well', 'created_at' => $when]);
        $db->table('tblscto_attachments')->insert([['id' => 1, 'request_id' => 1], ['id' => 2, 'request_id' => 2]]);
        $db->table('tblcustomers_groups')->insert([['id' => 1, 'name' => 'VIP'], ['id' => 2, 'name' => 'VIP'], ['id' => 3, 'name' => 'Roofing']]);
        $db->table('tblcustomer_groups')->insert([['id' => 1, 'groupid' => 1, 'customer_id' => 10], ['id' => 2, 'groupid' => 3, 'customer_id' => 10], ['id' => 3, 'groupid' => 2, 'customer_id' => 10], ['id' => 4, 'groupid' => 3, 'customer_id' => 999]]);
        $db->table('tblcustomer_admins')->insert([['staff_id' => 2, 'customer_id' => 10, 'date_assigned' => '2024-02-01 09:00:00'], ['staff_id' => 77, 'customer_id' => 10, 'date_assigned' => null]]);
        $db->table('tblcontacts')->insert([
            ['id' => 20, 'userid' => 10, 'is_primary' => 1, 'firstname' => 'Hana', 'lastname' => 'Harbor', 'email' => 'hana@example.test', 'password' => crypt('hana-secret-123', '$2y$08$zyxwvutsrqponmlkjihgfe'), 'active' => 1, 'datecreated' => $when],
            ['id' => 21, 'userid' => 10, 'is_primary' => 0, 'firstname' => 'Sid', 'lastname' => 'Site', 'email' => 'sid@example.test', 'password' => null, 'active' => 1, 'datecreated' => $when],
            // Also a staff member: the email can only belong to one person here.
            ['id' => 22, 'userid' => 10, 'is_primary' => 0, 'firstname' => 'Cody', 'lastname' => 'AsContact', 'email' => 'CREW@example.test', 'password' => null, 'active' => 1, 'datecreated' => $when],
        ]);
        $db->table('tblcontact_permissions')->insert([
            ['permission_id' => 1, 'userid' => 20], ['permission_id' => 2, 'userid' => 20], ['permission_id' => 5, 'userid' => 20], ['permission_id' => 6, 'userid' => 20],
            ['permission_id' => 6, 'userid' => 21],
        ]);
        $db->table('tblprojects')->insert(['id' => 30, 'name' => 'Harbor Roof', 'description' => 'Full tear-off', 'status' => 2, 'clientid' => 10, 'project_created' => '2024-03-02', 'start_date' => '2024-03-04']);
        $db->table('tblsce_change_orders')->insert([
            ['id' => 4, 'project_id' => 30, 'title' => 'Extra decking', 'description' => 'Rotten boards', 'amount' => 1250.50, 'status' => 'approved', 'approval_reference' => 'Signed 3/9', 'created_at' => $when],
            ['id' => 5, 'project_id' => 30, 'title' => 'Paint trim', 'description' => null, 'amount' => -100, 'status' => 'draft', 'approval_reference' => null, 'created_at' => $when],
        ]);
        $db->table('tblcustomfields')->insert(['id' => 1, 'fieldto' => 'projects', 'name' => 'Permit needed?']);
        $db->table('tblcustomfieldsvalues')->insert(['relid' => 30, 'fieldid' => 1, 'fieldto' => 'projects', 'value' => 'Yes']);
        $db->table('tblcustomfields')->insert(['id' => 2, 'fieldto' => 'projects', 'name' => 'Scope of Work']);
        $db->table('tblcustomfieldsvalues')->insert(['relid' => 30, 'fieldid' => 2, 'fieldto' => 'projects', 'value' => '<p>Day 1: Tear off</p><p>'.str_repeat('Strip shingles. ', 80).'</p><p>Day 2: Dry in &amp; underlayment</p>']);
        $db->table('tblsce_permits')->insert([
            ['id' => 1, 'project_id' => 30, 'permit_type' => 'Roofing', 'permit_number' => 'R-77', 'jurisdiction' => 'Tampa', 'status' => 'issued', 'applied_date' => '2024-03-01', 'issued_date' => '2024-03-05', 'expiration_date' => null, 'inspection_status' => null, 'notes' => 'Card on site', 'created_at' => $when],
            ['id' => 2, 'project_id' => 30, 'permit_type' => 'Electrical', 'permit_number' => null, 'jurisdiction' => null, 'status' => 'final_passed', 'applied_date' => null, 'issued_date' => null, 'expiration_date' => null, 'inspection_status' => 'final_passed', 'notes' => null, 'created_at' => $when],
            ['id' => 3, 'project_id' => 999, 'permit_type' => 'Orphan', 'permit_number' => null, 'jurisdiction' => null, 'status' => 'planned', 'applied_date' => null, 'issued_date' => null, 'expiration_date' => null, 'inspection_status' => null, 'notes' => null, 'created_at' => $when],
        ]);
        $db->table('tblproject_members')->insert(['project_id' => 30, 'staff_id' => 2]);
        $db->table('tbltasks')->insert([
            ['id' => 40, 'name' => 'Order shingles', 'status' => 4, 'duedate' => '2024-03-10', 'rel_id' => 30, 'rel_type' => 'project', 'visible_to_client' => 1, 'addedfrom' => 0, 'dateadded' => $when],
            ['id' => 41, 'name' => 'Loose task', 'status' => 1, 'duedate' => null, 'rel_id' => null, 'rel_type' => null, 'visible_to_client' => 0, 'addedfrom' => 0, 'dateadded' => $when],
            ['id' => 42, 'name' => 'Call Harbor', 'status' => 5, 'duedate' => null, 'rel_id' => 10, 'rel_type' => 'customer', 'visible_to_client' => 1, 'addedfrom' => 2, 'dateadded' => $when],
            ['id' => 43, 'name' => 'Chase payment', 'status' => 1, 'duedate' => null, 'rel_id' => 70, 'rel_type' => 'invoice', 'visible_to_client' => 0, 'addedfrom' => 1, 'dateadded' => $when],
            ['id' => 44, 'name' => 'Orphan', 'status' => 1, 'duedate' => null, 'rel_id' => 999, 'rel_type' => 'project', 'visible_to_client' => 0, 'addedfrom' => 0, 'dateadded' => $when],
        ]);
        $db->table('tbltask_assigned')->insert(['staffid' => 2, 'taskid' => 42]);
        $db->table('tbltask_assigned')->insert(['staffid' => 2, 'taskid' => 40]);
        $db->table('tbltasks')->where('id', 42)->update(['recurring' => 1, 'repeat_every' => 2, 'recurring_type' => 'week', 'cycles' => 10, 'total_cycles' => 3, 'last_recurring_date' => '2026-11-30', 'startdate' => '2026-10-01']);
        $db->table('tbltasks')->where('id', 40)->update(['is_recurring_from' => 42]);
        $db->table('tbltask_followers')->insert([['staffid' => 2, 'taskid' => 42], ['staffid' => 99, 'taskid' => 42]]);
        $db->table('tbltickets')->insert(['ticketid' => 50, 'userid' => 10, 'contactid' => 20, 'subject' => 'Leak', 'message' => 'Water in the hall', 'admin' => null, 'status' => 3, 'assigned' => 2, 'date' => $when]);
        $db->table('tbltickets_priorities')->insert([['priorityid' => 1, 'name' => 'Low'], ['priorityid' => 2, 'name' => 'Medium'], ['priorityid' => 3, 'name' => 'High']]);
        $db->table('tbltickets')->where('ticketid', 50)->update(['priority' => 3, 'department' => 2]);
        $db->table('tbldepartments')->insert([
            ['departmentid' => 1, 'name' => 'Billing', 'email' => 'billing@example.test', 'hidefromclient' => 1, 'host' => 'mail.example.test', 'password' => 'legacy-encrypted', 'encryption' => 'tls', 'imap_username' => '', 'folder' => 'INBOX'],
            ['departmentid' => 2, 'name' => 'Repairs', 'email' => null, 'hidefromclient' => 0, 'host' => null, 'password' => null, 'encryption' => null, 'imap_username' => null, 'folder' => null],
        ]);
        $db->table('tblstaff_departments')->insert([['staffid' => 2, 'departmentid' => 2], ['staffid' => 99, 'departmentid' => 2]]);
        $db->table('tblticket_attachments')->insert([
            ['id' => 1, 'ticketid' => 50, 'replyid' => null, 'file_name' => 'leak.jpg', 'filetype' => 'image/jpeg', 'dateadded' => $when],
            ['id' => 2, 'ticketid' => 50, 'replyid' => null, 'file_name' => 'gone.jpg', 'filetype' => 'image/jpeg', 'dateadded' => $when],
        ]);
        File::ensureDirectoryExists($this->uploads.'/ticket_attachments/50');
        File::put($this->uploads.'/ticket_attachments/50/leak.jpg', 'jpeg-bytes');
        $db->table('tblticket_replies')->insert(['ticketid' => 50, 'contactid' => 0, 'message' => 'We will visit Monday', 'admin' => 2, 'date' => '2024-03-02 09:00:00']);
        $db->table('tblestimates')->insert(['id' => 60, 'clientid' => 10, 'number' => 7, 'prefix' => 'EST-', 'datecreated' => $when, 'date' => '2024-03-01', 'expirydate' => '2024-03-31', 'subtotal' => 1000, 'total_tax' => 70, 'total' => 1070, 'adjustment' => 0, 'addedfrom' => 1, 'hash' => 'esthash0123456789abcdef', 'status' => 4, 'invoiceid' => 70]);
        $db->table('tblinvoices')->insert(['id' => 70, 'clientid' => 10, 'number' => 12, 'prefix' => 'INV-', 'datecreated' => $when, 'date' => '2024-03-05', 'duedate' => '2024-04-05', 'subtotal' => 1000, 'total_tax' => 70, 'total' => 1070, 'adjustment' => 0, 'addedfrom' => 1, 'hash' => 'invhash0123456789abcdef', 'status' => 3]);
        $db->table('tblitemable')->insert([
            ['rel_id' => 60, 'rel_type' => 'estimate', 'description' => 'Shingles', 'qty' => 10, 'rate' => 80],
            ['rel_id' => 60, 'rel_type' => 'estimate', 'description' => 'Labour', 'qty' => 2.5, 'rate' => 80],
            ['rel_id' => 70, 'rel_type' => 'invoice', 'description' => 'Shingles', 'qty' => 10, 'rate' => 80],
            ['rel_id' => 70, 'rel_type' => 'invoice', 'description' => 'Labour', 'qty' => 2.5, 'rate' => 80],
        ]);
        $db->table('tblcreditnotes')->insert(['id' => 75, 'clientid' => 10, 'number' => 3, 'prefix' => 'CN-', 'datecreated' => $when, 'date' => '2024-03-10', 'subtotal' => 200, 'total_tax' => 0, 'total' => 200, 'adjustment' => 0, 'addedfrom' => 1, 'hash' => null, 'status' => 2]);
        $db->table('tblitemable')->insert(['rel_id' => 75, 'rel_type' => 'credit_note', 'description' => 'Goodwill credit', 'qty' => 1, 'rate' => 200]);
        $db->table('tblcredits')->insert(['id' => 1, 'invoice_id' => 70, 'credit_id' => 75, 'staff_id' => 1, 'date' => '2024-03-11', 'date_applied' => $when, 'amount' => 150]);
        $db->table('tblexpenses_categories')->insert([['id' => 1, 'name' => 'Building Materials'], ['id' => 2, 'name' => 'Insurance']]);
        $db->table('tbltaxes')->insert(['id' => 1, 'name' => 'Sales tax', 'taxrate' => 7]);
        $db->table('tblitem_tax')->insert([
            ['itemid' => 3, 'rel_id' => 70, 'rel_type' => 'invoice', 'taxrate' => 7, 'taxname' => 'Sales tax'],
            ['itemid' => 4, 'rel_id' => 70, 'rel_type' => 'invoice', 'taxrate' => 7, 'taxname' => 'Sales tax'],
        ]);
        $db->table('tbloptions')->insert([
            ['name' => 'invoice_prefix', 'value' => 'INV-'], ['name' => 'next_invoice_number', 'value' => '13'], ['name' => 'invoice_number_format', 'value' => '1'],
            ['name' => 'estimate_prefix', 'value' => 'EST-'], ['name' => 'next_estimate_number', 'value' => '8'], ['name' => 'estimate_number_format', 'value' => '2'],
            ['name' => 'number_padding_prefixes', 'value' => '6'], ['name' => 'unrelated', 'value' => 'x'],
            ['name' => 'companyname', 'value' => 'Smart Choice Roofing'], ['name' => 'invoice_company_address', 'value' => '12 Main St'],
            ['name' => 'invoice_company_city', 'value' => 'Austin'], ['name' => 'company_state', 'value' => 'TX'], ['name' => 'invoice_company_postal_code', 'value' => '73301'],
            ['name' => 'invoice_company_country_code', 'value' => 'US'], ['name' => 'invoice_company_phonenumber', 'value' => '512-555-0100'],
            ['name' => 'company_vat', 'value' => ''], ['name' => 'company_logo', 'value' => 'logo.png'],
            ['name' => 'allow_registration', 'value' => '1'],
        ]);
        File::ensureDirectoryExists($this->uploads.'/company');
        File::put($this->uploads.'/company/logo.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='));
        $db->table('tblexpenses')->insert([
            ['id' => 1, 'category' => 1, 'amount' => 100, 'tax' => 1, 'reference_no' => 'R-9', 'note' => 'Shingles', 'expense_name' => 'Home Depot run', 'clientid' => 10, 'project_id' => 0, 'billable' => 1, 'date' => '2024-03-02', 'addedfrom' => 2, 'dateadded' => $when],
            ['id' => 2, 'category' => 2, 'amount' => 50, 'tax' => null, 'reference_no' => null, 'note' => null, 'expense_name' => null, 'clientid' => 0, 'project_id' => 0, 'billable' => 0, 'date' => '2024-03-03', 'addedfrom' => 1, 'dateadded' => $when],
        ]);
        $db->table('tblinvoicepaymentrecords')->insert(['id' => 80, 'invoiceid' => 70, 'amount' => 500, 'paymentmode' => 'Bank Transfer', 'date' => '2024-03-06', 'daterecorded' => $when, 'transactionid' => 'TX-1']);
        $db->table('tblfiles')->insert([
            ['id' => 90, 'rel_id' => 10, 'rel_type' => 'customer', 'file_name' => 'site-plan.pdf', 'visible_to_customer' => 1, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => $when],
            ['id' => 91, 'rel_id' => 10, 'rel_type' => 'customer', 'file_name' => 'missing.pdf', 'visible_to_customer' => 1, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => $when],
            ['id' => 92, 'rel_id' => 60, 'rel_type' => 'estimate', 'file_name' => 'quote.pdf', 'visible_to_customer' => 1, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => $when],
            ['id' => 93, 'rel_id' => 2, 'rel_type' => 'expense', 'file_name' => 'receipt.jpg', 'visible_to_customer' => 0, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => $when],
            ['id' => 94, 'rel_id' => 1, 'rel_type' => 'contract', 'file_name' => 'scope.pdf', 'visible_to_customer' => 0, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => $when],
        ]);
        foreach (['estimates/60/quote.pdf' => '%PDF quote', 'expenses/2/receipt.jpg' => 'jpeg', 'contracts/1/scope.pdf' => '%PDF scope'] as $path => $bytes) {
            File::ensureDirectoryExists(dirname($this->uploads.'/'.$path));
            File::put($this->uploads.'/'.$path, $bytes);
        }
        $db->table('tblcontracts')->insert([
            ['id' => 1, 'subject' => 'Roof agreement', 'content' => '<p>Scope of <b>work</b></p><p>Terms</p>', 'client' => 10, 'datestart' => '2024-03-01', 'dateend' => '2024-09-01', 'addedfrom' => 1, 'dateadded' => $when, 'contract_value' => 9000, 'hash' => 'conhash0123456789abcdef', 'signed' => 1, 'signature' => 'signature.png', 'acceptance_firstname' => 'Hana', 'acceptance_lastname' => 'Harbor', 'acceptance_email' => 'hana@example.test', 'acceptance_date' => $when, 'acceptance_ip' => '203.0.113.9', 'trash' => 0],
            ['id' => 2, 'subject' => 'Old draft', 'content' => 'x', 'client' => 10, 'datestart' => null, 'dateend' => null, 'addedfrom' => 1, 'dateadded' => $when, 'contract_value' => 0, 'hash' => 'conhash2', 'signed' => 0, 'signature' => null, 'acceptance_firstname' => null, 'acceptance_lastname' => null, 'acceptance_email' => null, 'acceptance_date' => null, 'acceptance_ip' => null, 'trash' => 1],
        ]);
        $db->table('tblproposals')->insert(['id' => 3, 'subject' => 'Gutter proposal', 'content' => '<p>Offer</p>{proposal_items}', 'addedfrom' => 2, 'datecreated' => $when, 'total' => 450, 'open_till' => '2030-01-01', 'rel_id' => 5, 'rel_type' => 'lead', 'hash' => 'prohash0123456789abcdef', 'status' => 4]);
        $db->table('tblitemable')->insert(['rel_id' => 3, 'rel_type' => 'proposal', 'description' => 'Gutters', 'qty' => 3, 'rate' => 150]);
        $db->table('tblcontract_comments')->insert([
            ['id' => 1, 'content' => '<p>Signed copy attached</p>', 'contract_id' => 1, 'staffid' => 1, 'dateadded' => $when],
            ['id' => 2, 'content' => 'Thanks!', 'contract_id' => 1, 'staffid' => 0, 'dateadded' => $when],
            ['id' => 3, 'content' => 'On the trashed one', 'contract_id' => 2, 'staffid' => 1, 'dateadded' => $when],
        ]);
        $db->table('tblproposal_comments')->insert(['id' => 1, 'content' => 'Price holds until spring', 'proposalid' => 3, 'staffid' => 77, 'dateadded' => $when]);
        $db->table('tblsmartsource_subcontractors')->insert([
            ['id' => 4, 'company' => 'Ace Roofing LLC', 'contact_name' => 'Al Ace', 'email' => 'AL@ACE.TEST', 'phone' => '555-0300', 'trade' => 'Roofing', 'license_number' => 'CCC123', 'insurance_expiration' => '2030-06-30', 'address' => '9 Dock Rd', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33602', 'status' => 'approved', 'notes' => '<p>Good crew</p>', 'created_by' => 2, 'datecreated' => $when, 'dbpr_link' => 'https://dbpr.example/ccc123', 'category' => null, 'portal_enabled' => 1],
            ['id' => 5, 'company' => 'Bad Paint', 'contact_name' => null, 'email' => null, 'phone' => null, 'trade' => 'Painting', 'license_number' => null, 'insurance_expiration' => null, 'address' => null, 'city' => null, 'state' => null, 'zip' => null, 'status' => 'rejected', 'notes' => null, 'created_by' => null, 'datecreated' => $when, 'dbpr_link' => null, 'category' => null, 'portal_enabled' => 0],
        ]);
        $db->table('tblsmartsource_subcontractor_files')->insert([
            ['id' => 1, 'rel_id' => 4, 'rel_type' => 'subcontractor', 'file_name' => 'coi_1.pdf', 'staffid' => 1, 'dateadded' => $when, 'original_file_name' => 'Ace COI 2030.pdf'],
            ['id' => 2, 'rel_id' => 4, 'rel_type' => 'subcontractor', 'file_name' => 'gone.pdf', 'staffid' => 1, 'dateadded' => $when, 'original_file_name' => null],
        ]);
        File::ensureDirectoryExists($this->uploads.'/smartsource_subcontractors/4');
        File::put($this->uploads.'/smartsource_subcontractors/4/coi_1.pdf', '%PDF-1.4 coi');
        $image = imagecreatetruecolor(300, 100);
        imagefill($image, 0, 0, imagecolorallocate($image, 255, 255, 255));
        imageline($image, 10, 80, 290, 20, imagecolorallocate($image, 0, 0, 0));
        ob_start();
        imagepng($image);
        $drawn = 'data:image/png;base64,'.base64_encode((string) ob_get_clean());
        $db->table('tblsmartsource_subcontractor_project_links')->insert([
            ['id' => 1, 'subcontractor_id' => 4, 'project_id' => 30, 'trade' => 'Roofing', 'scope' => '<p>Tear-off and <b>new shingles</b></p>', 'created_by' => 2, 'datecreated' => $when],
            ['id' => 2, 'subcontractor_id' => 4, 'project_id' => 999, 'trade' => null, 'scope' => null, 'created_by' => null, 'datecreated' => $when],
        ]);
        $db->table('tblsmartsource_subcontractor_templates')->insert(['id' => 2, 'name' => 'Roofing subcontract', 'content' => '<p>{vendor_name} will do the roof.</p>', 'datecreated' => $when]);
        $db->table('tblsmartsource_subcontractor_contracts')->insert([
            ['id' => 1, 'subject' => 'Ghost', 'subcontractor_id' => 0, 'project_id' => null, 'contract_value' => 0, 'start_date' => null, 'status' => 'draft', 'public_token' => null, 'content' => null, 'template_id' => null, 'is_trash' => 0, 'subcontractor_signature' => null, 'subcontractor_signed_at' => null, 'acceptance_firstname' => null, 'acceptance_lastname' => null, 'datecreated' => $when],
            ['id' => 2, 'subject' => 'Harbor roof labor', 'subcontractor_id' => 4, 'project_id' => 30, 'contract_value' => 12500.5, 'start_date' => '2026-11-01', 'status' => 'Signed', 'public_token' => 'abcdefghijABCDEFGHIJ0123456789abcdefghij', 'content' => '<p>Tear off and replace.</p>', 'template_id' => 2, 'is_trash' => 0, 'subcontractor_signature' => $drawn, 'subcontractor_signed_at' => '2026-11-02 10:00:00', 'acceptance_firstname' => 'Al', 'acceptance_lastname' => 'Ace', 'datecreated' => $when],
            ['id' => 3, 'subject' => 'Old trashed one', 'subcontractor_id' => 4, 'project_id' => null, 'contract_value' => 0, 'start_date' => null, 'status' => 'sent', 'public_token' => null, 'content' => 'x', 'template_id' => null, 'is_trash' => 1, 'subcontractor_signature' => null, 'subcontractor_signed_at' => null, 'acceptance_firstname' => null, 'acceptance_lastname' => null, 'datecreated' => $when],
        ]);
        $db->table('tblsuppliers')->insert(['id' => 7, 'supplier_name' => 'ABC Supply', 'website' => 'https://abc.example', 'phone' => '555-0400', 'email' => null, 'trade' => 'Roofing materials', 'supplier_type' => 'Distributor', 'short_description' => 'Shingles and underlayment', 'notes' => null, 'staff_id' => 1, 'created_date' => $when]);
        $db->table('tblpurchasing_hub_vendors')->insert(['id' => 3, 'vendor_name' => 'Dumpsters R Us', 'contact_name' => 'Dee', 'email' => 'dee@dump.test', 'phone' => null, 'trade' => 'Waste', 'status' => 'active', 'insurance_status' => 'On file', 'address' => null, 'notes' => null, 'is_active' => 1, 'created_by' => 1, 'datecreated' => $when]);
        $db->table('tblpurchasing_hub_orders')->insert([
            ['id' => 1, 'order_number' => 'PO-0001', 'vendor_id' => 3, 'project_name' => 'Harbor roof haul-away', 'order_date' => '2024-03-04', 'expected_date' => '2024-03-08', 'status' => 'Received', 'subtotal' => 412.5, 'tax_total' => 28.88, 'total' => 441.38, 'notes' => null, 'created_by' => 2, 'datecreated' => $when, 'updated_at' => $when, 'shipping_address' => '1 Main St', 'sent_to' => null, 'sent_at' => $when, 'project_id' => 30, 'client_name' => 'Harbor Homes', 'invoice_number' => null, 'receipt_confirmed' => 1, 'receipt_confirmed_at' => '2024-03-08 10:00:00'],
            ['id' => 2, 'order_number' => null, 'vendor_id' => 99, 'project_name' => null, 'order_date' => null, 'expected_date' => null, 'status' => 'draft', 'subtotal' => 0, 'tax_total' => 0, 'total' => 0, 'notes' => null, 'created_by' => null, 'datecreated' => $when, 'updated_at' => null, 'shipping_address' => null, 'sent_to' => null, 'sent_at' => null, 'project_id' => null, 'client_name' => null, 'invoice_number' => null, 'receipt_confirmed' => 0, 'receipt_confirmed_at' => null],
            ['id' => 3, 'order_number' => 'PO-0003', 'vendor_id' => 98, 'project_name' => 'Second haul', 'order_date' => null, 'expected_date' => null, 'status' => 'Sent', 'subtotal' => 100, 'tax_total' => 0, 'total' => 100, 'notes' => null, 'created_by' => null, 'datecreated' => $when, 'updated_at' => null, 'shipping_address' => null, 'sent_to' => 'Dee@Dump.test', 'sent_at' => $when, 'project_id' => null, 'client_name' => null, 'invoice_number' => null, 'receipt_confirmed' => 0, 'receipt_confirmed_at' => null],
        ]);
        $db->table('tblpurchasing_hub_items')->insert([
            ['id' => 1, 'item_code' => 'SH-30', 'item_name' => 'Architectural shingles', 'sku' => null, 'description' => '<p>30-year, per bundle</p>', 'category' => 'Roofing', 'sub_category' => 'Shingles', 'unit_name' => 'bundle', 'purchase_price' => 38.5, 'sales_rate' => 55, 'is_active' => 1, 'created_by' => 2, 'datecreated' => $when],
            ['id' => 2, 'item_code' => null, 'item_name' => 'Old felt', 'sku' => 'FELT-15', 'description' => null, 'category' => null, 'sub_category' => null, 'unit_name' => null, 'purchase_price' => 0, 'sales_rate' => 0, 'is_active' => 0, 'created_by' => null, 'datecreated' => $when],
        ]);
        $db->table('tblpurchasing_hub_quotes')->insert([
            ['id' => 1, 'quote_number' => 'Q-100', 'vendor_id' => 3, 'project_name' => 'Harbor Roof', 'quote_date' => '2024-02-20', 'status' => 'Approved', 'amount' => 480, 'notes' => 'Two pulls', 'created_by' => 2, 'datecreated' => $when],
            ['id' => 2, 'quote_number' => null, 'vendor_id' => 97, 'project_name' => null, 'quote_date' => null, 'status' => 'pending', 'amount' => 1, 'notes' => null, 'created_by' => null, 'datecreated' => $when],
        ]);
        $db->table('tblpurchasing_hub_bills')->insert([
            ['id' => 1, 'bill_number' => 'D-5521', 'vendor_id' => 3, 'project_name' => 'Somewhere else', 'bill_date' => '2024-03-09', 'due_date' => '2024-04-08', 'status' => 'open', 'amount' => 441.38, 'amount_paid' => 200, 'notes' => null, 'created_by' => 2, 'datecreated' => $when, 'updated_at' => null, 'payment_status' => 'partial', 'paid_at' => '2024-03-20 09:00:00'],
            ['id' => 2, 'bill_number' => 'D-5522', 'vendor_id' => 3, 'project_name' => null, 'bill_date' => '2024-03-10', 'due_date' => null, 'status' => 'Void', 'amount' => 50, 'amount_paid' => 0, 'notes' => null, 'created_by' => null, 'datecreated' => $when, 'updated_at' => $when, 'payment_status' => 'unpaid', 'paid_at' => null],
        ]);
        $db->table('tblpurchasing_hub_document_items')->insert([
            ['document_type' => 'order', 'document_id' => 1, 'item_code' => null, 'sku' => null, 'description' => '20 yd dumpster', 'unit' => 'ea', 'quantity' => 1, 'unit_price' => 350, 'line_total' => 350, 'sort_order' => 1],
            ['document_type' => 'order', 'document_id' => 1, 'item_code' => null, 'sku' => null, 'description' => 'Overweight', 'unit' => 'ton', 'quantity' => 1.25, 'unit_price' => 50, 'line_total' => 62.5, 'sort_order' => 2],
            ['document_type' => 'quote', 'document_id' => 1, 'item_code' => null, 'sku' => null, 'description' => 'Not an order line', 'unit' => null, 'quantity' => 1, 'unit_price' => 1, 'line_total' => 1, 'sort_order' => 1],
        ]);
        $pad = imagecreatetruecolor(200, 80);
        imageline($pad, 5, 40, 195, 45, imagecolorallocate($pad, 255, 255, 255));
        ob_start();
        imagepng($pad);
        $padPng = (string) ob_get_clean();
        $db->table('tblproject_signatures')->insert(['id' => 1, 'project_id' => 30, 'signed_by_staff_id' => null, 'signed_by_contact_id' => 20, 'signed_name' => 'Hana Harbor', 'notes' => 'Roof complete', 'signature_path' => null, 'signature_blob' => $padPng, 'created_at' => $when]);
        $db->table('tbltask_signature_signers')->insert([
            ['id' => 1, 'task_id' => 40, 'signer_type' => 'staff', 'signer_id' => 2, 'required' => 1, 'signed_at' => $when, 'signature' => 'data:image/png;base64,'.base64_encode($padPng), 'ip_address' => '198.51.100.7'],
            ['id' => 2, 'task_id' => 40, 'signer_type' => 'contact', 'signer_id' => 20, 'required' => 1, 'signed_at' => null, 'signature' => null, 'ip_address' => null],
        ]);
        $db->table('tblhrp_employees_value')->insert([
            ['staff_id' => 2, 'month' => '2024-01-01', 'job_title' => 'Helper', 'income_tax_number' => null, 'residential_address' => null, 'income_tax_rate' => null, 'probationary_effective' => null, 'probationary_expiration' => null, 'primary_effective' => null, 'primary_expiration' => null, 'bank_name' => null, 'account_number' => null, 'social_security_no' => null],
            ['staff_id' => 2, 'month' => '2024-03-01', 'job_title' => 'Crew lead', 'income_tax_number' => 'TIN-1', 'residential_address' => '5 Bay St', 'income_tax_rate' => '10%', 'probationary_effective' => null, 'probationary_expiration' => null, 'primary_effective' => '2023-06-01', 'primary_expiration' => null, 'bank_name' => 'Harbor Bank', 'account_number' => '000987654321', 'social_security_no' => '987-65-4321'],
            ['staff_id' => 99, 'month' => '2024-03-01', 'job_title' => 'Ghost', 'income_tax_number' => null, 'residential_address' => null, 'income_tax_rate' => null, 'probationary_effective' => null, 'probationary_expiration' => null, 'primary_effective' => null, 'primary_expiration' => null, 'bank_name' => null, 'account_number' => null, 'social_security_no' => null],
        ]);
        $db->table('tblemployees_tracker_assignments')->insert(['id' => 1, 'project_id' => 30, 'staff_id' => 2, 'service_type' => 'Roof inspection', 'job_notes' => 'Bring ladder', 'scheduled_start' => '2030-05-01 09:00:00', 'enabled' => 1, 'notify_client' => 1, 'last_eta_minutes' => 25, 'last_eta_text' => '25 mins', 'last_notified_at' => '2030-05-01 08:30:00', 'created_at' => $when]);
        $image = imagecreatetruecolor(60, 20);
        ob_start();
        imagepng($image);
        File::ensureDirectoryExists($this->uploads.'/contracts/1');
        File::put($this->uploads.'/contracts/1/signature.png', (string) ob_get_clean());
    }

    private function import(array $options = []): void
    {
        $this->artisan('crm:import-legacy', ['--uploads' => $this->uploads] + $options)->assertSuccessful();
    }

    public function test_it_imports_the_legacy_crm_and_is_safe_to_repeat(): void
    {
        $this->import();
        $this->import();

        $owner = User::where('email', 'owner@example.test')->firstOrFail();
        $crew = User::where('email', 'crew@example.test')->firstOrFail();
        $this->assertSame('admin', $owner->role->value);
        $this->assertSame(['leads.view_all', 'sales.manage'], $crew->permissions);
        $this->assertNotNull(User::where('email', 'gone@example.test')->value('disabled_at'));
        // Global "view" on sales becomes read-only sales access; with a manage grant it adds nothing.
        $this->assertSame(['sales.view', 'knowledge_base.view'], User::where('email', 'gone@example.test')->sole()->permissions);
        $this->assertSame(4, User::whereIn('role', ['admin', 'staff'])->count());
        // Languages: staff keep theirs, contacts read in their customer's language.
        $this->assertSame(['en', 'es'], [$owner->locale, $crew->locale]);
        $this->assertSame('es', User::where('email', 'hana@example.test')->value('locale'));
        // Once someone has signed in here, the language is theirs to choose.
        User::where('email', 'hana@example.test')->update(['legacy_password_hash' => null, 'locale' => 'en']);
        $this->import();
        $this->assertSame('en', User::where('email', 'hana@example.test')->value('locale'));
        // No valid email, or an email that a staff member already has: imported without sign-in.
        $nell = User::where('name', 'Nell Noemail')->firstOrFail();
        $this->assertNull($nell->email);
        $this->assertNotNull($nell->disabled_at);
        $codyContact = User::where('name', 'Cody AsContact')->sole();
        $this->assertSame(['customer', null], [$codyContact->role->value, $codyContact->email]);
        $this->assertNotNull($codyContact->portal_access_disabled_at);
        $this->assertSame('staff', User::where('email', 'crew@example.test')->sole()->role->value);

        $hana = User::where('email', 'hana@example.test')->firstOrFail();
        $this->assertSame(['projects', 'invoices', 'estimates', 'support'], $hana->portal_permissions);
        $this->assertSame(['projects'], User::where('email', 'sid@example.test')->firstOrFail()->portal_permissions);

        $account = DB::table('customer_accounts')->where('name', 'Harbor Homes')->first();
        $this->assertSame("1 Main St\nTampa, FL 33601", $account->billing_address);
        $lead = DB::table('leads')->where('name', 'Lena Lead')->first();
        $this->assertSame($lead->id, $account->source_lead_id);
        $this->assertSame('site_visit', $lead->status);
        $this->assertSame('facebook', $lead->source);
        $this->assertSame('Needs a roof', $lead->description);
        $this->assertSame(1250050, (int) $lead->value_cents);
        $this->assertSame(2, DB::table('lead_assignments')->where('lead_id', $lead->id)->count());
        $this->assertSame(1, DB::table('record_notes')->where(['subject_type' => 'lead', 'subject_id' => $lead->id])->count());
        $form = LeadForm::query()->where('form_key', 'a1b2c3d4e5f60718293a4b5c6d7e8f90')->sole();
        $this->assertSame($form->id, (int) $lead->lead_form_id);
        $this->assertSame(['Roof quote', 'referral', 'new', 'Get a quote', 'Thanks!', false], [$form->name, $form->source, $form->status, $form->submit_label, $form->success_message, $form->allow_duplicates]);
        $this->assertSame([['name' => 'phone', 'required' => true], ['name' => 'description', 'required' => false]], $form->fields);
        $this->assertNotNull($form->assigned_to);

        $this->assertSame([['Bathroom estimate', 'project_task', 90], ['Calls', 'other', null]],
            DB::table('work_log_entries')->orderBy('id')->get()->map(fn ($e) => [$e->title, $e->category, $e->minutes === null ? null : (int) $e->minutes])->all());
        $leave = TimeOffRequest::with('recipients')->orderBy('starts_at')->get();
        $this->assertSame([['medical', 'approved', 'Olive Owner'], ['other', 'pending', null]], $leave->map(fn ($r) => [$r->leave_type, $r->status, $r->reviewer?->name])->all());
        // Eastern 1 PM is 18:00 UTC in November; the comment and the unknown type are kept in the reason.
        $this->assertSame('2026-11-20 18:00', $leave[0]->starts_at->format('Y-m-d H:i'));
        $this->assertSame("Doctor\n\nComment from Olive Owner: Get well", $leave[0]->reason);
        $this->assertStringStartsWith('Type in the old CRM: jury duty', $leave[1]->reason);
        $this->assertSame(['olive owner'], $leave[0]->recipients->map(fn ($u) => strtolower($u->name))->all());
        $harbor = CustomerAccount::where('name', 'Harbor Homes')->firstOrFail();
        // Same-named legacy groups merge; memberships of missing customers and managers who aren't imported are skipped.
        $this->assertSame(['Roofing', 'VIP'], $harbor->groups()->pluck('name')->all());
        $this->assertSame(2, DB::table('customer_groups')->count());
        $this->assertSame(['crew@example.test'], $harbor->managers()->pluck('email')->all());
        $project = DB::table('projects')->where('name', 'Harbor Roof')->first();
        $this->assertSame(1, (int) $project->permit_required);
        $this->assertSame('2024-03-04', substr((string) $project->starts_on, 0, 10));
        // The scope keeps its lines and isn't cut at 1,000 characters like other custom fields.
        $this->assertStringStartsWith("Day 1: Tear off\nStrip shingles.", $project->scope_of_work);
        $this->assertStringEndsWith("\nDay 2: Dry in & underlayment", $project->scope_of_work);
        $this->assertSame([[1, 'Extra decking', 125050, 'approved', 'Signed 3/9'], [2, 'Paint trim', -10000, 'draft', null]],
            DB::table('project_change_orders')->where('project_id', $project->id)->orderBy('number')->get()->map(fn ($o) => [(int) $o->number, $o->title, (int) $o->amount_cents, $o->status, $o->approval_reference])->all());
        $this->assertSame([['Roofing', 'R-77', 'issued', '2024-03-05'], ['Electrical', null, 'final_passed', null]],
            DB::table('project_permits')->where('project_id', $project->id)->orderBy('id')->get()->map(fn ($p) => [$p->permit_type, $p->permit_number, $p->stage, $p->issued_on])->all());
        $this->assertSame('in_progress', $project->status);
        // Project tasks and standalone to-dos; the task on a missing project is skipped.
        $this->assertSame(4, DB::table('tasks')->count());
        $this->assertNull(DB::table('tasks')->where('name', 'Loose task')->value('project_id'));
        $call = DB::table('tasks')->where('name', 'Call Harbor')->first();
        $this->assertSame([null, $account->id, $crew->id, 0], [$call->project_id, $call->customer_account_id, $call->created_by, (int) $call->client_visible]);
        $this->assertSame(1, DB::table('task_assignments')->where('task_id', $call->id)->count());
        $this->assertSame([2, 'week', 10, 3, '2026-12-14'], [(int) $call->repeat_every, $call->repeat_unit, (int) $call->repeat_cycles, (int) $call->repeat_count, substr((string) $call->next_repeat_on, 0, 10)], 'repeat rule comes along');
        $this->assertSame((int) $call->id, (int) DB::table('tasks')->where('name', 'Order shingles')->value('recurring_parent_id'));
        $this->assertSame([$crew->id], DB::table('task_followers')->where('task_id', $call->id)->pluck('user_id')->map(fn ($id) => (int) $id)->all(), 'only followers who were imported');
        $chase = DB::table('tasks')->where('name', 'Chase payment')->first();
        $this->assertSame($account->id, $chase->customer_account_id);
        $this->assertStringContainsString('invoice #70', $chase->description);
        $this->assertSame(1, DB::table('project_members')->where('project_id', $project->id)->count());

        $ticket = DB::table('support_tickets')->first();
        $repairs = DB::table('support_departments')->where('name', 'Repairs')->first();
        $this->assertSame((int) $repairs->id, (int) $ticket->support_department_id);
        $this->assertTrue((bool) DB::table('support_departments')->where('name', 'Billing')->value('hidden_from_customers'));
        $billing = DB::table('support_departments')->where('name', 'Billing')->first();
        $this->assertSame(['mail.example.test', 'starttls', 'billing@example.test', null, 0], [$billing->imap_host, $billing->imap_encryption, $billing->imap_username, $billing->imap_password, (int) $billing->mail_enabled], 'mailbox comes along switched off, without the password');
        $this->assertNull($repairs->imap_host);
        $this->assertSame(1, DB::table('support_department_user')->where('support_department_id', $repairs->id)->count(), 'only staff who were imported');
        $this->assertSame('awaiting_customer', $ticket->status);
        $this->assertSame(2, DB::table('support_replies')->where('support_ticket_id', $ticket->id)->count());

        $invoice = DB::table('sales_documents')->where('kind', 'invoice')->first();
        $estimate = DB::table('sales_documents')->where('kind', 'estimate')->first();
        $this->assertSame('INV-000012', $invoice->number);
        $this->assertSame('Invoice INV-000012', $invoice->title);
        // Customer sign-up was on in the old CRM, so the add-on starts installed; once an admin removes it, it stays off.
        $this->assertNotNull(DB::table('module_installations')->where('module_key', 'customer-signup')->value('installed_at'));
        DB::table('module_installations')->where('module_key', 'customer-signup')->update(['installed_at' => null]);
        $this->import();
        $this->assertNull(DB::table('module_installations')->where('module_key', 'customer-signup')->value('installed_at'));
        $this->assertSame('invhash0123456789abcdef', $invoice->public_hash);
        $this->assertSame(107000, (int) $invoice->total_cents);
        $this->assertSame(65000, (int) $invoice->paid_cents, '500.00 paid plus 150.00 of credit');
        // Line taxes come across, so the document-wide rate isn't used; the estimate had none and keeps its rate.
        $this->assertSame(0, (int) $invoice->tax_basis_points);
        $this->assertSame(700, (int) $estimate->tax_basis_points);
        $this->assertSame(7000, (int) $invoice->tax_cents);
        $this->assertSame($estimate->id, $invoice->source_document_id);
        $items = json_decode($invoice->items, true);
        ksort($items[1]); // MySQL JSON columns store keys in their own order.
        $this->assertSame(['description' => 'Labour', 'quantity' => 2.5, 'taxes' => [['name' => 'Sales tax', 'rate_milli' => 7000]], 'unit_cents' => 8000], $items[1]);
        $this->assertSame([['name' => 'Sales tax', 'rate_milli' => 7000, 'cents' => 7000]], SalesDocument::find($invoice->id)->taxBreakdown());
        // The estimate used the legacy year-based format.
        $this->assertSame('EST-2024/000007', $estimate->number);
        $this->assertSame([['Sales tax', 7000]], DB::table('tax_rates')->get(['name', 'rate_milli'])->map(fn ($row) => [$row->name, (int) $row->rate_milli])->all());
        $sequences = DB::table('document_number_sequences')->pluck('next_number', 'kind')->map(fn ($value) => (int) $value)->all();
        $this->assertSame(13, $sequences['invoice']);
        $this->assertSame(8, $sequences['estimate']);
        $this->assertSame('year_number', DB::table('document_number_sequences')->where('kind', 'estimate')->value('format'));
        $this->assertSame('bank_transfer', DB::table('sales_payments')->value('method'));
        $company = DB::table('company_profiles')->first();
        $this->assertSame('Smart Choice Roofing', $company->name);
        $this->assertSame("12 Main St\nAustin, TX 73301\nUS", $company->address);
        $this->assertSame('512-555-0100', $company->phone);
        $this->assertNull($company->tax_id);
        $this->assertSame('image/png', $company->logo_mime);

        $file = DB::table('customer_files')->where('name', 'site-plan.pdf')->first();
        $this->assertSame(4, DB::table('customer_files')->count());
        $this->assertTrue((bool) $file->customer_visible);
        Storage::disk('local')->assertExists('customer-files/'.$file->blob_id);

        $credit = DB::table('sales_documents')->where('kind', 'credit_note')->first();
        $this->assertSame('CN-000003', $credit->number);
        $this->assertSame(15000, (int) $credit->paid_cents);
        $this->assertSame(1, DB::table('sales_payments')->where('method', 'credit')->where('credit_note_id', $credit->id)->count());

        $this->assertSame(2, DB::table('expenses')->count());
        $materials = DB::table('expenses')->where('title', 'Home Depot run')->first();
        $this->assertSame('materials', $materials->category);
        $this->assertSame(10700, (int) $materials->amount_cents);
        $this->assertSame($account->id, $materials->customer_account_id);
        $this->assertTrue((bool) $materials->billable);
        $this->assertSame("Shingles\nReference: R-9", $materials->notes);
        $insurance = DB::table('expenses')->where('title', 'Insurance')->first();
        $this->assertSame('other', $insurance->category);
        $this->assertSame('Legacy category: Insurance', $insurance->notes);

        $this->assertSame(2, DB::table('agreements')->count(), 'the trashed contract is skipped');
        $contract = DB::table('agreements')->where('kind', 'contract')->first();
        $this->assertSame('accepted', $contract->status);
        $this->assertSame($account->id, $contract->customer_account_id);
        // The legacy layout is kept as formatted text, cleaned with SafeHtml::document.
        $this->assertSame('<p>Scope of <strong>work</strong></p><p>Terms</p>', $contract->content);
        $this->assertSame('html', $contract->content_format);
        $this->assertSame('Hana Harbor', $contract->signer_name);
        $this->assertStringStartsWith('data:image/png;base64,', $contract->signature);
        $this->assertSame(900000, (int) $contract->value_cents);
        $proposal = DB::table('agreements')->where('kind', 'proposal')->first();
        $this->assertSame('sent', $proposal->status);
        $this->assertSame($lead->id, $proposal->lead_id);
        $this->assertStringContainsString('- Gutters (3 × 150.00)', $proposal->content);
        $comments = DB::table('agreement_comments')->orderBy('id')->get();
        $this->assertSame(['Signed copy attached', 'Thanks!', 'Price holds until spring'], $comments->pluck('body')->all(), 'comments on skipped contracts are skipped');
        $this->assertSame([false, true, false], $comments->map(fn ($c): bool => (bool) $c->from_customer)->all());
        $this->assertNotNull($comments[0]->user_id);
        $this->assertNull($comments[1]->user_id);
        $this->assertSame('Former staff', $comments[2]->author_name);
        $this->assertSame($proposal->id, $comments[2]->agreement_id);

        // The legacy email links keep working.
        $this->getJson('/api/v1/public/agreements/contract/'.$contract->id.'/conhash0123456789abcdef')->assertOk()->assertJsonPath('data.status', 'accepted');
        $this->getJson('/api/v1/public/agreements/proposal/'.$proposal->id.'/prohash0123456789abcdef')->assertOk()->assertJsonPath('data.can_answer', true);

        // Subcontractors, suppliers and purchase orders.
        $ace = DB::table('vendors')->where('name', 'Ace Roofing LLC')->first();
        $this->assertSame('approved', $ace->application_status);
        $this->assertMatchesRegularExpression('/^[A-Za-z0-9]{40}$/', (string) $ace->portal_hash);
        $this->assertSame(['subcontractor', 'al@ace.test', 'CCC123', '2030-06-30', "9 Dock Rd\nTampa, FL 33602"], [$ace->type, $ace->email, $ace->license_number, substr((string) $ace->insurance_expires_on, 0, 10), $ace->address]);
        $this->assertStringContainsString('DBPR licence: https://dbpr.example/ccc123', $ace->notes);
        $this->assertFalse((bool) DB::table('vendors')->where('name', 'Bad Paint')->value('active'));
        $supplier = DB::table('vendors')->where('name', 'ABC Supply')->first();
        $this->assertSame(['supplier', 'https://abc.example'], [$supplier->type, $supplier->website]);
        $this->assertStringContainsString('Shingles and underlayment', $supplier->notes);
        $this->assertSame(5, DB::table('vendors')->count(), 'four legacy vendors plus one stand-in, once across both runs');
        $this->assertSame('Roofing subcontract', DB::table('vendor_contract_templates')->sole()->name);
        $onProject = DB::table('project_vendors')->sole();
        $this->assertSame([(int) $ace->id, 'Roofing', 'Tear-off and new shingles'], [(int) $onProject->vendor_id, $onProject->trade, $onProject->scope]);
        $subcontract = DB::table('vendor_contracts')->sole();
        $this->assertSame([(int) $ace->id, 'signed', 1250050, 'Al Ace', 'Tear off and replace.'], [(int) $subcontract->vendor_id, $subcontract->status, (int) $subcontract->value_cents, $subcontract->vendor_signer_name, $subcontract->body]);
        $this->assertStringStartsWith('data:image/png;base64,', $subcontract->vendor_signature);
        $this->getJson("/api/v1/public/vendor-contracts/{$subcontract->id}/abcdefghijABCDEFGHIJ0123456789abcdefghij")->assertOk()
            ->assertJsonPath('data.status', 'signed')->assertJsonPath('data.can_answer', false);
        $file = DB::table('vendor_files')->where('vendor_id', $ace->id)->sole();
        $this->assertSame('Ace COI 2030.pdf', $file->name);
        Storage::disk('local')->assertExists('vendor-files/'.$file->blob_id);
        // Orders whose vendor row is gone: matched by the address they were emailed to, else an inactive stand-in.
        $this->assertSame(3, DB::table('purchase_orders')->count());
        $dumpsters = DB::table('vendors')->where('name', 'Dumpsters R Us')->value('id');
        $this->assertSame($dumpsters, DB::table('purchase_orders')->where('number', 'PO-0003')->value('vendor_id'));
        $standIn = DB::table('vendors')->where('name', 'Vendor #99 (missing in the old CRM)')->sole();
        $this->assertSame([0, 'supplier'], [(int) $standIn->active, $standIn->type]);
        $this->assertSame($standIn->id, DB::table('purchase_orders')->where('title', 'Purchase order #2')->value('vendor_id'));
        $order = DB::table('purchase_orders')->where('number', 'PO-0001')->first();
        $this->assertSame(['PO-0001', 'received', '2024-03-08', 44138], [$order->number, $order->status, substr((string) $order->received_on, 0, 10), (int) $order->total_cents]);
        $this->assertSame(DB::table('projects')->where('name', 'Harbor Roof')->value('id'), $order->project_id);
        $this->assertSame(['20 yd dumpster', '1.25 ton Overweight', 'Tax'], array_column(json_decode($order->items, true), 'description'));
        // The legacy CRM stored Eastern time; 10:00 there is 15:00 UTC in winter.
        $this->assertSame('2024-03-08 15:00:00', substr((string) $order->receipt_confirmed_at, 0, 19));
        $this->assertSame('dee@dump.test', DB::table('purchase_orders')->where('number', 'PO-0003')->value('sent_to'));
        $shingles = DB::table('purchasing_items')->where('code', 'SH-30')->sole();
        $this->assertSame(['Architectural shingles', '30-year, per bundle', 'Roofing / Shingles', 'bundle', 3850, 1], [$shingles->name, $shingles->description, $shingles->category, $shingles->unit, (int) $shingles->cost_cents, (int) $shingles->active]);
        $this->assertSame(0, (int) DB::table('purchasing_items')->where('code', 'FELT-15')->value('active'));
        // Purchasing Hub quotes and bills; a paid amount becomes one payment.
        $quote = DB::table('vendor_quotes')->sole();
        $this->assertSame(['Q-100', 'accepted', 48000, $dumpsters, $order->project_id], [$quote->number, $quote->status, (int) $quote->amount_cents, $quote->vendor_id, $quote->project_id]);
        $this->assertStringContainsString('- 1 × Not an order line = $1.00', $quote->notes);
        $bill = DB::table('vendor_bills')->where('number', 'D-5521')->sole();
        $this->assertSame([44138, 20000, '2024-04-08', null, null], [(int) $bill->amount_cents, (int) $bill->paid_cents, substr((string) $bill->due_on, 0, 10), $bill->project_id, $bill->voided_at]);
        $payment = DB::table('vendor_bill_payments')->where('vendor_bill_id', $bill->id)->sole();
        $this->assertSame([20000, '2024-03-20'], [(int) $payment->amount_cents, substr((string) $payment->paid_on, 0, 10)]);
        $this->assertNotNull(DB::table('vendor_bills')->where('number', 'D-5522')->value('voided_at'));

        // Ticket priority and attachments.
        $ticket = DB::table('support_tickets')->where('subject', 'Leak')->sole();
        $this->assertSame('high', $ticket->priority);
        $attachment = DB::table('support_attachments')->where('support_ticket_id', $ticket->id)->sole();
        Storage::disk('local')->assertExists('support-attachments/'.$attachment->blob_id);

        // Project and task signatures.
        $signoffs = DB::table('project_signoffs')->orderBy('id')->get();
        $this->assertCount(2, $signoffs, 'the unsigned task signer is not a sign-off');
        $this->assertSame(['Hana Harbor', 'customer', 'Roof complete', null], [$signoffs[0]->signed_name, $signoffs[0]->signer_role, $signoffs[0]->notes, $signoffs[0]->task_id]);
        $this->assertSame(['staff', '198.51.100.7'], [$signoffs[1]->signer_role, $signoffs[1]->signer_ip]);
        $this->assertSame($crew->name, $signoffs[1]->signed_name);
        $this->assertStringStartsWith('data:image/png;base64,', $signoffs[1]->signature);

        // Payroll details (latest month, encrypted) and crew assignments.
        $record = EmployeeRecord::where('user_id', $crew->id)->sole();
        $this->assertSame(['Crew lead', '987-65-4321', '000987654321', '5 Bay St', '2023-06-01'], [$record->job_title, $record->tax_id, $record->bank_account, $record->address, $record->start_date->toDateString()]);
        $this->assertStringNotContainsString('987-65-4321', (string) DB::table('employee_records')->value('tax_id'));
        $this->assertStringContainsString('Income tax rate: 10%', $record->notes);
        $visit = DB::table('appointments')->where('title', 'Roof inspection')->sole();
        $this->assertSame(['scheduled', 1, 'Bring ladder', 'Roof inspection', 1], [$visit->status, (int) $visit->client_visible, $visit->notes, $visit->service_type, (int) $visit->notify_client]);
        $eta = DB::table('appointment_updates')->where('appointment_id', $visit->id)->sole();
        $this->assertSame(['on_the_way', 25, $crew->id], [$eta->kind, (int) $eta->eta_minutes, (int) $eta->user_id]);
        $this->assertTrue(DB::table('appointment_attendees')->where(['appointment_id' => $visit->id, 'user_id' => $crew->id])->exists());

        // Attachments on an estimate, an expense with no customer, and a contract.
        $quote = DB::table('customer_files')->where('name', 'quote.pdf')->first();
        $this->assertSame([$account->id, DB::table('sales_documents')->where('kind', 'estimate')->value('id'), 1], [$quote->customer_account_id, $quote->sales_document_id, (int) $quote->customer_visible]);
        $receipt = DB::table('customer_files')->where('name', 'receipt.jpg')->first();
        $this->assertSame([null, $insurance->id], [$receipt->customer_account_id, $receipt->expense_id]);
        $this->assertSame($contract->id, DB::table('customer_files')->where('name', 'scope.pdf')->value('agreement_id'));
        Storage::disk('local')->assertExists('customer-files/'.$receipt->blob_id);
        // Staff with sales access open them from the record.
        Sanctum::actingAs($crew);
        $this->getJson("/api/v1/records/expense/{$insurance->id}/files")->assertOk()->assertJsonPath('data.0.name', 'receipt.jpg');
        $this->get("/api/v1/records/expense/{$insurance->id}/files/{$receipt->id}")->assertOk();
        $this->get("/api/v1/records/agreement/{$contract->id}/files/{$receipt->id}")->assertNotFound();
    }

    public function test_it_imports_the_knowledge_base_and_keeps_its_public_links(): void
    {
        $this->import();
        $this->import();

        $faq = DB::table('knowledge_base_groups')->where('name', 'Frequently Asked Questions')->sole();
        $this->assertSame(['faq-s', '#ef4444', 2, 1], [$faq->slug, $faq->color, (int) $faq->position, (int) $faq->active]);
        $this->assertSame('Common questions', $faq->description);
        $admin = DB::table('knowledge_base_groups')->where('name', 'Administration')->sole();
        $this->assertSame([null, 0], [$admin->color, (int) $admin->active]);

        $this->assertSame(3, DB::table('knowledge_base_articles')->count(), 'the article without a group is skipped');
        $payment = DB::table('knowledge_base_articles')->where('slug', 'payment-methods')->sole();
        $this->assertSame('<p>We take <strong>cards</strong>.</p>', $payment->body);
        $this->assertSame([2, 3, '2024-03-01 15:00:00'], [(int) $payment->views, (int) $payment->position, (string) $payment->created_at]);
        $this->assertSame(1, (int) DB::table('knowledge_base_articles')->where('slug', 'contract-review')->value('views'));
        $this->assertTrue((bool) DB::table('knowledge_base_articles')->where('slug', 'company-email-list')->value('staff_only'));

        // The legacy public link works without signing in; staff-only articles and hidden groups stay private.
        $this->getJson('/api/v1/public/knowledge-base/articles/payment-methods')->assertOk()->assertJsonPath('data.group.slug', 'faq-s');
        $this->getJson('/api/v1/public/knowledge-base/articles/company-email-list')->assertNotFound();
        $this->getJson('/api/v1/public/knowledge-base')->assertOk()->assertJsonCount(1, 'data.groups')->assertJsonPath('data.groups.0.articles.0.slug', 'contract-review');
    }

    public function test_it_imports_announcements_and_who_dismissed_them(): void
    {
        $this->import();
        $this->import();

        $team = DB::table('announcements')->where('name', 'All team members')->sole();
        $this->assertSame('<p>Meeting at 9.</p><p><a href="https://meet.example.test/x" rel="noopener noreferrer nofollow" target="_blank">Join</a></p>', $team->message);
        $this->assertSame([1, 0, 1, 'Olive Owner', '2024-03-01 15:00:00'], [(int) $team->show_to_staff, (int) $team->show_to_customers, (int) $team->show_author, $team->author_name, (string) $team->created_at]);
        $this->assertSame(2, DB::table('announcements')->count());
        $this->assertSame(2, DB::table('announcement_dismissals')->count(), 'duplicates and unknown announcements are dropped');

        Sanctum::actingAs(User::where('email', 'crew@example.test')->sole());
        $this->getJson('/api/v1/announcements')->assertOk()->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.dismissed', true)->assertJsonPath('data.0.author', 'Olive Owner');
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs(User::where('email', 'hana@example.test')->sole());
        $this->getJson('/api/v1/announcements?unread=1')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/announcements')->assertOk()->assertJsonPath('data.0.name', 'Holiday hours')->assertJsonPath('data.0.author', null);
    }

    public function test_it_imports_training_manuals_with_their_readers(): void
    {
        $this->import();
        $this->import();

        $this->assertSame(3, DB::table('training_books')->count());
        $this->assertSame(['Canvassing', 'Preparing your home', 'Server'], DB::table('training_articles')->orderBy('title')->pluck('title')->all(), 'mind maps and orphans are skipped');
        $canvassing = DB::table('training_articles')->where('title', 'Canvassing')->sole();
        $this->assertSame(['<p>Knock twice</p><p><a href="https://media.example.test/knock.mp4" rel="noopener noreferrer nofollow" target="_blank">Watch the video</a></p>', 4], [$canvassing->body, (int) $canvassing->views]);
        // Images from the old CRM are copied into the new one; others stay where they are.
        $image = DB::table('content_images')->sole();
        $server = DB::table('training_articles')->where('title', 'Server')->value('body');
        $this->assertStringContainsString('<img src="/content-images/'.$image->hash.'" alt="Diagram"', $server);
        $this->assertStringContainsString('src="https://cdn.example.test/x.png"', $server);
        $this->assertStringNotContainsString('crm.justsmartchoice.com', $server);
        $this->assertStringNotContainsString('missing.png', $server, 'a relative src that could not be copied is dropped by the cleaner');
        $this->assertStringContainsString('/content-images/'.$image->hash, DB::table('knowledge_base_articles')->where('slug', 'contract-review')->value('body'));
        $this->assertSame('image/png', $image->mime);
        $this->get('/api/v1/public/content-images/'.$image->hash)->assertOk()->assertHeader('Content-Type', 'image/png');
        $this->get('/api/v1/public/content-images/'.str_repeat('a', 40))->assertNotFound();
        $crew = User::where('email', 'crew@example.test')->sole();
        $this->assertNotContains(Permissions::TRAINING_MANAGE, $crew->permissions, 'view rights give no manage grant');
        $this->assertSame(1, DB::table('training_book_members')->count(), 'repeat imports add no duplicates');

        Sanctum::actingAs($crew);
        $this->getJson('/api/v1/training')->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.0.name', 'Sales academy');
        $server = DB::table('training_articles')->where('title', 'Server')->value('id');
        $this->getJson("/api/v1/training/articles/{$server}")->assertNotFound();
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs(User::where('email', 'hana@example.test')->sole());
        $this->getJson('/api/v1/training')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Your project')->assertJsonPath('data.0.articles_count', 1);
    }

    public function test_it_imports_team_chat_with_files_and_read_marks(): void
    {
        Storage::fake('local');
        File::ensureDirectoryExists($this->uploads.'/prchat');
        File::copy($this->uploads.'/company/logo.png', $this->uploads.'/prchat/pasted-image-1.png');
        $this->import();

        $owner = User::where('email', 'owner@example.test')->sole();
        $crew = User::where('email', 'crew@example.test')->sole();
        $direct = DB::table('chat_rooms')->where('direct_key', min($owner->id, $crew->id).'-'.max($owner->id, $crew->id))->sole();
        $messages = DB::table('chat_messages')->where('chat_room_id', $direct->id)->orderBy('id')->get();
        $this->assertSame(["Don't forget the <b>permit</b> & keys", null, 'File from the old chat, not imported: lost.pdf'], $messages->pluck('body')->all());
        $this->assertSame(['❤️' => [$crew->id]], json_decode($messages[0]->reactions, true));
        $this->assertSame('pasted-image-1.png', $messages[1]->file_name);
        Storage::disk('local')->assertExists('chat-files/'.$messages[1]->blob_id);

        // A second run adds nothing and leaves edits made here alone.
        DB::table('chat_messages')->where('id', $messages[0]->id)->update(['body' => 'Edited here']);
        DB::table('chat_rooms')->where('name', 'Marketing Team')->update(['name' => 'Marketing']);
        $this->import();
        $this->assertSame([4, 2, 4], [DB::table('chat_messages')->count(), DB::table('chat_rooms')->count(), DB::table('chat_members')->count()]);
        $this->assertSame('Edited here', DB::table('chat_messages')->where('id', $messages[0]->id)->value('body'));

        Sanctum::actingAs($owner);
        $rooms = collect($this->getJson('/api/v1/chat/rooms')->assertOk()->json('data'))->keyBy('kind');
        $this->assertSame(['Marketing', 0], [$rooms['group']['name'], $rooms['group']['unread']]);
        $this->assertSame(1, $rooms['direct']['unread'], 'the message the owner never opened stays unread');
    }

    /** Tables only this test needs, so the others show that a copy without them still imports. */
    private function legacyWorkHistory(): void
    {
        $s = Schema::connection('legacy');
        $db = DB::connection('legacy');
        $make = function (string $table, array $columns, array $rows) use ($s, $db): void {
            $s->create('tbl'.$table, function (Blueprint $t) use ($columns): void {
                $t->increments('id');
                foreach ($columns as $column) {
                    $t->text($column)->nullable();
                }
            });
            foreach ($rows as $row) {
                $db->table('tbl'.$table)->insert($row);
            }
        };
        $summer = '2024-07-01 22:30:00';
        $make('project_files', ['project_id', 'file_name', 'original_file_name', 'subject', 'description', 'dateadded', 'visible_to_customer', 'staffid', 'contact_id', 'external'], [
            ['id' => 1, 'project_id' => 30, 'file_name' => 'aa11.png', 'original_file_name' => 'Kitchen before.png', 'subject' => 'Kitchen before.png', 'dateadded' => $summer, 'visible_to_customer' => 1, 'staffid' => 2, 'contact_id' => 0],
            ['id' => 2, 'project_id' => 30, 'file_name' => 'bb22.pdf', 'original_file_name' => 'Roof plan.pdf', 'dateadded' => $summer, 'visible_to_customer' => 0, 'staffid' => 2, 'contact_id' => 0],
            ['id' => 3, 'project_id' => 30, 'file_name' => 'lost.pdf', 'dateadded' => $summer, 'visible_to_customer' => 0, 'staffid' => 2, 'contact_id' => 0],
            ['id' => 4, 'project_id' => 999, 'file_name' => 'aa11.png', 'dateadded' => $summer, 'visible_to_customer' => 1, 'staffid' => 2, 'contact_id' => 0],
            ['id' => 5, 'project_id' => 30, 'file_name' => 'IMG_2041.png', 'original_file_name' => 'IMG_2041.png', 'dateadded' => $summer, 'visible_to_customer' => 0, 'staffid' => 2, 'contact_id' => 0],
        ]);
        File::ensureDirectoryExists($this->uploads.'/projects/30');
        File::copy($this->uploads.'/company/logo.png', $this->uploads.'/projects/30/aa11.png');
        File::copy($this->uploads.'/company/logo.png', $this->uploads.'/projects/30/IMG_2041.png');
        File::put($this->uploads.'/projects/30/bb22.pdf', '%PDF-1.4 plan');
        $s->table('tblfiles', fn (Blueprint $t) => $t->integer('task_comment_id')->default(0));
        $db->table('tblfiles')->insert(['id' => 99, 'rel_id' => 40, 'rel_type' => 'task', 'file_name' => 'shingle.jpg', 'visible_to_customer' => 0, 'staffid' => 2, 'contact_id' => 0, 'dateadded' => $summer, 'task_comment_id' => 2]);
        $make('task_comments', ['content', 'taskid', 'staffid', 'contact_id', 'file_id', 'dateadded'], [
            ['id' => 1, 'content' => '<p>Ready &amp; <b>waiting</b></p>', 'taskid' => 40, 'staffid' => 2, 'contact_id' => 0, 'file_id' => 0, 'dateadded' => $summer],
            ['id' => 2, 'content' => '[task_attachment]', 'taskid' => 40, 'staffid' => 0, 'contact_id' => 20, 'file_id' => 99, 'dateadded' => $summer],
            ['id' => 3, 'content' => 'Lost task', 'taskid' => 44, 'staffid' => 2, 'contact_id' => 0, 'file_id' => 0, 'dateadded' => $summer],
        ]);
        $make('task_checklist_items', ['taskid', 'description', 'finished', 'dateadded', 'addedfrom', 'finished_from', 'list_order'], [
            ['id' => 1, 'taskid' => 40, 'description' => str_repeat('Long step. ', 60), 'finished' => 1, 'dateadded' => $summer, 'addedfrom' => 1, 'finished_from' => 2, 'list_order' => 1],
            ['id' => 2, 'taskid' => 40, 'description' => 'Sweep up', 'finished' => 0, 'dateadded' => $summer, 'addedfrom' => 1, 'finished_from' => 0, 'list_order' => 2],
        ]);
        $make('taskstimers', ['task_id', 'start_time', 'end_time', 'staff_id', 'note'], [
            ['id' => 1, 'task_id' => 40, 'start_time' => '1719860400', 'end_time' => '1719867600', 'staff_id' => 2, 'note' => 'Tear-off'],
            ['id' => 2, 'task_id' => 40, 'start_time' => '1719860400', 'end_time' => '1729867600', 'staff_id' => 2, 'note' => null],
            ['id' => 3, 'task_id' => 40, 'start_time' => '1719860400', 'end_time' => null, 'staff_id' => 2, 'note' => null],
        ]);
        $make('appointly_services', ['name', 'description', 'duration', 'buffer_before', 'buffer_after', 'price', 'active', 'sort_order'], [
            ['id' => 2, 'name' => 'Free In home Consultation', 'description' => '<p>No-obligation visit</p>', 'duration' => '60', 'buffer_before' => '60', 'buffer_after' => '30', 'price' => '0.00', 'active' => 1, 'sort_order' => 0],
            ['id' => 3, 'name' => 'Insurance Claim Report', 'duration' => '90', 'buffer_before' => '0', 'buffer_after' => '0', 'price' => '495.00', 'active' => 0, 'sort_order' => 1],
        ]);
        $make('appointly_service_staff', ['service_id', 'staff_id', 'is_provider', 'is_primary'], [
            ['service_id' => 2, 'staff_id' => 2, 'is_provider' => 1, 'is_primary' => 1], ['service_id' => 2, 'staff_id' => 99, 'is_provider' => 1, 'is_primary' => 0],
        ]);
        $make('appointly_company_schedule', ['weekday', 'start_time', 'end_time', 'is_enabled'], [
            ['weekday' => 'Monday', 'start_time' => '08:00:00', 'end_time' => '20:00:00', 'is_enabled' => 1],
            ['weekday' => 'Sunday', 'start_time' => '09:00:00', 'end_time' => '17:00:00', 'is_enabled' => 0],
        ]);
        $make('appointly_staff_working_hours', ['staff_id', 'weekday', 'start_time', 'end_time', 'is_available', 'use_company_schedule'], [
            ['staff_id' => 2, 'weekday' => 'Monday', 'start_time' => '09:00:00', 'end_time' => '17:00:00', 'is_available' => 1, 'use_company_schedule' => 0],
            ['staff_id' => 2, 'weekday' => 'Tuesday', 'start_time' => '09:00:00', 'end_time' => '17:00:00', 'is_available' => 1, 'use_company_schedule' => 1],
        ]);
        $db->table('tbloptions')->insert(['name' => 'appointly_blocked_days', 'value' => '["2036-12-25","not a day"]']);
        $make('appointly_appointments', ['subject', 'description', 'name', 'email', 'phone', 'address', 'notes', 'contact_id', 'status', 'finished', 'cancelled', 'source', 'date', 'start_hour', 'duration', 'created_by', 'provider_id', 'date_created', 'service_id', 'hash'], [
            ['id' => 1, 'subject' => 'Estimate visit', 'description' => 'Look at the roof', 'email' => 'HANA@example.test', 'status' => 'in-progress', 'source' => 'external', 'date' => '2036-07-01', 'start_hour' => '09:30', 'duration' => '90', 'created_by' => 1, 'provider_id' => 2],
            ['id' => 3, 'subject' => 'Booked online', 'name' => 'Vera Visitor', 'email' => 'vera@example.test', 'phone' => '555-0199', 'status' => '', 'source' => 'external', 'date' => '2036-08-03', 'start_hour' => '10:00', 'duration' => '60', 'provider_id' => 2, 'service_id' => 2, 'hash' => str_repeat('ab12', 8)],
            ['id' => 2, 'subject' => 'Lead call', 'contact_id' => 5, 'status' => 'no-show', 'source' => 'lead_related', 'date' => '2024-07-01', 'start_hour' => '14:00', 'created_by' => 2],
        ]);
        $make('appointly_attendees', ['staff_id', 'appointment_id'], [['staff_id' => 1, 'appointment_id' => 1], ['staff_id' => 99, 'appointment_id' => 1]]);
        $make('reminders', ['description', 'date', 'isnotified', 'rel_id', 'staff', 'rel_type', 'creator', 'is_complete', 'customer'], [
            ['id' => 1, 'description' => 'Chase shingles', 'date' => '2036-07-01 09:00:00', 'isnotified' => 0, 'rel_id' => 40, 'staff' => 2, 'rel_type' => 'task', 'creator' => 1, 'is_complete' => 0],
            ['id' => 2, 'description' => 'Old one', 'date' => '2024-07-01 09:00:00', 'isnotified' => 0, 'rel_id' => 0, 'staff' => 2, 'rel_type' => '', 'creator' => 1, 'is_complete' => 0, 'customer' => '10'],
            ['id' => 4, 'description' => 'Typo', 'date' => '2226-07-01 09:00:00', 'rel_id' => 40, 'staff' => 2, 'rel_type' => 'task', 'creator' => 1, 'is_complete' => 0],
            ['id' => 3, 'description' => 'No date', 'date' => '1969-12-31 19:00:00', 'rel_id' => 40, 'staff' => 2, 'rel_type' => 'task', 'creator' => 1, 'is_complete' => 1],
        ]);
        $make('si_custom_status', ['name', 'relto'], [['id' => 18, 'name' => 'Cancelled', 'relto' => 'projects'], ['id' => 21, 'name' => 'Not Started Yet', 'relto' => 'projects'], ['id' => 9, 'name' => 'Construction Started', 'relto' => 'projects']]);
        foreach ([31 => 18, 32 => 21, 33 => 9] as $id => $status) {
            $db->table('tblprojects')->insert(['id' => $id, 'name' => "Status {$status}", 'description' => '', 'status' => $status, 'clientid' => 10, 'project_created' => '2024-03-02']);
        }
        $make('project_activity', ['project_id', 'staff_id', 'contact_id', 'description_key', 'additional_data', 'dateadded'], [
            ['id' => 1, 'project_id' => 30, 'staff_id' => 2, 'contact_id' => 0, 'description_key' => 'project_status_updated', 'additional_data' => '<b><lang>project_status_18</lang></b>', 'dateadded' => $summer],
            ['id' => 2, 'project_id' => 30, 'staff_id' => 0, 'contact_id' => 20, 'description_key' => 'project_activity_new_task_comment', 'additional_data' => ' Order shingles ', 'dateadded' => $summer],
            ['id' => 3, 'project_id' => 30, 'staff_id' => 2, 'contact_id' => 0, 'description_key' => 'project_activity_uploaded_file', 'additional_data' => 'bb22.pdf', 'dateadded' => $summer],
            ['id' => 4, 'project_id' => 30, 'staff_id' => 2, 'contact_id' => 0, 'description_key' => 'project_activity_recorded_timesheet', 'additional_data' => '<seconds>5400</seconds><br /><lang>project_activity_task_name</lang> Order shingles', 'dateadded' => $summer],
            ['id' => 5, 'project_id' => 30, 'staff_id' => 2, 'contact_id' => 0, 'description_key' => 'project_activity_something_new', 'additional_data' => '', 'dateadded' => $summer],
        ]);
        $make('project_notes', ['project_id', 'staff_id', 'title', 'content', 'dateadded'], [
            ['id' => 1, 'project_id' => 30, 'staff_id' => 2, 'title' => 'Copied', 'content' => '<p>Copied by the add-on</p>', 'dateadded' => $summer],
            ['id' => 2, 'project_id' => 30, 'staff_id' => 2, 'title' => null, 'content' => 'Only mine', 'dateadded' => $summer],
            ['id' => 3, 'project_id' => 30, 'staff_id' => 99, 'title' => null, 'content' => 'Nobody can read this', 'dateadded' => $summer],
        ]);
        $make('projectdiscussions', ['project_id', 'subject', 'description', 'show_to_customer', 'datecreated', 'staff_id'], [
            ['id' => 1, 'project_id' => 30, 'subject' => 'House color', 'description' => 'Blue or grey?', 'show_to_customer' => 1, 'datecreated' => $summer, 'staff_id' => 2],
        ]);
        $make('projectdiscussioncomments', ['discussion_id', 'discussion_type', 'content', 'fullname'], [
            ['discussion_id' => 1, 'discussion_type' => 'regular', 'content' => 'Grey please', 'fullname' => 'Hana Harbor'],
            ['discussion_id' => 1, 'discussion_type' => 'file', 'content' => 'About a file', 'fullname' => 'Hana Harbor'],
        ]);
        $s->table('tblnotes', function (Blueprint $t): void {
            foreach (['title', 'note_visibility', 'legacy_source_table', 'date_contacted', 'note_title', 'priority', 'note_type', 'note_tags'] as $column) {
                $t->text($column)->nullable();
            }
            $t->integer('legacy_source_id')->nullable();
            $t->integer('assigned_staff_id')->nullable();
            $t->integer('is_pinned')->default(0);
        });
        foreach ([
            ['rel_id' => 10, 'rel_type' => 'customer', 'title' => 'Gate', 'description' => "Code 1234\nDog in yard", 'addedfrom' => 1, 'dateadded' => $summer, 'is_pinned' => 1, 'date_contacted' => '2024-07-01 09:00:00'],
            ['rel_id' => 30, 'rel_type' => 'project', 'title' => 'Copied', 'description' => '<p>Copied by the add-on</p>', 'addedfrom' => 2, 'dateadded' => $summer, 'legacy_source_table' => 'project_notes', 'legacy_source_id' => 1],
            ['rel_id' => 1, 'rel_type' => 'personal_note', 'title' => 'Mine', 'description' => 'x', 'addedfrom' => 1, 'dateadded' => $summer, 'note_visibility' => 'personal'],
            ['rel_id' => 2, 'rel_type' => 'staff', 'title' => 'Review', 'description' => '<p>Great on site</p>', 'addedfrom' => 1, 'dateadded' => $summer, 'priority' => 'urgent', 'note_type' => 'important'],
            ['rel_id' => 99, 'rel_type' => 'staff', 'title' => 'Gone', 'description' => 'About someone not imported', 'addedfrom' => 1, 'dateadded' => $summer],
            ['rel_id' => 2, 'rel_type' => 'crm_note', 'title' => 'Prompt', 'note_title' => 'Estimate prompt', 'description' => 'Write a short estimate', 'addedfrom' => 2, 'dateadded' => $summer, 'is_pinned' => 1, 'note_tags' => 'ai,estimates'],
            ['rel_id' => 7, 'rel_type' => 'ticket', 'title' => 'Other', 'description' => 'y', 'addedfrom' => 1, 'dateadded' => $summer],
        ] as $note) {
            $db->table('tblnotes')->insert($note);
        }
        $s->create('tblevents', function (Blueprint $t): void {
            $t->increments('eventid');
            $t->text('title');
            $t->mediumText('description')->nullable();
            $t->integer('userid');
            $t->dateTime('start');
            $t->dateTime('end')->nullable();
            $t->integer('public')->default(0);
            $t->string('color', 10)->nullable();
        });
        $db->table('tblevents')->insert([
            ['eventid' => 1, 'title' => 'Dentist', 'description' => '<p>Bring <b>card</b></p>', 'userid' => 1, 'start' => $summer, 'end' => '2024-07-01 23:30:00', 'public' => 0, 'color' => '#28B8DA'],
            ['eventid' => 2, 'title' => 'Office closed', 'description' => null, 'userid' => 2, 'start' => '2024-07-04 00:00:00', 'end' => null, 'public' => 1, 'color' => 'blue'],
            ['eventid' => 3, 'title' => 'Gone', 'description' => null, 'userid' => 99, 'start' => $summer, 'end' => null, 'public' => 1, 'color' => null],
        ]);
        $s->create('tbltodos', function (Blueprint $t): void {
            $t->increments('todoid');
            $t->text('description');
            $t->integer('staffid');
            $t->dateTime('dateadded');
            $t->integer('finished')->default(0);
            $t->dateTime('datefinished')->nullable();
            $t->integer('item_order')->default(0);
        });
        $db->table('tbltodos')->insert([
            ['todoid' => 1, 'description' => 'Order <b>tile</b>', 'staffid' => 1, 'dateadded' => $summer, 'finished' => 0, 'datefinished' => null, 'item_order' => 2],
            ['todoid' => 2, 'description' => 'Call inspector', 'staffid' => 1, 'dateadded' => $summer, 'finished' => 1, 'datefinished' => '2024-07-03 08:00:00', 'item_order' => 1],
            ['todoid' => 3, 'description' => 'Gone', 'staffid' => 99, 'dateadded' => $summer, 'finished' => 0, 'datefinished' => null, 'item_order' => 0],
        ]);
    }

    public function test_it_imports_project_files_task_history_visits_reminders_and_the_timeline(): void
    {
        Storage::fake('local');
        $this->legacyWorkHistory();
        $this->import();
        $this->import();

        $crew = User::where('email', 'crew@example.test')->sole();
        $owner = User::where('email', 'owner@example.test')->sole();
        $hana = User::where('email', 'hana@example.test')->sole();
        $project = DB::table('projects')->where('name', 'Harbor Roof')->value('id');
        $task = DB::table('tasks')->where('name', 'Order shingles')->value('id');
        $utc = '2024-07-02 02:30:00'; // 22:30 in New York, in summer
        $at = fn (mixed $value): string => substr((string) $value, 0, 19);

        // Pictures become site photos, other files project files; each keeps who may see it.
        $photos = DB::table('project_photos')->where('project_id', $project)->whereIn('id', DB::table('legacy_records')->where('source', 'project_files')->where('target', 'project_photos')->select('target_id'))->orderBy('id')->get();
        $this->assertSame([['Kitchen before', 1], [null, 0]], $photos->map(fn ($p) => [$p->caption, (int) $p->customer_visible])->all());
        $this->assertSame([$crew->id, $utc], [(int) $photos[0]->uploaded_by, $at($photos[0]->created_at)]);
        Storage::disk('local')->assertExists('project-photos/'.$photos[0]->blob_id);
        $plan = DB::table('customer_files')->where('name', 'Roof plan.pdf')->sole();
        $this->assertSame([(int) $project, 0], [(int) $plan->project_id, (int) $plan->customer_visible]);
        Storage::disk('local')->assertExists('customer-files/'.$plan->blob_id);

        $this->assertSame([['Ready & waiting', $crew->id], ['Attached: shingle.jpg', $hana->id]],
            DB::table('task_comments')->orderBy('id')->get()->map(fn ($c) => [$c->body, (int) $c->user_id])->all());
        $steps = DB::table('task_checklist_items')->where('task_id', $task)->orderBy('position')->get();
        $this->assertSame(trim(str_repeat('Long step. ', 60)), $steps[0]->body, 'long items are not cut');
        $this->assertSame([$crew->id, true, true], [(int) $steps[0]->done_by, $steps[0]->done_at !== null, $steps[1]->done_at === null]);
        $time = DB::table('time_entries')->orderBy('id')->get();
        $this->assertSame([[120, 'Tear-off'], [960, 'Timer left running for 2779.8 hours in the old CRM; counted as 16.']], $time->map(fn ($t) => [(int) $t->minutes, $t->note])->all());
        $this->assertSame(['2024-07-01 19:00:00', $project], [$at($time[0]->started_at), $time[0]->project_id]);

        $visit = DB::table('appointments')->where('title', 'Estimate visit')->sole();
        $this->assertSame(['2036-07-01 13:30:00', '2036-07-01 15:00:00', 'scheduled', $hana->customer_account_id, 0], [$at($visit->starts_at), $at($visit->ends_at), $visit->status, (int) $visit->customer_account_id, (int) $visit->client_visible]);
        $this->assertEqualsCanonicalizing([$owner->id, $crew->id], DB::table('appointment_attendees')->where('appointment_id', $visit->id)->pluck('user_id')->map(fn ($id) => (int) $id)->all());
        $this->assertSame([0, null], [(int) $visit->booked_online, $visit->public_key], 'a visitor typed in by staff is not a page booking');
        $online = DB::table('appointments')->where('title', 'Booked online')->sole();
        $consultation = DB::table('booking_services')->where('name', 'Free In home Consultation')->sole();
        $this->assertSame(['requested', 1, 'Vera Visitor', 'vera@example.test', '555-0199', str_repeat('ab12', 8), $consultation->id],
            [$online->status, (int) $online->booked_online, $online->contact_name, $online->contact_email, $online->contact_phone, $online->public_key, (int) $online->booking_service_id]);
        $this->assertSame(['No-obligation visit', 60, 60, 30, null, 1], [$consultation->description, (int) $consultation->duration_minutes, (int) $consultation->buffer_before, (int) $consultation->buffer_after, $consultation->price_cents, (int) $consultation->is_active]);
        $this->assertSame([49500, 0], [(int) DB::table('booking_services')->where('name', 'Insurance Claim Report')->value('price_cents'), (int) DB::table('booking_services')->where('name', 'Insurance Claim Report')->value('is_active')]);
        $this->assertSame([$crew->id], DB::table('booking_service_staff')->where('booking_service_id', $consultation->id)->pluck('user_id')->map(fn ($id) => (int) $id)->all());
        $this->assertSame([[null, 1, 1, '08:00', '20:00'], [null, 7, 0, '09:00', '17:00'], [$crew->id, 1, 1, '09:00', '17:00']],
            DB::table('booking_hours')->orderBy('id')->get()->map(fn ($h) => [$h->user_id === null ? null : (int) $h->user_id, (int) $h->weekday, (int) $h->is_open, $h->opens_at, $h->closes_at])->all());
        $page = DB::table('booking_page_settings')->sole();
        $this->assertSame([0, '["2036-12-25"]'], [(int) $page->is_enabled, $page->blocked_days], 'the page stays off until an admin turns it on');
        $missed = DB::table('appointments')->where('title', 'Lead call')->sole();
        $this->assertSame(['cancelled', DB::table('leads')->where('name', 'Lena Lead')->value('id')], [$missed->status, $missed->lead_id]);

        $reminders = DB::table('reminders')->orderBy('id')->get();
        $this->assertSame([['task', '2036-07-01 13:00:00', null], ['customer', '2024-07-01 13:00:00', '2024-07-01 13:00:00']],
            $reminders->map(fn ($r) => [$r->subject_type, $at($r->remind_at), $r->notified_at === null ? null : $at($r->notified_at)])->all(), 'a past reminder is never sent again');

        // Lead, customer and project notes; a project note the add-on never copied stays with its author.
        $this->assertSame([
            ['lead', null, 'Called back', $crew->id, 0, 0],
            ['customer', 'Gate', "Code 1234\nDog in yard\n\nContacted on Jul 1, 2024", $owner->id, 0, 1],
            ['project', 'Copied', 'Copied by the add-on', $crew->id, 0, 0],
            ['personal', 'Mine', 'x', $owner->id, 1, 0],
            ['staff', 'Review', "Great on site\n\nMarked urgent in the old CRM.\nMarked important in the old CRM.", $owner->id, 0, 0],
            ['personal', 'Estimate prompt', "Write a short estimate\n\nTags: ai,estimates", $crew->id, 1, 1],
            ['project', null, 'Only mine', $crew->id, 1, 0],
            ['project', 'House color', "Blue or grey?\n\nFrom a project discussion the customer could see in the old CRM.\n\nHana Harbor: Grey please", $crew->id, 0, 0],
        ], DB::table('record_notes')->orderBy('id')->get()->map(fn ($n) => [$n->subject_type, $n->title, $n->body, (int) $n->user_id, (int) $n->is_private, (int) $n->is_pinned])->all());
        $this->assertSame([$owner->id, $crew->id, $crew->id], DB::table('record_notes')->whereIn('subject_type', ['personal', 'staff'])->orderBy('id')->pluck('subject_id')->map(fn ($id) => (int) $id)->all(),
            'a personal note is filed under its owner, a staff note under the person it is about');

        // Statuses staff added to the legacy CRM.
        $this->assertSame(['Status 18' => 'completed', 'Status 21' => 'planning', 'Status 9' => 'in_progress'], DB::table('projects')->where('name', 'like', 'Status %')->orderBy('name')->pluck('status', 'name')->all());

        Sanctum::actingAs($owner);
        $feed = collect($this->getJson("/api/v1/projects/{$project}/activity")->assertOk()->json('data'))->reverse()->values();
        $this->assertSame(['changed the project status to Cancelled', 'commented on Order shingles', 'attached Roof plan.pdf', 'logged 1.5 hours on Order shingles', 'something new'], $feed->pluck('summary')->all());
        $this->assertSame([$hana->name, (int) $task], [$feed[1]['user'], $feed[1]['task']['id']]);
        Sanctum::actingAs($hana);
        $this->getJson("/api/v1/portal/projects/{$project}/field")->assertOk()->assertJsonCount(1, 'data.photos')->assertJsonPath('data.photos.0.caption', 'Kitchen before');

        foreach (['tblhrp_payroll_columns', 'tblhrp_payslip_templates'] as $table) {
            Schema::connection('legacy')->create($table, fn (Blueprint $t) => $t->increments('id'));
            DB::connection('legacy')->table($table)->insert([['id' => 1], ['id' => 2]]);
        }
        $importer = new LegacyImporter(DB::connection('legacy'), 'tbl', $this->uploads, true);
        $importer->run(['reminders']);
        $this->assertStringContainsString('1 legacy notes on other kinds of records', implode(' ', $importer->notImported));
        $this->assertStringContainsString('4 legacy HR Payroll settings (payroll columns, payslip templates and layouts, payroll runs) are not imported: they are the module\'s stock setup', implode(' ', $importer->notImported));
        $this->assertStringNotContainsString('calendar events', implode(' ', $importer->notImported));

        $events = DB::table('calendar_events')->orderBy('id')->get();
        $this->assertSame(['Dentist', 'Office closed'], $events->pluck('title')->all(), 'events of staff who were not imported are skipped');
        $this->assertSame('Bring card', $events[0]->description);
        $this->assertSame('2024-07-02 02:30:00', (string) $events[0]->starts_at, 'legacy times are New York time');
        $this->assertSame(['#28b8da', null], $events->pluck('color')->all());
        $this->assertSame([false, true], $events->map(fn ($e): bool => (bool) $e->is_public)->all());

        $todos = DB::table('todos')->orderBy('id')->get();
        $this->assertSame([['Order tile', 'todo', 2, null], ['Call inspector', 'done', 1, '2024-07-03 12:00:00']],
            $todos->map(fn ($t): array => [$t->body, $t->status, (int) $t->position, $t->done_at === null ? null : substr((string) $t->done_at, 0, 19)])->all(),
            'to-do items of staff who were not imported are skipped');
        $this->assertSame(DB::table('calendar_events')->where('title', 'Dentist')->value('user_id'), $todos[0]->user_id);
    }

    public function test_a_repeat_import_corrects_times_saved_before_the_time_zone_fix(): void
    {
        $this->import();
        $task = DB::table('tasks')->where('name', 'Order shingles')->value('id');
        $project = DB::table('projects')->where('name', 'Harbor Roof')->value('id');
        $this->assertSame('2024-03-01 15:00:00', substr((string) DB::table('tasks')->where('id', $task)->value('created_at'), 0, 19));
        DB::table('tasks')->where('id', $task)->update(['created_at' => '2024-03-01 10:00:00']);
        $this->import();
        $this->assertSame('2024-03-01 15:00:00', substr((string) DB::table('tasks')->where('id', $task)->value('created_at'), 0, 19));
        // Calendar days don't move.
        $this->assertSame('2024-03-10', substr((string) DB::table('tasks')->where('id', $task)->value('due_on'), 0, 10));
        $this->assertSame('2024-03-02 05:00:00', substr((string) DB::table('projects')->where('id', $project)->value('created_at'), 0, 19));
    }

    public function test_it_imports_the_price_list(): void
    {
        $this->import();
        $this->import();

        $this->assertSame(['Masonry & Concrete', 'Plumbing'], DB::table('sales_item_groups')->orderBy('name')->pluck('name')->all());
        $items = DB::table('sales_items')->orderBy('description')->get()->keyBy('description');
        $this->assertSame(['Block install', 'Plumbing Repairs', 'Site prep'], $items->keys()->all());
        $this->assertSame(['Minor Plumbing Repairs (Leaky Faucet, Toilet Repair)', 'Hour', 9500], [$items['Plumbing Repairs']->long_description, $items['Plumbing Repairs']->unit, (int) $items['Plumbing Repairs']->rate_cents]);
        $this->assertSame([null, 'Each', 450, null], [$items['Block install']->long_description, $items['Block install']->unit, (int) $items['Block install']->rate_cents, $items['Block install']->sales_item_group_id]);
        $this->assertSame('Masonry & Concrete', DB::table('sales_item_groups')->where('id', $items['Site prep']->sales_item_group_id)->value('name'));
    }

    public function test_it_imports_saved_ticket_replies_as_plain_text(): void
    {
        $this->import();
        $this->import();

        $reply = DB::table('support_predefined_replies')->sole();
        $this->assertSame(['Kindly leave a review', "Thanks!\n\nReview us here (https://g.page/r/x)."], [$reply->name, $reply->message]);
    }

    public function test_staff_and_contacts_sign_in_with_their_legacy_passwords_once_then_use_a_new_hash(): void
    {
        $this->import();

        $this->postJson('/api/v1/auth/login', ['email' => 'owner@example.test', 'password' => 'wrong-password', 'area' => 'staff'])->assertUnauthorized();
        $this->postJson('/api/v1/auth/login', ['email' => 'OWNER@example.test', 'password' => 'owner-secret-1', 'area' => 'staff'])->assertOk();
        // Crew used Google Authenticator in the legacy CRM, so the same app entry still works here.
        $challenge = $this->postJson('/api/v1/auth/login', ['email' => 'crew@example.test', 'password' => 'crew-secret-22', 'area' => 'staff'])
            ->assertOk()->assertJsonPath('two_factor', true)->assertJsonMissingPath('token')->json('challenge');
        $this->postJson('/api/v1/auth/two-factor-challenge', ['challenge' => $challenge, 'code' => Totp::code('JBSWY3DPEHPK3PXP', Totp::currentStep())])
            ->assertOk()->assertJsonStructure(['token']);
        $this->postJson('/api/v1/auth/login', ['email' => 'hana@example.test', 'password' => 'hana-secret-123', 'area' => 'customer'])->assertOk();
        $this->postJson('/api/v1/auth/login', ['email' => 'hana@example.test', 'password' => 'hana-secret-123', 'area' => 'staff'])->assertUnauthorized();

        $owner = User::where('email', 'owner@example.test')->firstOrFail();
        $this->assertNull($owner->legacy_password_hash);
        $this->assertTrue(password_verify('owner-secret-1', $owner->password));
        $this->assertStringStartsWith('$2y$', $owner->password);
        $this->postJson('/api/v1/auth/login', ['email' => 'owner@example.test', 'password' => 'owner-secret-1', 'area' => 'staff'])->assertOk();

        // A repeat import never brings back the legacy hash once someone has signed in here.
        $this->import();
        $this->assertNull($owner->refresh()->legacy_password_hash);
        // Disabled legacy staff stay out, and unsupported hashes need a reset.
        $this->postJson('/api/v1/auth/login', ['email' => 'gone@example.test', 'password' => 'md5-not-supported', 'area' => 'staff'])->assertUnauthorized();

    }

    public function test_the_report_counts_each_legacy_row_once(): void
    {
        $importer = new LegacyImporter(DB::connection('legacy'), 'tbl', $this->uploads, true);
        DB::transaction(fn () => $importer->run());

        $this->assertSame(1, $importer->report['estimates']['read']);
        $this->assertSame(5, $importer->report['tasks']['read']);
    }

    public function test_imported_contacts_see_their_documents_and_files_in_the_portal(): void
    {
        $this->import();
        $token = $this->postJson('/api/v1/auth/login', ['email' => 'hana@example.test', 'password' => 'hana-secret-123', 'area' => 'customer'])->json('token');
        $this->withToken($token);

        $this->getJson('/api/v1/portal/documents')->assertOk()->assertJsonCount(3, 'data'); // estimate, invoice and credit note
        $this->getJson('/api/v1/portal/projects')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/support/tickets')->assertOk()->assertJsonCount(1, 'data');
        $file = $this->getJson('/api/v1/files')->assertOk()->json('data.0.id');
        $this->get("/api/v1/files/{$file}/download")->assertOk();
    }

    public function test_dry_run_saves_nothing(): void
    {
        $this->import(['--dry-run' => true]);

        $this->assertSame(0, DB::table('users')->count());
        $this->assertSame(0, DB::table('legacy_records')->count());
        Storage::disk('local')->assertDirectoryEmpty('customer-files');
    }

    public function test_a_live_crm_refuses_a_repeat_import_unless_told_to_overwrite(): void
    {
        $this->import(['--only' => ['customers']]);
        $customer = CustomerAccount::query()->firstOrFail();
        $legacyName = $customer->name;
        $customer->forceFill(['name' => 'Renamed by staff'])->save();

        $this->app['env'] = 'production';
        $this->artisan('crm:import-legacy', ['--only' => ['customers']])->expectsOutputToContain('This CRM is live')->assertFailed();
        $this->import(['--only' => ['customers'], '--dry-run' => true]);
        $this->assertSame('Renamed by staff', $customer->fresh()->name);

        $this->import(['--only' => ['customers'], '--overwrite-live-changes' => true]);
        $this->assertSame($legacyName, $customer->fresh()->name);
    }

    public function test_it_refuses_to_use_the_application_database_as_the_legacy_source(): void
    {
        $this->artisan('crm:import-legacy', ['--connection' => config('database.default')])->assertFailed();
    }

    public function test_call_center_calls_recordings_results_direct_lines_and_lead_texts_come_across(): void
    {
        config(['services.twilio' => ['account_sid' => 'AC'.str_repeat('0', 32), 'auth_token' => 'token', 'from' => '+15550100000',
            'webhook_base' => 'https://api.example.test/api/v1/public/webhooks/twilio', 'api_base' => 'https://twilio.test']]);
        Http::fake(['twilio.test/*/Recordings/RE'.str_repeat('a', 32).'.mp3' => Http::response('ID3-audio', 200),
            'twilio.test/*' => Http::response('gone', 404)]);
        $s = Schema::connection('legacy');
        $s->table('tblcustomfields', fn (Blueprint $t) => $t->string('slug')->nullable());
        $s->create('tblsccc_calls', function (Blueprint $t) {
            $t->increments('id');
            foreach (['twilio_sid', 'direction', 'from_number', 'to_number', 'subject', 'status', 'disposition'] as $column) {
                $t->string($column)->nullable();
            }
            foreach (['staff_id', 'lead_id', 'client_id', 'contact_id', 'duration'] as $column) {
                $t->integer($column)->nullable();
            }
            $t->text('notes')->nullable();
            $t->longText('ai_summary')->nullable();
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsccc_recordings', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('call_id');
            $t->string('twilio_recording_sid');
            $t->string('recording_url');
            $t->integer('duration');
        });
        $s->create('tblsccc_dispositions', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->string('slug');
            $t->integer('active');
            $t->integer('sort_order');
        });
        $s->create('tblsccc_greetings', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->string('type');
            $t->text('text_to_speech')->nullable();
            $t->string('file_path')->nullable();
            $t->integer('active');
        });
        $s->create('tbllead_manager_conversation', function (Blueprint $t) {
            $t->increments('id');
            foreach (['msg_sid', 'from_number', 'to_number', 'sms_direction', 'sms_status', 'sms_body'] as $column) {
                $t->string($column)->nullable();
            }
            foreach (['to_id', 'from_id', 'is_client', 'is_read'] as $column) {
                $t->integer($column)->nullable();
            }
            $t->dateTime('sms_date')->nullable();
            $t->dateTime('added_at')->nullable();
        });
        $db = DB::connection('legacy');
        $db->table('tblsccc_dispositions')->insert([
            ['name' => 'Appointment Scheduled', 'slug' => 'appointment-scheduled', 'active' => 1, 'sort_order' => 2],
            ['name' => 'Interested', 'slug' => 'interested', 'active' => 1, 'sort_order' => 1],
            ['name' => 'Old one', 'slug' => 'old', 'active' => 0, 'sort_order' => 3],
        ]);
        $db->table('tblsccc_greetings')->insert([['name' => 'Main', 'type' => 'main', 'text_to_speech' => 'Thanks for calling Smart Choice.', 'file_path' => null, 'active' => 1]]);
        $db->table('tbloptions')->insert([['name' => 'sccc_main_greeting_id', 'value' => '1'], ['name' => 'sccc_record_calls', 'value' => '1']]);
        $db->table('tblcustomfields')->insert(['id' => 40, 'fieldto' => 'staff', 'name' => 'Twilio number', 'slug' => 'staff_twilio_phone_number']);
        $db->table('tblcustomfieldsvalues')->insert([
            ['relid' => 2, 'fieldid' => 40, 'fieldto' => 'staff', 'value' => '(555) 303-4040'],
            ['relid' => 1, 'fieldid' => 40, 'fieldto' => 'staff', 'value' => 'none'],
        ]);
        $db->table('tblsccc_calls')->insert([
            ['id' => 1, 'twilio_sid' => 'CA'.str_repeat('1', 32), 'direction' => 'inbound', 'from_number' => '+15557770001', 'to_number' => '+15553034040', 'subject' => null,
                'status' => 'completed', 'disposition' => 'interested', 'staff_id' => 2, 'lead_id' => null, 'client_id' => 10, 'contact_id' => null, 'duration' => 125,
                'notes' => 'Wants a new roof', 'ai_summary' => null, 'created_at' => '2026-11-20 15:00:00'],
            ['id' => 2, 'twilio_sid' => 'CA'.str_repeat('2', 32), 'direction' => 'outbound', 'from_number' => '+15550100000', 'to_number' => '+15558889999', 'subject' => 'Follow-up',
                'status' => 'no-answer', 'disposition' => null, 'staff_id' => 1, 'lead_id' => 5, 'client_id' => null, 'contact_id' => null, 'duration' => 0, 'notes' => null,
                'ai_summary' => json_encode(['format' => 'sccc_voice_v1', 'history' => [['role' => 'system', 'content' => 'secret prompt'], ['role' => 'assistant', 'content' => 'Hello!'], ['role' => 'user', 'content' => 'Hi there']]]),
                'created_at' => '2026-11-21 15:00:00'],
            ['id' => 3, 'twilio_sid' => 'CA'.str_repeat('3', 32), 'direction' => 'inbound', 'from_number' => '+15550001111', 'to_number' => '+15550100000', 'subject' => null,
                'status' => 'completed', 'disposition' => null, 'staff_id' => 2, 'lead_id' => null, 'client_id' => null, 'contact_id' => null, 'duration' => 30,
                'notes' => null, 'ai_summary' => null, 'created_at' => '2026-11-22 15:00:00'],
        ]);
        $db->table('tblsccc_recordings')->insert([
            ['call_id' => 1, 'twilio_recording_sid' => 'RE'.str_repeat('a', 32), 'recording_url' => 'https://api.twilio.test/Recordings/RE'.str_repeat('a', 32), 'duration' => 118],
            ['call_id' => 3, 'twilio_recording_sid' => 'RE'.str_repeat('b', 32), 'recording_url' => 'https://api.twilio.test/Recordings/RE'.str_repeat('b', 32), 'duration' => 20],
        ]);
        $db->table('tbllead_manager_conversation')->insert([
            ['msg_sid' => 'SM'.str_repeat('9', 32), 'from_number' => '+15550100000', 'to_number' => '+15558889999', 'sms_direction' => 'outgoing', 'sms_status' => 'delivered',
                'sms_body' => 'Hi Lena, this is Smart Choice.', 'to_id' => 5, 'from_id' => 2, 'is_client' => 0, 'is_read' => 1, 'sms_date' => '2026-11-14 16:00:00', 'added_at' => null],
            ['msg_sid' => null, 'from_number' => '+15550100000', 'to_number' => 'n/a', 'sms_direction' => 'outgoing', 'sms_status' => 'failed',
                'sms_body' => 'Lost', 'to_id' => 5, 'from_id' => 2, 'is_client' => 0, 'is_read' => 1, 'sms_date' => '2026-11-14 16:00:00', 'added_at' => null],
        ]);

        $this->import();
        $this->import();

        $settings = PhoneSettings::read();
        $this->assertSame(['Interested', 'Appointment Scheduled'], $settings['dispositions']);
        $this->assertSame('Thanks for calling Smart Choice.', $settings['greeting']);
        $this->assertTrue($settings['record_calls']);
        $crew = User::query()->where('email', 'crew@example.test')->sole();
        $this->assertSame('+15553034040', $crew->direct_number);

        $this->assertSame(3, CallLog::query()->count());
        $first = CallLog::query()->where('provider_sid', 'CA'.str_repeat('1', 32))->sole();
        $account = DB::table('customer_accounts')->where('name', 'Harbor Homes')->value('id');
        $this->assertSame(['inbound', 'answered', 'Interested', 125, 3, 'customer', $account, $crew->id], [$first->direction, $first->outcome, $first->disposition,
            $first->duration_seconds, $first->duration_minutes, $first->subject_type, $first->subject_id, $first->user_id]);
        $this->assertSame('ID3-audio', Storage::disk('local')->get($first->recording_path));
        $second = CallLog::query()->where('provider_sid', 'CA'.str_repeat('2', 32))->sole();
        $this->assertSame(['lead', 'no_answer'], [$second->subject_type, $second->outcome]);
        $this->assertStringContainsString("Subject: Follow-up\n\nAI agent call:\nAI agent: Hello!\nCaller: Hi there", $second->notes);
        $this->assertStringNotContainsString('secret prompt', $second->notes);
        // A recording Twilio no longer has keeps its id and is listed.
        $third = CallLog::query()->where('provider_sid', 'CA'.str_repeat('3', 32))->sole();
        $this->assertSame(['RE'.str_repeat('b', 32), null], [$third->recording_sid, $third->recording_path]);

        $text = TextMessage::query()->sole();
        $this->assertSame(['outbound', '+15558889999', 'lead', 'delivered'], [$text->direction, $text->phone, $text->subject_type, $text->status]);
        $this->assertNotNull($text->read_at);

        // Settings saved by hand are left alone by a later import.
        PhoneSettings::write([...PhoneSettings::read(), 'greeting' => 'Our own words'], $crew);
        $this->import(['--only' => ['phone']]);
        $this->assertSame('Our own words', PhoneSettings::read()['greeting']);
    }

    public function test_daily_alarms_with_their_sound_clips_and_the_telegram_chat_come_across(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tblscdr_tasks', function (Blueprint $t) {
            $t->increments('id');
            foreach (['title', 'time_of_day', 'timezone', 'frequency', 'weekdays', 'audio_file', 'target_url'] as $column) {
                $t->string($column)->nullable();
            }
            $t->text('instructions')->nullable();
            foreach (['staff_id', 'created_by', 'interval_days', 'weekday', 'active', 'email_enabled', 'sms_enabled'] as $column) {
                $t->integer($column)->nullable();
            }
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tbltelegram_info', function (Blueprint $t) {
            $t->increments('id');
            $t->string('chat_id')->nullable();
        });
        $row = ['title' => null, 'time_of_day' => '09:00:00', 'timezone' => 'America/New_York', 'frequency' => 'daily', 'weekdays' => null, 'audio_file' => null,
            'target_url' => null, 'instructions' => null, 'staff_id' => 2, 'created_by' => 1, 'interval_days' => null, 'weekday' => null, 'active' => 1,
            'email_enabled' => 0, 'sms_enabled' => 0, 'created_at' => '2026-10-01 12:00:00'];
        $db = DB::connection('legacy');
        $db->table('tblscdr_tasks')->insert([
            ['id' => 6, 'title' => 'Write daily report', 'weekdays' => '1,2,3,4,5', 'audio_file' => 'media/Alarms/Write%20daily%20Report.mp3', 'instructions' => '<p>Before 6 PM</p>', 'email_enabled' => 1] + $row,
            ['id' => 8, 'title' => 'Add socials', 'time_of_day' => '14:30', 'audio_file' => 'Missing clip.mp3'] + $row,
            ['id' => 13, 'title' => 'Crew meeting', 'frequency' => 'weekly', 'weekday' => 0, 'timezone' => 'Nowhere/Else'] + $row,
            ['id' => 14, 'title' => 'Pay rent', 'frequency' => 'monthly', 'active' => 0] + $row,
            ['id' => 15, 'title' => 'Nobody', 'staff_id' => 99, 'created_by' => 99] + $row,
        ]);
        $db->table('tbltelegram_info')->insert(['chat_id' => '-100123456']);
        $db->table('tbloptions')->insert([
            ['name' => 'telegram_notify_new_leads', 'value' => '1'], ['name' => 'telegram_notify_invoices_created', 'value' => '1'],
            ['name' => 'telegram_notify_payments_received', 'value' => '1'], ['name' => 'telegram_chat_enable_ticket_notice', 'value' => '0'],
        ]);
        $media = sys_get_temp_dir().'/legacy-media-'.uniqid();
        File::ensureDirectoryExists($media.'/Alarms');
        File::put($media.'/Alarms/Write daily Report.mp3', 'ID3-spoken');

        $this->import(['--media' => $media]);
        $this->import(['--media' => $media]);

        $crew = User::query()->where('email', 'crew@example.test')->sole();
        $this->assertSame(3, Alarm::query()->count());
        $report = Alarm::query()->where('title', 'Write daily report')->sole();
        $this->assertSame([$crew->id, '09:00', [1, 2, 3, 4, 5], 'custom', 'Write daily Report.mp3', true, 'Before 6 PM'],
            [$report->user_id, $report->time, $report->days, $report->sound, $report->audio_name, $report->email, $report->note]);
        $this->assertSame('ID3-spoken', Storage::disk('local')->get($report->audio_path));
        $this->assertNotNull($report->next_fire_at);
        $socials = Alarm::query()->where('title', 'Add socials')->sole();
        $this->assertSame(['14:30', [1, 2, 3, 4, 5, 6, 7], 'chime', null], [$socials->time, $socials->days, $socials->sound, $socials->audio_path]);
        $meeting = Alarm::query()->where('title', 'Crew meeting')->sole();
        $this->assertSame([[7], 'America/New_York'], [$meeting->days, $meeting->timezone]);

        $telegram = TelegramAlerts::settings();
        $this->assertSame([['id' => '-100123456', 'name' => 'Old CRM chat']], $telegram['chats']);
        $this->assertSame(['lead_created' => true, 'invoice_published' => true, 'payment_received' => true, 'ticket_created' => false, 'booking_requested' => false, 'job_application' => true], $telegram['events']);

        // Choices made by hand in the new CRM win over a later import.
        TelegramAlerts::save(['chats' => [], 'events' => []], $crew);
        $this->import(['--only' => ['telegram']]);
        $this->assertSame([], TelegramAlerts::settings()['chats']);
        File::deleteDirectory($media);
    }

    public function test_solar_analyses_proposals_templates_and_signed_contracts_come_across(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tblsolar_equipment', function (Blueprint $t) {
            $t->increments('id');
            foreach (['type', 'manufacturer', 'model'] as $column) {
                $t->string($column)->nullable();
            }
            foreach (['watts', 'cost', 'sale_price'] as $column) {
                $t->decimal($column, 15, 2)->nullable();
            }
            $t->integer('warranty_years')->nullable();
            $t->integer('active')->default(1);
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_utilities', function (Blueprint $t) {
            $t->increments('id');
            foreach (['name', 'short_name', 'service_area', 'website'] as $column) {
                $t->string($column)->nullable();
            }
            $t->integer('active')->default(1);
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_analyses', function (Blueprint $t) {
            $t->increments('id');
            foreach (['public_token', 'status', 'analysis_method', 'analysis_source', 'first_name', 'last_name', 'email', 'phone', 'address', 'city', 'state', 'zip', 'imagery_quality'] as $column) {
                $t->string($column)->nullable();
            }
            foreach (['annual_consumption_kwh', 'average_monthly_bill', 'panel_watts', 'system_kw', 'annual_production_kwh', 'solar_offset_pct', 'system_price', 'year1_savings', 'payback_years', 'lifetime_savings', 'latitude', 'longitude'] as $column) {
                $t->decimal($column, 15, 3)->nullable();
            }
            foreach (['utility_id', 'panel_equipment_id', 'inverter_equipment_id', 'panel_count', 'lead_id', 'client_id', 'created_by'] as $column) {
                $t->integer($column)->nullable();
            }
            $t->longText('assumptions_json')->nullable();
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_production_monthly', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('analysis_id');
            $t->integer('month_number');
            foreach (['production_kwh', 'consumption_kwh', 'utility_cost_without_solar', 'utility_cost_with_solar', 'savings'] as $column) {
                $t->decimal($column, 15, 2);
            }
        });
        $s->create('tblsolar_proposals', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('analysis_id');
            foreach (['title', 'status', 'public_token', 'accepted_name', 'accepted_email', 'accepted_phone', 'accepted_ip', 'accepted_user_agent'] as $column) {
                $t->string($column)->nullable();
            }
            $t->date('expires_on')->nullable();
            foreach (['accepted_at', 'declined_at', 'sent_at', 'created_at'] as $column) {
                $t->dateTime($column)->nullable();
            }
            $t->integer('created_by')->nullable();
        });
        $s->create('tblsolar_proposal_comments', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('proposal_id');
            $t->integer('staff_id')->default(0);
            $t->string('contact_name')->nullable();
            $t->string('contact_email')->nullable();
            $t->text('message');
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_contract_templates', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->longText('content');
            $t->integer('created_by')->nullable();
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_contracts', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('analysis_id');
            $t->integer('native_contract_id')->nullable();
            foreach (['title', 'status', 'public_token', 'signed_name', 'signed_email', 'signature_ip'] as $column) {
                $t->string($column)->nullable();
            }
            $t->decimal('contract_value', 15, 2)->nullable();
            $t->date('start_date')->nullable();
            $t->date('end_date')->nullable();
            $t->longText('content')->nullable();
            $t->longText('signature_data')->nullable();
            $t->dateTime('signed_at')->nullable();
            $t->integer('created_by')->nullable();
            $t->dateTime('created_at')->nullable();
        });
        $s->create('tblsolar_contract_initials', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('contract_id');
            $t->string('field_key');
            $t->longText('initials_data');
        });
        $png = 'data:image/png;base64,'.base64_encode(base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='));
        $token = str_repeat('ab', 24);
        $db = DB::connection('legacy');
        $db->table('tbloptions')->insert([['name' => 'solar_pro_price_per_panel', 'value' => '1800'], ['name' => 'solar_pro_public_calculator_enabled', 'value' => '1'],
            ['name' => 'solar_pro_default_customer_charge', 'value' => '15'], ['name' => 'solar_pro_google_api_key', 'value' => 'encrypted-blob']]);
        $db->table('tblsolar_equipment')->insert([['id' => 1, 'type' => 'panel', 'manufacturer' => 'Generic', 'model' => '440 W', 'watts' => 440, 'cost' => 0, 'sale_price' => 0, 'warranty_years' => 25, 'active' => 1],
            ['id' => 3, 'type' => 'inverter', 'manufacturer' => 'Enphase', 'model' => 'IQ8+', 'watts' => null, 'cost' => null, 'sale_price' => null, 'warranty_years' => null, 'active' => 1]]);
        $db->table('tblsolar_utilities')->insert(['id' => 2, 'name' => 'Florida Power & Light', 'short_name' => 'FPL', 'website' => 'https://www.fpl.com', 'active' => 1]);
        $db->table('tblsolar_analyses')->insert([
            ['id' => 1, 'public_token' => $token, 'status' => 'lead_created', 'analysis_method' => 'google_solar', 'analysis_source' => 'google_solar', 'first_name' => 'Lena', 'last_name' => 'Ortiz',
                'email' => 'lena@example.test', 'phone' => '+1 555-888-9999', 'address' => '5 Sun St', 'city' => 'Tampa', 'state' => 'FL', 'zip' => '33601', 'imagery_quality' => 'HIGH',
                'annual_consumption_kwh' => 12000, 'average_monthly_bill' => 179.95, 'panel_watts' => 440, 'system_kw' => 8.8, 'annual_production_kwh' => 12107.94, 'solar_offset_pct' => 100.9,
                'system_price' => 36000, 'year1_savings' => 1830.99, 'payback_years' => 16.21, 'lifetime_savings' => 26421.16, 'latitude' => 27.9, 'longitude' => -82.4,
                'utility_id' => 2, 'panel_equipment_id' => 1, 'inverter_equipment_id' => 3, 'panel_count' => 20, 'lead_id' => 5, 'client_id' => null, 'created_by' => 1,
                'assumptions_json' => '{"system_loss_pct":14}', 'created_at' => '2026-08-17 03:40:00'],
            ['id' => 2, 'public_token' => 'short', 'status' => 'draft', 'analysis_method' => 'quick_estimate', 'analysis_source' => 'fallback', 'first_name' => 'No', 'last_name' => 'Use',
                'email' => null, 'phone' => null, 'address' => '1 Elm', 'city' => null, 'state' => null, 'zip' => null, 'imagery_quality' => null,
                'annual_consumption_kwh' => 0, 'average_monthly_bill' => null, 'panel_watts' => 440, 'system_kw' => 0, 'annual_production_kwh' => 0, 'solar_offset_pct' => 0,
                'system_price' => 0, 'year1_savings' => 0, 'payback_years' => null, 'lifetime_savings' => 0, 'latitude' => null, 'longitude' => null,
                'utility_id' => null, 'panel_equipment_id' => null, 'inverter_equipment_id' => null, 'panel_count' => 0, 'lead_id' => null, 'client_id' => null, 'created_by' => 0,
                'assumptions_json' => null, 'created_at' => '2026-11-01 10:00:00'],
        ]);
        foreach (range(1, 12) as $month) {
            $db->table('tblsolar_production_monthly')->insert(['analysis_id' => 1, 'month_number' => $month, 'production_kwh' => 1000, 'consumption_kwh' => 1000,
                'utility_cost_without_solar' => 175, 'utility_cost_with_solar' => 15, 'savings' => 160]);
        }
        $db->table('tblsolar_proposals')->insert(['id' => 1, 'analysis_id' => 1, 'title' => 'Lena Solar Proposal', 'status' => 'sent', 'public_token' => str_repeat('cd', 24),
            'expires_on' => '2026-09-16', 'sent_at' => '2026-08-17 04:31:44', 'created_at' => '2026-08-17 03:50:25', 'created_by' => 1]);
        $db->table('tblsolar_proposal_comments')->insert(['proposal_id' => 1, 'staff_id' => 0, 'contact_name' => 'Lena', 'contact_email' => 'lena@example.test', 'message' => 'Looks good', 'created_at' => '2026-08-17 05:00:00']);
        $db->table('tblsolar_contract_templates')->insert([
            ['id' => 1, 'name' => 'Custom', 'content' => 'solar_pro_default_contract_content', 'created_by' => 1, 'created_at' => '2026-08-01 10:00:00'],
            ['id' => 3, 'name' => 'Financing', 'content' => '<div class="sp-contract-document"><p>{customer_name} pays {loan_payment}. Initial {solar_initial:key_terms}</p></div>', 'created_by' => 1, 'created_at' => '2026-08-01 10:00:00'],
        ]);
        $db->table('tblsolar_contracts')->insert([
            ['id' => 3, 'analysis_id' => 1, 'native_contract_id' => null, 'title' => 'Lena Solar Agreement', 'status' => 'signed', 'public_token' => $token,
                'signed_name' => 'Lena Ortiz', 'signed_email' => 'lena@example.test', 'signature_ip' => '203.0.113.9', 'contract_value' => 46800, 'start_date' => '2026-08-17',
                'end_date' => null, 'content' => '<p>Lena Ortiz agrees. Initial {solar_initial:key_terms} and {solar_initial:final_acceptance}</p>', 'signature_data' => $png,
                'signed_at' => '2026-08-17 05:20:27', 'created_by' => 1, 'created_at' => '2026-08-17 05:19:38'],
            ['id' => 4, 'analysis_id' => 1, 'native_contract_id' => null, 'title' => 'Draft one', 'status' => 'draft', 'public_token' => $token,
                'signed_name' => null, 'signed_email' => null, 'signature_ip' => null, 'contract_value' => 46800, 'start_date' => '2026-08-18',
                'end_date' => null, 'content' => '<p>Initial {solar_initial:key_terms}</p>', 'signature_data' => null, 'signed_at' => null, 'created_by' => 1, 'created_at' => '2026-08-18 05:19:38'],
        ]);
        $db->table('tblsolar_contract_initials')->insert([['contract_id' => 3, 'field_key' => 'key_terms', 'initials_data' => $png], ['contract_id' => 3, 'field_key' => 'final_acceptance', 'initials_data' => $png]]);

        $this->import();
        $this->import();

        $settings = SolarSettings::read();
        $this->assertSame([1800.0, true], [(float) $settings['price_per_panel'], $settings['public_enabled']]);
        $this->assertSame(2, SolarEquipment::query()->count());
        $analysis = SolarAnalysis::query()->sole();
        $lead = DB::table('legacy_records')->where('source', 'leads')->where('source_id', 5)->value('target_id');
        $this->assertSame([$token, 20, 3600000, 183099, $lead, 'google_solar', 'FPL'], [$analysis->public_token, $analysis->panel_count, $analysis->price_cents,
            $analysis->year1_savings_cents, $analysis->lead_id, $analysis->source, $analysis->utility?->short_name]);
        $this->assertSame([16000, 1500], [$analysis->monthly[0]['savings_cents'], $analysis->finance['bill_after_cents']]);
        $this->assertSame('Generic 440 W', $analysis->panel?->label());
        $proposal = SolarProposal::query()->sole();
        $this->assertSame([str_repeat('cd', 24), 'sent', 'Looks good'], [$proposal->public_token, $proposal->status, $proposal->comments()->value('body')]);

        $template = AgreementTemplate::query()->where('name', 'Solar: Financing')->sole();
        $this->assertStringContainsString('Initial {customer_initials}', $template->content);
        $this->assertSame(0, AgreementTemplate::query()->where('name', 'Solar: Custom')->count());
        $signed = Agreement::query()->where('title', 'Lena Solar Agreement')->sole();
        $this->assertSame(['accepted', $png, 'Lena Ortiz', $analysis->id, $lead, 4680000], [$signed->status, $signed->signature, $signed->signer_name, $signed->solar_analysis_id, $signed->lead_id, $signed->value_cents]);
        $this->assertSame(2, substr_count($signed->content, '<img'));
        $this->assertStringNotContainsString('solar_initial', $signed->content);
        $draft = Agreement::query()->where('title', 'Draft one')->sole();
        $this->assertSame('draft', $draft->status);
        $this->assertStringContainsString('{customer_initials}', $draft->content);
        $hash = $signed->public_hash;
        $this->import(['--only' => ['solar']]);
        $this->assertSame($hash, $signed->fresh()->public_hash, 'A re-run keeps the contract link.');
    }

    public function test_imported_proposals_get_their_lines_and_details_back_once(): void
    {
        $db = DB::connection('legacy');
        Schema::connection('legacy')->table('tblproposals', function (Blueprint $t): void {
            foreach (['subtotal', 'total_tax', 'discount_percent', 'discount_total', 'adjustment', 'sc_contract_total'] as $amount) {
                $t->decimal($amount, 15, 2)->nullable();
            }
            $t->date('date')->nullable();
            $t->integer('assigned')->nullable();
            $t->integer('allow_comments')->default(1);
            foreach (['proposal_to', 'email', 'phone', 'address', 'city', 'state', 'zip'] as $text) {
                $t->string($text)->nullable();
            }
        });
        $row = ['addedfrom' => 2, 'datecreated' => '2025-04-01 10:00:00', 'rel_id' => 5, 'rel_type' => 'lead'];
        $db->table('tblproposals')->where('id', 3)->update(['subtotal' => 450, 'date' => '2025-03-31', 'assigned' => 2, 'status' => 5, 'proposal_to' => 'Head office', 'address' => '9 Oak St', 'city' => 'Miami', 'state' => 'FL', 'zip' => '33101']);
        $db->table('tblproposals')->insert([
            // Signed, with a discount and a tax, and no {proposal_items} in its text.
            ['id' => 11, 'subject' => 'Deck', 'content' => '<p>Our offer</p>', 'status' => 3, 'subtotal' => 1000, 'discount_percent' => 10, 'discount_total' => 100, 'total_tax' => 63, 'adjustment' => 2, 'total' => 965, 'allow_comments' => 0] + $row,
            // Its lines and its total disagree.
            ['id' => 12, 'subject' => 'Odd', 'content' => '{proposal_items}', 'status' => 1, 'subtotal' => 10, 'discount_percent' => 0, 'discount_total' => 0, 'total_tax' => 0, 'adjustment' => 0, 'total' => 99, 'allow_comments' => 1] + $row,
        ]);
        $half = ['content' => '{proposal_items}', 'status' => 1, 'discount_percent' => 0, 'discount_total' => 0, 'total_tax' => 0, 'adjustment' => 0, 'allow_comments' => 1] + $row;
        $db->table('tblproposals')->insert([
            // Half of the price was due first, and the legacy CRM kept that half in "total".
            ['id' => 13, 'subject' => 'Windows', 'subtotal' => 2000, 'total' => 1000, 'sc_contract_total' => 2000] + $half,
            ['id' => 14, 'subject' => 'Priced again here', 'subtotal' => 2000, 'total' => 1000, 'sc_contract_total' => 2000] + $half,
            ['id' => 15, 'subject' => 'Amounts disagree', 'subtotal' => 1500, 'total' => 1000, 'sc_contract_total' => 2000] + $half,
        ]);
        $db->table('tblitemable')->insert([
            ['rel_id' => 11, 'rel_type' => 'proposal', 'description' => 'Cedar deck', 'qty' => 1, 'rate' => 1000],
            ['rel_id' => 13, 'rel_type' => 'proposal', 'description' => 'Impact windows', 'qty' => 4, 'rate' => 500],
            ['rel_id' => 12, 'rel_type' => 'proposal', 'description' => 'Gate', 'qty' => 1, 'rate' => 10],
        ]);
        $line = $db->table('tblitemable')->where('rel_id', 11)->where('rel_type', 'proposal')->value('id');
        $db->table('tblitem_tax')->insert(['itemid' => $line, 'rel_id' => 11, 'rel_type' => 'proposal', 'taxname' => 'County', 'taxrate' => 7]);
        $this->import();
        $find = fn (int $id): Agreement => Agreement::findOrFail(DB::table('legacy_records')->where('source', 'proposals')->where('source_id', $id)->value('target_id'));
        $this->assertStringContainsString('- Gutters (3 × 150.00)', $find(3)->content);

        $this->assertSame(100000, $find(13)->value_cents);
        $find(14)->forceFill(['value_cents' => 180000])->save();

        $this->artisan('crm:complete-legacy-proposals', ['--dry-run' => true])->assertSuccessful();
        $this->assertNull($find(3)->items);
        $this->assertSame(100000, $find(13)->value_cents);
        $this->artisan('crm:complete-legacy-proposals')->expectsOutputToContain("don't add up")->assertSuccessful();

        $gutters = $find(3);
        $this->assertSame(['<p>Offer</p>{proposal_items}', 45000, 45000, '2025-03-31', 'revised'], [$gutters->source_content, $gutters->subtotal_cents, $gutters->value_cents, $gutters->proposal_date->toDateString(), $gutters->stage]);
        $this->assertStringContainsString('<p>Offer</p><table class="proposal-items">', $gutters->content);
        $this->assertStringNotContainsString('- Gutters', $gutters->content);
        $this->assertSame(['Head office', "9 Oak St\nMiami, FL 33101"], [$gutters->to_name, $gutters->to_address]);
        $this->assertNotNull($gutters->assigned_to);

        $deck = $find(11);
        $this->assertSame(['accepted', '<p>Our offer</p>', 1000, 6300, 200, 96500, false, true], [$deck->status, $deck->content, $deck->discount_percent_bp, $deck->tax_cents, $deck->adjustment_cents, $deck->value_cents, $deck->allow_comments, $deck->showsItemsBelow()]);
        $this->assertSame([['name' => 'County', 'rate_milli' => 7000]], array_map(fn (array $tax): array => ['name' => $tax['name'], 'rate_milli' => $tax['rate_milli']], $deck->items[0]['taxes']));

        $odd = $find(12);
        $this->assertSame([null, 'open', 9900], [$odd->items, $odd->stage, $odd->value_cents]);
        $this->assertStringContainsString('- Gate', $odd->content);

        $windows = $find(13);
        $this->assertSame([200000, 200000, 4, 50000], [$windows->value_cents, $windows->subtotal_cents, $windows->items[0]['quantity'], $windows->items[0]['unit_cents']]);
        $this->assertStringContainsString('$2,000.00', $windows->content);
        $this->assertSame([180000, 100000], [$find(14)->value_cents, $find(15)->value_cents], 'A value changed here, or one the old amounts do not back up, stays.');

        // A change made here stays, and a repeat changes nothing.
        $gutters->forceFill(['stage' => null, 'revision' => 2, 'to_name' => 'Ana'])->save();
        $before = [$find(3)->toArray(), $find(11)->toArray(), $windows->fresh()->toArray()];
        $this->artisan('crm:complete-legacy-proposals')->assertSuccessful();
        $this->assertSame($before, [$find(3)->toArray(), $find(11)->toArray(), $find(13)->toArray()]);
    }

    public function test_custom_field_values_come_across_and_unplaced_ones_are_listed(): void
    {
        $db = DB::connection('legacy');
        $db->table('tblcustomfields')->insert([
            ['id' => 10, 'fieldto' => 'projects', 'name' => 'Property Appraisal:', 'type' => 'link', 'options' => null, 'field_order' => 2, 'show_on_client_portal' => 1],
            ['id' => 11, 'fieldto' => 'projects', 'name' => 'APN:', 'type' => 'input', 'options' => null, 'field_order' => 1, 'show_on_client_portal' => 1],
            ['id' => 12, 'fieldto' => 'customers', 'name' => 'Includes', 'type' => 'multiselect', 'options' => 'Demolition, Finishes (floors, walls), $1,000-$5,000', 'field_order' => 1, 'show_on_client_portal' => 1],
            ['id' => 13, 'fieldto' => 'staff', 'name' => 'Banking info', 'type' => 'textarea', 'options' => null, 'field_order' => 1, 'show_on_client_portal' => 0],
            ['id' => 14, 'fieldto' => 'contacts', 'name' => 'CVV:', 'type' => 'number', 'options' => null, 'field_order' => 1, 'show_on_client_portal' => 0],
            ['id' => 16, 'fieldto' => 'projects', 'name' => 'Never used', 'type' => 'input', 'options' => null, 'field_order' => 4, 'show_on_client_portal' => 0],
            ['id' => 17, 'fieldto' => 'company', 'name' => 'Our CRM', 'type' => 'link', 'options' => null, 'field_order' => 1, 'show_on_client_portal' => 0],
        ]);
        $value = fn (int $field, string $for, int $record, string $value) => $db->table('tblcustomfieldsvalues')->insert(['fieldid' => $field, 'fieldto' => $for, 'relid' => $record, 'value' => $value]);
        $value(10, 'projects', 30, '<a href="https://county.test/parcel/1" target="_blank">County record</a>');
        $value(11, 'projects', 30, '12-34');
        $value(11, 'projects', 999, '99-99');
        $value(12, 'customers', 10, ', Demolition, Finishes (floors, walls)');
        $value(13, 'staff', 2, "Harbor Bank\r\n000123456789");
        $value(14, 'contacts', 20, '123');
        $value(17, 'company', 1, 'https://example.test');

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run();

        $stored = fn (string $name) => CustomFieldValue::query()->whereRelation('field', 'name', $name)->sole();
        $project = DB::table('legacy_records')->where(['source' => 'projects', 'source_id' => 30])->value('target_id');
        $this->assertSame('County record (https://county.test/parcel/1)', $stored('Property Appraisal:')->value);
        $this->assertSame([$project, '12-34'], [$stored('APN:')->record_id, $stored('APN:')->value]);
        $this->assertSame("Demolition\nFinishes (floors, walls)", $stored('Includes')->value);
        $this->assertSame("Harbor Bank\n000123456789", $stored('Banking info')->value);
        $this->assertStringNotContainsString('000123456789', (string) DB::table('custom_field_values')->where('id', $stored('Banking info')->id)->value('value'));
        $this->assertSame(['APN:', 'Property Appraisal:'], CustomField::where('record_type', 'project')->orderBy('position')->pluck('name')->all());
        $this->assertSame(['Demolition', 'Finishes (floors, walls)', '$1,000-$5,000'], CustomField::where('name', 'Includes')->sole()->options);
        $this->assertSame(['APN:', 'Property Appraisal:'], CustomField::where('customer_visible', true)->orderBy('name')->pluck('name')->all());
        $this->assertTrue(CustomField::where('name', 'Banking info')->sole()->sensitive);

        $report = implode("\n", [...$importer->warnings, ...$importer->notImported]);
        $this->assertStringContainsString('custom field "APN:" on projects #999', $report);
        $this->assertStringContainsString('"CVV:" are not imported', $report);
        $this->assertStringContainsString('"Our CRM" on company', $report);
        $this->assertStringContainsString('"Includes" on customers was shown to customers', $report);
        $this->assertStringNotContainsString('99-99', $report);
        $this->assertSame(['read' => 5, 'created' => 4, 'updated' => 0, 'skipped' => 1], $importer->report['customfieldsvalues']);

        // A repeat import refreshes values, adds nothing twice and leaves the administrator's choices alone.
        CustomField::where('name', 'APN:')->sole()->update(['name' => 'Parcel number', 'customer_visible' => false]);
        $db->table('tblcustomfieldsvalues')->where('value', '12-34')->update(['value' => '56-78']);
        $this->import(['--only' => ['customfields']]);
        $this->assertSame(4, CustomFieldValue::count());
        $this->assertSame('56-78', $stored('Parcel number')->value);
        $this->assertFalse(CustomField::where('name', 'Parcel number')->sole()->customer_visible);
    }

    public function test_subcontractor_documents_are_found_in_both_upload_folders(): void
    {
        $db = DB::connection('legacy');
        $file = fn (int $id, int $vendor, string $type, string $name) => $db->table('tblsmartsource_subcontractor_files')
            ->insert(['id' => $id, 'rel_id' => $vendor, 'rel_type' => $type, 'file_name' => $name, 'staffid' => 1, 'dateadded' => '2026-01-05 10:00:00', 'original_file_name' => null]);
        $file(10, 5, 'subcontractor', 'w9.pdf');
        $file(11, 99, 'subcontractor', 'orphan.pdf');
        $file(12, 5, 'contract', 'signed.pdf');
        foreach (['5/w9.pdf', '99/orphan.pdf', '5/signed.pdf'] as $path) {
            File::ensureDirectoryExists(dirname($this->uploads.'/smartsource_subcontractors/subcontractor/'.$path));
            File::put($this->uploads.'/smartsource_subcontractors/subcontractor/'.$path, '%PDF-1.4 '.$path);
        }

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run();

        $vendor = DB::table('vendors')->where('name', 'Bad Paint')->value('id');
        $stored = DB::table('vendor_files')->where('vendor_id', $vendor)->sole();
        $this->assertSame('w9.pdf', $stored->name);
        $this->assertSame('%PDF-1.4 5/w9.pdf', Storage::disk('local')->get('vendor-files/'.$stored->blob_id));
        $this->assertSame(1, DB::table('vendor_files')->where('name', 'Ace COI 2030.pdf')->count());
        $warnings = implode("\n", $importer->warnings);
        $this->assertStringContainsString('file #11: its subcontractor was not imported', $warnings);
        $this->assertStringContainsString('file #12 belongs to a legacy contract', $warnings);
        $this->assertStringContainsString('smartsource_subcontractors/4/gone.pdf was not found', $warnings);

        $this->import(['--only' => ['purchasing']]);
        $this->assertSame(2, DB::table('vendor_files')->count());
    }

    public function test_tags_on_records_other_than_leads_come_across(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tbltags', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
        });
        $s->create('tbltaggables', function (Blueprint $t) {
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->integer('tag_id');
            $t->integer('tag_order')->default(0);
        });
        $db = DB::connection('legacy');
        $db->table('tbltags')->insert([['id' => 1, 'name' => 'decking'], ['id' => 2, 'name' => '  New   Construction '], ['id' => 3, 'name' => 'Marketing']]);
        $db->table('tbltaggables')->insert([
            ['rel_id' => 30, 'rel_type' => 'project', 'tag_id' => 1], ['rel_id' => 30, 'rel_type' => 'project', 'tag_id' => 2],
            ['rel_id' => 60, 'rel_type' => 'estimate', 'tag_id' => 1], ['rel_id' => 999, 'rel_type' => 'project', 'tag_id' => 1],
            ['rel_id' => 5, 'rel_type' => 'bookmark', 'tag_id' => 3], ['rel_id' => 6, 'rel_type' => 'bookmark', 'tag_id' => 3],
        ]);

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run();

        $project = DB::table('legacy_records')->where(['source' => 'projects', 'source_id' => 30])->value('target_id');
        $estimate = DB::table('legacy_records')->where(['source' => 'estimates', 'source_id' => 60])->value('target_id');
        $this->assertSame(['decking', 'New Construction'], RecordTag::of('project', $project));
        $this->assertSame(['decking'], RecordTag::of('estimate', $estimate));
        $this->assertSame(['read' => 6, 'created' => 3, 'updated' => 0, 'skipped' => 3], $importer->report['taggables']);
        $this->assertContains('tag "decking" on project #999: the project was not imported', $importer->warnings);
        $this->assertContains('2 legacy tag(s) on bookmark records are not imported (no matching record in the new CRM).', $importer->notImported);

        // A repeat run keeps tags added here and adds nothing twice.
        RecordTag::replace('project', $project, ['New Construction', 'decking', 'Added here']);
        $this->import(['--only' => ['tags']]);
        $this->assertSame(['Added here', 'decking', 'New Construction'], RecordTag::of('project', $project));
        $this->assertSame(4, RecordTag::count());
    }

    public function test_staff_personal_details_come_across_and_edits_made_here_are_kept(): void
    {
        Schema::connection('legacy')->table('tblstaff', function (Blueprint $t) {
            $t->date('birthday')->nullable();
            $t->string('marital_status', 25)->nullable();
            $t->text('children_json')->nullable();
            $t->string('facebook')->nullable();
            $t->string('linkedin')->nullable();
            $t->string('instagram')->nullable();
            $t->string('smart_choice_instagram')->nullable();
        });
        $db = DB::connection('legacy');
        $db->table('tblstaff')->where('staffid', 2)->update([
            'birthday' => '1991-05-06', 'marital_status' => 'Married', 'children_json' => '[{"name":"Joselin","dob":"2023-02-10"},{"name":"","dob":""}]',
            'facebook' => 'codycrew', 'linkedin' => 'https://evil.example/in/cody', 'smart_choice_instagram' => 'instagram.com/cody',
        ]);
        $db->table('tblstaff')->where('staffid', 4)->update(['marital_status' => 'its complicated']);

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run(['staff', 'team']);

        $cody = User::query()->where('email', 'crew@example.test')->sole();
        $details = $cody->staffPersonalDetail;
        $this->assertSame('1991-05-06', $details->birth_date->toDateString());
        $this->assertSame('married', $details->marital_status);
        $this->assertSame([['name' => 'Joselin', 'birth_date' => '2023-02-10']], $details->children);
        $this->assertSame('https://www.facebook.com/codycrew', $details->facebook_url);
        $this->assertNull($details->linkedin_url, 'a link to another site is dropped');
        $this->assertSame('https://instagram.com/cody', $details->instagram_url);
        $this->assertSame(1, DB::table('staff_personal_details')->count(), 'nothing to bring for the others');

        // Saved here by the person: a repeat import leaves it alone.
        DB::table('staff_personal_details')->update(['marital_status' => 'single', 'updated_by' => $cody->id]);
        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run(['team']);
        $this->assertSame('single', DB::table('staff_personal_details')->value('marital_status'));
    }

    public function test_contract_templates_come_across_with_new_field_names_and_keep_changes_made_here(): void
    {
        $s = Schema::connection('legacy');
        $s->table('tblcustomfields', fn (Blueprint $t) => $t->string('slug')->nullable());
        $s->create('tbltemplates', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name');
            $t->string('type');
            $t->integer('addedfrom')->default(0);
            $t->longText('content')->nullable();
        });
        $db = DB::connection('legacy');
        $db->table('tblcustomfields')->insert(['id' => 30, 'fieldto' => 'contracts', 'name' => '% Down of total', 'slug' => 'contracts_down']);
        $db->table('tbltemplates')->insert([
            ['id' => 1, 'name' => 'Roof contract', 'type' => 'contracts', 'addedfrom' => 1, 'content' => '<p>Between {companyname} and {client_company}.</p><p>Down: {contracts_down}</p><p>Initials {customer_initials}</p>'],
            ['id' => 2, 'name' => 'E-invoice', 'type' => 'einvoice', 'addedfrom' => 1, 'content' => '<p>x</p>'],
        ]);

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run(['templates']);

        $template = DB::table('agreement_templates')->sole();
        $this->assertSame(['contract', 'Roof contract'], [$template->kind, $template->name]);
        $this->assertSame('<p>Between {companyname} and {client_company}.</p><p>Down: {contract_down_of_total}</p><p>Initials {customer_initials}</p>', $template->content);
        $this->assertSame('html', $template->content_format);
        $this->assertSame(['read' => 2, 'created' => 1, 'updated' => 0, 'skipped' => 1], $importer->report['templates']);

        // Nobody has saved it here: a repeat import refreshes it.
        DB::table('agreement_templates')->update(['content' => 'Old plain text', 'content_format' => 'text']);
        $this->import(['--only' => ['templates']]);
        $this->assertSame('html', DB::table('agreement_templates')->value('content_format'));

        // Staff saved a change here: a repeat import leaves it alone.
        DB::table('agreement_templates')->update(['content' => 'Changed here', 'updated_by' => User::factory()->create(['role' => UserRole::Admin])->id]);
        $this->import(['--only' => ['templates']]);
        $this->assertSame('Changed here', DB::table('agreement_templates')->value('content'));
    }

    public function test_lead_and_sales_history_comes_across_in_plain_words(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tbllead_activity_log', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('leadid');
            $t->longText('description');
            $t->mediumText('additional_data')->nullable();
            $t->dateTime('date');
            $t->integer('staffid');
            $t->string('full_name', 100)->nullable();
            $t->boolean('custom_activity')->default(false);
        });
        $s->create('tblsales_activity', function (Blueprint $t) {
            $t->increments('id');
            $t->string('rel_type', 20)->nullable();
            $t->integer('rel_id');
            $t->mediumText('description');
            $t->mediumText('additional_data')->nullable();
            $t->string('staffid', 11)->nullable();
            $t->string('full_name', 100)->nullable();
            $t->dateTime('date');
        });
        $db = DB::connection('legacy');
        $db->table('tbllead_activity_log')->insert([
            ['id' => 1, 'leadid' => 5, 'description' => 'not_lead_activity_status_updated', 'additional_data' => serialize(['Olive Owner', 'New', 'Contacted']), 'date' => '2024-03-01 09:00:00', 'staffid' => 1, 'full_name' => 'Olive Owner', 'custom_activity' => 0],
            ['id' => 2, 'leadid' => 5, 'description' => 'Called, <b>no answer</b>', 'additional_data' => null, 'date' => '2024-03-02 09:00:00', 'staffid' => 1, 'full_name' => 'Olive Owner', 'custom_activity' => 1],
            ['id' => 3, 'leadid' => 5, 'description' => 'not_lead_imported_from_form', 'additional_data' => serialize(['Facebook Leads']), 'date' => '2024-03-03 09:00:00', 'staffid' => 0, 'full_name' => '[CRON]', 'custom_activity' => 0],
            ['id' => 4, 'leadid' => 999, 'description' => 'not_lead_activity_created', 'additional_data' => '', 'date' => '2024-03-03 09:00:00', 'staffid' => 1, 'full_name' => 'Olive Owner', 'custom_activity' => 0],
        ]);
        $db->table('tblsales_activity')->insert([
            ['id' => 1, 'rel_type' => 'invoice', 'rel_id' => 70, 'description' => 'invoice_activity_status_updated', 'additional_data' => serialize(['<original_status>1</original_status>', '<new_status>4</new_status>']), 'staffid' => '[CRON]', 'full_name' => '[CRON]', 'date' => '2024-04-06 00:00:00'],
            ['id' => 2, 'rel_type' => 'invoice', 'rel_id' => 70, 'description' => 'invoice_activity_payment_made_by_staff', 'additional_data' => serialize(['$1,070.00', '<a href="https://old.example/admin/payments/payment/48">#48</a>']), 'staffid' => '1', 'full_name' => 'Olive Owner', 'date' => '2024-04-07 10:00:00'],
            ['id' => 3, 'rel_type' => 'estimate', 'rel_id' => 60, 'description' => 'estimate_activity_client_accepted_and_converted', 'additional_data' => serialize(['<a href="https://old.example/admin/invoices/list_invoices/70">INV-|0012</a>']), 'staffid' => null, 'full_name' => '', 'date' => '2024-03-04 10:00:00'],
            ['id' => 4, 'rel_type' => 'purchase_order', 'rel_id' => 1, 'description' => 'purchase_order_activity_created', 'additional_data' => '', 'staffid' => '1', 'full_name' => 'Olive Owner', 'date' => '2024-03-04 10:00:00'],
        ]);

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run();

        $owner = User::where('email', 'owner@example.test')->value('id');
        $target = fn (string $source, int $id) => DB::table('legacy_records')->where(['source' => $source, 'source_id' => $id])->value('target_id');
        $rows = fn (string $type, int $id) => DB::table('record_activities')->where(['record_type' => $type, 'record_id' => $id])->orderBy('created_at')
            ->get(['summary', 'user_id', 'actor_name'])->map(fn ($row) => [$row->summary, $row->user_id, $row->actor_name])->all();
        $this->assertSame([
            ['Changed the status from New to Contacted', $owner, null],
            ['Called, no answer', $owner, null],
            ['Lead came in from Facebook Leads', null, 'Automatic'],
        ], $rows('lead', $target('leads', 5)));
        $this->assertSame([
            ['Status changed from Unpaid to Overdue', null, 'Automatic'],
            ['Recorded a payment of $1,070.00 (payment #48)', $owner, null],
        ], $rows('invoice', $target('invoices', 70)));
        $this->assertSame([['Customer accepted the estimate; it became invoice INV-0012', null, 'Customer']], $rows('estimate', $target('estimates', 60)));
        $this->assertSame(['read' => 4, 'created' => 3, 'updated' => 0, 'skipped' => 1], $importer->report['lead_activity_log']);
        $this->assertSame(['read' => 4, 'created' => 3, 'updated' => 0, 'skipped' => 1], $importer->report['sales_activity']);
        $this->assertContains('history entry #4 on purchase_order #1: the purchase_order was not imported', $importer->warnings);

        $this->import(['--only' => ['history']]);
        $this->assertSame(6, DB::table('record_activities')->where('action', 'legacy')->count());
    }

    public function test_customer_views_and_staff_active_time_come_across(): void
    {
        $s = Schema::connection('legacy');
        $s->dropIfExists('tblviews_tracking');
        $s->create('tblviews_tracking', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('rel_id');
            $t->string('rel_type', 40);
            $t->dateTime('date');
            $t->string('view_ip', 40);
        });
        $s->create('tblsc_staff_active_time', function (Blueprint $t) {
            $t->integer('staff_id');
            $t->date('tracked_date');
            $t->integer('seconds');
            $t->dateTime('last_seen')->nullable();
            $t->boolean('is_active')->default(false);
        });
        $s->create('tblsc_staff_idle_logs', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('staff_id');
            $t->integer('idle_minutes');
            $t->dateTime('recorded_at');
            $t->string('ip_address', 45)->nullable();
        });
        $db = DB::connection('legacy');
        $db->table('tblviews_tracking')->insert([
            ['id' => 1, 'rel_type' => 'invoice', 'rel_id' => 70, 'date' => '2024-04-06 10:00:00', 'view_ip' => '203.0.113.9'],
            ['id' => 2, 'rel_type' => 'estimate', 'rel_id' => 999, 'date' => '2024-04-06 10:00:00', 'view_ip' => '203.0.113.9'],
            ['id' => 3, 'rel_type' => 'kb_article', 'rel_id' => 1, 'date' => '2024-04-06 10:00:00', 'view_ip' => '203.0.113.9'],
        ]);
        $db->table('tblsc_staff_active_time')->insert([
            ['staff_id' => 1, 'tracked_date' => '2026-12-18', 'seconds' => 600, 'last_seen' => '2026-12-18 15:00:00', 'is_active' => 1],
            ['staff_id' => 999, 'tracked_date' => '2026-12-18', 'seconds' => 60, 'last_seen' => '2026-12-18 15:00:00', 'is_active' => 1],
        ]);
        $db->table('tblsc_staff_idle_logs')->insert([
            ['staff_id' => 1, 'idle_minutes' => 15, 'recorded_at' => '2026-12-18 16:00:00', 'ip_address' => '203.0.113.9'],
            ['staff_id' => 1, 'idle_minutes' => 15, 'recorded_at' => '2026-12-18 18:00:00', 'ip_address' => '203.0.113.9'],
        ]);

        $importer = new LegacyImporter($db, 'tbl', $this->uploads);
        $importer->run();
        $this->import(['--only' => ['views', 'activity']]);

        $invoice = DB::table('legacy_records')->where(['source' => 'invoices', 'source_id' => 70])->value('target_id');
        $views = DB::table('record_views')->get();
        $this->assertCount(1, $views);
        $this->assertSame(['invoice', (int) $invoice, null, '2024-04-06 14:00:00'], [$views[0]->record_type, (int) $views[0]->record_id, $views[0]->via, $views[0]->viewed_at]);
        $this->assertContains('view #2 of estimate #999: the estimate was not imported', $importer->warnings);
        $days = DB::table('staff_active_days')->get();
        $this->assertCount(1, $days);
        $this->assertSame([User::where('email', 'owner@example.test')->value('id'), 600, 2], [(int) $days[0]->user_id, (int) $days[0]->active_seconds, (int) $days[0]->idle_count]);
    }

    public function test_the_accounting_chart_and_settings_come_across_and_every_record_is_posted(): void
    {
        $s = Schema::connection('legacy');
        $s->create('tblacc_accounts', function (Blueprint $t) {
            $t->increments('id');
            $t->string('name')->nullable();
            $t->string('key_name')->nullable();
            $t->string('number')->nullable();
            $t->integer('parent_account')->nullable();
            $t->integer('account_type_id');
            $t->integer('account_detail_type_id')->nullable();
            $t->text('description')->nullable();
            $t->integer('active')->default(1);
        });
        $s->create('tblacc_account_history', function (Blueprint $t) {
            $t->increments('id');
            $t->integer('account');
            $t->decimal('debit', 15, 2)->default(0);
            $t->decimal('credit', 15, 2)->default(0);
            $t->string('rel_type')->nullable();
            $t->integer('rel_id')->nullable();
        });
        $db = DB::connection('legacy');
        $account = fn (int $id, string $name, string $key, int $type, int $detail = 0, int $active = 1, ?int $parent = null): array => ['id' => $id, 'name' => $name, 'key_name' => $key, 'number' => null, 'parent_account' => $parent, 'account_type_id' => $type, 'account_detail_type_id' => $detail, 'description' => null, 'active' => $active];
        $db->table('tblacc_accounts')->insert([
            $account(1, '', 'acc_accounts_receivable', 1, 1),
            $account(13, '', 'acc_cash_and_cash_equivalents', 3, 15),
            $account(19, '', 'acc_discounts_given_cos', 13, 100),
            $account(29, '', 'acc_income_tax_payable', 8, 50),
            $account(66, '', 'acc_sales', 11),
            $account(80, '', 'acc_uncategorised_expense', 14),
            $account(90, 'Employee Material Reimbursements', 'employee_material_reimbursements', 14, 88),
            $account(103, 'Materials and Supplies', 'materials_and_supplies', 14, 88),
            $account(104, 'Labor Costs', 'labor_costs', 14, 88, 1, 103),
            $account(102, 'Old deposits', '', 2, 0, 0),
            ['description' => 'Created by Accounting Hub Finance Setup Sync'] + $account(148, 'Cash', 'cash', 11, 84),
        ]);
        $db->table('tblacc_account_history')->insert(['account' => 1, 'debit' => 1070, 'credit' => 0, 'rel_type' => 'invoice', 'rel_id' => 70]);
        $db->table('tbloptions')->insert([
            ['name' => 'acc_invoice_payment_account', 'value' => '66'], ['name' => 'acc_invoice_deposit_to', 'value' => '1'],
            ['name' => 'acc_payment_deposit_to', 'value' => '13'], ['name' => 'acc_expense_payment_account', 'value' => '13'],
            ['name' => 'acc_expense_deposit_to', 'value' => '80'], ['name' => 'acc_tax_payment_account', 'value' => '29'],
            ['name' => 'acc_invoice_discount_deposit_to', 'value' => '19'], ['name' => 'acc_accounting_method', 'value' => 'cash'],
            ['name' => 'acc_first_month_of_financial_year', 'value' => 'April'], ['name' => 'acc_credit_note_automatic_conversion', 'value' => '0'],
            ['name' => 'acc_expense_automatic_conversion', 'value' => '1'],
        ]);
        $db->table('tblstaff_permissions')->insert(['staff_id' => 2, 'feature' => 'accounting_report', 'capability' => 'view']);

        $importer = new LegacyImporter(DB::connection('legacy'), 'tbl', $this->uploads);
        DB::transaction(fn () => $importer->run());
        $new = fn (int $legacy): int => (int) DB::table('legacy_records')->where('source', 'acc_accounts')->where('source_id', $legacy)->value('target_id');

        $receivable = LedgerAccount::query()->findOrFail($new(1));
        $this->assertSame(['Accounts Receivable (A/R)', 'accounts_receivable', 'Accounts Receivable (A/R)', 'receivable'], [$receivable->name, $receivable->type, $receivable->detail_type, $receivable->system_key]);
        $materials = LedgerAccount::query()->findOrFail($new(103));
        $this->assertSame(['Materials and Supplies', 'expenses', null], [$materials->name, $materials->type, $materials->detail_type]);
        $this->assertSame($new(103), LedgerAccount::query()->findOrFail($new(104))->parent_id);
        $cash = LedgerAccount::query()->findOrFail($new(148));
        $this->assertSame(['Cash', 'bank', 'Bank', null], [$cash->name, $cash->type, $cash->detail_type, $cash->description]);
        $this->assertSame('Income tax payable', LedgerAccount::query()->where('system_key', 'sales_tax')->value('name'));
        $this->assertFalse(LedgerAccount::query()->findOrFail($new(102))->active);

        $settings = LedgerSettings::current();
        $this->assertSame(['cash', 4], [$settings['basis'], $settings['year_start_month']]);
        $this->assertSame([$new(1), $new(66), $new(19), $new(29), $new(13), $new(80), $new(13)], array_values($settings['accounts']));
        $this->assertSame([$new(103), $new(104)], [$settings['expense_categories']['materials'], $settings['expense_categories']['labor']]);
        $this->assertFalse($settings['auto']['credit_note']);

        // Every imported invoice, payment and expense is posted; credit notes were switched off in the old CRM.
        $this->assertSame(['expense' => 2, 'invoice' => 1, 'payment' => 1], LedgerEntry::query()->groupBy('source_type')->selectRaw('source_type, count(*) as n')->orderBy('source_type')->pluck('n', 'source_type')->map(fn ($n): int => (int) $n)->all());
        $expense = LedgerEntry::query()->where('source_type', 'expense')->where('source_id', DB::table('expenses')->where('title', 'Home Depot run')->value('id'))->sole();
        $this->assertSame([$new(103), $new(13)], $expense->lines->pluck('ledger_account_id')->all());
        $this->assertContains('1 legacy accounting postings were not copied: the ledger posts every imported invoice, credit note, payment and expense again with the same rules.', $importer->notImported);
        $this->assertContains(Permissions::ACCOUNTING_VIEW, User::query()->where('email', 'crew@example.test')->sole()->permissions);

        // A repeat run keeps choices made here and adds nothing twice.
        LedgerSettings::save(['basis' => 'accrual', 'accounts' => ['sales_tax' => $new(102)]] + $settings, null);
        $accounts = LedgerAccount::query()->count();
        $again = new LegacyImporter(DB::connection('legacy'), 'tbl', $this->uploads);
        DB::transaction(fn () => $again->run());
        $this->assertSame($accounts, LedgerAccount::query()->count());
        $this->assertSame(['accrual', $new(102)], [LedgerSettings::current()['basis'], LedgerSettings::current()['accounts']['sales_tax']]);
        $this->assertSame(4, LedgerEntry::query()->count());
    }

    public function test_links_to_the_old_crm_move_onto_the_new_crm_and_its_files_come_along(): void
    {
        config(['crm.frontend_url' => 'https://app.example.test']);
        $this->import();
        $media = sys_get_temp_dir().'/legacy-media-'.uniqid();
        File::ensureDirectoryExists($media.'/Logos and Banners');
        File::ensureDirectoryExists($media.'/Company Files');
        File::ensureDirectoryExists($media.'/Training');
        $png = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
        File::put($media.'/Logos and Banners/smartchoice logo.png', $png);
        File::put($media.'/Company Files/wire transfer.png', $png);
        $video = fopen($media.'/Training/server training.mp4', 'w');
        ftruncate($video, 16 * 1024 * 1024);
        fclose($video);

        $new = fn (string $source, int $legacy): int => (int) DB::table('legacy_records')->where('source', $source)->where('source_id', $legacy)->value('target_id');
        $contract = $new('contracts', 1);
        $proposal = $new('proposals', 3);
        $project = $new('projects', 30);
        $invoice = $new('invoices', 70);
        DB::table('agreements')->where('id', $contract)->update(['content_format' => 'html', 'content' => '<p><img src="https://old-crm.example/media/Logos%20and%20Banners/smartchoice%20logo.png?_t=17" alt=""></p>'
            .'<p><img src="https://old-crm.example/admin/contracts/contract/{url_logo}"><img src="https://www.old-crm.example/admin/training/coverage-map.svg" alt="Coverage map"></p>'
            .'<p><a href="https://old-crm.example/proposal/3/prohash0123456789abcdef">Your proposal</a> <a href="https://old-crm.example/admin/knowledge_base/{invoice_link}">invoice</a> '
            .'<a href="//old-crm.example/media/Training/server training.mp4">Watch the training</a> <a href="https://example.org/keep">Elsewhere</a></p>']);
        DB::table('projects')->where('id', $project)->update(['summary' => "See https://old-crm.example/admin/projects/view/30 and https://old-crm.example/media/Company Files/wire transfer.png.\n"
            .'Pay at https://old-crm.example/invoice/70/invhash0123456789abcdef, notes in //old-crm.example/media/gone.pdf (gone). '
            .'Not ours: https://old-crm.example.org/a, https://newold-crm.example/b and office@old-crm.example.']);

        $run = function () use ($media): LegacyImporter {
            $importer = new LegacyImporter(DB::connection('legacy'), 'tbl', $this->uploads, false, $media, 'old-crm.example');
            DB::transaction(fn () => $importer->run(['links']));

            return $importer;
        };
        $importer = $run();

        $file = DB::table('media_files')->where('name', 'wire transfer.png')->first();
        $this->assertNotNull($file);
        $folder = DB::table('media_folders')->where('id', $file->folder_id)->first();
        $this->assertSame(['Old CRM files', 'team', null], [$folder->name, $folder->visibility, $folder->parent_id]);
        Storage::disk('local')->assertExists('media/'.$file->blob_id);
        $this->assertSame(1, DB::table('media_files')->count(), 'the video is too big for the media library');

        $this->assertSame("See https://app.example.test/admin/projects/{$project} and https://app.example.test/media-file/{$file->id}?inline=1.\n"
            ."Pay at https://app.example.test/invoice/{$invoice}/invhash0123456789abcdef, notes in gone.pdf (gone). "
            .'Not ours: https://old-crm.example.org/a, https://newold-crm.example/b and office@old-crm.example.', DB::table('projects')->where('id', $project)->value('summary'));

        $image = DB::table('content_images')->where('source_key', sha1('media/Logos and Banners/smartchoice logo.png'))->first();
        $this->assertNotNull($image);
        Storage::disk('local')->assertExists('content-images/'.$image->hash);
        $this->assertSame('<p><img src="/content-images/'.$image->hash.'" alt=""></p><p>Coverage map</p>'
            .'<p><a href="https://app.example.test/proposal/'.$proposal.'/prohash0123456789abcdef">Your proposal</a> <a href="{invoice_link}">invoice</a> '
            .'Watch the training <a href="https://example.org/keep">Elsewhere</a></p>', DB::table('agreements')->where('id', $contract)->value('content'));

        $warnings = implode("\n", $importer->warnings);
        $this->assertStringContainsString('media/gone.pdf was not found', $warnings);
        $this->assertStringContainsString('merge field {url_logo}', $warnings);
        $this->assertStringContainsString('server training.mp4 is 16 MB, too big for the media library', $warnings);
        $this->assertSame(['read' => 2, 'created' => 2, 'updated' => 2, 'skipped' => 4], $importer->report['old CRM links']);

        // A repeat run finds nothing left to change (only the look-alike addresses) and copies nothing twice.
        $this->assertSame(['read' => 1, 'created' => 0, 'updated' => 0, 'skipped' => 0], $run()->report['old CRM links']);
        $this->assertSame([1, 1], [DB::table('media_files')->count(), DB::table('content_images')->where('source_key', sha1('media/Logos and Banners/smartchoice logo.png'))->count()]);
        File::deleteDirectory($media);
    }

    public function test_bookmarks_sidebar_links_and_per_contact_file_sharing_come_across(): void
    {
        $s = Schema::connection('legacy');
        $make = function (string $table, array $columns, array $rows) use ($s): void {
            $s->create('tbl'.$table, function (Blueprint $t) use ($columns): void {
                $t->increments('id');
                foreach ($columns as $column) {
                    $t->text($column)->nullable();
                }
            });
            foreach ($rows as $row) {
                DB::connection('legacy')->table('tbl'.$table)->insert($row);
            }
        };
        $make('bookmark_locations', ['location_name'], [['id' => 1, 'location_name' => 'Pasco County']]);
        $make('bookmarks', ['url', 'title', 'description', 'vendor_phone', 'vendor_email', 'trade', 'vendor_type', 'registration_url', 'notes', 'created_date', 'staff_id', 'location_id', 'only_me'], [
            ['id' => 1, 'url' => 'glass.example.test', 'title' => 'Glass &amp; Doors', 'vendor_phone' => '813-555-0100', 'trade' => 'Glass', 'created_date' => '2026-03-01 10:00:00', 'staff_id' => 2, 'location_id' => 1, 'only_me' => 0],
            ['id' => 2, 'url' => 'N/A', 'title' => 'Plywood yard', 'description' => '<p>Ask for Dana</p>', 'staff_id' => 1, 'only_me' => 1],
            ['id' => 3, 'url' => 'Dana at the counter', 'title' => 'Tool desk', 'staff_id' => 999, 'only_me' => 0],
        ]);
        $make('tags', ['name'], [['id' => 1, 'name' => 'glass'], ['id' => 2, 'name' => 'windows']]);
        $s->create('tbltaggables', function (Blueprint $t): void {
            $t->integer('rel_id');
            $t->string('rel_type');
            $t->integer('tag_id');
            $t->integer('tag_order')->default(0);
        });
        $db = DB::connection('legacy');
        $db->table('tbltaggables')->insert([['rel_id' => 1, 'rel_type' => 'bookmark', 'tag_id' => 1], ['rel_id' => 1, 'rel_type' => 'bookmark', 'tag_id' => 2]]);
        $make('smart_choice_links', ['title', 'url', 'category', 'notes', 'is_active', 'visible_to_roles', 'visible_to_staff', 'created_by', 'datecreated'], [
            ['id' => 1, 'title' => 'Meet', 'url' => 'https://meet.example.test/', 'category' => 'Meetings', 'is_active' => 1, 'visible_to_roles' => 'NULL', 'created_by' => 1],
            ['id' => 2, 'title' => 'Staff', 'url' => 'https://old.example.test/admin/staff', 'is_active' => 1, 'created_by' => 1],
            ['id' => 3, 'title' => 'Menu', 'url' => '/templates/index', 'is_active' => 1, 'created_by' => 1],
            ['id' => 4, 'title' => 'Bank', 'url' => 'https://bank.example.test', 'is_active' => 1, 'visible_to_staff' => '1', 'created_by' => 1],
        ]);
        $make('google_meet_meetings', ['title', 'subject', 'meet_link', 'status', 'start_time', 'end_time', 'created_by', 'assigned_staff_id', 'created_at'], [
            ['id' => 1, 'title' => 'Daily meeting', 'meet_link' => 'https://meet.example.test/abc', 'status' => 'live', 'start_time' => '2026-01-05 09:00:00', 'end_time' => '2026-01-05 09:30:00', 'created_by' => 1, 'assigned_staff_id' => 1],
            ['id' => 2, 'title' => '', 'subject' => 'Plan', 'meet_link' => 'javascript:alert(1)', 'status' => 'scheduled', 'start_time' => '2036-01-05 09:00:00', 'created_by' => 1],
        ]);
        $make('google_meet_attendees', ['meeting_id', 'staff_id'], [['meeting_id' => 1, 'staff_id' => 2]]);
        $make('rec_candidate', ['candidate_name', 'last_name', 'email', 'phonenumber', 'application_position', 'status', 'date_add', 'legal_authorized_answer', 'screening_answers', 'skill', 'identification', 'religion', 'password'], [
            ['id' => 1, 'candidate_name' => 'Sam', 'last_name' => 'Rivera', 'email' => 'sam@example.test', 'phonenumber' => '555-0101', 'application_position' => 'Roofer', 'status' => 1,
                'date_add' => '2026-10-01', 'legal_authorized_answer' => 'Yes', 'screening_answers' => '{"heights":"no"}', 'skill' => '["shingles"]', 'identification' => 'X-123', 'religion' => 'x', 'password' => 'hash'],
            ['id' => 2, 'candidate_name' => '', 'email' => 'nobody@example.test'],
        ]);
        $make('rec_candidate_assessments', ['candidate_id', 'assessment_type', 'score', 'summary'], [['candidate_id' => 1, 'assessment_type' => 'safety', 'score' => '66.67', 'summary' => 'Moderate result']]);
        File::ensureDirectoryExists($this->uploads.'/recruitment/candidate/files/1');
        File::put($this->uploads.'/recruitment/candidate/files/1/cv.pdf', '%PDF cv');
        DB::connection('legacy')->table('tblfiles')->insert([
            ['id' => 97, 'rel_id' => 1, 'rel_type' => 'rec_cadidate_file', 'file_name' => 'cv.pdf', 'visible_to_customer' => 0, 'staffid' => 0, 'contact_id' => 0, 'dateadded' => '2026-10-01 10:00:00'],
            ['id' => 98, 'rel_id' => 1, 'rel_type' => 'rec_candidate_driver', 'file_name' => 'lost.jpg', 'visible_to_customer' => 0, 'staffid' => 0, 'contact_id' => 0, 'dateadded' => '2026-10-01 10:00:00'],
        ]);
        $make('product_categories', ['p_category_id', 'p_category_name'], [['p_category_id' => 3, 'p_category_name' => ' Cleaning ']]);
        $make('product_master', ['product_name', 'product_description', 'product_category_id', 'rate', 'sale_price', 'sale_price_end', 'product_image'], [
            ['id' => 1, 'product_name' => 'Gutter Cleaning', 'product_description' => '<p>1-story homes</p>', 'product_category_id' => 3, 'rate' => '450.00', 'sale_price' => '0', 'product_image' => 'gutters.jpg'],
            ['id' => 2, 'product_name' => 'Window Cleaning', 'product_category_id' => 9, 'rate' => '185.00', 'sale_price' => '150.00', 'sale_price_end' => '2030-01-01', 'product_image' => 'missing.jpg'],
            ['id' => 3, 'product_name' => '', 'rate' => '10'],
        ]);
        File::ensureDirectoryExists($this->uploads.'/products');
        File::put($this->uploads.'/products/gutters.jpg', 'jpeg');
        $make('order_master', ['invoice_id', 'clientid', 'datecreated', 'total', 'status'], [['id' => 1, 'invoice_id' => 70, 'clientid' => 10, 'datecreated' => '2025-10-12 09:00:00', 'total' => '900.00', 'status' => 1]]);
        $make('order_items', ['order_id', 'product_id', 'product_variation_id', 'qty', 'rate'], [['order_id' => 1, 'product_id' => 1, 'product_variation_id' => 5, 'qty' => '2', 'rate' => '450.00']]);
        $make('product_reviews', ['rating'], [['rating' => 5]]);
        $make('variations', ['name'], [['id' => 6, 'name' => 'Door size']]);
        $make('variation_values', ['value'], [['id' => 8, 'value' => '2 Car garage'], ['id' => 9, 'value' => 'No Selection']]);
        $make('product_variations', ['product_id', 'variation_id', 'variation_value_id', 'rate'], [
            ['id' => 5, 'product_id' => 1, 'variation_id' => 6, 'variation_value_id' => 8, 'rate' => '2900.00'],
            ['id' => 6, 'product_id' => 1, 'variation_id' => 6, 'variation_value_id' => 9, 'rate' => '450.00'],
        ]);
        // File 90 was shared with one contact; file 95 is a Dropbox link nobody was given.
        $make('shared_customer_files', ['file_id', 'contact_id'], [['file_id' => 90, 'contact_id' => 20], ['file_id' => 90, 'contact_id' => 999]]);
        $db->table('tblfiles')->insert([
            ['id' => 95, 'rel_id' => 10, 'rel_type' => 'customer', 'file_name' => 'Plan.html', 'external' => 'dropbox', 'external_link' => 'https://www.dropbox.com/scl/fi/x/Plan.html', 'visible_to_customer' => 1, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => '2026-03-01 10:00:00'],
            ['id' => 96, 'rel_id' => 10, 'rel_type' => 'customer', 'file_name' => 'logo.svg', 'external' => 'media', 'external_link' => 'https://old.example.test/media/logo.svg', 'visible_to_customer' => 0, 'staffid' => 1, 'contact_id' => 0, 'dateadded' => '2026-03-01 10:00:00'],
        ]);

        foreach ([1, 2] as $run) {
            $importer = new LegacyImporter($db, 'tbl', $this->uploads, oldHost: 'old.example.test');
            $importer->run();
        }

        $meeting = Appointment::where('title', 'Daily meeting')->firstOrFail();
        $this->assertSame(['https://meet.example.test/abc', 'completed', '2026-01-05T14:00:00+00:00'], [$meeting->meeting_url, $meeting->status, $meeting->starts_at->utc()->toIso8601String()]);
        $this->assertSame(['crew@example.test', 'owner@example.test'], $meeting->attendees()->orderBy('email')->pluck('email')->all());
        $this->assertSame([null, 'scheduled'], [Appointment::where('title', 'Plan')->value('meeting_url'), Appointment::where('title', 'Plan')->value('status')]);
        $applicant = JobApplication::sole();
        $this->assertSame(['Sam Rivera', 'Roofer', ['legally_authorized' => 'yes', 'heights' => 'no'], ['shingles'], 67], [$applicant->name(), $applicant->position, $applicant->answers, $applicant->skills, (int) $applicant->assessments['safety']['score']]);
        $this->assertStringNotContainsString('X-123', json_encode(DB::table('job_applications')->get()));
        $this->assertSame(['cv.pdf'], $applicant->files()->pluck('name')->all());
        Storage::disk('local')->assertExists($applicant->files()->sole()->storagePath());
        $this->assertContains('job applicant #2 has no name or email', $importer->warnings);
        $this->assertContains('applicant file #98: recruitment/candidate/driver_licenses/1/lost.jpg was not found in the uploads copy', $importer->warnings);
        $this->assertSame([['Gutter Cleaning', 'Cleaning', '1-story homes', 45000, null, true], ['Window Cleaning', null, null, 18500, 15000, false]],
            StoreProduct::query()->orderBy('name')->get()->map(fn (StoreProduct $p): array => [$p->name, $p->category, $p->description, $p->price_cents, $p->sale_price_cents, $p->image_blob !== null])->all());
        Storage::disk('local')->assertExists(StoreProduct::query()->where('name', 'Gutter Cleaning')->sole()->imagePath());
        $order = StoreOrder::sole();
        $this->assertSame([90000, 'Gutter Cleaning (Door size: 2 Car garage)', 2], [$order->total_cents, $order->items[0]['name'], $order->items[0]['quantity']]);
        $this->assertSame([['Door size', '2 Car garage', 290000]], DB::table('store_product_options')->get()->map(fn ($o): array => [$o->group_name, $o->label, $o->price_cents])->all());
        $this->assertNotNull($order->sales_document_id);
        $this->assertContains('store picture products/missing.jpg was not found in the uploads copy', $importer->warnings);
        $this->assertContains('1 legacy store product reviews are not imported.', $importer->notImported);
        $this->assertTrue(DB::table('module_installations')->where('module_key', 'online-store')->exists());
        $this->assertSame(5, DB::table('staff_links')->count());
        $glass = StaffLink::where('title', 'Glass & Doors')->firstOrFail();
        $this->assertSame(['https://glass.example.test', 'Pasco County', '813-555-0100', ['glass', 'windows'], false],
            [$glass->url, $glass->group_name, $glass->phone, $glass->tags, $glass->is_private]);
        $this->assertSame('crew@example.test', $glass->creator->email);
        $yard = StaffLink::where('title', 'Plywood yard')->firstOrFail();
        $this->assertSame([null, 'Ask for Dana', true], [$yard->url, $yard->notes, $yard->is_private]);
        $this->assertSame('Dana at the counter', StaffLink::where('title', 'Tool desk')->value('notes'));
        $this->assertSame('Meetings', StaffLink::where('title', 'Meet')->value('group_name'));
        $this->assertTrue(StaffLink::where('title', 'Bank')->firstOrFail()->is_private);
        $this->assertSame(2, $importer->report['smart_choice_links']['skipped']);
        $this->assertSame([], array_filter($importer->notImported, fn (string $line) => str_contains($line, 'bookmark')));

        $file = fn (int $id): CustomerFile => CustomerFile::findOrFail(DB::table('legacy_records')->where(['source' => 'files', 'source_id' => $id])->value('target_id'));
        $contact = DB::table('legacy_records')->where(['source' => 'contacts', 'source_id' => 20])->value('target_id');
        $this->assertFalse($file(90)->customer_visible);
        $this->assertEquals([$contact], $file(90)->contacts()->pluck('users.id')->all());
        $this->assertSame('https://www.dropbox.com/scl/fi/x/Plan.html', $file(95)->link_url);
        $this->assertSame([false, 0], [$file(95)->customer_visible, $file(95)->contacts()->count()]);
        $this->assertContains('file #96 is a media link, not a stored file', $importer->warnings);
    }
}
