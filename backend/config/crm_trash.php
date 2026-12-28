<?php

use App\Models\Agreement;
use App\Models\Appointment;
use App\Models\CallLog;
use App\Models\CustomerFile;
use App\Models\Expense;
use App\Models\Lead;
use App\Models\MediaFile;
use App\Models\Project;
use App\Models\ProjectMilestone;
use App\Models\PurchaseOrder;
use App\Models\RecordNote;
use App\Models\SalesDocument;
use App\Models\SalesPayment;
use App\Models\SupportTicket;
use App\Models\Task;
use App\Models\Vendor;
use App\Models\VendorBill;
use App\Models\VendorQuote;

return [
    'types' => [
        'agreement' => ['model' => Agreement::class, 'label' => 'Contracts and proposals', 'title_column' => 'title'],
        'appointment' => ['model' => Appointment::class, 'label' => 'Appointments', 'title_column' => 'title'],
        'call-log' => ['model' => CallLog::class, 'label' => 'Call logs', 'title_column' => 'outcome'],
        'expense' => ['model' => Expense::class, 'label' => 'Expenses', 'title_column' => 'title'],
        'lead' => ['model' => Lead::class, 'label' => 'Leads', 'title_column' => 'name'],
        'customer-file' => ['model' => CustomerFile::class, 'label' => 'Customer files', 'title_column' => 'trash_title'],
        'media-file' => ['model' => MediaFile::class, 'label' => 'Media library files', 'title_column' => 'name'],
        'milestone' => ['model' => ProjectMilestone::class, 'label' => 'Milestones', 'title_column' => 'name'],
        'note' => ['model' => RecordNote::class, 'label' => 'Notes', 'title_column' => 'trash_title'],
        'payment' => ['model' => SalesPayment::class, 'label' => 'Payments received', 'title_column' => 'trash_title'],
        'project' => ['model' => Project::class, 'label' => 'Projects', 'title_column' => 'name'],
        'purchase-order' => ['model' => PurchaseOrder::class, 'label' => 'Purchase orders', 'title_column' => 'title'],
        'sales-document' => ['model' => SalesDocument::class, 'label' => 'Sales documents', 'title_column' => 'title'],
        'support-ticket' => ['model' => SupportTicket::class, 'label' => 'Support tickets', 'title_column' => 'subject'],
        'vendor-bill' => ['model' => VendorBill::class, 'label' => 'Vendor bills', 'title_column' => 'title'],
        'vendor-quote' => ['model' => VendorQuote::class, 'label' => 'Vendor quotes', 'title_column' => 'title'],
        'vendor' => ['model' => Vendor::class, 'label' => 'Subcontractors and suppliers', 'title_column' => 'name'],
        'task' => ['model' => Task::class, 'label' => 'Tasks', 'title_column' => 'name'],
    ],
];
